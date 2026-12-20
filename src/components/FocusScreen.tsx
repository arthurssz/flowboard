import { useState } from 'react';
import type { PomodoroController } from '../hooks/usePomodoro';
import {
  currentPomodoroSessionNumber,
  formatTimer,
  POMODORO_PRESETS,
  type PomodoroSettings,
} from '../lib/pomodoro';

interface FocusScreenProps {
  pomodoro: PomodoroController;
  onBack: () => void;
  canCompleteTask?: boolean;
  onTaskCompleted: (boardId: string, cardId: string) => void;
}

const PHASE_LABELS = {
  focus: 'Foco',
  break: 'Pausa curta',
  longBreak: 'Pausa longa',
} as const;

export function FocusScreen({ pomodoro, onBack, canCompleteTask = true, onTaskCompleted }: FocusScreenProps) {
  const { settings, state, remainingMs } = pomodoro;
  const [custom, setCustom] = useState(settings);
  const progress = state.durationMs
    ? Math.max(0, Math.min(100, (1 - remainingMs / state.durationMs) * 100))
    : 0;

  function choosePreset(id: keyof typeof POMODORO_PRESETS) {
    const preset = POMODORO_PRESETS[id];
    pomodoro.setSettings(preset);
    setCustom(preset);
  }

  function saveCustom() {
    pomodoro.setSettings({ ...custom, presetId: 'custom' });
  }

  function answer(completed: boolean) {
    if (completed && state.task) {
      onTaskCompleted(state.task.boardId, state.task.cardId);
    }
    pomodoro.answerTaskCompletion(completed);
  }

  return (
    <main className="screen focus-screen">
      <header className="screen-header">
        <button type="button" className="icon-button back-button" onClick={onBack} aria-label="Voltar">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <div>
          <h1 className="screen-title">Modo foco</h1>
          <p className="screen-subtitle">Pomodoro conectado às suas tarefas</p>
        </div>
      </header>

      <section className="focus-card" aria-label="Timer Pomodoro">
        <p className="focus-phase">{PHASE_LABELS[state.phase]}</p>
        <h2>{state.task?.cardTitle ?? 'Foco livre'}</h2>
        <p className="focus-task-meta">
          {state.task ? `${state.task.boardTitle} · sessão ${currentPomodoroSessionNumber(state)}` : 'Inicie pelo detalhe de um cartão para vincular uma tarefa.'}
        </p>

        <div
          className="focus-timer"
          style={{ background: `conic-gradient(#6d28d9 ${progress}%, #ede9fe ${progress}%)` }}
          role="timer"
          aria-label={`Tempo restante ${formatTimer(remainingMs)}`}
        >
          <div>
            <strong>{formatTimer(remainingMs)}</strong>
            <span>{state.status === 'running' ? 'rodando' : state.status === 'paused' ? 'pausado' : state.status === 'awaitingTaskAnswer' ? 'concluído' : 'pronto'}</span>
          </div>
        </div>

        {state.status === 'awaitingTaskAnswer' ? (
          <div className="focus-answer" role="status">
            <h3>Foco concluído</h3>
            <p>{state.task && canCompleteTask ? 'Você concluiu esta tarefa?' : 'Sessão registrada nas estatísticas deste aparelho.'}</p>
            <div className="focus-actions">
              {state.task && canCompleteTask && (
                <button type="button" className="btn btn-primary" onClick={() => answer(true)}>
                  Sim, concluir tarefa
                </button>
              )}
              <button type="button" className="btn btn-outline" onClick={() => answer(false)}>
                {state.task && canCompleteTask ? 'Ainda não' : 'Começar pausa'}
              </button>
            </div>
          </div>
        ) : (
          <div className="focus-actions">
            {state.status === 'running' ? (
              <button type="button" className="btn btn-primary" onClick={pomodoro.pause}>Pausar</button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={pomodoro.start}>
                {state.status === 'paused' ? 'Continuar' : 'Iniciar foco'}
              </button>
            )}
            <button type="button" className="btn btn-outline" onClick={pomodoro.reset}>Reiniciar</button>
            <button type="button" className="btn btn-ghost" onClick={pomodoro.end}>Encerrar</button>
          </div>
        )}

        <p className="focus-note">
          O timer continua ao trocar de tela dentro do app e usa o relógio do aparelho.
          Sem promessa de alarme com o app fechado nesta etapa.
        </p>
      </section>

      <section className="focus-settings" aria-label="Tempos do Pomodoro">
        <h2>Tempos</h2>
        <div className="filter-row" role="group" aria-label="Presets do Pomodoro">
          {(Object.keys(POMODORO_PRESETS) as (keyof typeof POMODORO_PRESETS)[]).map((id) => (
            <button
              key={id}
              type="button"
              className={settings.presetId === id ? 'filter-chip filter-chip-active' : 'filter-chip'}
              aria-pressed={settings.presetId === id}
              onClick={() => choosePreset(id)}
            >
              {id.replace('-', '/')}
            </button>
          ))}
          <span className={settings.presetId === 'custom' ? 'filter-chip filter-chip-active' : 'filter-chip'}>
            Personalizado
          </span>
        </div>

        <div className="focus-custom-grid">
          {(
            [
              ['focusMinutes', 'Foco (min)'],
              ['breakMinutes', 'Pausa (min)'],
              ['longBreakMinutes', 'Pausa longa (min)'],
              ['cyclesBeforeLongBreak', 'Ciclos até pausa longa'],
            ] as [keyof PomodoroSettings, string][]
          ).map(([key, label]) => (
            <label key={key}>
              <span>{label}</span>
              <input
                className="text-input"
                type="number"
                inputMode="numeric"
                min={key === 'cyclesBeforeLongBreak' ? 2 : 1}
                max={key === 'focusMinutes' ? 180 : 90}
                value={custom[key] as number}
                aria-label={label}
                onChange={(event) =>
                  setCustom((current) => ({ ...current, [key]: Number(event.target.value) }))
                }
              />
            </label>
          ))}
        </div>
        <button type="button" className="btn btn-outline" onClick={saveCustom}>
          Salvar tempos personalizados
        </button>
        <p className="focus-note">Preferências e sessões ficam neste aparelho nesta etapa.</p>
      </section>
    </main>
  );
}
