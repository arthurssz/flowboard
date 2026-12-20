import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { boardDueAlerts, dueInfo } from '../lib/dates';
import { dragAnnouncements, DRAG_SCREEN_READER_INSTRUCTIONS } from '../lib/dragAnnouncements';
import { isReadOnly, isReadOnlyCloud } from '../lib/permissions';
import type { BoardsStore } from '../store/useBoards';
import {
  LABEL_COLORS,
  type Board,
  type BoardList,
  type Card,
  ROLE_LABELS,
  type CurrentUser,
} from '../types';
import { CardOverlay } from './CardItem';
import { Column } from './Column';
import { ConfirmDialog } from './ConfirmDialog';
import type { FocusSessionRecord } from '../lib/stats';

// Painéis e detalhe só baixam quando abertos; avatarColor é pequeno e
// continua disponível sem puxar o diálogo inteiro de compartilhamento.
const ActivityPanel = lazy(() =>
  import('./ActivityPanel').then((module) => ({ default: module.ActivityPanel })),
);
const AutomationsPanel = lazy(() =>
  import('./AutomationsPanel').then((module) => ({ default: module.AutomationsPanel })),
);
const CardDetail = lazy(() =>
  import('./CardDetail').then((module) => ({ default: module.CardDetail })),
);
const ShareDialog = lazy(() =>
  import('./ShareDialog').then((module) => ({ default: module.ShareDialog })),
);
const StatsPanel = lazy(() =>
  import('./StatsPanel').then((module) => ({ default: module.StatsPanel })),
);

function avatarColor(userId: string): string {
  const colors = ['#6d28d9', '#0f766e', '#1d4ed8', '#be185d', '#15803d'];
  let hash = 0;
  for (const char of userId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length];
}

interface BoardScreenProps {
  board: Board;
  store: BoardsStore;
  currentUser: CurrentUser;
  focusHistory: FocusSessionRecord[];
  initialCardId?: string;
  onBack: () => void;
  onStartFocus: (boardId: string, cardId?: string) => void;
}

interface BoardFilter {
  query: string;
  onlyDue: boolean;
  onlyHigh: boolean;
  labelId: string | null;
}

const EMPTY_FILTER: BoardFilter = {
  query: '',
  onlyDue: false,
  onlyHigh: false,
  labelId: null,
};

/**
 * Quadro Kanban mobile-first: colunas horizontais com snap, uma em
 * foco e a próxima aparecendo na borda, com indicadores embaixo.
 * Cartões podem ser arrastados com o dedo (segurar e mover) ou mouse,
 * e ao tocar abrem o detalhe completo (Etapa 2).
 *
 * Com busca/filtro ativo, o arrastar pausa: reordenar uma lista
 * filtrada geraria posições confusas nos cartões ocultos. A barra
 * de filtros avisa isso e limpar o filtro reativa o arrastar.
 */
