import { lazy, Suspense, useEffect, useState } from 'react';
import { BoardsScreen } from './components/BoardsScreen';
import { BottomNav } from './components/BottomNav';
import { LoginScreen } from './components/LoginScreen';
import { usePomodoro } from './hooks/usePomodoro';
import { formatTimer } from './lib/pomodoro';
import { getSupabase, isSupabaseConfigured } from './lib/supabase';
import { deleteMyAccount } from './lib/cloud';
import { extractInviteToken } from './lib/collaboration';
import { useBoards } from './store/useBoards';
import { useCloudBoards } from './store/useCloudBoards';
import type { Screen, Session } from './types';

const PENDING_INVITE_KEY = 'flowboard.pendingInvite';

// Telas pesadas fora do pacote inicial: Kanban/dnd-kit, calendário, foco,
// perfil/exportação e detalhe do cartão só baixam quando são abertos.
const BoardScreen = lazy(() =>
  import('./components/BoardScreen').then((module) => ({ default: module.BoardScreen })),
);
const CalendarScreen = lazy(() =>
  import('./components/CalendarScreen').then((module) => ({ default: module.CalendarScreen })),
);
const CardDetail = lazy(() =>
  import('./components/CardDetail').then((module) => ({ default: module.CardDetail })),
);
const FocusScreen = lazy(() =>
  import('./components/FocusScreen').then((module) => ({ default: module.FocusScreen })),
);
const ProfileScreen = lazy(() =>
  import('./components/ProfileScreen').then((module) => ({ default: module.ProfileScreen })),
);

function ScreenLoading() {
  return (
    <main className="screen screen-loading" role="status" aria-live="polite">
      <div className="logo-mark logo-mark-loading" aria-hidden="true">F</div>
      <p>Carregando…</p>
    </main>
  );
}

/**
 * Raiz do app: sessão (demo ou Google), tela atual e convite por link.
 *
 * - Demo: quadros locais no aparelho, sem conta (Etapas 1 e 2).
 * - Google: quadros na nuvem com colaboração (Etapa 3).
 * - Link de convite (?invite=TOKEN): o token fica guardado na aba
 *   até a pessoa entrar com Google e confirmar explicitamente o
 *   aceite. O token sai da barra de endereço na hora.
 */

/**
 * Lê ?invite=TOKEN (ou #invite=TOKEN), guarda o token validado na
 * aba e tira o segredo da barra de endereço. Retorna null sem
 * convite ou com token malformado — nunca guarda valor inválido.
 */
function captureInviteFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(
    window.location.hash.replace(/^#/, ''),
  );
  const raw = params.get('invite') ?? hashParams.get('invite');
  if (!raw) return null;
  const token = extractInviteToken(raw);
  params.delete('invite');
  hashParams.delete('invite');
  const query = params.toString();
  const hash = hashParams.toString();
  window.history.replaceState(
    null,
    '',
    window.location.pathname +
      (query ? `?${query}` : '') +
      (hash ? `#${hash}` : ''),
  );
  if (!token) return null;
  try {
    sessionStorage.setItem(PENDING_INVITE_KEY, token);
  } catch {
    // Sem storage, o token vive só no estado desta aba.
  }
  return token;
}

