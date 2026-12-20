import type { Board, BoardAutomations, Card } from '../types';
import { diffDateKeys, isDateKey } from './dates.ts';

export interface AutomationResult {
  board: Board;
  /** Mensagens curtas para histórico; no máximo uma por ação do usuário. */
  events: string[];
}

function cloneBoard(board: Board): Board {
  return {
    ...board,
    labels: board.labels.map((label) => ({ ...label })),
    automations: { ...board.automations },
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.map((card) => ({
        ...card,
        labelIds: [...card.labelIds],
        checklist: card.checklist.map((item) => ({ ...item })),
        comments: card.comments.map((comment) => ({ ...comment })),
      })),
    })),
  };
}

function find(board: Board, cardId: string) {
  for (const list of board.lists) {
    const index = list.cards.findIndex((card) => card.id === cardId);
    if (index >= 0) return { list, index, card: list.cards[index] };
  }
  return null;
}

function reviewList(board: Board) {
  return board.lists.find(
    (list) => !list.isDone && list.title.trim().toLowerCase() === 'revisão',
  );
}

function doneList(board: Board) {
  return board.lists.find((list) => list.isDone);
}

function markEnteredList(card: Card, isDone: boolean | undefined, now: string) {
  if (isDone) {
    if (!card.completedAt) card.completedAt = now;
  } else {
    card.completedAt = null;
  }
}

/**
 * Regra (c): cartões abertos atrasados, de hoje ou amanhã sobem.
 * A ordenação é estável: urgência, prazo e posição anterior. Rodar
 * de novo sobre o resultado não muda nada, evitando loops.
 */
export function prioritizeDueSoon(board: Board, today: string): Board {
  if (!board.automations.prioritizeDueSoon) return board;
  let changed = false;
  const lists = board.lists.map((list) => {
    if (list.isDone) return list;
    const decorated = list.cards.map((card, index) => {
      const diff = isDateKey(card.dueDate) ? diffDateKeys(today, card.dueDate) : null;
      const urgent = diff !== null && diff <= 1;
      return { card, index, diff, urgent };
    });
    const sorted = [...decorated].sort((a, b) => {
      if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
      if (a.urgent && b.urgent && a.diff !== b.diff) return (a.diff ?? 0) - (b.diff ?? 0);
      return a.index - b.index;
    });
    if (sorted.some((item, index) => item.card.id !== list.cards[index]?.id)) changed = true;
    return { ...list, cards: sorted.map((item) => item.card) };
  });
  return changed ? { ...board, lists } : board;
}

export function isDueSoon(card: Card, today: string, done = false): boolean {
  return !done && isDateKey(card.dueDate) && diffDateKeys(today, card.dueDate) <= 1;
}

/**
 * Aplica consequências de uma movimentação já realizada pelo usuário.
 * Não chama a regra de checklist completa em cascata: entrar em Feito
 * apenas conclui os itens, sem tentar mover o cartão outra vez.
 */
export function applyMoveAutomations(
  board: Board,
  cardId: string,
  fromListId: string,
  toListId: string,
  today: string,
  now: string,
): AutomationResult {
  if (fromListId === toListId) {
    return { board: prioritizeDueSoon(board, today), events: [] };
  }
  const next = cloneBoard(board);
  const found = find(next, cardId);
  const from = next.lists.find((list) => list.id === fromListId);
  const to = next.lists.find((list) => list.id === toListId);
  if (!found || !from || !to) return { board, events: [] };

  const events: string[] = [];
  markEnteredList(found.card, to.isDone, now);
  if (
    to.isDone &&
    next.automations.completeChecklistOnDone &&
    found.card.checklist.some((item) => !item.done)
  ) {
    found.card.checklist = found.card.checklist.map((item) => ({ ...item, done: true }));
    events.push(`concluiu a checklist de “${found.card.title}” ao mover para ${to.title}`);
  }
  return { board: prioritizeDueSoon(next, today), events };
}

/**
 * Regra (b): somente na transição incompleta -> completa. Se o cartão
 * já está em Revisão/Feito, não move. Se Revisão não existir, usa a
 * lista de conclusão. O destino não dispara outra automação em cadeia.
 */
export function applyChecklistAutomation(
  board: Board,
  cardId: string,
  wasComplete: boolean,
  today: string,
  now: string,
): AutomationResult {
  const current = find(board, cardId);
  if (!current) return { board, events: [] };
  const isComplete =
    current.card.checklist.length > 0 && current.card.checklist.every((item) => item.done);
  if (wasComplete || !isComplete || !board.automations.moveOnChecklistComplete) {
    return { board: prioritizeDueSoon(board, today), events: [] };
  }

  const target = reviewList(board) ?? doneList(board);
  if (!target || target.id === current.list.id || current.list.isDone) {
    return { board: prioritizeDueSoon(board, today), events: [] };
  }

  const next = cloneBoard(board);
  const found = find(next, cardId);
  const destination = next.lists.find((list) => list.id === target.id);
  if (!found || !destination) return { board, events: [] };
  found.list.cards.splice(found.index, 1);
  markEnteredList(found.card, destination.isDone, now);
  destination.cards.push(found.card);
  return {
    board: prioritizeDueSoon(next, today),
    events: [
      `moveu “${found.card.title}” para ${destination.title} ao completar a checklist`,
    ],
  };
}

/** Conclui um cartão pelo Pomodoro, respeitando a regra de checklist. */
export function completeCard(board: Board, cardId: string, today: string, now: string): AutomationResult {
  const target = doneList(board);
  const current = find(board, cardId);
  if (!target || !current) return { board, events: [] };
  if (current.list.id === target.id) {
    const next = cloneBoard(board);
    const found = find(next, cardId);
    if (found) markEnteredList(found.card, true, now);
    return { board: next, events: [] };
  }
  const next = cloneBoard(board);
  const found = find(next, cardId);
  const destination = next.lists.find((list) => list.id === target.id);
  if (!found || !destination) return { board, events: [] };
  found.list.cards.splice(found.index, 1);
  markEnteredList(found.card, true, now);
  if (next.automations.completeChecklistOnDone) {
    found.card.checklist = found.card.checklist.map((item) => ({ ...item, done: true }));
  }
  destination.cards.push(found.card);
  return {
    board: prioritizeDueSoon(next, today),
    events: [`concluiu “${found.card.title}” após o foco`],
  };
}

export function setAutomation(
  board: Board,
  key: keyof BoardAutomations,
  enabled: boolean,
  today: string,
): Board {
  const next = { ...board, automations: { ...board.automations, [key]: enabled } };
  return key === 'prioritizeDueSoon' && enabled ? prioritizeDueSoon(next, today) : next;
}
