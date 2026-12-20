import {
  applyChecklistAutomation,
  applyMoveAutomations,
  completeCard,
  prioritizeDueSoon,
  setAutomation,
  type AutomationResult,
} from '../lib/automations.ts';
import { todayKey } from '../lib/dates.ts';
import {
  emptyCard,
  newId,
  nowIso,
  type Board,
  type BoardAutomations,
  type BoardList,
  type Card,
  type Label,
  type LabelColor,
} from '../types.ts';

/**
 * Transformações puras de um quadro.
 *
 * Demo (localStorage) e nuvem (Supabase) usam exatamente as mesmas
 * operações; muda só onde o resultado é salvo. Isso evita que os
 * dois modos divirjam de comportamento.
 */

export function renameBoardOp(board: Board, title: string): Board {
  const clean = title.trim();
  return clean ? { ...board, title: clean } : board;
}

export function addListOp(board: Board, title: string): Board {
  const clean = title.trim();
  if (!clean) return board;
  return {
    ...board,
    lists: [...board.lists, { id: newId(), title: clean, cards: [] }],
  };
}

export function renameListOp(board: Board, listId: string, title: string): Board {
  const clean = title.trim();
  if (!clean) return board;
  return {
    ...board,
    lists: board.lists.map((list) =>
      list.id === listId ? { ...list, title: clean } : list,
    ),
  };
}

export function deleteListOp(board: Board, listId: string): Board {
  return { ...board, lists: board.lists.filter((list) => list.id !== listId) };
}

export function addCardOp(
  board: Board,
  listId: string,
  title: string,
): { board: Board; card: Card | null } {
  const clean = title.trim();
  if (!clean) return { board, card: null };
  const card = emptyCard(clean);
  const withCard = {
    ...board,
    lists: board.lists.map((list) =>
      list.id === listId ? { ...list, cards: [...list.cards, card] } : list,
    ),
  };
  return { card, board: prioritizeDueSoon(withCard, todayKey()) };
}

export function updateCardWithAutomations(
  board: Board,
  cardId: string,
  patch: Partial<Card>,
): AutomationResult {
  const before = findCard(board, cardId);
  const wasComplete = Boolean(
    before?.card.checklist.length &&
      before.card.checklist.every((item) => item.done),
  );
  const updated = {
    ...board,
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.map((card) =>
        card.id === cardId ? { ...card, ...patch } : card,
      ),
    })),
  };
  if (patch.checklist) {
    return applyChecklistAutomation(updated, cardId, wasComplete, todayKey(), nowIso());
  }
  return { board: prioritizeDueSoon(updated, todayKey()), events: [] };
}

export function updateCardOp(board: Board, cardId: string, patch: Partial<Card>): Board {
  return updateCardWithAutomations(board, cardId, patch).board;
}

export function deleteCardOp(board: Board, cardId: string): Board {
  return {
    ...board,
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.filter((card) => card.id !== cardId),
    })),
  };
}

/** Move um cartão para uma posição de uma lista (arrastar e soltar). */
export function moveCardOp(
  board: Board,
  cardId: string,
  toListId: string,
  toIndex: number,
): Board {
  const fromList = board.lists.find((list) =>
    list.cards.some((card) => card.id === cardId),
  );
  const card = fromList?.cards.find((item) => item.id === cardId);
  if (!fromList || !card) return board;

  const lists = board.lists.map((list) => ({
    ...list,
    cards: list.cards.filter((item) => item.id !== cardId),
  }));
  const target = lists.find((list) => list.id === toListId);
  if (!target) return board;

  const index = Math.max(0, Math.min(toIndex, target.cards.length));
  target.cards.splice(index, 0, card);
  return { ...board, lists };
}

export function moveCardWithAutomations(
  board: Board,
  cardId: string,
  toListId: string,
  toIndex: number,
): AutomationResult {
  const before = findCard(board, cardId);
  const moved = moveCardOp(board, cardId, toListId, toIndex);
  if (!before) return { board: moved, events: [] };
  return applyMoveAutomations(
    moved,
    cardId,
    before.listId,
    toListId,
    todayKey(),
    nowIso(),
  );
}

