import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_BOARD_AUTOMATIONS, emptyCard, type Board } from '../types.ts';
import { buildMonthGrid, collectCalendarEntries, shiftMonth } from './calendar.ts';
import { addDaysToKey, diffDateKeys, isDateKey } from './dates.ts';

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
          { ...emptyCard('Atrasada'), id: 'c1', dueDate: '2026-12-19' },
          { ...emptyCard('Hoje'), id: 'c2', dueDate: '2026-12-20' },
          { ...emptyCard('Sem prazo'), id: 'c3', dueDate: null },
        ],
      },
      {
        id: 'done',
        title: 'Feito',
        isDone: true,
        cards: [{ ...emptyCard('Concluída'), id: 'c4', dueDate: '2026-12-20' }],
      },
    ],
  };
}

test('datas AAAA-MM-DD são validadas sem deslocamento de fuso', () => {
  assert.equal(isDateKey('2026-02-29'), false);
  assert.equal(isDateKey('2024-02-29'), true);
  assert.equal(addDaysToKey('2026-12-31', 1), '2027-01-01');
  assert.equal(diffDateKeys('2026-12-20', '2026-12-19'), -1);
});

test('calendário coleta todos os quadros e separa concluídas/atrasadas', () => {
  const entries = collectCalendarEntries([board()]);
  assert.equal(entries.length, 3);
  const grid = buildMonthGrid(2026, 12, entries, '2026-12-20');
  assert.equal(grid.length, 42);
  const day20 = grid.find((day) => day.key === '2026-12-20');
  assert.equal(day20?.openCount, 1);
  assert.equal(day20?.doneCount, 1);
  const day19 = grid.find((day) => day.key === '2026-12-19');
  assert.equal(day19?.overdueCount, 1);
});

test('navegação de mês atravessa o ano', () => {
  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth(2026, 1, -1), { year: 2025, month: 12 });
});
