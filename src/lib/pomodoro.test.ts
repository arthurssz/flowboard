import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clampPomodoroSettings,
  currentPomodoroSessionNumber,
  finishPomodoroPhase,
  formatTimer,
  idlePomodoro,
  pausePomodoro,
  remainingPomodoroMs,
  startBreakAfterFocus,
  startPomodoro,
  POMODORO_PRESETS,
} from './pomodoro.ts';

test('timer usa timestamp absoluto e pausa congela o restante', () => {
  const settings = POMODORO_PRESETS['25-5'];
  const started = startPomodoro(idlePomodoro(settings), 1_000, 's1');
  assert.equal(remainingPomodoroMs(started, 61_000), 24 * 60_000);
  const paused = pausePomodoro(started, 61_000);
  assert.equal(remainingPomodoroMs(paused, 999_000), 24 * 60_000);
  assert.equal(formatTimer(24 * 60_000), '24:00');
});

test('fim do foco aguarda resposta e pausa longa respeita ciclos', () => {
  const settings = { ...POMODORO_PRESETS['15-5'], cyclesBeforeLongBreak: 2 };
  const started = startPomodoro(idlePomodoro(settings, null, 1), 0, 's2');
  const finished = finishPomodoroPhase(started, settings);
  assert.equal(finished.status, 'awaitingTaskAnswer');
  assert.equal(finished.completedFocusCycles, 2);
  const rest = startBreakAfterFocus(finished, settings, 10_000);
  assert.equal(rest.phase, 'longBreak');
  assert.equal(rest.endsAt, 10_000 + 15 * 60_000);
});

test('configuração personalizada é limitada a valores seguros', () => {
  const settings = clampPomodoroSettings({
    focusMinutes: 999,
    breakMinutes: 0,
    longBreakMinutes: 15,
    cyclesBeforeLongBreak: 99,
    presetId: 'custom',
  });
  assert.equal(settings.focusMinutes, 180);
  assert.equal(settings.breakMinutes, 1);
  assert.equal(settings.cyclesBeforeLongBreak, 8);
});

test('primeira sessão continua sendo sessão 1 ao concluir o foco', () => {
  const settings = POMODORO_PRESETS['25-5'];
  const idle = idlePomodoro(settings, { boardId: 'b1', cardId: 'c1', boardTitle: 'Quadro', cardTitle: 'Tarefa' });
  assert.equal(currentPomodoroSessionNumber(idle), 1);
  const started = startPomodoro(idle, 0, 's1');
  assert.equal(currentPomodoroSessionNumber(started), 1);
  const finished = finishPomodoroPhase(started, settings);
  assert.equal(currentPomodoroSessionNumber(finished), 1);
  const rest = startBreakAfterFocus(finished, settings, 10_000);
  assert.equal(currentPomodoroSessionNumber(rest), 1);
});
