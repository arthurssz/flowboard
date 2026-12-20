import { useMemo, useState } from 'react';
import type { BoardTemplate } from '../data/templates';
import { boardDueAlerts } from '../lib/dates';
import { canDeleteBoard, canDeleteCloudBoard } from '../lib/permissions';
import { boardProgress, type BoardsStore } from '../store/useBoards';
import { ROLE_LABELS, type Board } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { NewBoardDialog } from './NewBoardDialog';

interface BoardsScreenProps {
  store: BoardsStore;
  userName: string | null;
  onOpenBoard: (boardId: string) => void;
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function updatedLabel(board: Board): string {
  const updated = new Date(board.updatedAt);
  const today = new Date();
  const sameDay = updated.toDateString() === today.toDateString();
  if (sameDay) return 'atualizado hoje';
  return `atualizado em ${updated.toLocaleDateString('pt-BR')}`;
}

/**
 * "Meus quadros": busca no topo, progresso visível em cada quadro e
 * criação ao alcance do polegar.
 */
export function BoardsScreen({ store, userName, onOpenBoard }: BoardsScreenProps) {
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Board | null>(null);

  const visibleBoards = useMemo(() => {
    const term = search.trim().toLowerCase();
    const sorted = [...store.boards].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
    if (!term) return sorted;
    return sorted.filter(
      (board) =>
        board.title.toLowerCase().includes(term) ||
        board.labels.some((label) => label.name.toLowerCase().includes(term)) ||
        board.lists.some((list) =>
          list.cards.some(
            (card) =>
              card.title.toLowerCase().includes(term) ||
              card.description.toLowerCase().includes(term),
          ),
        ),
    );
  }, [store.boards, search]);

  function handleCreate(template: BoardTemplate, title: string) {
    const boardId = store.createBoard(template, title);
    setCreating(false);
    onOpenBoard(boardId);
  }

  return (
    <main className="screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">Meus quadros</h1>
          <p className="screen-subtitle">
            {greeting()}
            {userName ? `, ${userName}` : ''}
          </p>
        </div>
        <div className="avatar" aria-hidden="true">
          {(userName ?? 'F').charAt(0).toUpperCase()}
        </div>
      </header>

      {store.migrationOffer && (
        <div className="migration-banner" role="status">
          <p>
            <strong>Enviar seus quadros deste aparelho para a conta?</strong>
            <span>
              {store.migrationOffer.count}{' '}
              {store.migrationOffer.count === 1 ? 'quadro local' : 'quadros locais'}{' '}
              serão copiados para a nuvem. Os originais continuam no aparelho.
            </span>
          </p>
          <div className="conflict-actions">
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={store.acceptMigration}
            >
              Enviar para a conta
            </button>
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={store.dismissMigration}
            >
              Agora não
            </button>
          </div>
        </div>
      )}

      <div className="search-box">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" strokeWidth="2" />
          <path d="M20 20l-3.8-3.8" fill="none" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          placeholder="Buscar quadro ou tarefa…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Buscar quadro ou tarefa"
        />
      </div>

      {store.loading ? (
        <div className="empty-state">
          <p>Carregando seus quadros da nuvem…</p>
        </div>
      ) : visibleBoards.length === 0 ? (
        <div className="empty-state">
          <p>
            {search
              ? `Nenhum quadro ou tarefa com “${search}”.`
              : 'Nenhum quadro ainda. Crie o primeiro!'}
          </p>
        </div>
      ) : (
        <ul className="board-list">
          {visibleBoards.map((board) => {
            const { total, percent } = boardProgress(board);
            const alerts = boardDueAlerts(board);
            return (
              <li key={board.id} className="board-card">
                <button
                  type="button"
                  className="board-card-main"
                  onClick={() => onOpenBoard(board.id)}
                >
                  <span className="board-card-top">
                    <strong>{board.title}</strong>
                    <span className="badge">{percent}%</span>
                  </span>
                  <span className="board-card-meta">
                    {total} {total === 1 ? 'tarefa' : 'tarefas'} · {updatedLabel(board)}
                    {store.roleFor(board.id) &&
                      store.roleFor(board.id) !== 'owner' &&
                      ` · compartilhado com você (${ROLE_LABELS[store.roleFor(board.id)!].toLowerCase()})`}
                  </span>
                  {alerts.total > 0 && (
                    <span className="board-due-badge">
                      {alerts.overdue > 0
                        ? `${alerts.overdue} atrasada${alerts.overdue > 1 ? 's' : ''}`
                        : `${alerts.today} vence${alerts.today > 1 ? 'm' : ''} hoje`}
                      {alerts.overdue > 0 && alerts.today > 0
                        ? ` · ${alerts.today} vence${alerts.today > 1 ? 'm' : ''} hoje`
                        : ''}
                    </span>
                  )}
                  <span className="progress" aria-hidden="true">
                    <span style={{ width: `${percent}%` }} />
                  </span>
                </button>
                {(store.cloud ? canDeleteCloudBoard(store.roleFor(board.id)) : canDeleteBoard(store.roleFor(board.id))) && (
                <button
                  type="button"
                  className="icon-button board-delete"
                  aria-label={`Excluir quadro ${board.title}`}
                  onClick={() => setDeleting(board)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m3 0l-.8 12.2A2 2 0 0115.2 21H8.8a2 2 0 01-2-1.8L6 7"
                      fill="none"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <button
        type="button"
        className="btn btn-primary btn-new-board"
        onClick={() => setCreating(true)}
      >
        + Novo quadro
      </button>

      {creating && (
        <NewBoardDialog onCreate={handleCreate} onCancel={() => setCreating(false)} />
      )}

      {deleting && (
        <ConfirmDialog
          title={`Excluir “${deleting.title}”?`}
          message="O quadro e todos os cartões dele serão apagados. Essa ação não pode ser desfeita."
          confirmLabel="Excluir quadro"
          onConfirm={() => {
            store.deleteBoard(deleting.id);
            setDeleting(null);
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </main>
  );
}
