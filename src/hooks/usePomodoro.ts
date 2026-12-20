import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clampPomodoroSettings,
  DEFAULT_POMODORO_SETTINGS,
  finishPomodoroPhase,
  idlePomodoro,
  isPomodoroFinished,
  pausePomodoro,
  phaseDurationMs,
  remainingPomodoroMs,
  startBreakAfterFocus,
  startPomodoro,
  type PomodoroSettings,
  type PomodoroState,
  type PomodoroTaskRef,
} from '../lib/pomodoro';
import type { FocusSessionRecord } from '../lib/stats';
import { newId } from '../types';

const SETTINGS_KEY = 'flowboard.pomodoro.settings.v1';
const STATE_KEY = 'flowboard.pomodoro.state.v1';
const HISTORY_KEY = 'flowboard.pomodoro.history.v1';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // O timer continua em memória se o armazenamento estiver indisponível.
  }
}

function notifyFinished() {
  try {
    navigator.vibrate?.([180, 80, 180]);
  } catch {
    // Vibração é opcional.
  }
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const context = new AudioCtor();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.45);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.5);
    window.setTimeout(() => void context.close().catch(() => undefined), 700);
  } catch {
    // Som depende de permissão/gesto do navegador; nunca bloqueia o timer.
  }
}

/**
 * Pomodoro no nível do App: trocar de tela não desmonta o timer.
 * O restante é calculado por timestamp absoluto, então atrasos de
 * renderização ou aba em segundo plano não acumulam erro. Não há
 * promessa de notificação com o app fechado nesta etapa.
 */
export function usePomodoro() {
  const [settings, setSettingsState] = useState<PomodoroSettings>(() =>
    clampPomodoroSettings(readJson(SETTINGS_KEY, DEFAULT_POMODORO_SETTINGS)),
  );
  const [history, setHistory] = useState<FocusSessionRecord[]>(() => {
    const parsed = readJson<unknown>(HISTORY_KEY, []);
    return Array.isArray(parsed) ? (parsed as FocusSessionRecord[]) : [];
  });
  const [state, setState] = useState<PomodoroState>(() => {
    const saved = readJson<PomodoroState | null>(STATE_KEY, null);
    return saved ?? idlePomodoro(settings);
  });
  const [now, setNow] = useState(Date.now());
  const stateRef = useRef(state);
  const settingsRef = useRef(settings);
  const historyRef = useRef(history);
  stateRef.current = state;
  settingsRef.current = settings;
  historyRef.current = history;

  const recordFinishedFocus = useCallback((finished: PomodoroState) => {
    if (!finished.sessionId) return;
    if (historyRef.current.some((item) => item.id === finished.sessionId)) return;
    const record: FocusSessionRecord = {
      id: finished.sessionId,
      completedAt: new Date().toISOString(),
      minutes: Math.round(finished.durationMs / 60_000),
      boardId: finished.task?.boardId,
      cardId: finished.task?.cardId,
      cardTitle: finished.task?.cardTitle,
    };
    const next = [record, ...historyRef.current].slice(0, 500);
    historyRef.current = next;
    setHistory(next);
    writeJson(HISTORY_KEY, next);
  }, []);

  const settleFinished = useCallback(
    (candidate: PomodoroState, at: number, announce: boolean) => {
      if (!isPomodoroFinished(candidate, at)) return candidate;
      const finished = finishPomodoroPhase(candidate, settingsRef.current);
      if (candidate.phase === 'focus') recordFinishedFocus(candidate);
      if (announce) notifyFinished();
      return finished;
    },
    [recordFinishedFocus],
  );

  // Ao reabrir o app, uma fase vencida é encerrada uma única vez.
  useEffect(() => {
    setState((current) => settleFinished(current, Date.now(), false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => writeJson(SETTINGS_KEY, settings), [settings]);
  useEffect(() => writeJson(STATE_KEY, state), [state]);

  useEffect(() => {
    if (state.status !== 'running') return;
    const tick = () => {
      const at = Date.now();
      setNow(at);
      if (isPomodoroFinished(stateRef.current, at)) {
        setState((current) => settleFinished(current, at, true));
      }
    };
    tick();
    const interval = window.setInterval(tick, 250);
    const onVisible = () => tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [settleFinished, state.status]);

  const setSettings = useCallback((next: PomodoroSettings) => {
    const clean = clampPomodoroSettings(next);
    setSettingsState(clean);
    setState((current) => {
      if (current.status !== 'idle') return current;
      const durationMs = phaseDurationMs(current.phase, clean);
      return { ...current, durationMs, remainingMs: durationMs };
    });
  }, []);

  const selectTask = useCallback((task: PomodoroTaskRef | null) => {
    setState((current) => {
      if (current.status === 'idle') return { ...current, task };
      if (
        task &&
        current.task?.boardId === task.boardId &&
        current.task?.cardId === task.cardId
      ) {
        return current;
      }
      return current;
    });
  }, []);

  const start = useCallback(() => {
    setNow(Date.now());
    setState((current) => startPomodoro(current, Date.now(), newId()));
  }, []);

  const pause = useCallback(() => {
    setState((current) => pausePomodoro(current, Date.now()));
  }, []);

  const reset = useCallback(() => {
    setState((current) =>
      idlePomodoro(settingsRef.current, current.task, current.completedFocusCycles),
    );
  }, []);

  const end = useCallback(() => {
    setState(idlePomodoro(settingsRef.current));
  }, []);

  const answerTaskCompletion = useCallback(
    (taskCompleted: boolean) => {
      const current = stateRef.current;
      if (current.sessionId) {
        const next = historyRef.current.map((item) =>
          item.id === current.sessionId ? { ...item, taskCompleted } : item,
        );
        historyRef.current = next;
        setHistory(next);
        writeJson(HISTORY_KEY, next);
      }
      setState((stateNow) =>
        startBreakAfterFocus(stateNow, settingsRef.current, Date.now()),
      );
    },
    [],
  );

  const clearLocalData = useCallback(() => {
    setHistory([]);
    historyRef.current = [];
    setState(idlePomodoro(settingsRef.current));
    try {
      localStorage.removeItem(HISTORY_KEY);
      localStorage.removeItem(STATE_KEY);
    } catch {
      // A limpeza em memória já foi aplicada; storage pode estar indisponível.
    }
  }, []);

  return {
    settings,
    setSettings,
    state,
    history,
    remainingMs: remainingPomodoroMs(state, now),
    selectTask,
    start,
    pause,
    reset,
    end,
    clearLocalData,
    answerTaskCompletion,
  };
}

export type PomodoroController = ReturnType<typeof usePomodoro>;
