import { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { BoardList } from '../types';
import { CardItem } from './CardItem';

interface ColumnProps {
  list: BoardList;
  onAddCard: (listId: string, title: string) => void;
  onRenameCard: (cardId: string, title: string) => void;
  onDeleteCard: (cardId: string) => void;
  onRenameList: (listId: string, title: string) => void;
  onDeleteList: (list: BoardList) => void;
}

/**
 * Uma coluna do Kanban. O botão de adicionar cartão fica dentro da
 * coluna: a pessoa já está olhando para a etapa certa.
 */
export function Column({
  list,
  onAddCard,
  onRenameCard,
  onDeleteCard,
  onRenameList,
  onDeleteList,
}: ColumnProps) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(list.title);

  const { setNodeRef, isOver } = useDroppable({
    id: `list:${list.id}`,
    data: { type: 'list', listId: list.id },
  });

  function submitCard() {
    if (!draft.trim()) return;
    onAddCard(list.id, draft);
    setDraft('');
    // Continua aberto para adicionar vários cartões seguidos.
  }

  function submitRename() {
    if (nameDraft.trim()) onRenameList(list.id, nameDraft);
    setRenaming(false);
  }

  return (
    <section className={isOver ? 'column column-over' : 'column'} aria-label={list.title}>
      <header className="column-header">
        {renaming ? (
          <input
            className="column-name-input"
            value={nameDraft}
            maxLength={40}
            autoFocus
            aria-label="Nome da lista"
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={submitRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submitRename();
              if (event.key === 'Escape') setRenaming(false);
            }}
          />
        ) : (
          <button
            type="button"
            className="column-name"
            title="Renomear lista"
            onClick={() => {
              setNameDraft(list.title);
              setRenaming(true);
            }}
          >
            {list.title}
          </button>
        )}
        <span className="count-badge">{list.cards.length}</span>
        <button
          type="button"
          className="icon-button column-delete"
          aria-label={`Excluir lista ${list.title}`}
          onClick={() => onDeleteList(list)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M6 6l12 12M18 6L6 18"
              fill="none"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </header>

      <SortableContext
        items={list.cards.map((card) => card.id)}
        strategy={verticalListSortingStrategy}
      >
        <ul ref={setNodeRef} className="card-list">
          {list.cards.map((card) => (
            <CardItem
              key={card.id}
              card={card}
              listId={list.id}
              done={list.isDone}
              onRename={onRenameCard}
              onDelete={onDeleteCard}
            />
          ))}
          {list.cards.length === 0 && (
            <li className="column-empty">Arraste um cartão para cá</li>
          )}
        </ul>
      </SortableContext>

      {adding ? (
        <div className="add-card-form">
          <textarea
            className="card-input"
            placeholder="O que precisa ser feito?"
            value={draft}
            rows={2}
            maxLength={200}
            autoFocus
            aria-label={`Novo cartão em ${list.title}`}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                submitCard();
              }
              if (event.key === 'Escape') setAdding(false);
            }}
          />
          <div className="card-edit-actions">
            <button type="button" className="btn btn-primary btn-small" onClick={submitCard}>
              Adicionar
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => setAdding(false)}
            >
              Fechar
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="add-card-button" onClick={() => setAdding(true)}>
          + Adicionar cartão
        </button>
      )}
    </section>
  );
}
