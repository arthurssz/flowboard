import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { isDueSoon } from '../lib/automations';
import { dueInfo, todayKey } from '../lib/dates';
import { LABEL_COLORS, PRIORITY_LABELS, type Card, type Label } from '../types';

interface CardFaceProps {
  card: Card;
  labels: Label[];
  done?: boolean;
  highlightDueSoon?: boolean;
}

/** Conteúdo visível do cartão: etiquetas, título e metadados. */
export function CardFace({ card, labels, done, highlightDueSoon }: CardFaceProps) {
  const cardLabels = labels.filter((label) => card.labelIds.includes(label.id));
  const checklistDone = card.checklist.filter((item) => item.done).length;
  const due = card.dueDate ? dueInfo(card.dueDate, done) : null;

  const hasMeta = due !== null || card.checklist.length > 0 || card.comments.length > 0;

  return (
    <>
      {(cardLabels.length > 0 || card.priority) && (
        <span className="card-chips">
          {cardLabels.map((label) => (
            <span
              key={label.id}
              className="card-label"
              style={{
                background: LABEL_COLORS[label.color].background,
                color: LABEL_COLORS[label.color].foreground,
              }}
            >
              {label.name}
            </span>
          ))}
          {card.priority && (
            <span className={`card-priority card-priority-${card.priority}`}>
              {card.priority === 'high' ? 'Prioridade alta' : PRIORITY_LABELS[card.priority]}
            </span>
          )}
        </span>
      )}

      <span className={done ? 'card-title card-title-done' : 'card-title'}>
        {card.title}
      </span>
      {highlightDueSoon && isDueSoon(card, todayKey(), done) && (
        <span className="card-due-soon-badge">Prazo próximo</span>
      )}

      {hasMeta && (
        <span className="card-meta">
          {due && <span className={`card-due card-due-${due.tone}`}>{due.label}</span>}
          {card.checklist.length > 0 && (
            <span
              className={
                checklistDone === card.checklist.length
                  ? 'card-meta-item card-meta-complete'
                  : 'card-meta-item'
              }
            >
              ✓ {checklistDone}/{card.checklist.length}
            </span>
          )}
          {card.comments.length > 0 && (
            <span className="card-meta-item">
              💬 {card.comments.length}
            </span>
          )}
        </span>
      )}
    </>
  );
}

interface CardItemProps {
  card: Card;
  listId: string;
  labels: Label[];
  done?: boolean;
  /** Com filtro ativo o arrastar pausa (ver BoardScreen). */
  dragDisabled?: boolean;
  highlightDueSoon?: boolean;
  onOpen: (cardId: string) => void;
}

/**
 * Cartão do Kanban: arrastável (mouse e toque) e, ao tocar,
 * abre o detalhe completo da Etapa 2.
 */
export function CardItem({
  card,
  listId,
  labels,
  done,
  dragDisabled,
  highlightDueSoon,
  onOpen,
}: CardItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: card.id,
    data: { type: 'card', listId },
    disabled: dragDisabled,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const className = [
    'card',
    isDragging ? 'card-dragging' : '',
    dragDisabled ? 'card-static' : '',
    highlightDueSoon && isDueSoon(card, todayKey(), done) ? 'card-due-soon' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={className}
      {...attributes}
      {...listeners}
      role="button"
      tabIndex={0}
      aria-disabled={false}
      aria-label={`Abrir cartão ${card.title}`}
      onClick={() => onOpen(card.id)}
      onKeyDown={(event) => {
        // Com filtro o arrastar pausa, mas abrir continua possível.
        // Enter sempre abre; Espaço abre quando o drag está pausado
        // (sem filtro, Espaço é o ativador de arrastar do dnd-kit).
        if (event.key === 'Enter' || (dragDisabled && event.key === ' ')) {
          event.preventDefault();
          event.stopPropagation();
          onOpen(card.id);
        }
      }}
    >
      <CardFace card={card} labels={labels} done={done} highlightDueSoon={highlightDueSoon} />
    </li>
  );
}

/** Versão visual do cartão enquanto ele é arrastado. */
export function CardOverlay({ card, labels }: { card: Card; labels: Label[] }) {
  return (
    <div className="card card-overlay">
      <CardFace card={card} labels={labels} />
    </div>
  );
}
