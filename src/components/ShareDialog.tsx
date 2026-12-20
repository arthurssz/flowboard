import { useState } from 'react';
import { canManageMembers } from '../lib/permissions';
import type { BoardsStore } from '../store/useBoards';
import { ROLE_LABELS, type Board, type BoardRole } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { useModalDialog } from '../hooks/useModalDialog';

interface ShareDialogProps {
  board: Board;
  store: BoardsStore;
  currentUserId: string;
  onClose: () => void;
}

const AVATAR_COLORS = ['#6d28d9', '#0f766e', '#1d4ed8', '#be185d', '#15803d'];

export function avatarColor(seed: string): string {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/**
 * Compartilhar quadro (Etapa 3, tela aprovada): convite por e-mail
 * ou link, lista de membros com papéis e convites pendentes.
 * Só o dono gerencia; editor/leitor veem quem participa.
 */
export function ShareDialog({ board, store, currentUserId, onClose }: ShareDialogProps) {
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<BoardRole, 'owner'>>('editor');
  const [link, setLink] = useState<{ url: string; inviteId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ userId: string; name: string } | null>(
    null,
  );

  const role = store.roleFor(board.id);
  const manage = canManageMembers(role);
  const members = store.membersFor(board.id);
  const invites = store.invitesFor(board.id);
  const collaboration = store.collaborationStateFor(board.id);
  const dialogRef = useModalDialog<HTMLDivElement>(onClose);

  async function copyLink(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice('Link copiado. Envie para quem você quer convidar.');
    } catch {
      setNotice('Copie o link abaixo e envie para quem você quer convidar.');
    }
  }

  async function inviteByEmail() {
    const clean = email.trim();
    if (!clean || busy) return;
    setBusy(true);
    const created = await store.invite(board.id, inviteRole, clean);
    setBusy(false);
    if (created) {
      setEmail('');
      setLink({ url: created.link, inviteId: created.inviteId });
      setNotice(
        `Convite criado para ${clean}. A pessoa precisa entrar com esse e-mail e aceitar explicitamente. Você também pode enviar o link abaixo.`,
      );
    }
  }

  async function inviteByLink() {
    if (busy) return;
    setBusy(true);
    const created = await store.invite(board.id, inviteRole, null);
    setBusy(false);
    if (created) {
      setLink({ url: created.link, inviteId: created.inviteId });
      await copyLink(created.link);
    }
  }

  return (
    <div ref={dialogRef} tabIndex={-1} className="overlay" role="dialog" aria-modal="true" aria-label={`Compartilhar ${board.title}`}>
      <div className="sheet sheet-share">
        <header className="share-header">
          <div>
            <h2 className="sheet-title">{board.title}</h2>
            <p className="share-subtitle">
              {collaboration.members === 'loading'
                ? 'Carregando quem participa…'
                : collaboration.members === 'error'
                  ? 'Não consegui carregar quem participa'
                  : members.length === 1
                  ? 'Só você por enquanto'
                  : `Compartilhado com ${members.length - 1} ${
                      members.length - 1 === 1 ? 'pessoa' : 'pessoas'
                    }`}
            </p>
          </div>
          <button type="button" className="icon-button" aria-label="Fechar" data-autofocus onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" fill="none" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {collaboration.members === 'error' && (
          <div className="collab-error" role="alert">
            <p>{collaboration.errors.members}</p>
            <button type="button" className="btn btn-outline btn-small" onClick={() => store.loadCollaboration(board.id)}>
              Tentar novamente
            </button>
          </div>
        )}

        {manage ? (
          <>
            <h3 className="detail-section">Convidar por e-mail</h3>
            <input
              type="email"
              className="text-input"
              placeholder="email@exemplo.com"
              value={email}
              aria-label="E-mail da pessoa convidada"
              onChange={(event) => setEmail(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void inviteByEmail();
              }}
            />
            <div className="segmented share-role-picker" role="group" aria-label="Papel do convite">
              {(['editor', 'viewer'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={
                    inviteRole === option
                      ? 'segmented-item segmented-active'
                      : 'segmented-item'
                  }
                  aria-pressed={inviteRole === option}
                  onClick={() => setInviteRole(option)}
                >
                  {ROLE_LABELS[option]}
                  {option === 'viewer' ? ' (só vê)' : ' (edita)'}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !email.trim()}
              onClick={() => void inviteByEmail()}
            >
              {busy ? 'Criando convite…' : `Enviar convite como ${ROLE_LABELS[inviteRole].toLowerCase()}`}
            </button>
            <button
              type="button"
              className="btn btn-outline share-link-button"
              disabled={busy}
              onClick={() => void inviteByLink()}
            >
              Copiar link de convite
            </button>
            {link && (
              <input
                className="text-input share-link-input"
                value={link.url}
                readOnly
                aria-label="Link de convite"
                onFocus={(event) => event.target.select()}
              />
            )}
            {notice && (
              <p className="login-notice" role="status">
                {notice}
              </p>
            )}
          </>
        ) : (
          <>
          <p className="share-note">
            Você participa como {role ? ROLE_LABELS[role].toLowerCase() : 'membro'}.
            Só o dono do quadro pode convidar e mudar papéis.
          </p>
          {role !== 'owner' && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void store.leaveBoard(board.id).then((left) => left && onClose())}
            >
              Sair deste quadro
            </button>
          )}
          </>
        )}

        <h3 className="detail-section">Quem tem acesso</h3>
        <ul className="member-list">
          {members.map((member) => (
            <li key={member.userId} className="member-row">
              <span
                className="avatar member-avatar"
                style={{ background: avatarColor(member.userId) }}
                aria-hidden="true"
              >
                {member.name.charAt(0).toUpperCase()}
              </span>
              <span className="member-info">
                <strong>
                  {member.name}
                  {member.userId === currentUserId ? ' (você)' : ''}
                </strong>
              </span>
              {manage && member.role !== 'owner' ? (
                <>
                  <select
                    className="role-select"
                    value={member.role}
                    aria-label={`Papel de ${member.name}`}
                    onChange={(event) =>
                      store.changeMemberRole(
                        board.id,
                        member.userId,
                        event.target.value as BoardRole,
                      )
                    }
                  >
                    <option value="editor">Editor</option>
                    <option value="viewer">Leitor</option>
                  </select>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Remover ${member.name} do quadro`}
                    onClick={() =>
                      setRemoving({ userId: member.userId, name: member.name })
                    }
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" fill="none" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </button>
                </>
              ) : (
                <span className="role-badge">{ROLE_LABELS[member.role]}</span>
              )}
            </li>
          ))}
        </ul>

        {manage && collaboration.invites === 'loading' && (
          <p className="share-note" role="status">Carregando convites pendentes…</p>
        )}
        {manage && collaboration.invites === 'error' && (
          <div className="collab-error" role="alert">
            <p>{collaboration.errors.invites}</p>
            <button type="button" className="btn btn-outline btn-small" onClick={() => store.loadCollaboration(board.id)}>
              Tentar novamente
            </button>
          </div>
        )}
        {manage && collaboration.invites === 'ready' && invites.length === 0 && (
          <p className="share-note">Nenhum convite pendente.</p>
        )}
        {manage && invites.length > 0 && (
          <>
            <h3 className="detail-section">Convites pendentes</h3>
            <ul className="member-list">
              {invites.map((invite) => (
                <li key={invite.id} className="member-row">
                  <span className="avatar member-avatar member-avatar-pending" aria-hidden="true">
                    ?
                  </span>
                  <span className="member-info">
                    <strong>{invite.email ?? 'Link de convite'}</strong>
                    <span>
                      {ROLE_LABELS[invite.role]} · expira em{' '}
                      {new Date(invite.expiresAt).toLocaleDateString('pt-BR')}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small share-revoke"
                    onClick={() =>
                        void store.revokeInvite(board.id, invite.id).then((revoked) => {
                          if (revoked && link?.inviteId === invite.id) {
                            setLink(null);
                            setNotice('Convite revogado. O link exibido foi removido desta tela.');
                          }
                        })
                      }
                  >
                    Revogar
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {removing && (
        <ConfirmDialog
          title={`Remover ${removing.name}?`}
          message="A pessoa perde o acesso a este quadro imediatamente."
          confirmLabel="Remover"
          onConfirm={() => {
            store.removeMember(board.id, removing.userId);
            setRemoving(null);
          }}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
