import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { boardFromTemplate, type BoardTemplate } from '../data/templates';
import {
  acceptEmailInvite as acceptEmailInviteDb,
  acceptInvite as acceptInviteRpc,
  parseCloudBoardRow,
  changeMemberRole as changeMemberRoleDb,
  createInvite as createInviteDb,
  declineEmailInvite as declineEmailInviteDb,
  deleteCloudBoard,
  fetchActivity,
  fetchCloudBoard,
  fetchCloudBoards,
  fetchInvites,
  fetchMembers,
  insertCloudBoard,
  leaveBoard as leaveBoardDb,
  listMyEmailInvites,
  logActivity,
  removeMember as removeMemberDb,
  revokeInvite as revokeInviteDb,
  saveCloudBoard,
  type CloudBoardRow,
} from '../lib/cloud';
import {
  collaborationError,
  collaborationLoading,
  collaborationReady,
  friendlyCollaborationError,
  isRetryableInviteError,
  isValidEmail,
  normalizeEmail,
} from '../lib/collaboration';
import { canEditCloud } from '../lib/permissions';
import {
  downloadRecoveryExport,
  preserveCorruptRaw,
  SYNC_BACKUP_KEY,
  type RecoveryItem,
  type SyncState,
} from '../lib/recovery';
import {
  completeSyncUpsert,
  confirmOwnInsertInQueue,
  decideRealtimeBoard,
  dueSyncItems,
  enqueueSync,
  loadSyncQueue,
  markSyncConflict,
  markSyncFailure,
  removeSyncItem,
  saveSyncQueue,
  type SyncQueueItem,
} from '../lib/syncQueue';
import { validateBoard } from '../lib/documentValidation';
import { buildDataExport, localDataSnapshot } from '../lib/dataExport';
import type { FocusSessionRecord } from '../lib/stats';
import { getSupabase } from '../lib/supabase';
import {
  newId,
  nowIso,
  type ActivityEntry,
  type Board,
  type BoardAutomations,
  type BoardInvite,
  type BoardMember,
  type BoardRole,
  type CollaborationSection,
  type CollaborationState,
  type LabelColor,
  type LoadState,
  type PendingEmailInvite,
  type RealtimeState,
  type Session,
  IDLE_COLLABORATION,
} from '../types';
import {
  addCardOp,
  addListOp,
  captureDeletedCard,
  captureDeletedList,
  canRestoreDeleted,
  completeCardOp,
  createLabelOp,
  deleteCardOp,
  deleteLabelOp,
  deleteListOp,
  findCard,
  moveCardWithAutomations,
  renameBoardOp,
  restoreDeletedOp,
  UNDO_DELETE_WINDOW_MS,
  type DeletedSnapshot,
  renameListOp,
  setBoardAutomationOp,
  updateCardWithAutomations,
} from './boardOps';
import type { BoardsStore } from './useBoards';

export interface CloudUser {
  id: string;
  email: string | null;
  name: string | null;
}

const MIGRATION_DISMISSED_KEY = 'flowboard.migrationDismissed.';
const SAVE_DEBOUNCE_MS = 700;

interface PendingConflict {
  remote: Board;
  remoteVersion: number;
}

/**
 * Quadros na nuvem (Etapa 3): mesma interface do modo demo, mas os
 * dados vivem no Supabase e sincronizam em tempo real.
 *
 * Estratégia de sincronização (simples e honesta):
 * - Edição local é otimista e salva com debounce de ~0,7s, sempre
 *   exigindo a versão que a pessoa estava vendo (concorrência
 *   otimista no banco). Se outra pessoa salvou antes, nada é
 *   sobrescrito em silêncio: aparece um aviso e a pessoa escolhe
 *   manter a versão dela ou usar a da nuvem.
 * - Mudanças de outras pessoas chegam pelo Realtime e são aplicadas
 *   na hora — exceto se houver edição local ainda não salva naquele
 *   quadro; nesse caso a versão remota espera e vira o aviso de
 *   conflito acima, em vez de apagar o que está sendo digitado.
 * - Toda criação/edição/exclusão entra numa fila persistente no aparelho
 *   antes da rede, com retry/backoff e indicador visível. Reload não
 *   descarta edição suja nem ressuscita quadro excluído pendente.
 * - Documento inválido vindo da nuvem é isolado para recuperação/exportação,
 *   sem derrubar os demais quadros nem ser sobrescrito em silêncio.
 */
