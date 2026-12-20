import { useCallback, useEffect, useState } from 'react';
import { boardFromTemplate, demoBoards, type BoardTemplate } from '../data/templates';
import {
  emptyCard,
  newId,
  nowIso,
  type Board,
  type Card,
  type Label,
  type LabelColor,
} from '../types';

/**
 * Estado dos quadros (Etapas 1 e 2).
 *
 * Os dados vivem no aparelho (localStorage), o que faz o modo demo
 * funcionar 100% offline e sem conta. Na Etapa 3, este hook passa a
 * sincronizar com o Supabase mantendo a mesma interface para as telas.
 */
const STORAGE_KEY = 'flowboard.boards.v1';

/** Formato antigo (Etapa 1) de um cartão salvo no aparelho. */
interface LegacyCard extends Partial<Card> {
  id: string;
  title: string;
  /** Etiqueta curta em texto, usada antes das etiquetas por quadro. */
  label?: string;
}

/**
 * Normaliza quadros salvos por versões anteriores: preenche os
 * campos novos da Etapa 2 e converte a etiqueta em texto da
 * Etapa 1 numa etiqueta reutilizável do quadro.
 */
export function normalizeBoards(raw: unknown): Board[] {
  if (!Array.isArray(raw)) return [];

  return raw.map((rawBoard) => {
    const board = rawBoard as Partial<Board> & { lists?: unknown };
    const labels: Label[] = Array.isArray(board.labels) ? [...board.labels] : [];

    const labelIdFor = (name: string): string => {
      const existing = labels.find(
        (label) => label.name.toLowerCase() === name.toLowerCase(),
      );
      if (existing) return existing.id;
      const created: Label = { id: newId(), name, color: 'violet' };
      labels.push(created);
      return created.id;
    };

    const lists = (Array.isArray(board.lists) ? board.lists : []).map((rawList) => {
      const list = rawList as Board['lists'][number];
      const cards = (Array.isArray(list.cards) ? list.cards : []).map(
        (rawCard: LegacyCard): Card => {
          const labelIds = Array.isArray(rawCard.labelIds)
            ? [...rawCard.labelIds]
            : [];
          if (rawCard.label && labelIds.length === 0) {
            labelIds.push(labelIdFor(rawCard.label));
          }
          return {
            id: rawCard.id ?? newId(),
            title: rawCard.title ?? 'Sem título',
            description: rawCard.description ?? '',
            dueDate: rawCard.dueDate ?? null,
            priority: rawCard.priority ?? null,
            labelIds,
            checklist: Array.isArray(rawCard.checklist) ? rawCard.checklist : [],
            comments: Array.isArray(rawCard.comments) ? rawCard.comments : [],
            createdAt: rawCard.createdAt ?? nowIso(),
          };
        },
      );
      return { ...list, cards };
    });

    return {
      id: board.id ?? newId(),
      title: board.title ?? 'Quadro',
      labels,
      lists,
      createdAt: board.createdAt ?? nowIso(),
      updatedAt: board.updatedAt ?? nowIso(),
    };
  });
}

function loadBoards(): Board[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      // Primeira visita: começa com os quadros de exemplo do modo demo.
      return demoBoards();
    }
    return normalizeBoards(JSON.parse(raw));
  } catch {
    return demoBoards();
  }
}

export interface BoardsStore {
  boards: Board[];
  createBoard: (template: BoardTemplate, title: string) => string;
  renameBoard: (boardId: string, title: string) => void;
  deleteBoard: (boardId: string) => void;
  addList: (boardId: string, title: string) => void;
  renameList: (boardId: string, listId: string, title: string) => void;
  deleteList: (boardId: string, listId: string) => void;
  addCard: (boardId: string, listId: string, title: string) => void;
  /** Atualiza qualquer campo do cartão (autosave do detalhe). */
  updateCard: (boardId: string, cardId: string, patch: Partial<Card>) => void;
  deleteCard: (boardId: string, cardId: string) => void;
  moveCard: (
    boardId: string,
    cardId: string,
    toListId: string,
    toIndex: number,
  ) => void;
  /** Cria uma etiqueta no quadro e devolve o id dela. */
  createLabel: (boardId: string, name: string, color: LabelColor) => string;
  /** Exclui a etiqueta do quadro e de todos os cartões. */
  deleteLabel: (boardId: string, labelId: string) => void;
  resetDemoData: () => void;
}

