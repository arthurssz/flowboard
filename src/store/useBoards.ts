import { useCallback, useEffect, useState } from 'react';
import { boardFromTemplate, demoBoards, type BoardTemplate } from '../data/templates';
import {
  DEFAULT_BOARD_AUTOMATIONS,
  newId,
  nowIso,
  type ActivityEntry,
  type Board,
  type BoardAutomations,
  type BoardInvite,
  type BoardMember,
  type BoardRole,
  type Card,
  type Label,
  type LabelColor,
  IDLE_COLLABORATION,
  type CollaborationState,
  type LoadState,
  type PendingEmailInvite,
  type RealtimeState,
} from '../types';
import {
  addCardOp,
  addListOp,
  completeCardOp,
  createLabelOp,
  deleteCardOp,
  deleteLabelOp,
  deleteListOp,
  moveCardWithAutomations,
  renameBoardOp,
  renameListOp,
  setBoardAutomationOp,
  updateCardWithAutomations,
} from './boardOps';

/**
 * Estado dos quadros no modo demo (Etapas 1 e 2).
 *
 * Os dados vivem no aparelho (localStorage), o que faz o modo demo
 * funcionar 100% offline e sem conta. Quem entra com Google usa o
 * `useCloudBoards` (Etapa 3), que implementa esta mesma interface
 * sincronizando com o Supabase — as telas não precisam saber.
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
            completedAt:
              typeof rawCard.completedAt === 'string' ? rawCard.completedAt : null,
          };
        },
      );
      return { ...list, cards };
    });

    const rawAutomations = (board as Partial<Board>).automations;
    return {
      id: board.id ?? newId(),
      title: board.title ?? 'Quadro',
      labels,
      lists,
      automations: {
        completeChecklistOnDone:
          rawAutomations?.completeChecklistOnDone ??
          DEFAULT_BOARD_AUTOMATIONS.completeChecklistOnDone,
        moveOnChecklistComplete:
          rawAutomations?.moveOnChecklistComplete ??
          DEFAULT_BOARD_AUTOMATIONS.moveOnChecklistComplete,
        prioritizeDueSoon:
          rawAutomations?.prioritizeDueSoon ??
          DEFAULT_BOARD_AUTOMATIONS.prioritizeDueSoon,
      },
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
  /** true quando os quadros vivem na nuvem (conta Google). */
  cloud: boolean;
  /** Carregando quadros da nuvem pela primeira vez. */
  loading: boolean;
  /** Mensagem transitória para a pessoa (sucesso ou erro de sincronização). */
  toast: string | null;
  dismissToast: () => void;
  /** Papel da pessoa no quadro (null no demo: tudo permitido). */
  roleFor: (boardId: string) => BoardRole | null;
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
  /** Liga/desliga uma automação pronta deste quadro. */
  setAutomation: (
    boardId: string,
    key: keyof BoardAutomations,
    enabled: boolean,
  ) => void;
  /** Move o cartão para a lista de conclusão (usado pelo Pomodoro). */
  completeCard: (boardId: string, cardId: string) => void;
  resetDemoData: () => void;

  // ----- Colaboração (Etapa 3; no demo ficam vazios/indisponíveis) -----
  membersFor: (boardId: string) => BoardMember[];
  invitesFor: (boardId: string) => BoardInvite[];
  activityFor: (boardId: string) => ActivityEntry[];
  collaborationStateFor: (boardId: string) => CollaborationState;
  realtimeState: RealtimeState;
  emailInvites: PendingEmailInvite[];
  emailInvitesState: LoadState;
  emailInvitesError: string | null;
  refreshEmailInvites: () => void;
  acceptEmailInvite: (inviteId: string) => Promise<string | null>;
  declineEmailInvite: (inviteId: string) => Promise<boolean>;
  leaveBoard: (boardId: string) => Promise<boolean>;
  /** Carrega membros/convites/atividades do quadro (nuvem). */
  loadCollaboration: (boardId: string) => void;
  /** Convida por e-mail ou gera link; devolve o link do convite. */
  invite: (
    boardId: string,
    role: Exclude<BoardRole, 'owner'>,
    email: string | null,
  ) => Promise<string | null>;
  revokeInvite: (boardId: string, inviteId: string) => void;
  changeMemberRole: (boardId: string, userId: string, role: BoardRole) => void;
  removeMember: (boardId: string, userId: string) => void;
  /** Conflito de salvamento aguardando decisão da pessoa. */
  conflictFor: (boardId: string) => boolean;
  resolveConflict: (boardId: string, keepMine: boolean) => void;
  /** Oferta de enviar quadros locais para a conta (primeiro login). */
  migrationOffer: { count: number } | null;
  acceptMigration: () => void;
  dismissMigration: () => void;
}

