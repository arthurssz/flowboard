import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_BOARD_AUTOMATIONS, emptyCard, type Board } from '../types.ts';
import { computeStats } from './stats.ts';

function board(): Board {
  return {
    id: 'b1',
    title: 'Projeto',
    labels: [{ id: 'l1', name: 'Dev', color: 'violet' }],
    automations: { ...DEFAULT_BOARD_AUTOMATIONS },
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-20T12:00:00.000Z',
    lists: [
      {
        id: 'todo',
        title: 'A fazer',
        cards: [
          {
            ...emptyCard('Atrasada'),
            id: 'c1',
            dueDate: '2026-12-19',
            priority: 'high',
            labelIds: ['l1'],
            createdAt: '2026-12-19T12:00:00.000Z',
          },
          {
            ...emptyCard('Amanhã'),
            id: 'c2',
            dueDate: '2026-12-21',
            priority: 'low',
            createdAt: '2026-12-20T12:00:00.000Z',
          },
        ],
      },
      {
        id: 'done',
        title: 'Feito',
        isDone: true,
        cards: [
          {
            ...emptyCard('Nova conclusão'),
            id: 'c3',
            createdAt: '2026-12-18T12:00:00.000Z',
            completedAt: '2026-12-20T12:00:00.000Z',
          },
          {
            ...emptyCard('Conclusão antiga sem registro'),
            id: 'c4',
            createdAt: '2026-12-10T12:00:00.000Z',
            completedAt: null,
          },
        ],
      },
    ],
  };
}

test('estatísticas distinguem estado atual de histórico registrado', () => {
  const stats = computeStats([board()], '2026-12-20', [
    { id: 'f1', completedAt: '2026-12-20T12:00:00.000Z', minutes: 25 },
  ]);
  assert.equal(stats.total, 4);
  assert.equal(stats.done, 2);
  assert.equal(stats.open, 2);
  assert.equal(stats.overdue, 1);
  assert.equal(stats.dueTomorrow, 1);
  assert.equal(stats.progress, 50);
  assert.equal(stats.completedLast7, 1);
  assert.equal(stats.focusMinutesLast7, 25);
  assert.equal(stats.completionStreak, 1);
  assert.equal(stats.priorities.find((item) => item.id === 'high')?.count, 1);
  assert.equal(stats.labels[0]?.label, 'Dev');
});
