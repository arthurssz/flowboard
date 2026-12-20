import { useCallback, useEffect, useRef, useState } from 'react';
import { boardFromTemplate, demoBoards, type BoardTemplate } from '../data/templates';
import { normalizeBoards, validateBoards } from '../lib/documentValidation';
import {
  DEMO_BACKUP_KEY,
  DEMO_STORAGE_KEY,
  downloadRecoveryExport,
  preserveCorruptRaw,
  IDLE_SYNC_STATE,
  type RecoveryItem,
  type SyncState,
} from '../lib/recovery';
import { buildDataExport, localDataSnapshot, type FlowBoardDataExport } from '../lib/dataExport';
import type { FocusSessionRecord } from '../lib/stats';
import {
  nowIso,
  type ActivityEntry,
  type Board,
  type BoardAutomations,
  type BoardInvite,
  type BoardMember,
  type BoardRole,
  type Card,
  type LabelColor,
  IDLE_COLLABORATION,
  type CollaborationState,
  type LoadState,
  type PendingEmailInvite,
  type RealtimeState,
  type Session,
} from '../types';
import {
  addCardOp,
  addListOp,
  completeCardOp,
  createLabelOp,
  deleteCardOp,
  deleteLabelOp,
  deleteListOp,
  captureDeletedCard,
  captureDeletedList,
  canRestoreDeleted,
  moveCardWithAutomations,
  renameBoardOp,
  restoreDeletedOp,
  UNDO_DELETE_WINDOW_MS,
  type DeletedSnapshot,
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
const STORAGE_KEY = DEMO_STORAGE_KEY;

export { normalizeBoards };

interface LoadedDemo {
  boards: Board[];
  recoveryItems: RecoveryItem[];
  persistenceBlocked: boolean;
}

function loadBoards(): LoadedDemo {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return { boards: demoBoards(), recoveryItems: [], persistenceBlocked: false };
    }
    const parsed: unknown = JSON.parse(raw);
    const validation = validateBoards(parsed);
    if (!validation.ok) {
      preserveCorruptRaw(localStorage, DEMO_BACKUP_KEY, raw);
      return {
        boards: validation.boards.length > 0 ? validation.boards : demoBoards(),
        recoveryItems: validation.invalid.length > 0
          ? validation.invalid.map((item) => ({
              id: `demo-${item.index}`,
              title: `Quadro local inválido ${item.index + 1}`,
              source: 'demo' as const,
              raw: item.raw,
              errors: item.errors,
            }))
          : [{
              id: 'demo-raw', title: 'Dados locais inválidos', source: 'demo' as const,
              raw, errors: validation.errors,
            }],
        // Não sobrescreve o bruto até a pessoa exportar/decidir.
        persistenceBlocked: true,
      };
    }
    return { boards: validation.boards, recoveryItems: [], persistenceBlocked: false };
  } catch (error) {
    if (raw !== null) {
      try { preserveCorruptRaw(localStorage, DEMO_BACKUP_KEY, raw); } catch { /* export ainda mostra o erro */ }
    }
    return {
      boards: demoBoards(),
      recoveryItems: raw === null ? [] : [{
        id: 'demo-raw', title: 'Dados locais corrompidos', source: 'demo',
        raw, errors: [error instanceof Error ? error.message : 'JSON inválido.'],
      }],
      persistenceBlocked: raw !== null,
    };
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
  /** Exclusão de cartão/lista ainda desfazível (janela curta). */
  undoDeletion: { label: string; expiresAt: number } | null;
  undoDelete: () => void;
  dismissUndoDelete: () => void;
  syncState: SyncState;
  retrySync: () => void;
  recoveryItems: RecoveryItem[];
  exportRecovery: () => void;
  dismissRecovery: () => void;
  /** Papel da pessoa no quadro (null no demo: tudo permitido). */
  roleFor: (boardId: string) => BoardRole | null;
  createBoard: (template: BoardTemplate, title: string) => string;
  /** Importa cópias já validadas, sem sobrescrever quadros existentes. */
  importBoards: (boards: Board[]) => number;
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
  eraseDemoData: () => void;
  exportData: (
    session: Session,
    focusHistory: FocusSessionRecord[],
  ) => Promise<FlowBoardDataExport>;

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
  ) => Promise<{ link: string; inviteId: string } | null>;
  revokeInvite: (boardId: string, inviteId: string) => Promise<boolean>;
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
  revokeInvite: async () => false,
  changeMemberRole: () => undefined,
  removeMember: () => undefined,
  conflictFor: () => false,
  resolveConflict: () => undefined,
  migrationOffer: null,
  acceptMigration: () => undefined,
  dismissMigration: () => undefined,
};

