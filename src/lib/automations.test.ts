import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_BOARD_AUTOMATIONS, emptyCard, type Board } from '../types.ts';
import {
  applyChecklistAutomation,
  applyMoveAutomations,
  completeCard,
  prioritizeDueSoon,
} from './automations.ts';

function board(): Board {
  return {
    id: 'b1',
    title: 'Projeto',
    labels: [],
    automations: { ...DEFAULT_BOARD_AUTOMATIONS },
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    lists: [
      {
        id: 'todo',
        title: 'A fazer',
        cards: [
          { ...emptyCard('Depois'), id: 'later', dueDate: '2026-12-25' },
          { ...emptyCard('Hoje'), id: 'today', dueDate: '2026-12-20' },
          {
            ...emptyCard('Checklist'),
            id: 'check',
            checklist: [{ id: 'i1', text: 'Item', done: true }],
          },
        ],
      },
      { id: 'review', title: 'Revisão', cards: [] },
      { id: 'done', title: 'Feito', isDone: true, cards: [] },
    ],
  };
}

test('prazo próximo sobe de forma estável e idempotente', () => {
  const once = prioritizeDueSoon(board(), '2026-12-20');
  assert.equal(once.lists[0].cards[0].id, 'today');
  const twice = prioritizeDueSoon(once, '2026-12-20');
  assert.deepEqual(
    twice.lists[0].cards.map((card) => card.id),
    once.lists[0].cards.map((card) => card.id),
  );
});

test('completar checklist move para Revisão uma única vez', () => {
  const result = applyChecklistAutomation(
    board(),
    'check',
    false,
    '2026-12-20',
    '2026-12-20T12:00:00.000Z',
  );
  assert.equal(result.board.lists[1].cards[0]?.id, 'check');
  assert.equal(result.events.length, 1);
  const again = applyChecklistAutomation(
    result.board,
    'check',
    true,
    '2026-12-20',
    '2026-12-20T12:00:00.000Z',
  );
  assert.equal(again.events.length, 0);
});

test('mover para Feito conclui checklist e registra completedAt', () => {
  const moved = board();
  const card = moved.lists[0].cards.splice(2, 1)[0];
  card.checklist[0].done = false;
  moved.lists[2].cards.push(card);
  const result = applyMoveAutomations(
    moved,
    'check',
    'todo',
    'done',
    '2026-12-20',
    '2026-12-20T12:00:00.000Z',
  );
  assert.equal(result.board.lists[2].cards[0].checklist[0].done, true);
  assert.equal(result.board.lists[2].cards[0].completedAt, '2026-12-20T12:00:00.000Z');
});

test('concluir pelo foco move para a lista de conclusão', () => {
  const result = completeCard(board(), 'today', '2026-12-20', '2026-12-20T12:00:00.000Z');
  assert.equal(result.board.lists[2].cards[0]?.id, 'today');
  assert.equal(result.events.length, 1);
});