export function BoardScreen({ board, store, currentUser, focusHistory, initialCardId, onBack, onStartFocus }: BoardScreenProps) {
  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const [activeColumn, setActiveColumn] = useState(0);
  const [addingList, setAddingList] = useState(false);
  const [listDraft, setListDraft] = useState('');
  const [deletingList, setDeletingList] = useState<BoardList | null>(null);
  const [renamingBoard, setRenamingBoard] = useState(false);
  const [boardDraft, setBoardDraft] = useState(board.title);
  const [filter, setFilter] = useState<BoardFilter>(EMPTY_FILTER);
  const [openCardId, setOpenCardId] = useState<string | null>(initialCardId ?? null);
  const [sharing, setSharing] = useState(false);
  const [showingActivity, setShowingActivity] = useState(false);
  const [showingStats, setShowingStats] = useState(false);
  const [showingAutomations, setShowingAutomations] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const role = store.roleFor(board.id);
  const readOnly = store.cloud ? isReadOnlyCloud(role) : isReadOnly(role);
  const members = store.membersFor(board.id);
  const hasConflict = store.conflictFor(board.id);

  // Na nuvem, carrega membros/atividades ao abrir o quadro.
  useEffect(() => {
    if (store.cloud) store.loadCollaboration(board.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.id, store.cloud]);

  // Toque: segurar um instante antes de arrastar, para a rolagem da
  // tela continuar funcionando com um deslize rápido.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const filtering =
    filter.query.trim() !== '' ||
    filter.onlyDue ||
    filter.onlyHigh ||
    filter.labelId !== null;

  const totalCards = useMemo(
    () => board.lists.reduce((sum, list) => sum + list.cards.length, 0),
    [board],
  );

  const alerts = useMemo(() => boardDueAlerts(board), [board]);

  const visibleLists = useMemo<BoardList[]>(() => {
    if (!filtering) return board.lists;
    const term = filter.query.trim().toLowerCase();
    return board.lists.map((list) => ({
      ...list,
      cards: list.cards.filter((card) => {
        if (
          term &&
          !card.title.toLowerCase().includes(term) &&
          !card.description.toLowerCase().includes(term)
        ) {
          return false;
        }
        if (filter.onlyDue) {
          if (list.isDone || !card.dueDate) return false;
          if (!dueInfo(card.dueDate).urgent) return false;
        }
        if (filter.onlyHigh && card.priority !== 'high') return false;
        if (filter.labelId && !card.labelIds.includes(filter.labelId)) return false;
        return true;
      }),
    }));
  }, [board, filter, filtering]);

  const visibleCount = visibleLists.reduce(
    (sum, list) => sum + list.cards.length,
    0,
  );

  const openCard = useMemo(() => {
    if (!openCardId) return null;
    for (const list of board.lists) {
      const card = list.cards.find((item) => item.id === openCardId);
      if (card) return { card, list };
    }
    return null;
  }, [board, openCardId]);

  function findList(cardId: string): BoardList | undefined {
    return board.lists.find((list) =>
      list.cards.some((card) => card.id === cardId),
    );
  }

  function handleDragStart(event: DragStartEvent) {
    const list = findList(String(event.active.id));
    const card = list?.cards.find((item) => item.id === event.active.id);
    setActiveCard(card ?? null);
  }

  /**
   * Ao passar sobre outra coluna, o cartão já muda de lista —
   * o retorno visual é imediato, como nos apps de Kanban conhecidos.
   */
  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over || filtering || readOnly) return;

    const cardId = String(active.id);
    const fromList = findList(cardId);
    if (!fromList) return;

    const overData = over.data.current as
      | { type?: string; listId?: string }
      | undefined;
    const toListId = overData?.listId;
    if (!toListId || toListId === fromList.id) return;

    const toList = board.lists.find((list) => list.id === toListId);
    if (!toList) return;

    const overIndex = toList.cards.findIndex((card) => card.id === over.id);
    const toIndex = overIndex >= 0 ? overIndex : toList.cards.length;
    store.moveCard(board.id, cardId, toListId, toIndex);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveCard(null);
    if (!over || active.id === over.id || filtering || readOnly) return;

    const cardId = String(active.id);
    const list = findList(cardId);
    if (!list) return;

    const toIndex = list.cards.findIndex((card) => card.id === over.id);
    if (toIndex >= 0) {
      store.moveCard(board.id, cardId, list.id, toIndex);
    }
  }

  function handleScroll() {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const firstColumn = scroller.querySelector('.column');
    if (!firstColumn) return;
    const step = firstColumn.clientWidth + 12;
    const index = Math.round(scroller.scrollLeft / step);
    setActiveColumn(Math.max(0, Math.min(index, board.lists.length - 1)));
  }

  function goToColumn(index: number) {
    const scroller = scrollerRef.current;
    const column = scroller?.querySelectorAll('.column')[index];
    column?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  }

  function submitList() {
    if (!listDraft.trim()) return;
    store.addList(board.id, listDraft);
    setListDraft('');
    setAddingList(false);
  }

  function requestDeleteList(list: BoardList) {
    if (list.cards.length === 0) {
      store.deleteList(board.id, list.id);
    } else {
      setDeletingList(list);
    }
  }

  const alertText =
    alerts.overdue > 0 && alerts.today > 0
      ? `${alerts.overdue} atrasada${alerts.overdue > 1 ? 's' : ''} · ${alerts.today} vence${alerts.today > 1 ? 'm' : ''} hoje`
      : alerts.overdue > 0
        ? `${alerts.overdue} tarefa${alerts.overdue > 1 ? 's atrasadas' : ' atrasada'}`
        : `${alerts.today} tarefa${alerts.today > 1 ? 's vencem' : ' vence'} hoje`;

  return (
    <main className="screen screen-board">
      <header className="screen-header">
        <button type="button" className="icon-button back-button" onClick={onBack} aria-label="Voltar para meus quadros">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M15 5l-7 7 7 7"
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <div className="board-heading">
          <h1 className="board-heading-title">
          {renamingBoard ? (
            <input
              className="board-title-input"
              value={boardDraft}
              maxLength={60}
              autoFocus
              aria-label="Nome do quadro"
              onChange={(event) => setBoardDraft(event.target.value)}
              onBlur={() => {
                store.renameBoard(board.id, boardDraft);
                setRenamingBoard(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  store.renameBoard(board.id, boardDraft);
                  setRenamingBoard(false);
                }
                if (event.key === 'Escape') setRenamingBoard(false);
              }}
            />
          ) : readOnly ? (
            <span className="board-title board-title-static">{board.title}</span>
          ) : (
            <button
              type="button"
              className="board-title"
              title="Renomear quadro"
              onClick={() => {
                setBoardDraft(board.title);
                setRenamingBoard(true);
              }}
            >
              {board.title}
            </button>
          )}
          </h1>
          <p className="screen-subtitle">
            {totalCards} {totalCards === 1 ? 'tarefa' : 'tarefas'}
            {role ? ` · você é ${ROLE_LABELS[role].toLowerCase()}` : ' · deslize para ver as etapas'}
          </p>
        </div>
        {store.cloud && (
          <div className="board-header-actions">
            {members.length > 0 && (
              <button
                type="button"
                className="member-avatars"
                aria-label="Quem participa do quadro"
                onClick={() => setSharing(true)}
              >
                {members.slice(0, 3).map((member) => (
                  <span
                    key={member.userId}
                    className="avatar member-avatar"
                    style={{ background: avatarColor(member.userId) }}
                    aria-hidden="true"
                  >
                    {member.name.charAt(0).toUpperCase()}
                  </span>
                ))}
                {members.length > 3 && (
                  <span className="avatar member-avatar member-avatar-more" aria-hidden="true">
                    +{members.length - 3}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline btn-small board-share-button"
              onClick={() => {
                store.loadCollaboration(board.id);
                setSharing(true);
              }}
            >
              Compartilhar
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Histórico de atividades"
              onClick={() => {
                store.loadCollaboration(board.id);
                setShowingActivity(true);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9" fill="none" strokeWidth="2" />
                <path d="M12 7v5l3 2" fill="none" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        )}
      </header>

      {hasConflict && (
        <div className="conflict-banner" role="alert">
          <p>
            <strong>Este quadro mudou em outro aparelho.</strong> Suas edições
            ainda não salvas estão aqui — escolha qual versão manter.
          </p>
          <div className="conflict-actions">
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={() => store.resolveConflict(board.id, true)}
            >
              Manter a minha
            </button>
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={() => store.resolveConflict(board.id, false)}
            >
              Usar a da nuvem
            </button>
          </div>
        </div>
      )}

      <div className="board-tools">
        {alerts.total > 0 && !filter.onlyDue && (
          <button
            type="button"
            className="due-alert"
            onClick={() => setFilter((current) => ({ ...current, onlyDue: true }))}
          >
            <strong>{alertText}</strong>
            <span>Toque para ver só elas</span>
          </button>
        )}

        <div className="board-action-row" aria-label="Ferramentas do quadro">
          <button type="button" className="btn btn-outline btn-small" onClick={() => setShowingStats(true)}>
            Estatísticas
          </button>
          <button type="button" className="btn btn-outline btn-small" onClick={() => setShowingAutomations(true)}>
            Automações
          </button>
          <button
            type="button"
            className="btn btn-outline btn-small"
onClick={() => onStartFocus(board.id)}
          >
            Foco
          </button>
        </div>

        <div className="search-box board-search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" fill="none" strokeWidth="2" />
            <path d="M20 20l-3.8-3.8" fill="none" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            placeholder="Buscar neste quadro…"
            value={filter.query}
            aria-label="Buscar neste quadro"
            onChange={(event) =>
              setFilter((current) => ({ ...current, query: event.target.value }))
            }
          />
        </div>

        <div className="filter-row" role="group" aria-label="Filtros do quadro">
          <button
            type="button"
            className={!filtering ? 'filter-chip filter-chip-active' : 'filter-chip'}
            aria-pressed={!filtering}
            onClick={() => setFilter(EMPTY_FILTER)}
          >
            Todas
          </button>
          <button
            type="button"
            className={filter.onlyDue ? 'filter-chip filter-chip-active' : 'filter-chip'}
            aria-pressed={filter.onlyDue}
            onClick={() =>
              setFilter((current) => ({ ...current, onlyDue: !current.onlyDue }))
            }
          >
            Vencendo
          </button>
          <button
            type="button"
            className={filter.onlyHigh ? 'filter-chip filter-chip-active' : 'filter-chip'}
            aria-pressed={filter.onlyHigh}
            onClick={() =>
              setFilter((current) => ({ ...current, onlyHigh: !current.onlyHigh }))
            }
          >
            Alta prioridade
          </button>
          {board.labels.map((label) => {
            const active = filter.labelId === label.id;
            const colors = LABEL_COLORS[label.color];
            return (
              <button
                key={label.id}
                type="button"
                className={active ? 'filter-chip filter-chip-label-active' : 'filter-chip'}
                style={
                  active
                    ? { background: colors.background, color: colors.foreground }
                    : undefined
                }
                aria-pressed={active}
                onClick={() =>
                  setFilter((current) => ({
                    ...current,
                    labelId: active ? null : label.id,
                  }))
                }
              >
                <span
                  className="label-dot"
                  style={{ background: colors.dot }}
                  aria-hidden="true"
                />
                {label.name}
              </button>
            );
          })}
          {filtering && (
            <button
              type="button"
              className="filter-chip filter-chip-clear"
              onClick={() => setFilter(EMPTY_FILTER)}
            >
              Limpar filtros
            </button>
          )}
        </div>

        {filtering && (
          <p className="filter-note" role="status">
            {visibleCount === 0
              ? 'Nenhum cartão com esses filtros.'
              : `${visibleCount} ${visibleCount === 1 ? 'cartão encontrado' : 'cartões encontrados'}.`}{' '}
            Arrastar pausado durante o filtro.
          </p>
        )}
      </div>

      <DndContext
        sensors={sensors}
        accessibility={{
          announcements: dragAnnouncements(board),
          screenReaderInstructions: {
            draggable: DRAG_SCREEN_READER_INSTRUCTIONS,
          },
        }}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveCard(null)}
      >
        <div className="kanban-scroller" ref={scrollerRef} onScroll={handleScroll}>
          {visibleLists.map((list, index) => (
            <Column
              key={list.id}
              list={list}
              labels={board.labels}
              totalCards={board.lists[index].cards.length}
              filtering={filtering}
              readOnly={readOnly}
              highlightDueSoon={board.automations.prioritizeDueSoon}
              onAddCard={(listId, title) => store.addCard(board.id, listId, title)}
              onOpenCard={setOpenCardId}
              onRenameList={(listId, title) => store.renameList(board.id, listId, title)}
              onDeleteList={() => requestDeleteList(board.lists[index])}
            />
          ))}

          {!filtering && !readOnly && (
            <section className="column column-add-list" aria-label="Adicionar lista">
              {addingList ? (
                <div className="add-card-form">
                  <input
                    className="text-input"
                    placeholder="Nome da lista"
                    value={listDraft}
                    maxLength={40}
                    autoFocus
                    aria-label="Nome da nova lista"
                    onChange={(event) => setListDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') submitList();
                      if (event.key === 'Escape') setAddingList(false);
                    }}
                  />
                  <div className="card-edit-actions">
                    <button type="button" className="btn btn-primary btn-small" onClick={submitList}>
                      Adicionar lista
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-small"
                      onClick={() => setAddingList(false)}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="add-list-button"
                  onClick={() => setAddingList(true)}
                >
                  + Adicionar lista
                </button>
              )}
            </section>
          )}
        </div>

        <DragOverlay>
          {activeCard ? <CardOverlay card={activeCard} labels={board.labels} /> : null}
        </DragOverlay>
      </DndContext>

      <div className="column-dots" aria-label="Etapas do quadro">
        {board.lists.map((list, index) => (
          <button
            key={list.id}
            type="button"
            className={index === activeColumn ? 'dot dot-active' : 'dot'}
            aria-label={`Ir para a lista ${list.title}`}
            onClick={() => goToColumn(index)}
          />
        ))}
      </div>

      {deletingList && (
        <ConfirmDialog
          title={`Excluir a lista “${deletingList.title}”?`}
          message={`Ela tem ${deletingList.cards.length} ${
            deletingList.cards.length === 1 ? 'cartão' : 'cartões'
          }, que também serão apagados. Você terá alguns segundos para desfazer.`}
          confirmLabel="Excluir lista"
          onConfirm={() => {
            store.deleteList(board.id, deletingList.id);
            setDeletingList(null);
          }}
          onCancel={() => setDeletingList(null)}
        />
      )}

      {openCard && (
        <Suspense fallback={null}>
        <CardDetail
          card={openCard.card}
          lists={board.lists}
          currentListId={openCard.list.id}
          onMoveCard={(toListId, toIndex) =>
            store.moveCard(board.id, openCard.card.id, toListId, toIndex)
          }
          listTitle={openCard.list.title}
          listDone={openCard.list.isDone}
          labels={board.labels}
          currentUser={currentUser}
          onUpdate={(patch) => store.updateCard(board.id, openCard.card.id, patch)}
          onDelete={() => {
            store.deleteCard(board.id, openCard.card.id);
            setOpenCardId(null);
          }}
          onCreateLabel={(name, color) => store.createLabel(board.id, name, color)}
          onDeleteLabel={(labelId) => {
            if (filter.labelId === labelId) {
              setFilter((current) => ({ ...current, labelId: null }));
            }
            store.deleteLabel(board.id, labelId);
          }}
          onClose={() => setOpenCardId(null)}
          onStartFocus={() => onStartFocus(board.id, openCard.card.id)}
          readOnly={readOnly}
        />
        </Suspense>
      )}
      {showingStats && (
        <Suspense fallback={null}>
        <StatsPanel
          boards={[board]}
          board={board}
          focusHistory={focusHistory}
          onClose={() => setShowingStats(false)}
        />
        </Suspense>
      )}

      {showingAutomations && (
        <Suspense fallback={null}>
        <AutomationsPanel
          board={board}
          readOnly={readOnly}
          onChange={(key, enabled) => store.setAutomation(board.id, key, enabled)}
          onClose={() => setShowingAutomations(false)}
        />
        </Suspense>
      )}

      {sharing && store.cloud && (
        <Suspense fallback={null}>
        <ShareDialog
          board={board}
          store={store}
          currentUserId={currentUser.id}
          onClose={() => setSharing(false)}
        />
        </Suspense>
      )}

      {showingActivity && store.cloud && (
        <Suspense fallback={null}>
        <ActivityPanel
          board={board}
          store={store}
          onClose={() => setShowingActivity(false)}
        />
        </Suspense>
      )}
    </main>
  );
}
