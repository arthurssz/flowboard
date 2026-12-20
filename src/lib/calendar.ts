import type { Board, Card } from '../types';
import { addDaysToKey, isDateKey, parseDateKey } from './dates.ts';

export interface CalendarEntry {
  boardId: string;
  boardTitle: string;
  listId: string;
  listTitle: string;
  done: boolean;
  card: Card;
  dueDate: string;
}

export interface CalendarDay {
  key: string;
  day: number;
  inMonth: boolean;
  entries: CalendarEntry[];
  openCount: number;
  doneCount: number;
  overdueCount: number;
}

/** Todas as tarefas com prazo válido, de todos os quadros visíveis. */
export function collectCalendarEntries(boards: Board[]): CalendarEntry[] {
  const entries: CalendarEntry[] = [];
  for (const board of boards) {
    for (const list of board.lists) {
      for (const card of list.cards) {
        if (!isDateKey(card.dueDate)) continue;
        entries.push({
          boardId: board.id,
          boardTitle: board.title,
          listId: list.id,
          listTitle: list.title,
          done: Boolean(list.isDone),
          card,
          dueDate: card.dueDate,
        });
      }
    }
  }
  return entries.sort((a, b) =>
    a.dueDate === b.dueDate
      ? Number(a.done) - Number(b.done) || a.card.title.localeCompare(b.card.title, 'pt-BR')
      : a.dueDate.localeCompare(b.dueDate),
  );
}

export function groupEntriesByDay(entries: CalendarEntry[]): Map<string, CalendarEntry[]> {
  const grouped = new Map<string, CalendarEntry[]>();
  for (const entry of entries) {
    const list = grouped.get(entry.dueDate) ?? [];
    list.push(entry);
    grouped.set(entry.dueDate, list);
  }
  return grouped;
}

/**
 * Grade de 6 semanas começando no domingo, padrão visual brasileiro.
 * As chaves são dias de calendário; nenhum timestamp é convertido.
 */
export function buildMonthGrid(
  year: number,
  month: number,
  entries: CalendarEntry[],
  today: string,
): CalendarDay[] {
  const firstKey = `${year}-${String(month).padStart(2, '0')}-01`;
  const first = parseDateKey(firstKey);
  const weekday = new Date(Date.UTC(first.year, first.month - 1, 1)).getUTCDay();
  const startKey = addDaysToKey(firstKey, -weekday);
  const grouped = groupEntriesByDay(entries);

  return Array.from({ length: 42 }, (_, index) => {
    const key = addDaysToKey(startKey, index);
    const parsed = parseDateKey(key);
    const dayEntries = grouped.get(key) ?? [];
    return {
      key,
      day: parsed.day,
      inMonth: parsed.year === year && parsed.month === month,
      entries: dayEntries,
      openCount: dayEntries.filter((entry) => !entry.done).length,
      doneCount: dayEntries.filter((entry) => entry.done).length,
      overdueCount: dayEntries.filter((entry) => !entry.done && key < today).length,
    };
  });
}

export function shiftMonth(year: number, month: number, offset: number): { year: number; month: number } {
  const date = new Date(Date.UTC(year, month - 1 + offset, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}
