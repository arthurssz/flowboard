import { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { BoardList, Label } from '../types';
import { CardItem } from './CardItem';

interface ColumnProps {
  list: BoardList;
  labels: Label[];
  /** Total de cartões da lista sem filtro (para mostrar "2 de 5"). */
  totalCards: number;
  /** Filtro ativo: arrastar pausado e adicionar cartão oculto. */
  filtering?: boolean;
  /** Leitor em quadro compartilhado: sem editar, arrastar ou excluir. */
  readOnly?: boolean;
  highlightDueSoon?: boolean;
  onAddCard: (listId: string, title: string) => void;
  onOpenCard: (cardId: string) => void;
  onRenameList: (listId: string, title: string) => void;
  onDeleteList: (list: BoardList) => void;
}

/**
 * Uma coluna do Kanban. O botão de adicionar cartão fica dentro da
 * coluna: a pessoa já está olhando para a etapa certa.
 */
export function Column({
  list,
  labels,
  totalCards,
  filtering,
  readOnly,
  highlightDueSoon,
  onAddCard,
  onOpenCard,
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
    disabled: filtering || readOnly,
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
    <section
      className={isOver && !filtering && !readOnly ? 'column column-over' : 'column'}
      aria-label={list.title}
    >
      <header className="column-header">
        <h2 className="column-heading">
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
        ) : readOnly ? (
            <span className="column-name column-name-static">{list.title}</span>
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
        </h2>
        <span className="count-badge">
          {filtering && list.cards.length !== totalCards
            ? `${list.cards.length} de ${totalCards}`
            : list.cards.length}
        </span>
        {!readOnly && (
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
        )}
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
              labels={labels}
              done={list.isDone}
              dragDisabled={filtering || readOnly}
              highlightDueSoon={highlightDueSoon}
              onOpen={onOpenCard}
            />
          ))}
          {list.cards.length === 0 && (
            <li className="column-empty">
              {filtering
                ? 'Nenhum cartão neste filtro'
                : readOnly
                  ? 'Nenhum cartão aqui'
                  : 'Arraste um cartão para cá'}
            </li>
          )}
        </ul>
      </SortableContext>

      {!filtering && !readOnly &&
        (adding ? (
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
        ))}
    </section>
  );
}
