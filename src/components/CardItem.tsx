import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Card } from '../types';

interface CardItemProps {
  card: Card;
  listId: string;
  done?: boolean;
  onRename: (cardId: string, title: string) => void;
  onDelete: (cardId: string) => void;
}

/**
 * Cartão do Kanban: arrastável (mouse e toque) e editável ao tocar.
 * O detalhe completo (descrição, prazo, checklist) chega na Etapa 2.
 */
export function CardItem({ card, listId, done, onRename, onDelete }: CardItemProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(card.title);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id, data: { type: 'card', listId } });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  function save() {
    if (draft.trim()) onRename(card.id, draft);
    setEditing(false);
  }

  if (editing) {
    return (
      <li className="card card-editing">
        <textarea
          className="card-input"
          value={draft}
          rows={3}
          maxLength={200}
          autoFocus
          aria-label="Título do cartão"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              save();
            }
            if (event.key === 'Escape') setEditing(false);
          }}
        />
        <div className="card-edit-actions">
          <button type="button" className="btn btn-primary btn-small" onClick={save}>
            Salvar
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => setEditing(false)}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-danger-ghost btn-small"
            onClick={() => onDelete(card.id)}
          >
            Excluir
          </button>
        </div>
      </li>
    );
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={isDragging ? 'card card-dragging' : 'card'}
      {...attributes}
      {...listeners}
      onClick={() => {
        setDraft(card.title);
        setEditing(true);
      }}
    >
      {card.label && (
        <span className={done ? 'card-label card-label-done' : 'card-label'}>
          {card.label}
        </span>
      )}
      <span className={done ? 'card-title card-title-done' : 'card-title'}>
        {card.title}
      </span>
    </li>
  );
}

/** Versão visual do cartão enquanto ele é arrastado. */
export function CardOverlay({ card }: { card: Card }) {
  return (
    <div className="card card-overlay">
      {card.label && <span className="card-label">{card.label}</span>}
      <span className="card-title">{card.title}</span>
    </div>
  );
}
