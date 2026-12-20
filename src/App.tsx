import { useEffect, useRef, useState } from 'react';
import { BoardScreen } from './components/BoardScreen';
import { BoardsScreen } from './components/BoardsScreen';
import { BottomNav } from './components/BottomNav';
import { CalendarScreen } from './components/CalendarScreen';
import { LoginScreen } from './components/LoginScreen';
import { ProfileScreen } from './components/ProfileScreen';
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
            onBack={() => setScreen({ name: 'boards' })}
          />
        ) : (
          <BoardsScreen
            store={store}
            userName={session.kind === 'user' ? session.name : null}
            onOpenBoard={(boardId) => setScreen({ name: 'board', boardId })}
          />
        ))}

      {screen.name === 'calendar' && <CalendarScreen />}

      {screen.name === 'profile' && (
        <ProfileScreen
          session={session}
          boardCount={store.boards.length}
          onSignOut={signOut}
          onResetDemoData={localStore.resetDemoData}
        />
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