export function completeCardOp(board: Board, cardId: string): AutomationResult {
  return completeCard(board, cardId, todayKey(), nowIso());
}

export function setBoardAutomationOp(
  board: Board,
  key: keyof BoardAutomations,
  enabled: boolean,
): Board {
  return setAutomation(board, key, enabled, todayKey());
}

export function createLabelOp(
  board: Board,
  name: string,
  color: LabelColor,
): { board: Board; label: Label } {
  const label: Label = { id: newId(), name: name.trim(), color };
  return { label, board: { ...board, labels: [...board.labels, label] } };
}

export function deleteLabelOp(board: Board, labelId: string): Board {
  return {
    ...board,
    labels: board.labels.filter((label) => label.id !== labelId),
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.map((card) => ({
        ...card,
        labelIds: card.labelIds.filter((id) => id !== labelId),
      })),
    })),
  };
}

/** Acha um cartão e a lista dele dentro do quadro. */
export function findCard(
  board: Board,
  cardId: string,
): { card: Card; listId: string; listTitle: string } | null {
  for (const list of board.lists) {
    const card = list.cards.find((item) => item.id === cardId);
    if (card) return { card, listId: list.id, listTitle: list.title };
  }
  return null;
}

/** Janela curta para desfazer exclusão de cartão/lista. */
export const UNDO_DELETE_WINDOW_MS = 10_000;

export type DeletedSnapshot =
  | {
      kind: 'card';
      boardId: string;
      listId: string;
      index: number;
      card: Card;
      label: string;
    }
  | {
      kind: 'list';
      boardId: string;
      index: number;
      list: BoardList;
      label: string;
    };

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Captura cópia exata do cartão e da posição antes de excluir. */
export function captureDeletedCard(board: Board, cardId: string): DeletedSnapshot | null {
  for (const list of board.lists) {
    const index = list.cards.findIndex((card) => card.id === cardId);
    if (index >= 0) {
      const card = list.cards[index];
      return {
        kind: 'card',
        boardId: board.id,
        listId: list.id,
        index,
        card: clone(card),
        label: `Cartão “${card.title}” excluído.`,
      };
    }
  }
  return null;
}

/** Captura cópia exata da lista (com cartões) e da posição antes de excluir. */
export function captureDeletedList(board: Board, listId: string): DeletedSnapshot | null {
  const index = board.lists.findIndex((list) => list.id === listId);
  if (index < 0) return null;
  const list = board.lists[index];
  return {
    kind: 'list',
    boardId: board.id,
    index,
    list: clone(list),
    label: `Lista “${list.title}” excluída.`,
  };
}

/** A restauração só é possível se o destino ainda existe e não duplicou. */
export function canRestoreDeleted(board: Board, snapshot: DeletedSnapshot): boolean {
  if (board.id !== snapshot.boardId) return false;
  if (snapshot.kind === 'list') {
    return !board.lists.some((list) => list.id === snapshot.list.id);
  }
  return (
    board.lists.some((list) => list.id === snapshot.listId) &&
    !board.lists.some((list) => list.cards.some((card) => card.id === snapshot.card.id))
  );
}

/** Restaura exatamente o conteúdo capturado, na posição original (limitada). */
export function restoreDeletedOp(board: Board, snapshot: DeletedSnapshot): Board {
  if (!canRestoreDeleted(board, snapshot)) return board;
  if (snapshot.kind === 'list') {
    const lists = [...board.lists];
    lists.splice(Math.min(snapshot.index, lists.length), 0, clone(snapshot.list));
    return { ...board, lists };
  }
  return {
    ...board,
    lists: board.lists.map((list) => {
      if (list.id !== snapshot.listId) return list;
      const cards = [...list.cards];
      cards.splice(Math.min(snapshot.index, cards.length), 0, clone(snapshot.card));
      return { ...list, cards };
    }),
  };
}