export function useBoards(): BoardsStore {
  const [initial] = useState<LoadedDemo>(loadBoards);
  const [boards, setBoards] = useState<Board[]>(initial.boards);
  const [recoveryItems, setRecoveryItems] = useState<RecoveryItem[]>(initial.recoveryItems);
  const [persistenceBlocked, setPersistenceBlocked] = useState(initial.persistenceBlocked);
  const [toast, setToast] = useState<string | null>(
    initial.recoveryItems.length > 0
      ? 'Encontrei dados locais inválidos e preservei o original para recuperação.'
      : null,
  );
  const [storageError, setStorageError] = useState<string | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    snapshot: DeletedSnapshot;
    expiresAt: number;
  } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undoRef = useRef<{ snapshot: DeletedSnapshot; expiresAt: number } | null>(null);
  const boardsRef = useRef<Board[]>(initial.boards);
  boardsRef.current = boards;
  const firstSaveRef = useRef(true);

  const offerUndo = useCallback((snapshot: DeletedSnapshot | null) => {
    if (!snapshot) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    const next = { snapshot, expiresAt: Date.now() + UNDO_DELETE_WINDOW_MS };
    undoRef.current = next;
    setUndoSnapshot(next);
    undoTimerRef.current = setTimeout(() => {
      undoRef.current = null;
      setUndoSnapshot(null);
    }, UNDO_DELETE_WINDOW_MS);
  }, []);

  const dismissUndoDelete = useCallback(() => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoRef.current = null;
    setUndoSnapshot(null);
  }, []);

  const undoDelete = useCallback(() => {
    const current = undoRef.current;
    dismissUndoDelete();
    if (!current || Date.now() > current.expiresAt) return;
    const board = boardsRef.current.find((item) => item.id === current.snapshot.boardId);
    if (!board || !canRestoreDeleted(board, current.snapshot)) {
      setToast('Não consegui desfazer: o destino não existe mais neste quadro.');
      return;
    }
    setBoards((boardsNow) =>
      boardsNow.map((item) =>
        item.id === current.snapshot.boardId
          ? { ...restoreDeletedOp(item, current.snapshot), updatedAt: nowIso() }
          : item,
      ),
    );
    setToast('Exclusão desfeita.');
  }, [dismissUndoDelete]);
  useEffect(() => {
    if (persistenceBlocked) return;
    // Evita regravar sem necessidade na montagem; mudanças reais salvam.
    if (firstSaveRef.current) {
      firstSaveRef.current = false;
      if (boards === initial.boards) return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(boards));
      setStorageError(null);
    } catch {
      const message = 'Não consegui salvar no aparelho (armazenamento cheio ou indisponível). Exporte a recuperação para não perder as edições.';
      setStorageError(message);
      setToast(message);
    }
  }, [boards, initial.boards, persistenceBlocked]);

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

  const importBoards = useCallback((imported: Board[]) => {
    if (imported.length === 0) return 0;
    setBoards((current) => [...imported, ...current]);
    setToast(
      persistenceBlocked
        ? 'Cópias importadas em memória. Exporte/decida a recuperação para liberar o salvamento local.'
        : `${imported.length} ${imported.length === 1 ? 'quadro importado' : 'quadros importados'} como cópia.`,
    );
    return imported.length;
  }, [persistenceBlocked]);

  const renameBoard = useCallback(
    (boardId: string, title: string) =>
      updateBoard(boardId, (board) => renameBoardOp(board, title)),
    [updateBoard],
  );

  const deleteBoard = useCallback((boardId: string) => {
    dismissUndoDelete();
    setBoards((current) => current.filter((board) => board.id !== boardId));
  }, [dismissUndoDelete]);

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
    (boardId: string, listId: string) => {
      const board = boardsRef.current.find((item) => item.id === boardId);
      const snapshot = board ? captureDeletedList(board, listId) : null;
      updateBoard(boardId, (current) => deleteListOp(current, listId));
      offerUndo(snapshot);
    },
    [offerUndo, updateBoard],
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
    (boardId: string, cardId: string) => {
      const board = boardsRef.current.find((item) => item.id === boardId);
      const snapshot = board ? captureDeletedCard(board, cardId) : null;
      updateBoard(boardId, (current) => deleteCardOp(current, cardId));
      offerUndo(snapshot);
    },
    [offerUndo, updateBoard],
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
    setRecoveryItems([]);
    setPersistenceBlocked(false);
    firstSaveRef.current = false;
    setBoards(demoBoards());
  }, []);

  const eraseDemoData = useCallback(() => {
    setRecoveryItems([]);
    setPersistenceBlocked(false);
    setStorageError(null);
    firstSaveRef.current = false;
    setBoards([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(DEMO_BACKUP_KEY);
    } catch {
      setToast('Não consegui apagar todos os dados locais neste aparelho.');
    }
  }, []);

  const exportData = useCallback(
    async (session: Session, focusHistory: FocusSessionRecord[]) =>
      buildDataExport({
        session,
        boards: boards.map((board) => ({
          board,
          role: null,
          version: null,
          members: [],
          invites: [],
          activity: [],
        })),
        focusHistory,
        localData: localDataSnapshot(),
        recoveryItems,
      }),
    [boards, recoveryItems],
  );

  const exportRecovery = useCallback(() => {
    downloadRecoveryExport([
      ...recoveryItems,
      ...(storageError
        ? [{ id: 'demo-current', title: 'Quadros atuais em memória', source: 'demo' as const, raw: boards, errors: [storageError] }]
        : []),
    ]);
  }, [boards, recoveryItems, storageError]);

  const dismissRecovery = useCallback(() => {
    // Decisão explícita: libera salvar os quadros atuais por cima do bruto.
    setRecoveryItems([]);
    setPersistenceBlocked(false);
    firstSaveRef.current = false;
  }, []);

  return {
    boards,
    cloud: false,
    loading: false,
    toast,
    dismissToast: () => setToast(null),
    undoDeletion: undoSnapshot
      ? { label: undoSnapshot.snapshot.label, expiresAt: undoSnapshot.expiresAt }
      : null,
    undoDelete,
    dismissUndoDelete,
    syncState: storageError
      ? { status: 'error', pendingCount: 0, lastError: storageError, lastSyncedAt: null }
      : IDLE_SYNC_STATE,
    retrySync: () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(boards));
        setStorageError(null);
        setToast('Dados locais salvos no aparelho.');
      } catch {
        setToast('Ainda não consegui salvar no aparelho. Exporte a recuperação.');
      }
    },
    recoveryItems,
    exportRecovery,
    dismissRecovery,
    roleFor: () => null,
    createBoard,
    importBoards,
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
    eraseDemoData,
    exportData,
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
