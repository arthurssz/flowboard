import { useState } from 'react';
import { usePwaInstall } from '../hooks/usePwaInstall';
import type { FocusSessionRecord } from '../lib/stats';
import type { Board, Session } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { StatsPanel } from './StatsPanel';

interface ProfileScreenProps {
  session: Session;
  boards: Board[];
  focusHistory: FocusSessionRecord[];
  onSignOut: () => void;
  onResetDemoData: () => void;
  onOpenFocus: () => void;
}

/** Perfil, estatísticas gerais, instalação PWA e saída. */
export function ProfileScreen({
  session,
  boards,
  focusHistory,
  onSignOut,
  onResetDemoData,
  onOpenFocus,
}: ProfileScreenProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);
  const { canInstall, installed, install } = usePwaInstall();
  const isDemo = session.kind === 'demo';
  const displayName = isDemo ? 'Modo demo' : (session.name ?? 'Sua conta');
  const displayDetail = isDemo
    ? 'Você está explorando sem conta. Os dados ficam só neste aparelho.'
    : (session.email ?? 'Conectado com Google');

  return (
    <main className="screen profile-screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">Perfil</h1>
          <p className="screen-subtitle">Sua conta e seu ritmo no FlowBoard</p>
        </div>
      </header>

      <div className="profile-card">
        <div className="avatar avatar-large" aria-hidden="true">
          {displayName.charAt(0).toUpperCase()}
        </div>
        <div>
          <strong>{displayName}</strong>
          <p>{displayDetail}</p>
        </div>
      </div>

      <div className="profile-stats">
        <div>
          <strong>{boards.length}</strong>
          <span>{boards.length === 1 ? 'quadro' : 'quadros'}</span>
        </div>
        <div>
          <strong>{isDemo ? 'Demo' : 'Google'}</strong>
          <span>modo de acesso</span>
        </div>
      </div>

      <section className="profile-section" aria-label="Estatísticas gerais">
        <div className="section-heading-row">
          <h2>Seu ritmo</h2>
          <button type="button" className="btn btn-outline btn-small" onClick={onOpenFocus}>
            Modo foco
          </button>
        </div>
        <StatsPanel boards={boards} focusHistory={focusHistory} />
      </section>

      <section className="profile-section install-card" aria-label="Instalar aplicativo">
        <h2>FlowBoard no aparelho</h2>
        {installed ? (
          <p>Instalado. Você está usando o FlowBoard como aplicativo.</p>
        ) : canInstall ? (
          <>
            <p>Instale para abrir em tela cheia e acessar mais rápido.</p>
            <button type="button" className="btn btn-primary" onClick={() => void install()}>
              Instalar FlowBoard
            </button>
          </>
        ) : (
          <p>
            No Android, use o menu do navegador e toque em “Instalar aplicativo” ou
            “Adicionar à tela inicial”. No iPhone, use Compartilhar → “Adicionar à Tela de Início”.
          </p>
        )}
        <p className="stats-note">
          Depois de aberto uma vez, o app pode carregar offline. Quadros da nuvem
          continuam precisando de conexão para sincronizar.
        </p>
      </section>

      {isDemo && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => setConfirmingReset(true)}
        >
          Restaurar dados de exemplo
        </button>
      )}

      <button type="button" className="btn btn-ghost btn-sign-out" onClick={onSignOut}>
        Sair
      </button>

      {confirmingReset && (
        <ConfirmDialog
          title="Restaurar dados de exemplo?"
          message="Seus quadros atuais do modo demo serão substituídos pelos quadros de exemplo."
          confirmLabel="Restaurar"
          onConfirm={() => {
            onResetDemoData();
            setConfirmingReset(false);
          }}
          onCancel={() => setConfirmingReset(false)}
        />
      )}
    </main>
  );
}
