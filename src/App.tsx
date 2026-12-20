import { useEffect, useRef, useState } from 'react';
import { BoardScreen } from './components/BoardScreen';
import { BoardsScreen } from './components/BoardsScreen';
import { BottomNav } from './components/BottomNav';
import { CalendarScreen } from './components/CalendarScreen';
import { CardDetail } from './components/CardDetail';
import { FocusScreen } from './components/FocusScreen';
import { LoginScreen } from './components/LoginScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { usePomodoro } from './hooks/usePomodoro';
import { formatTimer } from './lib/pomodoro';
import { getSupabase, isSupabaseConfigured } from './lib/supabase';
import { useBoards } from './store/useBoards';
import { useCloudBoards } from './store/useCloudBoards';
import type { Screen, Session } from './types';

const PENDING_INVITE_KEY = 'flowboard.pendingInvite';

/**
 * Raiz do app: sessão (demo ou Google), tela atual e convite por link.
 *
 * - Demo: quadros locais no aparelho, sem conta (Etapas 1 e 2).
 * - Google: quadros na nuvem com colaboração (Etapa 3).
 * - Link de convite (?invite=TOKEN): o token fica guardado na aba
 *   até a pessoa entrar com Google; aí o convite é aceito e o
 *   quadro abre. O token sai da barra de endereço na hora.
 */
export default function App() {
  const localStore = useBoards();
  const [session, setSession] = useState<Session | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: 'boards' });
  const [checkingSession, setCheckingSession] = useState(isSupabaseConfigured);
  const [pendingInvite, setPendingInvite] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('invite');
      if (token) {
        sessionStorage.setItem(PENDING_INVITE_KEY, token);
        params.delete('invite');
        const query = params.toString();
        window.history.replaceState(
          null,
          '',
          window.location.pathname + (query ? `?${query}` : ''),
        );
        return token;
      }
      return sessionStorage.getItem(PENDING_INVITE_KEY);
    } catch {
      return null;
    }
  });
  const inviteAttemptedRef = useRef<string | null>(null);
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

    getSupabase().then(async (supabase) => {
      if (!supabase || cancelled) return;

      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session?.user) applyUser(data.session.user);
      setCheckingSession(false);

      const { data: listener } = supabase.auth.onAuthStateChange(
        (_event, authSession) => {
          if (authSession?.user) applyUser(authSession.user);
        },
      );
      unsubscribe = () => listener.subscription.unsubscribe();
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  // Com login feito e convite pendente: aceita e abre o quadro.
  useEffect(() => {
    if (session?.kind !== 'user' || !pendingInvite) return;
    if (inviteAttemptedRef.current === pendingInvite) return;
    inviteAttemptedRef.current = pendingInvite;

    void cloudStore.acceptInviteToken(pendingInvite).then((boardId) => {
      try {
        sessionStorage.removeItem(PENDING_INVITE_KEY);
      } catch {
        // Sem armazenamento, o token já foi tentado uma vez.
      }
      setPendingInvite(null);
      if (boardId) setScreen({ name: 'board', boardId });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, pendingInvite]);

  async function signOut() {
    if (session?.kind === 'user') {
      const supabase = await getSupabase();
      await supabase?.auth.signOut();
    }
    setSession(null);
    setScreen({ name: 'boards' });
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
          <span>Você tem um convite para um quadro. Entre com Google para aceitar.</span>
          <button type="button" onClick={() => void signOut()}>
            Entrar
          </button>
        </div>
      )}

      {screen.name === 'boards' && (
        <BoardsScreen
          store={store}
          userName={session.kind === 'user' ? session.name : null}
          onOpenBoard={(boardId) => setScreen({ name: 'board', boardId })}
        />
      )}

      {screen.name === 'board' &&
        (openBoard ? (
          <BoardScreen
            board={openBoard}
            store={store}
            currentUser={currentUser}
            focusHistory={pomodoro.history}
            onBack={() => setScreen({ name: 'boards' })}
            onStartFocus={startFocus}
          />
        ) : (
          <BoardsScreen
            store={store}
            userName={session.kind === 'user' ? session.name : null}
            onOpenBoard={(boardId) => setScreen({ name: 'board', boardId })}
          />
        ))}

      {screen.name === 'calendar' && (
        <CalendarScreen
          boards={store.boards}
          onOpenCard={(boardId, cardId) => setCalendarCard({ boardId, cardId })}
        />
      )}

      {screen.name === 'focus' && (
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
            store.roleFor(pomodoro.state.task.boardId) !== 'viewer'
          }
          onTaskCompleted={(boardId, cardId) => store.completeCard(boardId, cardId)}
        />
      )}

      {screen.name === 'profile' && (
        <ProfileScreen
          session={session}
          boards={store.boards}
          focusHistory={pomodoro.history}
          onSignOut={signOut}
          onResetDemoData={localStore.resetDemoData}
          onOpenFocus={() => setScreen({ name: 'focus' })}
        />
      )}

      {calendarSelection && (
        <CardDetail
          card={calendarSelection.card}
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
          readOnly={store.roleFor(calendarSelection.board.id) === 'viewer'}
        />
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

      {store.toast && (
        <button
          type="button"
          className="toast"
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