export default function App() {
  const localStore = useBoards();
  const [session, setSession] = useState<Session | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: 'boards' });
  const [checkingSession, setCheckingSession] = useState(isSupabaseConfigured);
  const [pendingInvite, setPendingInvite] = useState<string | null>(() => {
    try {
      const captured = captureInviteFromUrl();
      if (captured) return captured;
      return extractInviteToken(sessionStorage.getItem(PENDING_INVITE_KEY));
    } catch {
      return null;
    }
  });
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const pomodoro = usePomodoro();
  const [calendarCard, setCalendarCard] = useState<{
    boardId: string;
    cardId: string;
  } | null>(null);

  const cloudUser =
    session?.kind === 'user'
      ? { id: session.id, email: session.email, name: session.name }
      : null;
  const cloudStore = useCloudBoards(cloudUser, localStore.boards);
  const store = session?.kind === 'user' ? cloudStore : localStore;

  // Restaura a sessão do Google (inclusive voltando do redirecionamento).
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let unsubscribe: (() => void) | undefined;
    let cancelled = false;

    const applyUser = (user: {
      id: string;
      email?: string | null;
      user_metadata?: Record<string, unknown>;
    }) => {
      setSession({
        kind: 'user',
        id: user.id,
        email: user.email ?? null,
        name:
          (user.user_metadata?.full_name as string | undefined) ??
          (user.user_metadata?.name as string | undefined) ??
          null,
      });
    };

    void (async () => {
      try {
        const supabase = await getSupabase();
        if (!supabase || cancelled) return;
        const { data, error } = await supabase.auth.getSession();
        if (cancelled) return;
        if (error) {
          setSessionNotice(
            'Não consegui verificar sua sessão. Entre novamente ou use o modo demo.',
          );
        } else if (data.session?.user) {
          applyUser(data.session.user);
        }
        const { data: listener } = supabase.auth.onAuthStateChange(
          (event, authSession) => {
            if (authSession?.user) {
              setSessionNotice(null);
              applyUser(authSession.user);
            } else if (event === 'SIGNED_OUT') {
              setSession(null);
              setScreen({ name: 'boards' });
            }
          },
        );
        unsubscribe = () => listener.subscription.unsubscribe();
      } catch {
        if (!cancelled) {
          setSessionNotice(
            'Não consegui preparar a sessão. Verifique a conexão e tente novamente.',
          );
        }
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);


  // Link aberto com o app já carregado (sem reload) também captura:
  // voltar/avançar, focar a aba ou voltar para ela relê a URL.
  useEffect(() => {
    const recapture = () => {
      try {
        const captured = captureInviteFromUrl();
        if (captured) {
          setPendingInvite(captured);
          setInviteNotice(null);
        }
      } catch {
        // URL ilegível não pode derrubar o app.
      }
    };
    window.addEventListener('popstate', recapture);
    window.addEventListener('focus', recapture);
    document.addEventListener('visibilitychange', recapture);
    return () => {
      window.removeEventListener('popstate', recapture);
      window.removeEventListener('focus', recapture);
      document.removeEventListener('visibilitychange', recapture);
    };
  }, []);

  async function acceptPendingInvite() {
    if (!pendingInvite || inviteBusy || session?.kind !== 'user') return;
    setInviteBusy(true);
    setInviteNotice(null);
    const result = await cloudStore.acceptInviteToken(pendingInvite);
    setInviteBusy(false);
    if (result.boardId) {
      try { sessionStorage.removeItem(PENDING_INVITE_KEY); } catch { /* segue sem storage */ }
      setPendingInvite(null);
      setScreen({ name: 'board', boardId: result.boardId });
    } else if (!result.retryable) {
      try { sessionStorage.removeItem(PENDING_INVITE_KEY); } catch { /* segue sem storage */ }
      setPendingInvite(null);
      setInviteNotice(result.message);
    } else {
      setInviteNotice(`${result.message} O convite continua guardado para tentar de novo.`);
    }
  }

  function declinePendingInvite() {
    try { sessionStorage.removeItem(PENDING_INVITE_KEY); } catch { /* segue sem storage */ }
    setPendingInvite(null);
    setInviteNotice('Convite recusado neste aparelho.');
  }

  async function signOut() {
    if (session?.kind === 'user' && cloudStore.syncState.pendingCount > 0) {
      cloudStore.retrySync();
      setSessionNotice(
        'Há alterações pendentes guardadas neste aparelho. Elas continuam na fila para a sua conta após entrar novamente.',
      );
    }
    if (session?.kind === 'user') {
      try {
        const supabase = await getSupabase();
        if (!supabase) throw new Error('Supabase indisponível');
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      } catch {
        setSessionNotice(
          'Não consegui sair da conta agora. Verifique a conexão e tente novamente.',
        );
        return;
      }
    }
    setSessionNotice(null);
    setSession(null);
    setScreen({ name: 'boards' });
  }

  async function deleteAccount(confirmation: string) {
    if (session?.kind !== 'user') throw new Error('Sem sessão Google ativa.');
    const supabase = await getSupabase();
    if (!supabase) throw new Error('Supabase indisponível.');
    await deleteMyAccount(supabase, confirmation);
    // Conta já excluída no servidor: limpar dados locais conhecidos e
    // encerrar a sessão local mesmo se o signOut remoto falhar.
    try {
      const knownKeys = [
        'flowboard.boards.v1',
        'flowboard.boards.corrupt-backup.v1',
        'flowboard.syncQueue.v1',
        'flowboard.syncQueue.corrupt-backup.v1',
        'flowboard.pomodoro.settings.v1',
        'flowboard.pomodoro.state.v1',
        'flowboard.pomodoro.history.v1',
      ];
      for (const key of knownKeys) localStorage.removeItem(key);
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const key = localStorage.key(i);
        if (key?.startsWith('flowboard.migrationDismissed.')) {
          localStorage.removeItem(key);
        }
      }
      sessionStorage.removeItem(PENDING_INVITE_KEY);
    } catch { /* limpeza local é best-effort após exclusão no servidor */ }
    pomodoro.clearLocalData();
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch { /* usuário já não existe no Auth */ }
    setPendingInvite(null);
    setSession(null);
    setScreen({ name: 'boards' });
    setSessionNotice('Sua conta e seus dados do FlowBoard foram excluídos.');
  }

  if (checkingSession) {
    return (
      <main className="login">
        <div className="logo-mark logo-mark-loading" aria-label="Carregando">
          F
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <LoginScreen
        invitePending={Boolean(pendingInvite)}
        sessionNotice={sessionNotice}
        onEnterDemo={() => {
          setSession({ kind: 'demo' });
          setScreen({ name: 'boards' });
        }}
      />
    );
  }

  const openBoard =
    screen.name === 'board'
      ? store.boards.find((board) => board.id === screen.boardId)
      : undefined;

  const calendarSelection = calendarCard
    ? (() => {
        const board = store.boards.find((item) => item.id === calendarCard.boardId);
        if (!board) return null;
        for (const list of board.lists) {
          const card = list.cards.find((item) => item.id === calendarCard.cardId);
          if (card) return { board, list, card };
        }
        return null;
      })()
    : null;

  function startFocus(boardId: string, cardId?: string) {
    const board = store.boards.find((item) => item.id === boardId);
    const card = cardId
      ? board?.lists.flatMap((list) => list.cards).find((item) => item.id === cardId)
      : undefined;
    if (board && card) {
      pomodoro.selectTask({
        boardId,
        cardId: card.id,
        boardTitle: board.title,
        cardTitle: card.title,
      });
    }
    setCalendarCard(null);
    setScreen({ name: 'focus', boardId, cardId });
  }

  const currentUser =
    session.kind === 'user'
      ? { id: session.id, name: session.name ?? session.email ?? 'Você' }
      : { id: 'demo', name: 'Você (demo)' };

  return (
    <div className="app-shell">
      {pendingInvite && session.kind === 'demo' && (
        <div className="invite-banner" role="status">
          <span>Você tem um convite para um quadro. Entre com Google para revisar e aceitar.</span>
          <button type="button" onClick={() => void signOut()}>
            Entrar
          </button>
        </div>
      )}

      {pendingInvite && session.kind === 'user' && (
        <div className="invite-banner invite-banner-actions" role="status">
          <span>Você foi convidado para um quadro. Aceitar agora?</span>
          <span className="invite-banner-buttons">
            <button type="button" disabled={inviteBusy} onClick={() => void acceptPendingInvite()}>
              {inviteBusy ? 'Aceitando…' : 'Aceitar convite'}
            </button>
            <button type="button" disabled={inviteBusy} onClick={declinePendingInvite}>
              Recusar
            </button>
          </span>
        </div>
      )}

      {inviteNotice && (
        <div className="invite-banner" role="alert">
          <span>{inviteNotice}</span>
          <button type="button" onClick={() => setInviteNotice(null)}>Fechar</button>
        </div>
      )}

      {sessionNotice && session.kind === 'user' && (
        <div className="invite-banner" role="alert">
          <span>{sessionNotice}</span>
          <button type="button" onClick={() => setSessionNotice(null)}>Fechar</button>
        </div>
      )}

      {store.syncState.status !== 'idle' && (
        <div className="invite-banner invite-banner-actions sync-banner" role="status">
          <span>
            {store.syncState.status === 'saving'
              ? 'Sincronizando alterações…'
              : store.syncState.status === 'conflict'
                ? 'Há um conflito de sincronização aguardando sua escolha.'
                : store.syncState.status === 'offline'
                  ? `${store.syncState.pendingCount} alteração(ões) guardada(s) neste aparelho, aguardando conexão.`
                  : store.syncState.status === 'error'
                    ? `${store.syncState.pendingCount} alteração(ões) pendente(s). A sincronização será tentada de novo.`
                    : `${store.syncState.pendingCount} alteração(ões) aguardando sincronização.`}
          </span>
          <span className="invite-banner-buttons">
            <button type="button" onClick={store.retrySync}>Tentar agora</button>
            <button type="button" onClick={store.exportRecovery}>Exportar recuperação</button>
          </span>
        </div>
      )}

      {store.recoveryItems.length > 0 && (
        <div className="invite-banner invite-banner-actions recovery-banner" role="alert">
          <span>
            {store.recoveryItems.length} item(ns) inválido(s) foi(foram) isolado(s)
            para recuperação, sem sobrescrever o original.
          </span>
          <span className="invite-banner-buttons">
            <button type="button" onClick={store.exportRecovery}>Baixar bruto</button>
            <button type="button" onClick={store.dismissRecovery}>Entendi</button>
          </span>
        </div>
      )}

      {session.kind === 'user' && store.emailInvitesState === 'error' && (
        <div className="invite-banner" role="alert">
          <span>{store.emailInvitesError}</span>
          <button type="button" onClick={store.refreshEmailInvites}>Tentar novamente</button>
        </div>
      )}

      {session.kind === 'user' &&
        store.emailInvites.map((invite) => (
          <div className="invite-banner invite-banner-actions" role="status" key={invite.id}>
            <span>
              Convite para <strong>{invite.boardTitle}</strong> como{' '}
              {invite.role === 'editor' ? 'editor' : 'leitor'}
              {invite.invitedByName ? `, de ${invite.invitedByName}` : ''}.
            </span>
            <span className="invite-banner-buttons">
              <button
                type="button"
                onClick={() =>
                  void store.acceptEmailInvite(invite.id).then((boardId) => {
                    if (boardId) setScreen({ name: 'board', boardId });
                  })
                }
              >
                Aceitar
              </button>
              <button type="button" onClick={() => void store.declineEmailInvite(invite.id)}>
                Recusar
              </button>
            </span>
          </div>
        ))}

      {screen.name === 'boards' && (
        <BoardsScreen
          store={store}
          userName={session.kind === 'user' ? session.name : null}
          onOpenBoard={(boardId) => setScreen({ name: 'board', boardId })}
        />
      )}

      {screen.name === 'board' &&
        (openBoard ? (
          <Suspense fallback={<ScreenLoading />}>
          <BoardScreen
            board={openBoard}
            store={store}
            currentUser={currentUser}
            focusHistory={pomodoro.history}
            onBack={() => setScreen({ name: 'boards' })}
            onStartFocus={startFocus}
          />
          </Suspense>
        ) : (
          <BoardsScreen
            store={store}
            userName={session.kind === 'user' ? session.name : null}
            onOpenBoard={(boardId) => setScreen({ name: 'board', boardId })}
          />
        ))}

      {screen.name === 'calendar' && (
        <Suspense fallback={<ScreenLoading />}>
        <CalendarScreen
          boards={store.boards}
          onOpenCard={(boardId, cardId) => setCalendarCard({ boardId, cardId })}
        />
        </Suspense>
      )}

      {screen.name === 'focus' && (
        <Suspense fallback={<ScreenLoading />}>
        <FocusScreen
          pomodoro={pomodoro}
          onBack={() =>
            setScreen(
              screen.boardId
                ? { name: 'board', boardId: screen.boardId }
                : { name: 'profile' },
            )
          }
          canCompleteTask={
            !pomodoro.state.task ||
            !store.cloud ||
            store.roleFor(pomodoro.state.task.boardId) === 'owner' ||
            store.roleFor(pomodoro.state.task.boardId) === 'editor'
          }
          onTaskCompleted={(boardId, cardId) => store.completeCard(boardId, cardId)}
        />
        </Suspense>
      )}

      {screen.name === 'profile' && (
        <Suspense fallback={<ScreenLoading />}>
        <ProfileScreen
          session={session}
          boards={store.boards}
          focusHistory={pomodoro.history}
          onSignOut={signOut}
          onResetDemoData={localStore.resetDemoData}
          onEraseDemoData={() => {
            localStore.eraseDemoData();
            pomodoro.clearLocalData();
          }}
          onExportData={() => store.exportData(session, pomodoro.history)}
          onImportBoards={store.importBoards}
          onDeleteAccount={deleteAccount}
          onOpenFocus={() => setScreen({ name: 'focus' })}
        />
        </Suspense>
      )}

      {calendarSelection && (
        <Suspense fallback={null}>
        <CardDetail
          card={calendarSelection.card}
          lists={calendarSelection.board.lists}
          currentListId={calendarSelection.list.id}
          onMoveCard={(toListId, toIndex) =>
            store.moveCard(
              calendarSelection.board.id,
              calendarSelection.card.id,
              toListId,
              toIndex,
            )
          }
          listTitle={calendarSelection.list.title}
          listDone={calendarSelection.list.isDone}
          labels={calendarSelection.board.labels}
          currentUser={currentUser}
          onUpdate={(patch) =>
            store.updateCard(calendarSelection.board.id, calendarSelection.card.id, patch)
          }
          onDelete={() => {
            store.deleteCard(calendarSelection.board.id, calendarSelection.card.id);
            setCalendarCard(null);
          }}
          onCreateLabel={(name, color) =>
            store.createLabel(calendarSelection.board.id, name, color)
          }
          onDeleteLabel={(labelId) =>
            store.deleteLabel(calendarSelection.board.id, labelId)
          }
          onClose={() => setCalendarCard(null)}
          onStartFocus={() =>
            startFocus(calendarSelection.board.id, calendarSelection.card.id)
          }
          readOnly={
            store.cloud
              ? store.roleFor(calendarSelection.board.id) !== 'owner' &&
                store.roleFor(calendarSelection.board.id) !== 'editor'
              : false
          }
        />
        </Suspense>
      )}

      {screen.name !== 'focus' &&
        (pomodoro.state.status === 'running' ||
          pomodoro.state.status === 'paused' ||
          pomodoro.state.status === 'awaitingTaskAnswer') && (
          <button
            type="button"
            className="focus-mini"
            onClick={() =>
              setScreen({
                name: 'focus',
                boardId: pomodoro.state.task?.boardId,
                cardId: pomodoro.state.task?.cardId,
              })
            }
          >
            <span>
              {pomodoro.state.status === 'awaitingTaskAnswer'
                ? 'Foco concluído'
                : pomodoro.state.phase === 'focus'
                  ? 'Focando'
                  : 'Pausa'}
            </span>
            <strong>{formatTimer(pomodoro.remainingMs)}</strong>
          </button>
        )}

      {store.undoDeletion && (
        <div className="toast undo-toast" role="status">
          <span>{store.undoDeletion.label}</span>
          <button type="button" className="undo-toast-action" onClick={store.undoDelete}>
            Desfazer
          </button>
          <button
            type="button"
            className="undo-toast-close"
            aria-label="Fechar aviso de exclusão"
            onClick={store.dismissUndoDelete}
          >
            ×
          </button>
        </div>
      )}

      {store.toast && (
        <button
          type="button"
          className={store.undoDeletion ? 'toast toast-above-undo' : 'toast'}
          role="status"
          onClick={store.dismissToast}
        >
          {store.toast}
        </button>
      )}

      <BottomNav screen={screen} onNavigate={setScreen} />
    </div>
  );
}
