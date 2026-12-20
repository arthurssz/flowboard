import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { boardFromTemplate, type BoardTemplate } from '../data/templates';
import {
  acceptEmailInvite as acceptEmailInviteDb,
  acceptInvite as acceptInviteRpc,
  boardFromRow,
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
  IDLE_COLLABORATION,
} from '../types';
import {
  addCardOp,
  addListOp,
  completeCardOp,
  createLabelOp,
  deleteCardOp,
  deleteLabelOp,
  deleteListOp,
  findCard,
  moveCardWithAutomations,
  renameBoardOp,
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
 * - Erro de rede/banco vira toast visível e o salvamento é tentado
 *   de novo na próxima edição (a edição local nunca some sozinha).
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

  const supabaseRef = useRef<SupabaseClient | null>(null);
  const versionsRef = useRef<Record<string, number>>({});
  const boardsRef = useRef<Board[]>([]);
  const rolesRef = useRef<Record<string, BoardRole>>({});
  const dirtyRef = useRef<Set<string>>(new Set());
  const savingRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const userRef = useRef<CloudUser | null>(user);
  const localBoardsRef = useRef<Board[]>(localBoards);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const membersRef = useRef<Record<string, BoardMember[]>>({});
  const invitesRef = useRef<Record<string, BoardInvite[]>>({});
  const activityErrorToastAtRef = useRef(0);
  const conflictsRef = useRef<Record<string, PendingConflict>>({});

  boardsRef.current = boards;
  membersRef.current = members;
  invitesRef.current = invites;
  conflictsRef.current = conflicts;
  rolesRef.current = roles;
  userRef.current = user;
  localBoardsRef.current = localBoards;

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 6000);
  }, []);

  const recordActivity = useCallback(
    (boardId: string, type: string, message: string) => {
      const supabase = supabaseRef.current;
      if (!supabase) {
        showToast('Não consegui registrar a atividade: conexão com a nuvem indisponível.');
        return;
      }
      void logActivity(supabase, boardId, type, message).catch((error) => {
        const now = Date.now();
        if (now - activityErrorToastAtRef.current > 15000) {
          activityErrorToastAtRef.current = now;
          showToast(
            friendlyCollaborationError(
              error,
              'A edição foi feita, mas não consegui registrar a atividade.',
            ),
          );
        }
        setCollaborationStates((current) => ({
          ...current,
          [boardId]: collaborationError(
            current[boardId] ?? IDLE_COLLABORATION,
            'activity',
            'Não consegui registrar a última atividade. Toque em tentar novamente.',
          ),
        }));
      });
    },
    [showToast],
  );

  const applyRemoteBoard = useCallback((board: Board, version: number) => {
    versionsRef.current[board.id] = version;
    setBoards((current) => {
      const exists = current.some((item) => item.id === board.id);
      return exists
        ? current.map((item) => (item.id === board.id ? board : item))
        : [board, ...current];
    });
  }, []);

  /** Salva um quadro sujo na nuvem, respeitando a versão esperada. */
  const flushBoard = useCallback(
    async (boardId: string) => {
      const supabase = supabaseRef.current;
      if (!supabase || savingRef.current.has(boardId)) return;
      // Conflito aguardando decisão: não tenta salvar por cima.
      if (conflictsRef.current[boardId]) return;
      const board = boardsRef.current.find((item) => item.id === boardId);
      const expected = versionsRef.current[boardId];
      if (!board || expected === undefined) return;

      savingRef.current.add(boardId);
      try {
        const newVersion = await saveCloudBoard(supabase, board, expected);
        if (newVersion === null) {
          // Outra pessoa salvou antes: não sobrescreve em silêncio.
          const remote = await fetchCloudBoard(supabase, boardId);
          if (remote) {
            setConflicts((current) => ({
              ...current,
              [boardId]: { remote: remote.board, remoteVersion: remote.version },
            }));
            showToast(
              'Este quadro foi alterado por outra pessoa. Escolha qual versão manter.',
            );
          }
          return;
        }
        versionsRef.current[boardId] = newVersion;
        // Só limpa o "sujo" se nada mudou durante o salvamento.
        const latest = boardsRef.current.find((item) => item.id === boardId);
        if (latest === board) {
          dirtyRef.current.delete(boardId);
        } else {
          scheduleSave(boardId);
        }
      } catch {
        showToast(
          'Não consegui salvar na nuvem agora. Sua edição continua aqui e tento de novo na próxima mudança.',
        );
      } finally {
        savingRef.current.delete(boardId);
      }
    },
    [showToast],
  );

  const scheduleSave = useCallback(
    (boardId: string) => {
      dirtyRef.current.add(boardId);
      if (timersRef.current[boardId]) clearTimeout(timersRef.current[boardId]);
      timersRef.current[boardId] = setTimeout(() => {
        void flushBoard(boardId);
      }, SAVE_DEBOUNCE_MS);
    },
    [flushBoard],
  );

  const reload = useCallback(async () => {
    const supabase = supabaseRef.current;
    const current = userRef.current;
    if (!supabase || !current) return;
    const snapshot = await fetchCloudBoards(supabase, current.id);
    // Não pisa em edição local ainda não salva.
    const merged = snapshot.boards.map((remote) => {
      if (dirtyRef.current.has(remote.id)) {
        const local = boardsRef.current.find((item) => item.id === remote.id);
        return local ?? remote;
      }
      versionsRef.current[remote.id] = snapshot.versions[remote.id];
      return remote;
    });
    setBoards(merged);
    setRoles(snapshot.roles);
    return snapshot;
  }, []);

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
        const snapshot = await fetchCloudBoards(supabase, user.id);
        if (cancelled) return;
        versionsRef.current = { ...snapshot.versions };
        setBoards(snapshot.boards);
        setRoles(snapshot.roles);
        refreshEmailInvites();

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
          showToast(
            'Não consegui carregar seus quadros da nuvem. Verifique a conexão e tente de novo.',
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
                setBoards((current) => current.filter((item) => item.id !== oldId));
                delete versionsRef.current[oldId];
              }
              return;
            }
            const row = payload.new as CloudBoardRow;
            const knownVersion = versionsRef.current[row.id];
            if (knownVersion !== undefined && row.version <= knownVersion) return;
            const remote = boardFromRow(row);
            if (dirtyRef.current.has(row.id)) {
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

  /** Aplica mudança local, agenda salvamento e registra atividade. */
  const mutate = useCallback(
    (
      boardId: string,
      change: (board: Board) => Board,
      activityEvent?:
        | { type: string; message: string }
        | { type: string; message: string }[],
    ) => {
      if (!canEditCloud(rolesRef.current[boardId])) return;
      setBoards((current) =>
        current.map((board) =>
          board.id === boardId
            ? { ...change(board), updatedAt: nowIso() }
            : board,
        ),
      );
      scheduleSave(boardId);
      if (activityEvent) {
        const events = Array.isArray(activityEvent) ? activityEvent : [activityEvent];
        for (const event of events) {
          recordActivity(boardId, event.type, event.message);
        }
      }
    },
    [recordActivity, scheduleSave],
  );

  const createBoard = useCallback(
    (template: BoardTemplate, title: string) => {
      const board = boardFromTemplate(template, title);
      const current = userRef.current;
      setBoards((boardsNow) => [board, ...boardsNow]);
      setRoles((rolesNow) => ({ ...rolesNow, [board.id]: 'owner' }));
      versionsRef.current[board.id] = 1;
      if (current) {
        void (async () => {
          const supabase = supabaseRef.current ?? (await getSupabase());
          if (!supabase) return;
          supabaseRef.current = supabase;
          return insertCloudBoard(supabase, board, current.id);
        })()
          .then((version) => {
            if (version !== undefined) versionsRef.current[board.id] = version;
            if (dirtyRef.current.has(board.id)) scheduleSave(board.id);
          })
          .catch(() => {
            showToast(
              'O quadro foi criado aqui, mas não consegui salvar na nuvem. Verifique a conexão.',
            );
          });
      }
      return board.id;
    },
    [scheduleSave, showToast],
  );

  const deleteBoard = useCallback(
    (boardId: string) => {
      if (rolesRef.current[boardId] !== 'owner') return;
      setBoards((current) => current.filter((board) => board.id !== boardId));
      const supabase = supabaseRef.current;
      if (supabase) {
        deleteCloudBoard(supabase, boardId).catch(() => {
          showToast('Não consegui excluir o quadro na nuvem. Tente de novo.');
          void reload().catch(() => showToast('Não consegui atualizar os quadros em tempo real.'));
        });
      }
    },
    [reload, showToast],
  );

  const acceptMigration = useCallback(() => {
    const supabase = supabaseRef.current;
    const current = userRef.current;
    if (!supabase || !current) return;
    const locals = localBoardsRef.current;
    setMigrationOffer(null);
    void (async () => {
      let sent = 0;
      for (const local of locals) {
        // Id novo na nuvem: o quadro local continua intacto no aparelho.
        const copy: Board = { ...local, id: newId() };
        try {
          const version = await insertCloudBoard(supabase, copy, current.id);
          versionsRef.current[copy.id] = version;
          setBoards((boardsNow) => [copy, ...boardsNow]);
          setRoles((rolesNow) => ({ ...rolesNow, [copy.id]: 'owner' }));
          sent += 1;
        } catch {
          // Continua tentando os demais; avisa no fim.
        }
      }
      showToast(
        sent === locals.length
          ? `${sent} ${sent === 1 ? 'quadro enviado' : 'quadros enviados'} para a sua conta.`
          : `Enviei ${sent} de ${locals.length} quadros. Os demais continuam no aparelho.`,
      );
    })();
  }, [showToast]);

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
      if (!conflict) return;
      setConflicts((current) => {
        const next = { ...current };
        delete next[boardId];
        return next;
      });
      if (keepMine) {
        // Salva a minha versão por cima, a partir da versão remota.
        versionsRef.current[boardId] = conflict.remoteVersion;
        scheduleSave(boardId);
        void flushBoard(boardId);
      } else {
        dirtyRef.current.delete(boardId);
        applyRemoteBoard(conflict.remote, conflict.remoteVersion);
      }
    },
    [applyRemoteBoard, conflicts, flushBoard, scheduleSave],
  );

  const invite = useCallback(
    async (
      boardId: string,
      role: Exclude<BoardRole, 'owner'>,
      email: string | null,
    ): Promise<string | null> => {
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
        return link;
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
        setBoards((current) => current.filter((board) => board.id !== boardId));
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

  return {
    boards,
    cloud: true,
    loading,
    toast,
    dismissToast: () => setToast(null),
    roleFor: (boardId) => roles[boardId] ?? null,
    createBoard,
    renameBoard: (boardId, title) =>
      mutate(boardId, (board) => renameBoardOp(board, title)),
    deleteBoard,
    addList: (boardId, title) => mutate(boardId, (board) => addListOp(board, title)),
    renameList: (boardId, listId, title) =>
      mutate(boardId, (board) => renameListOp(board, listId, title)),
    deleteList: (boardId, listId) =>
      mutate(boardId, (board) => deleteListOp(board, listId)),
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
      mutate(
        boardId,
        (current) => deleteCardOp(current, cardId),
        found
          ? { type: 'card_deleted', message: `excluiu o cartão “${found.card.title}”` }
          : undefined,
      );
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
        return;
      }
      revokeInviteDb(supabase, inviteId)
        .then(() => showToast('Convite revogado.'))
        .catch((error) => {
          setInvites((current) => ({ ...current, [boardId]: previous }));
          showToast(
            friendlyCollaborationError(error, 'Não consegui revogar o convite. Tente de novo.'),
          );
          loadCollaboration(boardId);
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
