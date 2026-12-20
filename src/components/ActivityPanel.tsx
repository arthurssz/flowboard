import { relativeTime } from '../lib/dates';
import type { BoardsStore } from '../store/useBoards';
import type { Board } from '../types';
import { useModalDialog } from '../hooks/useModalDialog';

interface ActivityPanelProps {
  board: Board;
  store: BoardsStore;
  onClose: () => void;
}

const DOT_COLORS: Record<string, string> = {
  board_created: '#6d28d9',
  member_joined: '#1d4ed8',
  invite_created: '#1d4ed8',
  card_created: '#7c3aed',
  card_moved: '#7c3aed',
  card_commented: '#0f766e',
  card_deleted: '#98a2b3',
};

/** Histórico de atividades do quadro (Etapa 3, tela aprovada). */
export function ActivityPanel({ board, store, onClose }: ActivityPanelProps) {
  const entries = store.activityFor(board.id);
  const collaboration = store.collaborationStateFor(board.id);
  const dialogRef = useModalDialog<HTMLDivElement>(onClose);

  return (
    <div ref={dialogRef} tabIndex={-1} className="overlay" role="dialog" aria-modal="true" aria-label={`Atividades de ${board.title}`}>
      <div className="sheet sheet-share">
        <header className="share-header">
          <div>
            <h2 className="sheet-title">Atividades</h2>
            <p className="share-subtitle">{board.title}</p>
          </div>
          {store.realtimeState === 'subscribed' && (
            <span className="live-badge">● Tempo real</span>
          )}
          <button type="button" className="icon-button" aria-label="Fechar" data-autofocus onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" fill="none" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {collaboration.activity === 'loading' ? (
          <div className="empty-state" role="status">
            <p>Carregando atividades…</p>
          </div>
        ) : collaboration.activity === 'error' ? (
          <div className="collab-error" role="alert">
            <p>{collaboration.errors.activity}</p>
            <button type="button" className="btn btn-outline btn-small" onClick={() => store.loadCollaboration(board.id)}>
              Tentar novamente
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="empty-state">
            <p>Nenhuma atividade registrada ainda neste quadro.</p>
          </div>
        ) : (
          <ul className="activity-list">
            {entries.map((entry) => (
              <li key={entry.id} className="activity-row">
                <span
                  className="activity-dot"
                  style={{ background: DOT_COLORS[entry.type] ?? '#7c3aed' }}
                  aria-hidden="true"
                />
                <div>
                  <p>
                    <strong>{entry.actorName}</strong> {entry.message}
                  </p>
                  <span>{relativeTime(entry.createdAt)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
