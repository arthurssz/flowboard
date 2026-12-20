import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectCalendarEntries, groupEntriesByDay } from './calendar.ts';
import { BOARD_LIMITS, validateBoard } from './documentValidation.ts';
import type { Board, Card } from '../types.ts';

/**
 * Desempenho sintético no limite do documento: 5.000 cartões
 * (BOARD_LIMITS.cardsTotal) em 10 listas. Limites generosos para não
 * falhar por máquina lenta; o objetivo é pegar regressão quadrática.
 * Tempos medidos vão para o log do teste.
 */
function bigBoard(): Board {
  const lists = Array.from({ length: 10 }, (_, listIndex) => ({
    id: `list-${listIndex}`,
    title: `Lista ${listIndex}`,
    isDone: listIndex === 9,
    cards: Array.from({ length: 500 }, (_, cardIndex): Card => {
      const n = listIndex * 500 + cardIndex;
      return {
        id: `card-${n}`,
        title: `Tarefa número ${n} do projeto`,
        description: `Descrição da tarefa ${n} com texto para busca.`,
        dueDate: `2026-12-${String((n % 28) + 1).padStart(2, '0')}`,
        priority: n % 3 === 0 ? 'high' : null,
        labelIds: n % 5 === 0 ? ['label-1'] : [],
        checklist: [{ id: `item-${n}`, text: 'passo', done: n % 2 === 0 }],
        comments: [],
        createdAt: '2026-12-01T00:00:00.000Z',
        completedAt: null,
      };
    }),
  }));
  return {
    id: 'big-board',
    title: 'Quadro grande',
    labels: [{ id: 'label-1', name: 'Dev', color: 'violet' }],
    lists,
    automations: {
      completeChecklistOnDone: true,
      moveOnChecklistComplete: true,
      prioritizeDueSoon: true,
    },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

function timed<T>(label: string, run: () => T): { result: T; ms: number } {
  const start = performance.now();
  const result = run();
  const ms = performance.now() - start;
  console.log(`[perf] ${label}: ${ms.toFixed(1)}ms`);
  return { result, ms };
}

test('quadro no limite (5.000 cartões) valida, busca e monta calendário rápido', () => {
  const board = bigBoard();
  const totalCards = board.lists.reduce((sum, list) => sum + list.cards.length, 0);
  assert.equal(totalCards, BOARD_LIMITS.cardsTotal);

  const validation = timed('validateBoard 5.000 cartões', () => validateBoard(board));
  assert.equal(validation.result.ok, true, validation.result.errors.join('; '));
  assert.ok(validation.ms < 2_000, `validação lenta: ${validation.ms}ms`);

  // Mesmo predicado de busca das telas (título/descrição em minúsculas).
  const search = timed('busca textual 5.000 cartões', () => {
    const term = 'número 4999';
    return board.lists.flatMap((list) =>
      list.cards.filter(
        (card) =>
          card.title.toLowerCase().includes(term) ||
          card.description.toLowerCase().includes(term),
      ),
    );
  });
  assert.equal(search.result.length, 1);
  assert.ok(search.ms < 1_000, `busca lenta: ${search.ms}ms`);

  const calendar = timed('calendário 5.000 prazos', () =>
    groupEntriesByDay(collectCalendarEntries([board])),
  );
  const entries = [...calendar.result.values()].reduce((sum, day) => sum + day.length, 0);
  assert.equal(entries, 5_000);
  assert.ok(calendar.ms < 2_000, `calendário lento: ${calendar.ms}ms`);

  const serialized = timed('JSON.stringify do documento', () => JSON.stringify(board));
  assert.ok(serialized.result.length < BOARD_LIMITS.documentBytes);
  assert.ok(serialized.ms < 1_000, `serialização lenta: ${serialized.ms}ms`);
});
