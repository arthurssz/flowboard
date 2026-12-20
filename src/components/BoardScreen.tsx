import { useMemo, useRef, useState } from 'react';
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
import type { BoardsStore } from '../store/useBoards';
import type { Board, BoardList, Card } from '../types';
import { CardOverlay } from './CardItem';
import { Column } from './Column';
import { ConfirmDialog } from './ConfirmDialog';

interface BoardScreenProps {
  board: Board;
  store: BoardsStore;
  onBack: () => void;
}

/**
 * Quadro Kanban mobile-first: colunas horizontais com snap, uma em
 * foco e a próxima aparecendo na borda, com indicadores embaixo.
 * Cartões podem ser arrastados com o dedo (segurar e mover) ou mouse.
 */
export function BoardScreen({ board, store, onBack }: BoardScreenProps) {
  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const [activeColumn, setActiveColumn] = useState(0);
  const [addingList, setAddingList] = useState(false);
  const [listDraft, setListDraft] = useState('');
  const [deletingList, setDeletingList] = useState<BoardList | null>(null);
  const [renamingBoard, setRenamingBoard] = useState(false);
  const [boardDraft, setBoardDraft] = useState(board.title);
  const scrollerRef = useRef<HTMLDivElement>(null);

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

  const totalCards = useMemo(
    () => board.lists.reduce((sum, list) => sum + list.cards.length, 0),
    [board],
  );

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
    if (!over) return;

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
    if (!over || active.id === over.id) return;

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
          <p className="screen-subtitle">
            {totalCards} {totalCards === 1 ? 'tarefa' : 'tarefas'} · deslize para ver
            as etapas
          </p>
        </div>
      </header>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveCard(null)}
      >
        <div className="kanban-scroller" ref={scrollerRef} onScroll={handleScroll}>
          {board.lists.map((list) => (
            <Column
              key={list.id}
              list={list}
              onAddCard={(listId, title) => store.addCard(board.id, listId, title)}
              onRenameCard={(cardId, title) =>
                store.updateCardTitle(board.id, cardId, title)
              }
              onDeleteCard={(cardId) => store.deleteCard(board.id, cardId)}
              onRenameList={(listId, title) => store.renameList(board.id, listId, title)}
              onDeleteList={requestDeleteList}
            />
          ))}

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
        </div>

        <DragOverlay>{activeCard ? <CardOverlay card={activeCard} /> : null}</DragOverlay>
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
          }, que também serão apagados.`}
          confirmLabel="Excluir lista"
          onConfirm={() => {
            store.deleteList(board.id, deletingList.id);
            setDeletingList(null);
          }}
          onCancel={() => setDeletingList(null)}
        />
      )}
    </main>
  );
}
