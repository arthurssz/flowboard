import type { Board, Priority } from '../types';
import { addDaysToKey, diffDateKeys, isDateKey, localDateKeyFromIso } from './dates.ts';

export interface FocusSessionRecord {
  id: string;
  completedAt: string;
  minutes: number;
  boardId?: string;
  cardId?: string;
  cardTitle?: string;
  taskCompleted?: boolean;
}

export interface DistributionItem {
  id: string;
  label: string;
  count: number;
  percent: number;
}

export interface WeeklyDay {
  key: string;
  label: string;
  completed: number;
  created: number;
  focusMinutes: number;
}

export interface BoardStats {
  boardId: string;
  title: string;
  total: number;
  done: number;
  open: number;
  overdue: number;
  dueToday: number;
  dueTomorrow: number;
  dueNext7: number;
  progress: number;
}

export interface FlowStats {
  /** Métricas de estado atual, calculadas dos quadros carregados. */
  total: number;
  done: number;
  open: number;
  overdue: number;
  dueToday: number;
  dueTomorrow: number;
  dueNext7: number;
  progress: number;
  checklistDone: number;
  checklistTotal: number;
  boards: BoardStats[];
  priorities: DistributionItem[];
  labels: DistributionItem[];
  /**
   * Últimos 7 dias. Conclusões só contam quando completedAt existe;
   * cartões antigos sem esse registro não são inventados no passado.
   */
  weekly: WeeklyDay[];
  completedLast7: number;
  createdLast7: number;
  focusSessionsLast7: number;
  focusMinutesLast7: number;
  /** Dias consecutivos com conclusão registrada, terminando hoje/ontem. */
  completionStreak: number;
  hasCompletionHistory: boolean;
}

const WEEKDAY_LABELS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function percent(part: number, total: number): number {
  return total === 0 ? 0 : Math.round((part / total) * 100);
}

function distribution(
  values: Map<string, { label: string; count: number }>,
  total: number,
): DistributionItem[] {
  return [...values.entries()]
    .map(([id, value]) => ({ id, ...value, percent: percent(value.count, total) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));
}

export function computeStats(
  boards: Board[],
  today: string,
  focusSessions: FocusSessionRecord[] = [],
): FlowStats {
  let total = 0;
  let done = 0;
  let overdue = 0;
  let dueToday = 0;
  let dueTomorrow = 0;
  let dueNext7 = 0;
  let checklistDone = 0;
  let checklistTotal = 0;
  let hasCompletionHistory = false;

  const priorityCounts = new Map<string, { label: string; count: number }>([
    ['high', { label: 'Alta', count: 0 }],
    ['medium', { label: 'Média', count: 0 }],
    ['low', { label: 'Baixa', count: 0 }],
    ['none', { label: 'Sem prioridade', count: 0 }],
  ]);
  const labelCounts = new Map<string, { label: string; count: number }>();
  const completedByDay = new Map<string, number>();
  const createdByDay = new Map<string, number>();

  const boardStats: BoardStats[] = boards.map((board) => {
    let boardTotal = 0;
    let boardDone = 0;
    let boardOverdue = 0;
    let boardToday = 0;
    let boardTomorrow = 0;
    let boardNext7 = 0;

    for (const list of board.lists) {
      for (const card of list.cards) {
        total += 1;
        boardTotal += 1;
        checklistTotal += card.checklist.length;
        checklistDone += card.checklist.filter((item) => item.done).length;

        const createdKey = localDateKeyFromIso(card.createdAt);
        if (createdKey) createdByDay.set(createdKey, (createdByDay.get(createdKey) ?? 0) + 1);

        if (list.isDone) {
          done += 1;
          boardDone += 1;
          const completedKey = localDateKeyFromIso(card.completedAt);
          if (completedKey) {
            hasCompletionHistory = true;
            completedByDay.set(completedKey, (completedByDay.get(completedKey) ?? 0) + 1);
          }
          continue;
        }

        const priorityKey: Priority | 'none' = card.priority ?? 'none';
        const priority = priorityCounts.get(priorityKey);
        if (priority) priority.count += 1;

        for (const labelId of card.labelIds) {
          const label = board.labels.find((item) => item.id === labelId);
          if (!label) continue;
          const key = `${board.id}:${label.id}`;
          const current = labelCounts.get(key) ?? { label: label.name, count: 0 };
          current.count += 1;
          labelCounts.set(key, current);
        }

        if (!isDateKey(card.dueDate)) continue;
        const diff = diffDateKeys(today, card.dueDate);
        if (diff < 0) {
          overdue += 1;
          boardOverdue += 1;
        } else if (diff === 0) {
          dueToday += 1;
          boardToday += 1;
        } else if (diff === 1) {
          dueTomorrow += 1;
          boardTomorrow += 1;
        }
        if (diff >= 0 && diff <= 7) {
          dueNext7 += 1;
          boardNext7 += 1;
        }
      }
    }

    return {
      boardId: board.id,
      title: board.title,
      total: boardTotal,
      done: boardDone,
      open: boardTotal - boardDone,
      overdue: boardOverdue,
      dueToday: boardToday,
      dueTomorrow: boardTomorrow,
      dueNext7: boardNext7,
      progress: percent(boardDone, boardTotal),
    };
  });

  const focusByDay = new Map<string, { sessions: number; minutes: number }>();
  for (const session of focusSessions) {
    const key = localDateKeyFromIso(session.completedAt);
    if (!key) continue;
    const current = focusByDay.get(key) ?? { sessions: 0, minutes: 0 };
    current.sessions += 1;
    current.minutes += Math.max(0, session.minutes);
    focusByDay.set(key, current);
  }

  const weekly = Array.from({ length: 7 }, (_, index) => {
    const key = addDaysToKey(today, index - 6);
    const [year, month, day] = key.split('-').map(Number);
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    return {
      key,
      label: WEEKDAY_LABELS[weekday],
      completed: completedByDay.get(key) ?? 0,
      created: createdByDay.get(key) ?? 0,
      focusMinutes: focusByDay.get(key)?.minutes ?? 0,
    };
  });

  let completionStreak = 0;
  let cursor = completedByDay.has(today) ? today : addDaysToKey(today, -1);
  while (completedByDay.has(cursor)) {
    completionStreak += 1;
    cursor = addDaysToKey(cursor, -1);
  }

  const open = total - done;
  return {
    total,
    done,
    open,
    overdue,
    dueToday,
    dueTomorrow,
    dueNext7,
    progress: percent(done, total),
    checklistDone,
    checklistTotal,
    boards: boardStats.sort((a, b) => b.total - a.total || a.title.localeCompare(b.title, 'pt-BR')),
    priorities: distribution(priorityCounts, open),
    labels: distribution(labelCounts, open),
    weekly,
    completedLast7: weekly.reduce((sum, day) => sum + day.completed, 0),
    createdLast7: weekly.reduce((sum, day) => sum + day.created, 0),
    focusSessionsLast7: weekly.reduce(
      (sum, day) => sum + (focusByDay.get(day.key)?.sessions ?? 0),
      0,
    ),
    focusMinutesLast7: weekly.reduce((sum, day) => sum + day.focusMinutes, 0),
    completionStreak,
    hasCompletionHistory,
  };
}