/** Colaboração indisponível no demo: valores vazios e ações neutras. */
export const noCollaboration: Pick<
  BoardsStore,
  | 'membersFor'
  | 'invitesFor'
  | 'activityFor'
  | 'collaborationStateFor'
  | 'realtimeState'
  | 'emailInvites'
  | 'emailInvitesState'
  | 'emailInvitesError'
  | 'refreshEmailInvites'
  | 'acceptEmailInvite'
  | 'declineEmailInvite'
  | 'leaveBoard'
  | 'loadCollaboration'
  | 'invite'
  | 'revokeInvite'
  | 'changeMemberRole'
  | 'removeMember'
  | 'conflictFor'
  | 'resolveConflict'
  | 'migrationOffer'
  | 'acceptMigration'
  | 'dismissMigration'
> = {
  membersFor: () => [],
  invitesFor: () => [],
  activityFor: () => [],
  collaborationStateFor: () => IDLE_COLLABORATION,
  realtimeState: 'idle',
  emailInvites: [],
  emailInvitesState: 'idle',
  emailInvitesError: null,
  refreshEmailInvites: () => undefined,
  acceptEmailInvite: async () => null,
  declineEmailInvite: async () => false,
  leaveBoard: async () => false,
  loadCollaboration: () => undefined,
  invite: async () => null,
  revokeInvite: () => undefined,
  changeMemberRole: () => undefined,
  removeMember: () => undefined,
  conflictFor: () => false,
  resolveConflict: () => undefined,
  migrationOffer: null,
  acceptMigration: () => undefined,
  dismissMigration: () => undefined,
};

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
    (boardId: string, title: string) =>
      updateBoard(boardId, (board) => renameBoardOp(board, title)),
    [updateBoard],
  );

  const deleteBoard = useCallback((boardId: string) => {
    setBoards((current) => current.filter((board) => board.id !== boardId));
  }, []);

  const addList = useCallback(
    (boardId: string, title: string) =>
      updateBoard(boardId, (board) => addListOp(board, title)),
    [updateBoard],
  );

  const renameList = useCallback(
    (boardId: string, listId: string, title: string) =>
      updateBoard(boardId, (board) => renameListOp(board, listId, title)),
    [updateBoard],
  );

  const deleteList = useCallback(
    (boardId: string, listId: string) =>
      updateBoard(boardId, (board) => deleteListOp(board, listId)),
    [updateBoard],
  );

  const addCard = useCallback(
    (boardId: string, listId: string, title: string) =>
      updateBoard(boardId, (board) => addCardOp(board, listId, title).board),
    [updateBoard],
  );

  const updateCard = useCallback(
    (boardId: string, cardId: string, patch: Partial<Card>) =>
      updateBoard(boardId, (board) => updateCardWithAutomations(board, cardId, patch).board),
    [updateBoard],
  );

  const deleteCard = useCallback(
    (boardId: string, cardId: string) =>
      updateBoard(boardId, (board) => deleteCardOp(board, cardId)),
    [updateBoard],
  );

  const moveCard = useCallback(
    (boardId: string, cardId: string, toListId: string, toIndex: number) =>
      updateBoard(boardId, (board) => moveCardWithAutomations(board, cardId, toListId, toIndex).board),
    [updateBoard],
  );

  const createLabel = useCallback(
    (boardId: string, name: string, color: LabelColor) => {
      let labelId = '';
      updateBoard(boardId, (board) => {
        const result = createLabelOp(board, name, color);
        labelId = result.label.id;
        return result.board;
      });
      return labelId;
    },
    [updateBoard],
  );

  const deleteLabel = useCallback(
    (boardId: string, labelId: string) =>
      updateBoard(boardId, (board) => deleteLabelOp(board, labelId)),
    [updateBoard],
  );

  const setAutomation = useCallback(
    (boardId: string, key: keyof BoardAutomations, enabled: boolean) => {
      updateBoard(boardId, (board) => setBoardAutomationOp(board, key, enabled));
    },
    [updateBoard],
  );

  const completeCard = useCallback(
    (boardId: string, cardId: string) => {
      updateBoard(boardId, (board) => completeCardOp(board, cardId).board);
    },
    [updateBoard],
  );

  const resetDemoData = useCallback(() => {
    setBoards(demoBoards());
  }, []);

  return {
    boards,
    cloud: false,
    loading: false,
    toast: null,
    dismissToast: () => undefined,
    roleFor: () => null,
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
    setAutomation,
    completeCard,
    resetDemoData,
    ...noCollaboration,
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
