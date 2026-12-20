export type PomodoroPhase = 'focus' | 'break' | 'longBreak';
export type PomodoroStatus = 'idle' | 'running' | 'paused' | 'awaitingTaskAnswer';

export interface PomodoroSettings {
  focusMinutes: number;
  breakMinutes: number;
  longBreakMinutes: number;
  cyclesBeforeLongBreak: number;
  presetId: '15-5' | '25-5' | '50-10' | 'custom';
}

export interface PomodoroTaskRef {
  boardId: string;
  cardId: string;
  boardTitle: string;
  cardTitle: string;
}

export interface PomodoroState {
  phase: PomodoroPhase;
  status: PomodoroStatus;
  /** Duração total da fase atual. */
  durationMs: number;
  /** Timestamp absoluto de término quando rodando. */
  endsAt: number | null;
  /** Restante congelado quando pausado/ocioso. */
  remainingMs: number;
  completedFocusCycles: number;
  task: PomodoroTaskRef | null;
  /** Identifica a sessão para registrar uma única vez. */
  sessionId: string | null;
  startedAt: string | null;
}

export const POMODORO_PRESETS: Record<
  Exclude<PomodoroSettings['presetId'], 'custom'>,
  PomodoroSettings
> = {
  '15-5': { focusMinutes: 15, breakMinutes: 5, longBreakMinutes: 15, cyclesBeforeLongBreak: 4, presetId: '15-5' },
  '25-5': { focusMinutes: 25, breakMinutes: 5, longBreakMinutes: 15, cyclesBeforeLongBreak: 4, presetId: '25-5' },
  '50-10': { focusMinutes: 50, breakMinutes: 10, longBreakMinutes: 20, cyclesBeforeLongBreak: 3, presetId: '50-10' },
};

export const DEFAULT_POMODORO_SETTINGS = POMODORO_PRESETS['25-5'];

export function clampPomodoroSettings(input: Partial<PomodoroSettings>): PomodoroSettings {
  const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    const number = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
    return Math.max(min, Math.min(max, number));
  };
  return {
    focusMinutes: clamp(input.focusMinutes, 25, 1, 180),
    breakMinutes: clamp(input.breakMinutes, 5, 1, 60),
    longBreakMinutes: clamp(input.longBreakMinutes, 15, 1, 90),
    cyclesBeforeLongBreak: clamp(input.cyclesBeforeLongBreak, 4, 2, 8),
    presetId:
      input.presetId === '15-5' || input.presetId === '25-5' || input.presetId === '50-10'
        ? input.presetId
        : 'custom',
  };
}

export function phaseDurationMs(phase: PomodoroPhase, settings: PomodoroSettings): number {
  const minutes =
    phase === 'focus'
      ? settings.focusMinutes
      : phase === 'break'
        ? settings.breakMinutes
        : settings.longBreakMinutes;
  return minutes * 60_000;
}

export function idlePomodoro(
  settings: PomodoroSettings,
  task: PomodoroTaskRef | null = null,
  completedFocusCycles = 0,
): PomodoroState {
  const durationMs = phaseDurationMs('focus', settings);
  return {
    phase: 'focus',
    status: 'idle',
    durationMs,
    endsAt: null,
    remainingMs: durationMs,
    completedFocusCycles,
    task,
    sessionId: null,
    startedAt: null,
  };
}

export function startPomodoro(
  state: PomodoroState,
  now: number,
  sessionId: string,
): PomodoroState {
  if (state.status === 'running' || state.status === 'awaitingTaskAnswer') return state;
  const remaining = state.status === 'paused' ? state.remainingMs : state.durationMs;
  return {
    ...state,
    status: 'running',
    remainingMs: remaining,
    endsAt: now + remaining,
    sessionId: state.phase === 'focus' ? (state.sessionId ?? sessionId) : state.sessionId,
    startedAt:
      state.phase === 'focus' && state.status === 'idle'
        ? new Date(now).toISOString()
        : state.startedAt,
  };
}

export function pausePomodoro(state: PomodoroState, now: number): PomodoroState {
  if (state.status !== 'running' || state.endsAt === null) return state;
  return {
    ...state,
    status: 'paused',
    endsAt: null,
    remainingMs: Math.max(0, state.endsAt - now),
  };
}

export function remainingPomodoroMs(state: PomodoroState, now: number): number {
  if (state.status === 'running' && state.endsAt !== null) {
    return Math.max(0, state.endsAt - now);
  }
  return Math.max(0, state.remainingMs);
}

export function isPomodoroFinished(state: PomodoroState, now: number): boolean {
  return state.status === 'running' && state.endsAt !== null && now >= state.endsAt;
}

/**
 * Transição ao zerar. Foco aguarda a resposta sobre a tarefa antes da
 * pausa; pausa volta para um foco pronto, sem iniciar sozinha.
 */
export function finishPomodoroPhase(
  state: PomodoroState,
  settings: PomodoroSettings,
): PomodoroState {
  if (state.phase === 'focus') {
    return {
      ...state,
      status: 'awaitingTaskAnswer',
      endsAt: null,
      remainingMs: 0,
      completedFocusCycles: state.completedFocusCycles + 1,
    };
  }
  return idlePomodoro(settings, state.task, state.completedFocusCycles);
}

export function startBreakAfterFocus(
  state: PomodoroState,
  settings: PomodoroSettings,
  now: number,
): PomodoroState {
  const long = state.completedFocusCycles % settings.cyclesBeforeLongBreak === 0;
  const phase: PomodoroPhase = long ? 'longBreak' : 'break';
  const durationMs = phaseDurationMs(phase, settings);
  return {
    ...state,
    phase,
    status: 'running',
    durationMs,
    remainingMs: durationMs,
    endsAt: now + durationMs,
    sessionId: null,
    startedAt: null,
  };
}

export function currentPomodoroSessionNumber(state: PomodoroState): number {
  if (state.phase === 'focus' && state.status !== 'awaitingTaskAnswer') {
    return state.completedFocusCycles + 1;
  }
  return Math.max(1, state.completedFocusCycles);
}

export function formatTimer(ms: number): string {
  const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
