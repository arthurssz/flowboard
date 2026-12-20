import { useState } from 'react';
import type { Session } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface ProfileScreenProps {
  session: Session;
  boardCount: number;
  onSignOut: () => void;
  onResetDemoData: () => void;
}

/** Perfil: quem está usando, modo atual e sair. */
export function ProfileScreen({
  session,
  boardCount,
  onSignOut,
  onResetDemoData,
}: ProfileScreenProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);
  const isDemo = session.kind === 'demo';
  const displayName = isDemo ? 'Modo demo' : (session.name ?? 'Sua conta');
  const displayDetail = isDemo
    ? 'Você está explorando sem conta. Os dados ficam só neste aparelho.'
    : (session.email ?? 'Conectado com Google');

  return (
    <main className="screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">Perfil</h1>
          <p className="screen-subtitle">Sua conta no FlowBoard</p>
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
          <strong>{boardCount}</strong>
          <span>{boardCount === 1 ? 'quadro' : 'quadros'}</span>
        </div>
        <div>
          <strong>{isDemo ? 'Demo' : 'Google'}</strong>
          <span>modo de acesso</span>
        </div>
      </div>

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
