import { useEffect, useState } from 'react';
import { BoardScreen } from './components/BoardScreen';
import { BoardsScreen } from './components/BoardsScreen';
import { BottomNav } from './components/BottomNav';
import { CalendarScreen } from './components/CalendarScreen';
import { LoginScreen } from './components/LoginScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { getSupabase, isSupabaseConfigured } from './lib/supabase';
import { useBoards } from './store/useBoards';
import type { Screen, Session } from './types';

/**
 * Raiz do app: controla a sessão (demo ou Google) e qual tela aparece.
 * A navegação é por estado — simples e suficiente para a Etapa 1.
 */
export default function App() {
  const store = useBoards();
  const [session, setSession] = useState<Session | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: 'boards' });
  const [checkingSession, setCheckingSession] = useState(isSupabaseConfigured);

  // Se o Supabase estiver configurado e a pessoa já tiver entrado com
  // Google (inclusive voltando do redirecionamento), restaura a sessão.
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let unsubscribe: (() => void) | undefined;
    let cancelled = false;

    const applyUser = (user: {
      email?: string | null;
      user_metadata?: Record<string, unknown>;
    }) => {
      setSession({
        kind: 'user',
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

  return (
    <div className="app-shell">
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
            currentUser={
              session.kind === 'user'
                ? {
                    id: session.email ?? 'user',
                    name: session.name ?? session.email ?? 'Você',
                  }
                : { id: 'demo', name: 'Você (demo)' }
            }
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
          onResetDemoData={store.resetDemoData}
        />
      )}

      <BottomNav screen={screen} onNavigate={setScreen} />
    </div>
  );
}