export function useBoards(): BoardsStore {
  const [boards, setBoards] = useState<Board[]>(loadBoards);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(boards));
    } catch {
      // Armazenamento cheio ou indisponível: o app continua em memória.
    }
  }, [boards]);

  /** Aplica uma mudança em um quadro e atualiza o `updatedAt`. */
  const updateBoard = useCallback(
    (boardId: string, change: (board: Board) => Board) => {
      setBoards((current) =>
        current.map((board) =>
          board.id === boardId
            ? { ...change(board), updatedAt: nowIso() }
            : board,
        ),
      );
    },
    [],
  );

  const createBoard = useCallback((template: BoardTemplate, title: string) => {
    const board = boardFromTemplate(template, title);
    setBoards((current) => [board, ...current]);
    return board.id;
  }, []);

  const renameBoard = useCallback(
    (boardId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      updateBoard(boardId, (board) => ({ ...board, title: clean }));
    },
    [updateBoard],
  );

  const deleteBoard = useCallback((boardId: string) => {
    setBoards((current) => current.filter((board) => board.id !== boardId));
  }, []);

  const addList = useCallback(
    (boardId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      updateBoard(boardId, (board) => ({
        ...board,
        lists: [...board.lists, { id: newId(), title: clean, cards: [] }],
      }));
    },
    [updateBoard],
  );

  const renameList = useCallback(
    (boardId: string, listId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      updateBoard(boardId, (board) => ({
        ...board,
        lists: board.lists.map((list) =>
          list.id === listId ? { ...list, title: clean } : list,
        ),
      }));
    },
    [updateBoard],
  );

  const deleteList = useCallback(
    (boardId: string, listId: string) => {
      updateBoard(boardId, (board) => ({
        ...board,
        lists: board.lists.filter((list) => list.id !== listId),
      }));
    },
    [updateBoard],
  );

  const addCard = useCallback(
    (boardId: string, listId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      updateBoard(boardId, (board) => ({
        ...board,
        lists: board.lists.map((list) =>
          list.id === listId
            ? { ...list, cards: [...list.cards, emptyCard(clean)] }
            : list,
        ),
      }));
    },
    [updateBoard],
  );

  const updateCard = useCallback(
    (boardId: string, cardId: string, patch: Partial<Card>) => {
      updateBoard(boardId, (board) => ({
        ...board,
        lists: board.lists.map((list) => ({
          ...list,
          cards: list.cards.map((card) =>
            card.id === cardId ? { ...card, ...patch } : card,
          ),
        })),
      }));
    },
    [updateBoard],
  );

  const deleteCard = useCallback(
    (boardId: string, cardId: string) => {
      updateBoard(boardId, (board) => ({
        ...board,
        lists: board.lists.map((list) => ({
          ...list,
          cards: list.cards.filter((card) => card.id !== cardId),
        })),
      }));
    },
    [updateBoard],
  );

  /**
   * Move um cartão para uma posição de uma lista (arrastar e soltar).
   * Funciona tanto dentro da mesma lista quanto entre listas.
   */
  const moveCard = useCallback(
    (boardId: string, cardId: string, toListId: string, toIndex: number) => {
      updateBoard(boardId, (board) => {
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
      });
    },
    [updateBoard],
  );

  const createLabel = useCallback(
    (boardId: string, name: string, color: LabelColor) => {
      const label: Label = { id: newId(), name: name.trim(), color };
      updateBoard(boardId, (board) => ({
        ...board,
        labels: [...board.labels, label],
      }));
      return label.id;
    },
    [updateBoard],
  );

  const deleteLabel = useCallback(
    (boardId: string, labelId: string) => {
      updateBoard(boardId, (board) => ({
        ...board,
        labels: board.labels.filter((label) => label.id !== labelId),
        lists: board.lists.map((list) => ({
          ...list,
          cards: list.cards.map((card) => ({
            ...card,
            labelIds: card.labelIds.filter((id) => id !== labelId),
          })),
        })),
      }));
    },
    [updateBoard],
  );

  const resetDemoData = useCallback(() => {
    setBoards(demoBoards());
  }, []);

  return {
    boards,
    createBoard,
    renameBoard,
    deleteBoard,
    addList,
    renameList,
    deleteList,
    addCard,
    updateCard,
    deleteCard,
    moveCard,
    createLabel,
    deleteLabel,
    resetDemoData,
  };
}

/** Progresso do quadro: cartões na lista de conclusão / total. */
export function boardProgress(board: Board): { done: number; total: number; percent: number } {
  const total = board.lists.reduce((sum, list) => sum + list.cards.length, 0);
  const done = board.lists
    .filter((list) => list.isDone)
    .reduce((sum, list) => sum + list.cards.length, 0);
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return { done, total, percent };
}