export function useCloudBoards(
  user: CloudUser | null,
  localBoards: Board[],
): BoardsStore & {
  acceptInviteToken: (
    token: string,
  ) => Promise<{ boardId: string | null; retryable: boolean; message: string }>;
  reload: () => Promise<void>;
} {
  const [boards, setBoards] = useState<Board[]>([]);
  const [roles, setRoles] = useState<Record<string, BoardRole>>({});
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [members, setMembers] = useState<Record<string, BoardMember[]>>({});
  const [invites, setInvites] = useState<Record<string, BoardInvite[]>>({});
  const [activity, setActivity] = useState<Record<string, ActivityEntry[]>>({});
  const [collaborationStates, setCollaborationStates] = useState<
    Record<string, CollaborationState>
  >({});
  const [realtimeState, setRealtimeState] = useState<RealtimeState>('idle');
  const [emailInvites, setEmailInvites] = useState<PendingEmailInvite[]>([]);
  const [emailInvitesState, setEmailInvitesState] = useState<LoadState>('idle');
  const [emailInvitesError, setEmailInvitesError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<Record<string, PendingConflict>>({});
  const [migrationOffer, setMigrationOffer] = useState<{ count: number } | null>(
    null,
  );
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [recoveryItems, setRecoveryItems] = useState<RecoveryItem[]>([]);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    snapshot: DeletedSnapshot;
    expiresAt: number;
  } | null>(null);
  const undoRef = useRef<{ snapshot: DeletedSnapshot; expiresAt: number } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const supabaseRef = useRef<SupabaseClient | null>(null);
  const versionsRef = useRef<Record<string, number>>({});
  const boardsRef = useRef<Board[]>([]);
  const rolesRef = useRef<Record<string, BoardRole>>({});
  const dirtyRef = useRef<Set<string>>(new Set());
  const savingRef = useRef<Set<string>>(new Set());
  const userRef = useRef<CloudUser | null>(user);
  const localBoardsRef = useRef<Board[]>(localBoards);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const membersRef = useRef<Record<string, BoardMember[]>>({});
  const invitesRef = useRef<Record<string, BoardInvite[]>>({});
  const conflictsRef = useRef<Record<string, PendingConflict>>({});
  const queueRef = useRef<SyncQueueItem[]>([]);
  const processingQueueRef = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  boardsRef.current = boards;
  membersRef.current = members;
  invitesRef.current = invites;
  conflictsRef.current = conflicts;
  rolesRef.current = roles;
  userRef.current = user;
  localBoardsRef.current = localBoards;
  queueRef.current = syncQueue;

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 6000);
  }, []);

  const dismissUndoDelete = useCallback(() => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoRef.current = null;
    setUndoSnapshot(null);
  }, []);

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

  const applyRemoteBoard = useCallback((board: Board, version: number) => {
    versionsRef.current[board.id] = version;
    setBoards((current) => {
      const exists = current.some((item) => item.id === board.id);
      return exists
        ? current.map((item) => (item.id === board.id ? board : item))
        : [board, ...current];
    });
  }, []);

  const persistQueue = useCallback((next: SyncQueueItem[]) => {
    queueRef.current = next;
    setSyncQueue(next);
    let saved = false;
    try {
      saved = saveSyncQueue(localStorage, next);
    } catch {
      saved = false;
    }
    if (!saved) {
      const message =
        'Não consegui persistir a fila de sincronização no aparelho. Exporte a recuperação para não perder edições.';
      setSyncError(message);
      showToast(message);
    }
    return saved;
  }, [showToast]);

  const scheduleFlush = useCallback((delay = SAVE_DEBOUNCE_MS) => {
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = setTimeout(() => {
      void flushQueueRef.current(false);
    }, delay);
  }, []);

  const recordActivity = useCallback(
    (boardId: string, type: string, message: string) => {
      const current = userRef.current;
      if (!current) return;
      persistQueue(
        enqueueSync(queueRef.current, {
          userId: current.id,
          boardId,
          kind: 'activity',
          activity: { type, message },
          expectedVersion: versionsRef.current[boardId] ?? null,
        }),
      );
      scheduleFlush();
    },
    [persistQueue, scheduleFlush],
  );

  const enqueueBoard = useCallback(
    (board: Board, expectedVersion: number | null) => {
      const current = userRef.current;
      if (!current) return;
      const validation = validateBoard(board);
      if (!validation.ok || !validation.board) {
        const message = `Edição não sincronizada: documento inválido. ${validation.errors.join(' ')}`;
        setSyncError(message);
        showToast(message);
        setRecoveryItems((items) => [
          ...items.filter((item) => item.id !== board.id),
          {
            id: board.id, title: board.title, source: 'sync-queue',
            raw: board, errors: validation.errors,
          },
        ]);
        return;
      }
      dirtyRef.current.add(board.id);
      persistQueue(
        enqueueSync(queueRef.current, {
          userId: current.id,
          boardId: board.id,
          kind: 'upsert',
          board: validation.board,
          expectedVersion,
        }),
      );
      scheduleFlush();
    },
    [persistQueue, scheduleFlush, showToast],
  );

  const enqueueDelete = useCallback(
    (boardId: string) => {
      const current = userRef.current;
      if (!current) return;
      dirtyRef.current.add(boardId);
      persistQueue(
        enqueueSync(queueRef.current, {
          userId: current.id,
          boardId,
          kind: 'delete',
          expectedVersion: versionsRef.current[boardId] ?? null,
        }),
      );
      scheduleFlush(0);
    },
    [persistQueue, scheduleFlush],
  );

  const flushQueue = useCallback(
    async (force = false) => {
      const supabase = supabaseRef.current;
      const current = userRef.current;
      if (!supabase || !current || processingQueueRef.current) return;
      const due = dueSyncItems(queueRef.current, current.id, Date.now(), force);
      if (due.length === 0) {
        const next = queueRef.current
          .filter((item) => item.userId === current.id && !item.blockedByConflict)
          .sort((a, b) => a.nextAttemptAt - b.nextAttemptAt)[0];
        if (next) scheduleFlush(Math.max(0, next.nextAttemptAt - Date.now()));
        return;
      }

      processingQueueRef.current = true;
      setSyncing(true);
      try {
        for (const item of due) {
          // Item pode ter sido coalescido/removido enquanto processávamos.
          const currentItem = queueRef.current.find(
            (candidate) => candidate.id === item.id && candidate.userId === item.userId,
          );
          if (!currentItem || currentItem.blockedByConflict) continue;
          savingRef.current.add(item.boardId);
          try {
            if (currentItem.kind === 'activity') {
              const boardPending = queueRef.current.some(
                (candidate) =>
                  candidate.userId === current.id &&
                  candidate.boardId === item.boardId &&
                  candidate.kind !== 'activity',
              );
              if (boardPending) continue;
              if (!currentItem.activity) throw new Error('Atividade pendente sem conteúdo.');
              await logActivity(
                supabase,
                item.boardId,
                currentItem.activity.type,
                currentItem.activity.message,
              );
              persistQueue(
                queueRef.current.filter((candidate) => candidate.id !== currentItem.id),
              );
            } else if (currentItem.kind === 'delete') {
              await deleteCloudBoard(supabase, item.boardId);
              persistQueue(removeSyncItem(queueRef.current, current.id, item.boardId));
              dirtyRef.current.delete(item.boardId);
              delete versionsRef.current[item.boardId];
            } else {
              const board = currentItem.board;
              if (!board) throw new Error('Quadro pendente sem documento.');
              let newVersion: number | null;
              if (currentItem.expectedVersion === null) {
                try {
                  newVersion = await insertCloudBoard(supabase, board, current.id);
                } catch (insertError) {
                  // Insert pode ter chegado e só a leitura da versão falhado.
                  const existing = await fetchCloudBoard(supabase, item.boardId).catch(() => null);
                  if (!existing) throw insertError;
                  newVersion = await saveCloudBoard(supabase, board, existing.version);
                  if (newVersion === null) newVersion = existing.version;
                }
              } else {
                newVersion = await saveCloudBoard(
                  supabase,
                  board,
                  currentItem.expectedVersion,
                );
              }

              if (newVersion === null) {
                const remote = await fetchCloudBoard(supabase, item.boardId);
                if (remote) {
                  setConflicts((conflictsNow) => ({
                    ...conflictsNow,
                    [item.boardId]: { remote: remote.board, remoteVersion: remote.version },
                  }));
                }
                persistQueue(markSyncConflict(queueRef.current, current.id, item.boardId));
                setSyncError('Conflito de versão aguardando sua escolha.');
                showToast('Este quadro foi alterado por outra pessoa. Escolha qual versão manter.');
                continue;
              }

              versionsRef.current[item.boardId] = newVersion;
              const latestItem = queueRef.current.find(
                (candidate) =>
                  candidate.userId === current.id &&
                  candidate.boardId === item.boardId &&
                  candidate.kind === 'upsert',
              );
              if (latestItem?.kind === 'upsert' && latestItem.board !== board) {
                // Edição nova chegou durante o salvamento: mantém na fila
                // com a versão recém-confirmada como base.
                persistQueue(
                  queueRef.current.map((candidate) =>
                    candidate === latestItem
                      ? { ...candidate, expectedVersion: newVersion, attempts: 0, nextAttemptAt: Date.now(), lastError: undefined }
                      : candidate,
                  ),
                );
                scheduleFlush(0);
              } else if (latestItem) {
                const remaining = completeSyncUpsert(
                  queueRef.current,
                  current.id,
                  item.boardId,
                  latestItem.id,
                );
                persistQueue(remaining);
                dirtyRef.current.delete(item.boardId);
                if (
                  remaining.some(
                    (candidate) =>
                      candidate.userId === current.id &&
                      candidate.boardId === item.boardId &&
                      candidate.kind === 'activity',
                  )
                ) {
                  scheduleFlush(0);
                }
              }
            }
            setSyncError(null);
            setLastSyncedAt(nowIso());
          } catch (error) {
            const message =
              error instanceof Error ? error.message : 'Erro ao sincronizar.';
            persistQueue(
              currentItem.kind === 'activity'
                ? queueRef.current.map((candidate) =>
                    candidate.id === currentItem.id
                      ? {
                          ...candidate,
                          attempts: candidate.attempts + 1,
                          nextAttemptAt: Date.now() + 1000 * 2 ** Math.min(candidate.attempts, 8),
                          lastError: message,
                        }
                      : candidate,
                  )
                : markSyncFailure(queueRef.current, current.id, item.boardId, error, Date.now(), currentItem.id),
            );
            setSyncError(message);
            showToast(
              'Não consegui sincronizar agora. A alteração ficou guardada neste aparelho e será tentada de novo.',
            );
            const failed = queueRef.current.find(
              (candidate) => candidate.id === currentItem.id,
            );
            if (failed) scheduleFlush(Math.max(0, failed.nextAttemptAt - Date.now()));
          } finally {
            savingRef.current.delete(item.boardId);
          }
        }
      } finally {
        processingQueueRef.current = false;
        setSyncing(false);
      }
    },
    [persistQueue, scheduleFlush, showToast],
  );

  const flushQueueRef = useRef(flushQueue);
  flushQueueRef.current = flushQueue;

  const mergeSnapshotWithQueue = useCallback(
    (snapshot: Awaited<ReturnType<typeof fetchCloudBoards>>, userId: string) => {
      const pending = queueRef.current.filter((item) => item.userId === userId);
      const pendingDeletes = new Set(
        pending.filter((item) => item.kind === 'delete').map((item) => item.boardId),
      );
      const pendingUpserts = new Map(
        pending
          .filter((item) => item.kind === 'upsert' && item.board)
          .map((item) => [item.boardId, item]),
      );
      const merged: Board[] = [];
      const nextVersions: Record<string, number> = {};
      const nextRoles: Record<string, BoardRole> = { ...snapshot.roles };

      for (const remote of snapshot.boards) {
        if (pendingDeletes.has(remote.id)) continue;
        const pendingItem = pendingUpserts.get(remote.id);
        if (pendingItem?.board) {
          merged.push(pendingItem.board);
          dirtyRef.current.add(remote.id);
          if (pendingItem.expectedVersion !== null) {
            nextVersions[remote.id] = pendingItem.expectedVersion;
          }
        } else {
          merged.push(remote);
          nextVersions[remote.id] = snapshot.versions[remote.id];
          dirtyRef.current.delete(remote.id);
        }
      }
      for (const item of pending) {
        if (item.kind !== 'upsert' || !item.board) continue;
        if (merged.some((board) => board.id === item.boardId)) continue;
        if (snapshot.invalidBoards.some((invalid) => invalid.id === item.boardId)) continue;
        merged.unshift(item.board);
        nextRoles[item.boardId] = nextRoles[item.boardId] ?? 'owner';
        dirtyRef.current.add(item.boardId);
        if (item.expectedVersion !== null) nextVersions[item.boardId] = item.expectedVersion;
      }
      versionsRef.current = nextVersions;
      setBoards(merged);
      setRoles(nextRoles);
      setRecoveryItems(snapshot.invalidBoards);
      if (snapshot.invalidBoards.length > 0) {
        showToast('Um quadro da nuvem está inválido e foi isolado para recuperação.');
      }
    },
    [showToast],
  );

  const reload = useCallback(async () => {
    const supabase = supabaseRef.current;
    const current = userRef.current;
    if (!supabase || !current) return;
    const snapshot = await fetchCloudBoards(supabase, current.id);
    mergeSnapshotWithQueue(snapshot, current.id);
    return snapshot;
  }, [mergeSnapshotWithQueue]);

  const setSectionState = useCallback(
    (
      boardId: string,
      _section: CollaborationSection,
      update: (state: CollaborationState) => CollaborationState,
    ) => {
      setCollaborationStates((current) => ({
        ...current,
        [boardId]: update(current[boardId] ?? IDLE_COLLABORATION),
      }));
    },
    [],
  );

  const loadCollaboration = useCallback(
    (boardId: string) => {
      const supabase = supabaseRef.current;
      const sections: CollaborationSection[] =
        rolesRef.current[boardId] === 'owner'
          ? ['members', 'invites', 'activity']
          : ['members', 'activity'];
      if (!supabase) {
        for (const section of sections) {
          setSectionState(boardId, section, (state) =>
            collaborationError(
              state,
              section,
              'Conexão com a nuvem indisponível. Toque em tentar novamente.',
            ),
          );
        }
        return;
      }

      const loadSection = async (section: CollaborationSection) => {
        setSectionState(boardId, section, (state) =>
          collaborationLoading(state, section),
        );
        try {
          if (section === 'members') {
            const rows = await fetchMembers(supabase, boardId);
            setMembers((current) => ({ ...current, [boardId]: rows }));
          } else if (section === 'invites') {
            const rows = await fetchInvites(supabase, boardId);
            setInvites((current) => ({ ...current, [boardId]: rows }));
          } else {
            const rows = await fetchActivity(supabase, boardId);
            setActivity((current) => ({ ...current, [boardId]: rows }));
          }
          setSectionState(boardId, section, (state) =>
            collaborationReady(state, section),
          );
        } catch (error) {
          setSectionState(boardId, section, (state) =>
            collaborationError(
              state,
              section,
              friendlyCollaborationError(
                error,
                section === 'members'
                  ? 'Não consegui carregar quem participa.'
                  : section === 'invites'
                    ? 'Não consegui carregar os convites pendentes.'
                    : 'Não consegui carregar as atividades.',
              ),
            ),
          );
        }
      };

      // Cada seção resolve sozinha: uma falha não esconde as outras.
      for (const section of sections) void loadSection(section);
      if (rolesRef.current[boardId] !== 'owner') {
        setSectionState(boardId, 'invites', (state) =>
          collaborationReady(state, 'invites'),
        );
      }
    },
    [setSectionState],
  );

  const refreshEmailInvites = useCallback(() => {
    const supabase = supabaseRef.current;
    if (!supabase || !userRef.current) {
      setEmailInvitesState('error');
      setEmailInvitesError('Conexão com a nuvem indisponível.');
      return;
    }
    setEmailInvitesState('loading');
    setEmailInvitesError(null);
    void listMyEmailInvites(supabase)
      .then((rows) => {
        setEmailInvites(rows);
        setEmailInvitesState('ready');
      })
      .catch((error) => {
        setEmailInvitesState('error');
        setEmailInvitesError(
          friendlyCollaborationError(
            error,
            'Não consegui verificar convites para o seu e-mail.',
          ),
        );
      });
  }, []);

  // Entrada na conta: carrega quadros, reivindica convites por e-mail,
  // oferece migração dos quadros locais e assina o tempo real.
  useEffect(() => {
    if (!user) {
      setBoards([]);
      setRoles({});
      setMembers({});
      setInvites({});
      setActivity({});
      setCollaborationStates({});
      setRealtimeState('idle');
      setEmailInvites([]);
      setEmailInvitesState('idle');
      setEmailInvitesError(null);
      setConflicts({});
      setMigrationOffer(null);
      versionsRef.current = {};
      dirtyRef.current.clear();
      return;
    }

    let cancelled = false;
    let channel: ReturnType<SupabaseClient['channel']> | null = null;
    setLoading(true);

    void (async () => {
      const supabase = await getSupabase();
      if (!supabase || cancelled) {
        setLoading(false);
        return;
      }
      supabaseRef.current = supabase;

      try {
        const loadedQueue = loadSyncQueue(localStorage);
        if (loadedQueue.errors.length > 0 && loadedQueue.raw) {
          preserveCorruptRaw(localStorage, SYNC_BACKUP_KEY, loadedQueue.raw);
          setRecoveryItems([{
            id: 'sync-queue-raw', title: 'Fila de sincronização inválida',
            source: 'sync-queue', raw: loadedQueue.raw, errors: loadedQueue.errors,
          }]);
          showToast('A fila de sincronização estava inválida e foi preservada para recuperação.');
        }
        queueRef.current = loadedQueue.queue;
        setSyncQueue(loadedQueue.queue);
        const snapshot = await fetchCloudBoards(supabase, user.id);
        if (cancelled) return;
        mergeSnapshotWithQueue(snapshot, user.id);
        refreshEmailInvites();
        void flushQueue(true);

        const dismissed =
          localStorage.getItem(MIGRATION_DISMISSED_KEY + user.id) === '1';
        if (
          snapshot.boards.length === 0 &&
          localBoardsRef.current.length > 0 &&
          !dismissed
        ) {
          setMigrationOffer({ count: localBoardsRef.current.length });
        }
      } catch {
        if (!cancelled) {
          const pendingBoards = queueRef.current
            .filter((item) => item.userId === user.id && item.kind === 'upsert' && item.board)
            .map((item) => item.board as Board);
          if (pendingBoards.length > 0) {
            setBoards(pendingBoards);
            setRoles(Object.fromEntries(pendingBoards.map((board) => [board.id, 'owner' as BoardRole])));
          }
          showToast(
            pendingBoards.length > 0
              ? 'Sem conexão com a nuvem. Mostrando alterações pendentes guardadas neste aparelho.'
              : 'Não consegui carregar seus quadros da nuvem. Verifique a conexão e tente de novo.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }

      if (cancelled) return;

      setRealtimeState('connecting');
      channel = supabase
        .channel(`flowboard-${user.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'boards' },
          (payload) => {
            if (payload.eventType === 'DELETE') {
              const oldId = (payload.old as { id?: string })?.id;
              if (oldId) {
                const pending = queueRef.current.find(
                  (item) => item.userId === user.id && item.boardId === oldId,
                );
                if (pending?.kind === 'upsert') {
                  persistQueue(markSyncConflict(queueRef.current, user.id, oldId));
                  setSyncError('O quadro foi excluído na nuvem, mas há edição pendente neste aparelho.');
                  showToast('O quadro foi excluído na nuvem. Sua edição pendente foi preservada para recuperação.');
                  return;
                }
                if (pending?.kind === 'delete') {
                  persistQueue(removeSyncItem(queueRef.current, user.id, oldId));
                }
                setBoards((current) => current.filter((item) => item.id !== oldId));
                delete versionsRef.current[oldId];
                dirtyRef.current.delete(oldId);
              }
              return;
            }
            const row = payload.new as CloudBoardRow;
            const pending = queueRef.current.find(
              (item) =>
                item.userId === user.id &&
                item.boardId === row.id &&
                item.kind !== 'activity',
            );
            const knownVersion = versionsRef.current[row.id];
            const decision = decideRealtimeBoard({
              eventType: payload.eventType,
              userId: user.id,
              remoteOwnerId: row.owner_id,
              remoteVersion: row.version,
              knownVersion,
              dirty: dirtyRef.current.has(row.id),
              hasConflict: Boolean(conflictsRef.current[row.id]),
              pending,
            });
            if (decision === 'ignore-stale' || decision === 'ignore-pending-delete') return;
            const parsed = parseCloudBoardRow(row);
            if (!parsed.board) {
              if (parsed.recoveryItem) {
                setRecoveryItems((items) => [
                  ...items.filter((item) => item.id !== row.id),
                  parsed.recoveryItem as RecoveryItem,
                ]);
              }
              showToast('Recebi um quadro inválido da nuvem e o isolei para recuperação.');
              return;
            }
            const remote = parsed.board;
            if (decision === 'confirm-own-insert') {
              // Echo do próprio INSERT: confirma a base sem apagar a
              // edição local mais recente nem abrir falso conflito. A
              // fila é rebasada para salvar sobre a versão confirmada.
              versionsRef.current[row.id] = row.version;
              if (!rolesRef.current[row.id]) {
                rolesRef.current = { ...rolesRef.current, [row.id]: 'owner' };
                setRoles(rolesRef.current);
              }
              persistQueue(
                confirmOwnInsertInQueue(queueRef.current, user.id, row.id, row.version),
              );
              // Se o insert ainda está em andamento, a conclusão do
              // flush já rebasa/remove a fila; não cancelar timers de
              // retry de outros itens só por causa do echo.
              if (!savingRef.current.has(row.id)) void flushQueue(false);
              return;
            }
            if (decision === 'conflict') {
              // Edição local em andamento: guarda para o aviso de
              // conflito em vez de apagar o que está sendo digitado.
              setConflicts((current) => ({
                ...current,
                [row.id]: { remote, remoteVersion: row.version },
              }));
              return;
            }
            applyRemoteBoard(remote, row.version);
            if (knownVersion === undefined) {
              // Quadro novo compartilhado comigo: busca meu papel.
              void reload().catch(() => showToast('Não consegui atualizar os quadros em tempo real.'));
            }
          },
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'board_members' },
          () => {
            void reload().catch(() => showToast('Não consegui atualizar os quadros em tempo real.'));
            for (const boardId of Object.keys(membersRef.current)) {
              loadCollaboration(boardId);
            }
          },
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'activity_log' },
          (payload) => {
            const row = payload.new as {
              id: string | number;
              board_id: string;
              actor_id: string | null;
              actor_name: string;
              type: string;
              message: string;
              created_at: string;
            };
            setActivity((current) => {
              const list = current[row.board_id];
              if (!list || list.some((entry) => entry.id === String(row.id))) return current;
              return {
                ...current,
                [row.board_id]: [
                  {
                    id: String(row.id),
                    boardId: row.board_id,
                    actorId: row.actor_id,
                    actorName: row.actor_name,
                    type: row.type,
                    message: row.message,
                    createdAt: row.created_at,
                  },
                  ...list,
                ],
              };
            });
          },
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'board_invites' },
          (payload) => {
            const boardId =
              (payload.new as { board_id?: string })?.board_id ??
              (payload.old as { board_id?: string })?.board_id;
            if (boardId) loadCollaboration(boardId);
          },
        )
        .subscribe((status) => {
          if (cancelled) return;
          if (status === 'SUBSCRIBED') setRealtimeState('subscribed');
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setRealtimeState('error');
          } else if (status === 'CLOSED') setRealtimeState('closed');
          else setRealtimeState('connecting');
        });
    })();

    return () => {
      cancelled = true;
      if (channel && supabaseRef.current) {
        void supabaseRef.current.removeChannel(channel);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    const flush = () => { void flushQueue(true); };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('online', flush);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', flush);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flushQueue, user?.id]);

  /** Aplica mudança local, enfileira salvamento e registra atividade. */
  const mutate = useCallback(
    (
      boardId: string,
      change: (board: Board) => Board,
      activityEvent?:
        | { type: string; message: string }
        | { type: string; message: string }[],
    ) => {
      if (!canEditCloud(rolesRef.current[boardId])) return false;
      const currentBoard = boardsRef.current.find((board) => board.id === boardId);
      if (!currentBoard) return false;
      const nextBoard = { ...change(currentBoard), updatedAt: nowIso() };
      boardsRef.current = boardsRef.current.map((board) =>
        board.id === boardId ? nextBoard : board,
      );
      setBoards(boardsRef.current);
      const queued = queueRef.current.find(
        (item) =>
          item.userId === userRef.current?.id &&
          item.boardId === boardId &&
          item.kind === 'upsert',
      );
      enqueueBoard(
        nextBoard,
        queued?.kind === 'upsert'
          ? queued.expectedVersion
          : (versionsRef.current[boardId] ?? null),
      );
      if (activityEvent) {
        const events = Array.isArray(activityEvent) ? activityEvent : [activityEvent];
        for (const event of events) {
          recordActivity(boardId, event.type, event.message);
        }
      }
      return true;
    },
    [enqueueBoard, recordActivity],
  );

  const undoDelete = useCallback(() => {
    const current = undoRef.current;
    dismissUndoDelete();
    if (!current || Date.now() > current.expiresAt) return;
    const board = boardsRef.current.find((item) => item.id === current.snapshot.boardId);
    if (!board || !canRestoreDeleted(board, current.snapshot)) {
      showToast('Não consegui desfazer: o destino não existe mais neste quadro.');
      return;
    }
    // Restauração passa pelo mesmo mutate: papel é reconferido e o
    // documento restaurado entra na fila persistente de sincronização.
    const restored = mutate(
      current.snapshot.boardId,
      (boardNow) => restoreDeletedOp(boardNow, current.snapshot),
      {
        type: 'automation',
        message:
          current.snapshot.kind === 'card'
            ? `desfez a exclusão do cartão “${current.snapshot.card.title}”`
            : `desfez a exclusão da lista “${current.snapshot.list.title}”`,
      },
    );
    showToast(
      restored
        ? 'Exclusão desfeita.'
        : 'Não consegui desfazer: seu papel neste quadro não permite editar.',
    );
  }, [dismissUndoDelete, mutate, showToast]);

  const createBoard = useCallback(
    (template: BoardTemplate, title: string) => {
      const board = boardFromTemplate(template, title);
      boardsRef.current = [board, ...boardsRef.current];
      setBoards(boardsRef.current);
      setRoles((rolesNow) => ({ ...rolesNow, [board.id]: 'owner' }));
      rolesRef.current = { ...rolesRef.current, [board.id]: 'owner' };
      enqueueBoard(board, null);
      return board.id;
    },
    [enqueueBoard],
  );

  const importBoards = useCallback(
    (imported: Board[]) => {
      if (imported.length === 0 || !userRef.current) return 0;
      boardsRef.current = [...imported, ...boardsRef.current];
      for (const board of imported) {
        rolesRef.current = { ...rolesRef.current, [board.id]: 'owner' };
      }
      setBoards(boardsRef.current);
      setRoles(rolesRef.current);
      // Cada cópia entra como criação nova na fila persistente; nenhuma
      // sobrescreve quadro existente nem reaproveita membros/convites.
      for (const board of imported) enqueueBoard(board, null);
      showToast(
        `${imported.length} ${imported.length === 1 ? 'quadro importado' : 'quadros importados'} como cópia e na fila de sincronização.`,
      );
      return imported.length;
    },
    [enqueueBoard, showToast],
  );

  const deleteBoard = useCallback(
    (boardId: string) => {
      if (rolesRef.current[boardId] !== 'owner') return;
      boardsRef.current = boardsRef.current.filter((board) => board.id !== boardId);
      setBoards(boardsRef.current);
      setConflicts((current) => {
        const next = { ...current };
        delete next[boardId];
        return next;
      });
      enqueueDelete(boardId);
    },
    [enqueueDelete],
  );

  const acceptMigration = useCallback(() => {
    const current = userRef.current;
    if (!current) return;
    const locals = localBoardsRef.current;
    setMigrationOffer(null);
    for (const local of locals) {
      const copy: Board = { ...local, id: newId() };
      boardsRef.current = [copy, ...boardsRef.current];
      rolesRef.current = { ...rolesRef.current, [copy.id]: 'owner' };
      enqueueBoard(copy, null);
    }
    setBoards(boardsRef.current);
    setRoles(rolesRef.current);
    showToast(
      `${locals.length} ${locals.length === 1 ? 'quadro entrou' : 'quadros entraram'} na fila de sincronização.`,
    );
  }, [enqueueBoard, showToast]);

  const dismissMigration = useCallback(() => {
    const current = userRef.current;
    if (current) {
      try {
        localStorage.setItem(MIGRATION_DISMISSED_KEY + current.id, '1');
      } catch {
        // Sem armazenamento, a oferta pode reaparecer — sem problema.
      }
    }
    setMigrationOffer(null);
  }, []);

  const resolveConflict = useCallback(
    (boardId: string, keepMine: boolean) => {
      const conflict = conflicts[boardId];
      const current = userRef.current;
      if (!conflict || !current) return;
      setConflicts((conflictsNow) => {
        const next = { ...conflictsNow };
        delete next[boardId];
        return next;
      });
      if (keepMine) {
        versionsRef.current[boardId] = conflict.remoteVersion;
        persistQueue(
          queueRef.current.map((item) =>
            item.userId === current.id && item.boardId === boardId
              ? item.kind === 'activity'
                ? {
                    ...item,
                    blockedByConflict: false,
                    nextAttemptAt: Date.now(),
                    updatedAt: Date.now(),
                    lastError: undefined,
                  }
                : {
                    ...item,
                    expectedVersion: conflict.remoteVersion,
                    blockedByConflict: false,
                    attempts: 0,
                    nextAttemptAt: Date.now(),
                    lastError: undefined,
                  }
              : item,
          ),
        );
        setSyncError(null);
        void flushQueue(true);
      } else {
        dirtyRef.current.delete(boardId);
        persistQueue(removeSyncItem(queueRef.current, current.id, boardId));
        setSyncError(null);
        applyRemoteBoard(conflict.remote, conflict.remoteVersion);
      }
    },
    [applyRemoteBoard, conflicts, flushQueue, persistQueue],
  );

  const invite = useCallback(
    async (
      boardId: string,
      role: Exclude<BoardRole, 'owner'>,
      email: string | null,
    ): Promise<{ link: string; inviteId: string } | null> => {
      const supabase = supabaseRef.current;
      const current = userRef.current;
      const cleanEmail = email ? normalizeEmail(email) : null;
      if (!supabase || !current) {
        showToast('Conexão com a nuvem indisponível. Tente novamente.');
        return null;
      }
      if (cleanEmail && !isValidEmail(cleanEmail)) {
        showToast('Confira o e-mail convidado e tente novamente.');
        return null;
      }
      try {
        const { invite: created, link } = await createInviteDb(
          supabase,
          boardId,
          role,
          cleanEmail,
        );
        setInvites((currentInvites) => ({
          ...currentInvites,
          [boardId]: [
            created,
            ...(currentInvites[boardId] ?? []).filter((item) => item.id !== created.id),
          ],
        }));
        setSectionState(boardId, 'invites', (state) =>
          collaborationReady(state, 'invites'),
        );
        return { link, inviteId: created.id };
      } catch (error) {
        showToast(
          friendlyCollaborationError(
            error,
            'Não consegui criar o convite. Verifique a conexão e tente de novo.',
          ),
        );
        loadCollaboration(boardId);
        return null;
      }
    },
    [loadCollaboration, setSectionState, showToast],
  );

  const acceptInviteToken = useCallback(
    async (token: string) => {
      const supabase = supabaseRef.current ?? (await getSupabase());
      if (!supabase) {
        return {
          boardId: null,
          retryable: true,
          message: 'Conexão com a nuvem indisponível. Tente novamente.',
        };
      }
      supabaseRef.current = supabase;
      try {
        const boardId = await acceptInviteRpc(supabase, token);
        try {
          await reload();
        } catch {
          showToast('Convite aceito, mas não consegui recarregar os quadros agora.');
        }
        showToast('Convite aceito. Bem-vindo ao quadro!');
        return { boardId, retryable: false, message: 'Convite aceito.' };
      } catch (error) {
        const message = friendlyCollaborationError(
          error,
          'Não consegui aceitar o convite agora. Tente novamente.',
        );
        showToast(message);
        return { boardId: null, retryable: isRetryableInviteError(error), message };
      }
    },
    [reload, showToast],
  );

  const acceptEmailInvite = useCallback(
    async (inviteId: string): Promise<string | null> => {
      const supabase = supabaseRef.current;
      if (!supabase) {
        showToast('Conexão com a nuvem indisponível. Tente novamente.');
        return null;
      }
      try {
        const boardId = await acceptEmailInviteDb(supabase, inviteId);
        setEmailInvites((current) => current.filter((item) => item.id !== inviteId));
        try {
          await reload();
        } catch {
          showToast('Convite aceito, mas não consegui recarregar os quadros agora.');
        }
        showToast('Convite aceito. Bem-vindo ao quadro!');
        return boardId;
      } catch (error) {
        showToast(
          friendlyCollaborationError(error, 'Não consegui aceitar o convite agora.'),
        );
        refreshEmailInvites();
        return null;
      }
    },
    [refreshEmailInvites, reload, showToast],
  );

  const declineEmailInvite = useCallback(
    async (inviteId: string): Promise<boolean> => {
      const supabase = supabaseRef.current;
      if (!supabase) {
        showToast('Conexão com a nuvem indisponível. Tente novamente.');
        return false;
      }
      const previous = emailInvites;
      setEmailInvites((current) => current.filter((item) => item.id !== inviteId));
      try {
        await declineEmailInviteDb(supabase, inviteId);
        showToast('Convite recusado.');
        return true;
      } catch (error) {
        setEmailInvites(previous);
        showToast(
          friendlyCollaborationError(error, 'Não consegui recusar o convite agora.'),
        );
        refreshEmailInvites();
        return false;
      }
    },
    [emailInvites, refreshEmailInvites, showToast],
  );

  const leaveBoard = useCallback(
    async (boardId: string): Promise<boolean> => {
      const supabase = supabaseRef.current;
      if (!supabase) {
        showToast('Conexão com a nuvem indisponível. Tente novamente.');
        return false;
      }
      try {
        await leaveBoardDb(supabase, boardId);
        if (userRef.current) {
          persistQueue(removeSyncItem(queueRef.current, userRef.current.id, boardId));
        }
        boardsRef.current = boardsRef.current.filter((board) => board.id !== boardId);
        setBoards(boardsRef.current);
        setRoles((current) => {
          const next = { ...current };
          delete next[boardId];
          return next;
        });
        showToast('Você saiu do quadro.');
        return true;
      } catch (error) {
        showToast(
          friendlyCollaborationError(error, 'Não consegui sair do quadro agora.'),
        );
        loadCollaboration(boardId);
        return false;
      }
    },
    [loadCollaboration, showToast],
  );

  const pendingForUser = syncQueue.filter((item) => item.userId === user?.id);
  const syncState: SyncState = {
    status:
      pendingForUser.some((item) => item.blockedByConflict) ||
      Object.keys(conflicts).length > 0
        ? 'conflict'
        : syncing
          ? 'saving'
          : pendingForUser.length > 0 && typeof navigator !== 'undefined' && !navigator.onLine
            ? 'offline'
            : syncError && pendingForUser.length > 0
              ? 'error'
              : pendingForUser.length > 0
                ? 'pending'
                : 'idle',
    pendingCount: pendingForUser.length,
    lastError: syncError,
    lastSyncedAt,
  };

  const exportData = useCallback(
    async (session: Session, focusHistory: FocusSessionRecord[]) => {
      const supabase = supabaseRef.current;
      const current = userRef.current;
      const errors: string[] = [];
      const boardData = await Promise.all(
        boardsRef.current.map(async (board) => {
          const role = rolesRef.current[board.id] ?? null;
          if (!supabase || !current) {
            return {
              board,
              role,
              version: versionsRef.current[board.id] ?? null,
              members: membersRef.current[board.id] ?? [],
              invites: invitesRef.current[board.id] ?? [],
              activity: activity[board.id] ?? [],
            };
          }
          const [membersResult, invitesResult, activityResult] = await Promise.allSettled([
            fetchMembers(supabase, board.id),
            role === 'owner' ? fetchInvites(supabase, board.id) : Promise.resolve([]),
            fetchActivity(supabase, board.id, 500),
          ]);
          if (membersResult.status === 'rejected') {
            errors.push(`Membros de “${board.title}” não puderam ser exportados.`);
          }
          if (invitesResult.status === 'rejected') {
            errors.push(`Convites de “${board.title}” não puderam ser exportados.`);
          }
          if (activityResult.status === 'rejected') {
            errors.push(`Atividades de “${board.title}” não puderam ser exportadas.`);
          }
          return {
            board,
            role,
            version: versionsRef.current[board.id] ?? null,
            members: membersResult.status === 'fulfilled' ? membersResult.value : [],
            invites: invitesResult.status === 'fulfilled' ? invitesResult.value : [],
            activity: activityResult.status === 'fulfilled' ? activityResult.value : [],
          };
        }),
      );
      let pendingEmailInvites = emailInvites;
      if (supabase && current) {
        try {
          pendingEmailInvites = await listMyEmailInvites(supabase);
        } catch {
          errors.push('Convites pendentes para o seu e-mail não puderam ser exportados.');
        }
      } else {
        errors.push('Sem conexão com a nuvem: exportação limitada aos dados já carregados e locais.');
      }
      const localData = localDataSnapshot();
      if (current) {
        localData['flowboard.syncQueue.v1.currentUser'] = queueRef.current.filter(
          (item) => item.userId === current.id,
        );
      }
      return buildDataExport({
        session,
        boards: boardData,
        pendingEmailInvites,
        focusHistory,
        localData,
        recoveryItems,
        errors,
      });
    },
    [activity, emailInvites, recoveryItems],
  );

  return {
    boards,
    cloud: true,
    loading,
    toast,
    dismissToast: () => setToast(null),
    undoDeletion: undoSnapshot
      ? { label: undoSnapshot.snapshot.label, expiresAt: undoSnapshot.expiresAt }
      : null,
    undoDelete,
    dismissUndoDelete,
    syncState,
    retrySync: () => { void flushQueue(true); },
    recoveryItems,
    exportRecovery: () =>
      downloadRecoveryExport([
        ...recoveryItems,
        ...pendingForUser.map((item) => ({
          id: item.boardId,
          title: item.board?.title ?? 'Exclusão pendente',
          source: 'sync-queue' as const,
          raw: item,
          errors: item.lastError ? [item.lastError] : [],
        })),
      ]),
    dismissRecovery: () => setRecoveryItems([]),
    roleFor: (boardId) => roles[boardId] ?? null,
    createBoard,
    importBoards,
    renameBoard: (boardId, title) =>
      mutate(boardId, (board) => renameBoardOp(board, title)),
    deleteBoard,
    addList: (boardId, title) => mutate(boardId, (board) => addListOp(board, title)),
    renameList: (boardId, listId, title) =>
      mutate(boardId, (board) => renameListOp(board, listId, title)),
    deleteList: (boardId, listId) => {
      const board = boardsRef.current.find((item) => item.id === boardId);
      const snapshot = board ? captureDeletedList(board, listId) : null;
      if (mutate(boardId, (current) => deleteListOp(current, listId))) {
        offerUndo(snapshot);
      }
    },
    addCard: (boardId, listId, title) => {
      const board = boardsRef.current.find((item) => item.id === boardId);
      const listTitle = board?.lists.find((list) => list.id === listId)?.title;
      mutate(
        boardId,
        (current) => addCardOp(current, listId, title).board,
        title.trim()
          ? {
              type: 'card_created',
              message: `criou o cartão “${title.trim()}”${listTitle ? ` em ${listTitle}` : ''}`,
            }
          : undefined,
      );
    },
    updateCard: (boardId, cardId, patch) => {
      const board = boardsRef.current.find((item) => item.id === boardId);
      const found = board ? findCard(board, cardId) : null;
      const commented =
        found !== null &&
        patch.comments !== undefined &&
        patch.comments.length > found.card.comments.length;
      const automationEvents = board
        ? updateCardWithAutomations(board, cardId, patch).events.map((message) => ({
            type: 'automation',
            message,
          }))
        : [];
      mutate(
        boardId,
        (current) => updateCardWithAutomations(current, cardId, patch).board,
        [
          ...(commented && found
            ? [
                {
                  type: 'card_commented',
                  message: `comentou em “${found.card.title}”`,
                },
              ]
            : []),
          ...automationEvents,
        ],
      );
    },
    deleteCard: (boardId, cardId) => {
      const board = boardsRef.current.find((item) => item.id === boardId);
      const found = board ? findCard(board, cardId) : null;
      const snapshot = board ? captureDeletedCard(board, cardId) : null;
      const deleted = mutate(
        boardId,
        (current) => deleteCardOp(current, cardId),
        found
          ? { type: 'card_deleted', message: `excluiu o cartão “${found.card.title}”` }
          : undefined,
      );
      if (deleted) offerUndo(snapshot);
    },
    moveCard: (boardId, cardId, toListId, toIndex) => {
      const board = boardsRef.current.find((item) => item.id === boardId);
      const found = board ? findCard(board, cardId) : null;
      const targetTitle = board?.lists.find((list) => list.id === toListId)?.title;
      const changedList = found !== null && found.listId !== toListId;
      const automationEvents = board
        ? moveCardWithAutomations(board, cardId, toListId, toIndex).events.map(
            (message) => ({ type: 'automation', message }),
          )
        : [];
      mutate(
        boardId,
        (current) => moveCardWithAutomations(current, cardId, toListId, toIndex).board,
        [
          ...(changedList && found
            ? [
                {
                  type: 'card_moved',
                  message: `moveu “${found.card.title}” para ${targetTitle ?? 'outra lista'}`,
                },
              ]
            : []),
          ...automationEvents,
        ],
      );
    },
    createLabel: (boardId, name, color: LabelColor) => {
      let labelId = '';
      mutate(boardId, (board) => {
        const result = createLabelOp(board, name, color);
        labelId = result.label.id;
        return result.board;
      });
      return labelId;
    },
    deleteLabel: (boardId, labelId) =>
      mutate(boardId, (board) => deleteLabelOp(board, labelId)),
    setAutomation: (boardId, key: keyof BoardAutomations, enabled: boolean) => {
      mutate(boardId, (board) => setBoardAutomationOp(board, key, enabled), {
        type: 'automation',
        message: `${enabled ? 'ativou' : 'desativou'} uma automação do quadro`,
      });
    },
    completeCard: (boardId, cardId) => {
      const board = boardsRef.current.find((item) => item.id === boardId);
      const events = board
        ? completeCardOp(board, cardId).events.map((message) => ({
            type: 'automation',
            message,
          }))
        : [];
      mutate(boardId, (current) => completeCardOp(current, cardId).board, events);
    },
    resetDemoData: () => undefined,
    eraseDemoData: () => undefined,
    exportData,

    membersFor: (boardId) => members[boardId] ?? [],
    invitesFor: (boardId) => invites[boardId] ?? [],
    activityFor: (boardId) => activity[boardId] ?? [],
    collaborationStateFor: (boardId) =>
      collaborationStates[boardId] ?? IDLE_COLLABORATION,
    realtimeState,
    emailInvites,
    emailInvitesState,
    emailInvitesError,
    refreshEmailInvites,
    acceptEmailInvite,
    declineEmailInvite,
    leaveBoard,
    loadCollaboration,
    invite,
    revokeInvite: (boardId, inviteId) => {
      const supabase = supabaseRef.current;
      const previous = invitesRef.current[boardId] ?? [];
      setInvites((current) => ({
        ...current,
        [boardId]: (current[boardId] ?? []).filter((item) => item.id !== inviteId),
      }));
      if (!supabase) {
        setInvites((current) => ({ ...current, [boardId]: previous }));
        showToast('Conexão com a nuvem indisponível. O convite não foi revogado.');
        return Promise.resolve(false);
      }
      return revokeInviteDb(supabase, inviteId)
        .then(() => {
          showToast('Convite revogado.');
          loadCollaboration(boardId);
          return true;
        })
        .catch((error) => {
          setInvites((current) => ({ ...current, [boardId]: previous }));
          showToast(
            friendlyCollaborationError(error, 'Não consegui revogar o convite. Tente de novo.'),
          );
          loadCollaboration(boardId);
          return false;
        });
    },
    changeMemberRole: (boardId, userId, role) => {
      const supabase = supabaseRef.current;
      if (role === 'owner') {
        showToast('Transferência de dono ainda não está disponível.');
        return;
      }
      const previousMembers = membersRef.current[boardId] ?? [];
      const previousRole = rolesRef.current[boardId];
      setMembers((current) => ({
        ...current,
        [boardId]: (current[boardId] ?? []).map((member) =>
          member.userId === userId ? { ...member, role } : member,
        ),
      }));
      if (userId === userRef.current?.id) {
        setRoles((current) => ({ ...current, [boardId]: role }));
      }
      if (!supabase) {
        setMembers((current) => ({ ...current, [boardId]: previousMembers }));
        if (userId === userRef.current?.id && previousRole) {
          setRoles((current) => ({ ...current, [boardId]: previousRole }));
        }
        showToast('Conexão com a nuvem indisponível. O papel não foi alterado.');
        return;
      }
      changeMemberRoleDb(supabase, boardId, userId, role)
        .then(() => showToast('Papel atualizado.'))
        .catch((error) => {
          setMembers((current) => ({ ...current, [boardId]: previousMembers }));
          if (userId === userRef.current?.id && previousRole) {
            setRoles((current) => ({ ...current, [boardId]: previousRole }));
          }
          showToast(
            friendlyCollaborationError(error, 'Não consegui mudar o papel. Tente de novo.'),
          );
          loadCollaboration(boardId);
        });
    },
    removeMember: (boardId, userId) => {
      const supabase = supabaseRef.current;
      const previous = membersRef.current[boardId] ?? [];
      setMembers((current) => ({
        ...current,
        [boardId]: (current[boardId] ?? []).filter(
          (member) => member.userId !== userId,
        ),
      }));
      if (!supabase) {
        setMembers((current) => ({ ...current, [boardId]: previous }));
        showToast('Conexão com a nuvem indisponível. A pessoa não foi removida.');
        return;
      }
      removeMemberDb(supabase, boardId, userId)
        .then(() => showToast('Pessoa removida do quadro.'))
        .catch((error) => {
          setMembers((current) => ({ ...current, [boardId]: previous }));
          showToast(
            friendlyCollaborationError(error, 'Não consegui remover a pessoa. Tente de novo.'),
          );
          loadCollaboration(boardId);
        });
    },
    conflictFor: (boardId) => Boolean(conflicts[boardId]),
    resolveConflict,
    migrationOffer,
    acceptMigration,
    dismissMigration,
    acceptInviteToken,
    reload: async () => {
      await reload();
    },
  };
}
