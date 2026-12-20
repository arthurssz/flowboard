import { useEffect, useState } from 'react';
import { dueInfo, longDate, relativeTime } from '../lib/dates';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  LABEL_COLORS,
  newId,
  nowIso,
  PRIORITY_LABELS,
  type BoardList,
  type Card,
  type CurrentUser,
  type Label,
  type LabelColor,
  type Priority,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface CardDetailProps {
  card: Card;
  lists?: BoardList[];
  currentListId?: string;
  onMoveCard?: (toListId: string, toIndex: number) => void;
  listTitle: string;
  listDone?: boolean;
  labels: Label[];
  currentUser: CurrentUser;
  onUpdate: (patch: Partial<Card>) => void;
  onDelete: () => void;
  onCreateLabel: (name: string, color: LabelColor) => string;
  onDeleteLabel: (labelId: string) => void;
  onClose: () => void;
  onStartFocus?: () => void;
  /** Leitor: vê tudo, não altera nada (o banco também bloqueia). */
  readOnly?: boolean;
}

const PRIORITIES: (Priority | null)[] = [null, 'low', 'medium', 'high'];

/**
 * Detalhe completo do cartão (Etapa 2): tela cheia no celular,
 * tudo com salvamento automático — sem botão "salvar" para esquecer.
 */
export function CardDetail({
  card,
  lists,
  currentListId,
  onMoveCard,
  listTitle,
  listDone,
  labels,
  currentUser,
  onUpdate,
  onDelete,
  onCreateLabel,
  onDeleteLabel,
  onClose,
  onStartFocus,
  readOnly,
}: CardDetailProps) {
  const [titleDraft, setTitleDraft] = useState(card.title);
  const [checklistDraft, setChecklistDraft] = useState('');
  const [commentDraft, setCommentDraft] = useState('');
  const [creatingLabel, setCreatingLabel] = useState(false);
  const [labelName, setLabelName] = useState('');
  const [labelColor, setLabelColor] = useState<LabelColor>('violet');
  const [deletingCard, setDeletingCard] = useState(false);
  const [deletingLabel, setDeletingLabel] = useState<Label | null>(null);
  const [moveListId, setMoveListId] = useState(currentListId ?? '');
  const [moveIndex, setMoveIndex] = useState(0);
  const [moveNotice, setMoveNotice] = useState<string | null>(null);

  // Se o cartão mudar por fora (ex.: arrastado), o título acompanha.
  useEffect(() => setTitleDraft(card.title), [card.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setMoveListId(currentListId ?? lists?.[0]?.id ?? '');
    setMoveIndex(0);
    setMoveNotice(null);
  }, [card.id, currentListId]); // lists muda a cada edição; não resetar o aviso

  const dialogRef = useModalDialog<HTMLDivElement>(onClose);

  const due = card.dueDate ? dueInfo(card.dueDate, listDone) : null;
  const checklistDone = card.checklist.filter((item) => item.done).length;
  const checklistPercent =
    card.checklist.length === 0
      ? 0
      : Math.round((checklistDone / card.checklist.length) * 100);

  function toggleLabel(labelId: string) {
    const applied = card.labelIds.includes(labelId);
    onUpdate({
      labelIds: applied
        ? card.labelIds.filter((id) => id !== labelId)
        : [...card.labelIds, labelId],
    });
  }

  function submitLabel() {
    const name = labelName.trim();
    if (!name) return;
    const existing = labels.find(
      (label) => label.name.toLowerCase() === name.toLowerCase(),
    );
    const labelId = existing ? existing.id : onCreateLabel(name, labelColor);
    if (!card.labelIds.includes(labelId)) {
      onUpdate({ labelIds: [...card.labelIds, labelId] });
    }
    setLabelName('');
    setCreatingLabel(false);
  }

  function submitChecklistItem() {
    const text = checklistDraft.trim();
    if (!text) return;
    onUpdate({
      checklist: [...card.checklist, { id: newId(), text, done: false }],
    });
    setChecklistDraft('');
  }

  function submitComment() {
    const text = commentDraft.trim();
    if (!text) return;
    onUpdate({
      comments: [
        ...card.comments,
        {
          id: newId(),
          authorId: currentUser.id,
          authorName: currentUser.name,
          text,
          createdAt: nowIso(),
        },
      ],
    });
    setCommentDraft('');
  }

  return (
    <div ref={dialogRef} tabIndex={-1} className="overlay overlay-detail" role="dialog" aria-modal="true" aria-label={`Cartão ${card.title}`}>
      <div className="sheet sheet-detail">
        <header className="detail-header">
          <button type="button" className="detail-back" data-autofocus onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M15 5l-7 7 7 7"
                fill="none"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {listTitle}
          </button>
          {!readOnly && (
          <button
            type="button"
            className="icon-button detail-delete"
            aria-label="Excluir cartão"
            onClick={() => setDeletingCard(true)}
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
        </header>

        <textarea
          className="detail-title"
          value={titleDraft}
          rows={2}
          maxLength={200}
          aria-label="Título do cartão"
          readOnly={readOnly}
          onChange={(event) => {
            setTitleDraft(event.target.value);
            if (event.target.value.trim()) {
              onUpdate({ title: event.target.value });
            }
          }}
          onBlur={() => {
            if (!titleDraft.trim()) setTitleDraft(card.title);
          }}
        />

        <div className="detail-meta-grid">
          <div className="detail-field">
            <span className="detail-label">Prazo</span>
            <input
              type="date"
              className="text-input detail-date"
              value={card.dueDate ?? ''}
              aria-label="Prazo do cartão"
              disabled={readOnly}
              onChange={(event) =>
                onUpdate({ dueDate: event.target.value || null })
              }
            />
            {due && card.dueDate && (
              <span className={`detail-due-note card-due-${due.tone}`}>
                {due.label} · {longDate(card.dueDate)}
              </span>
            )}
            {card.dueDate && !readOnly && (
              <button
                type="button"
                className="detail-clear"
                onClick={() => onUpdate({ dueDate: null })}
              >
                Remover prazo
              </button>
            )}
          </div>

          <div className="detail-field">
            <span className="detail-label">Prioridade</span>
            <div className="segmented" role="group" aria-label="Prioridade">
              {PRIORITIES.map((priority) => (
                <button
                  key={priority ?? 'none'}
                  type="button"
                  className={
                    card.priority === priority
                      ? `segmented-item segmented-active segmented-${priority ?? 'none'}`
                      : 'segmented-item'
                  }
                  aria-pressed={card.priority === priority}
                  disabled={readOnly}
                  onClick={() => onUpdate({ priority })}
                >
                  {priority ? PRIORITY_LABELS[priority] : 'Sem'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {!readOnly && lists && lists.length > 0 && currentListId && onMoveCard && (
          <section aria-label="Mover cartão">
            <h2 className="detail-section">Mover cartão para…</h2>
            <div className="move-card-grid">
              <label>
                <span className="detail-label">Lista de destino</span>
                <select
                  className="text-input"
                  value={moveListId}
                  onChange={(event) => {
                    setMoveListId(event.target.value);
                    setMoveIndex(0);
                    setMoveNotice(null);
                  }}
                >
                  {lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.title}{list.id === currentListId ? ' (atual)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="detail-label">Posição</span>
                <select
                  className="text-input"
                  value={moveIndex}
                  onChange={(event) => setMoveIndex(Number(event.target.value))}
                >
                  {Array.from(
                    {
                      length:
                        (lists.find((list) => list.id === moveListId)?.cards.filter(
                          (item) => item.id !== card.id,
                        ).length ?? 0) + 1,
                    },
                    (_, index) => (
                      <option key={index} value={index}>
                        {index === 0 ? 'No início' : `Depois do ${index}º cartão`}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  onMoveCard(moveListId, moveIndex);
                  const destination = lists.find((list) => list.id === moveListId);
                  setMoveNotice(
                    `Cartão movido para ${destination?.title ?? 'outra lista'}.`,
                  );
                }}
              >
                Mover cartão
              </button>
            </div>
            {moveNotice && <p className="stats-note" role="status">{moveNotice}</p>}
          </section>
        )}

        <section>
          <h2 className="detail-section">Etiquetas</h2>
          <div className="label-picker">
            {labels.map((label) => {
              const applied = card.labelIds.includes(label.id);
              const colors = LABEL_COLORS[label.color];
              return (
                <span
                  key={label.id}
                  className={applied ? 'label-chip label-chip-applied' : 'label-chip'}
                  style={
                    applied
                      ? { background: colors.background, color: colors.foreground }
                      : undefined
                  }
                >
                  <button
                    type="button"
                    className="label-chip-main"
                    aria-pressed={applied}
                    disabled={readOnly}
                    onClick={() => toggleLabel(label.id)}
                  >
                    <span
                      className="label-dot"
                      style={{ background: colors.dot }}
                      aria-hidden="true"
                    />
                    {label.name}
                    {applied && <span aria-hidden="true">✓</span>}
                  </button>
                  {!readOnly && (
                  <button
                    type="button"
                    className="label-chip-delete"
                    aria-label={`Excluir etiqueta ${label.name} do quadro`}
                    onClick={() => setDeletingLabel(label)}
                  >
                    ×
                  </button>
                  )}
                </span>
              );
            })}
            {!creatingLabel && !readOnly && (
              <button
                type="button"
                className="label-chip label-chip-new"
                onClick={() => setCreatingLabel(true)}
              >
                + Nova etiqueta
              </button>
            )}
          </div>

          {creatingLabel && (
            <div className="label-create">
              <input
                className="text-input"
                placeholder="Nome da etiqueta"
                value={labelName}
                maxLength={24}
                autoFocus
                aria-label="Nome da nova etiqueta"
                onChange={(event) => setLabelName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submitLabel();
                  if (event.key === 'Escape') setCreatingLabel(false);
                }}
              />
              <div className="label-colors" role="group" aria-label="Cor da etiqueta">
                {(Object.keys(LABEL_COLORS) as LabelColor[]).map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={
                      labelColor === color
                        ? 'label-color label-color-active'
                        : 'label-color'
                    }
                    style={{ background: LABEL_COLORS[color].dot }}
                    aria-label={LABEL_COLORS[color].name}
                    aria-pressed={labelColor === color}
                    onClick={() => setLabelColor(color)}
                  />
                ))}
              </div>
              <div className="card-edit-actions">
                <button type="button" className="btn btn-primary btn-small" onClick={submitLabel}>
                  Criar e aplicar
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => setCreatingLabel(false)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </section>

        <section>
          <h2 className="detail-section">Descrição</h2>
          <textarea
            className="text-input detail-description"
            placeholder="Detalhes, contexto, links…"
            value={card.description}
            rows={4}
            maxLength={2000}
            aria-label="Descrição do cartão"
            readOnly={readOnly}
            onChange={(event) => onUpdate({ description: event.target.value })}
          />
        </section>

        <section>
          <h2 className="detail-section">
            Checklist
            {card.checklist.length > 0 && (
              <span className="detail-section-count">
                {checklistDone} de {card.checklist.length}
              </span>
            )}
          </h2>
          {card.checklist.length > 0 && (
            <div className="progress detail-progress" aria-hidden="true">
              <span style={{ width: `${checklistPercent}%` }} />
            </div>
          )}
          <ul className="checklist">
            {card.checklist.map((item) => (
              <li key={item.id} className="checklist-item">
                <button
                  type="button"
                  className={item.done ? 'check-box check-box-done' : 'check-box'}
                  aria-label={item.done ? `Desmarcar ${item.text}` : `Marcar ${item.text}`}
                  aria-pressed={item.done}
                  disabled={readOnly}
                  onClick={() =>
                    onUpdate({
                      checklist: card.checklist.map((entry) =>
                        entry.id === item.id
                          ? { ...entry, done: !entry.done }
                          : entry,
                      ),
                    })
                  }
                >
                  {item.done && '✓'}
                </button>
                <span className={item.done ? 'checklist-text checklist-text-done' : 'checklist-text'}>
                  {item.text}
                </span>
                {!readOnly && (
                <button
                  type="button"
                  className="icon-button checklist-delete"
                  aria-label={`Excluir item ${item.text}`}
                  onClick={() =>
                    onUpdate({
                      checklist: card.checklist.filter((entry) => entry.id !== item.id),
                    })
                  }
                >
                  ×
                </button>
                )}
              </li>
            ))}
          </ul>
          {!readOnly && (
          <div className="inline-add">
            <input
              className="text-input"
              placeholder="Novo item da checklist"
              value={checklistDraft}
              maxLength={120}
              aria-label="Novo item da checklist"
              onChange={(event) => setChecklistDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitChecklistItem();
              }}
            />
            <button
              type="button"
              className="btn btn-outline btn-small inline-add-button"
              onClick={submitChecklistItem}
              disabled={!checklistDraft.trim()}
            >
              Adicionar
            </button>
          </div>
          )}
        </section>

        <section>
          <h2 className="detail-section">
            Comentários
            {card.comments.length > 0 && (
              <span className="detail-section-count">{card.comments.length}</span>
            )}
          </h2>
          <ul className="comment-list">
            {card.comments.map((comment) => (
              <li key={comment.id} className="comment">
                <div className="avatar comment-avatar" aria-hidden="true">
                  {comment.authorName.charAt(0).toUpperCase()}
                </div>
                <div className="comment-body">
                  <p className="comment-head">
                    <strong>{comment.authorName}</strong>
                    <span>· {relativeTime(comment.createdAt)}</span>
                  </p>
                  <p className="comment-text">{comment.text}</p>
                </div>
                {comment.authorId === currentUser.id && !readOnly && (
                  <button
                    type="button"
                    className="icon-button checklist-delete"
                    aria-label="Excluir meu comentário"
                    onClick={() =>
                      onUpdate({
                        comments: card.comments.filter((entry) => entry.id !== comment.id),
                      })
                    }
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!readOnly && (
          <div className="comment-composer">
            <textarea
              className="text-input"
              placeholder="Escrever um comentário…"
              value={commentDraft}
              rows={2}
              maxLength={1000}
              aria-label="Novo comentário"
              onChange={(event) => setCommentDraft(event.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary btn-small comment-send"
              onClick={submitComment}
              disabled={!commentDraft.trim()}
            >
              Comentar
            </button>
          </div>
          )}
        </section>

        {onStartFocus && (
          <button type="button" className="btn btn-primary detail-focus-button" onClick={onStartFocus}>
            Iniciar foco nesta tarefa
          </button>
        )}

        <p className="detail-autosave">
          {readOnly
            ? 'Você está como leitor neste quadro: somente leitura.'
            : 'Tudo é salvo automaticamente.'}
        </p>
      </div>

      {deletingCard && (
        <ConfirmDialog
          title="Excluir este cartão?"
          message={`“${card.title}” e todo o conteúdo dele serão apagados. Você terá alguns segundos para desfazer.`}
          confirmLabel="Excluir cartão"
          onConfirm={() => {
            setDeletingCard(false);
            onDelete();
          }}
          onCancel={() => setDeletingCard(false)}
        />
      )}

      {deletingLabel && (
        <ConfirmDialog
          title={`Excluir a etiqueta “${deletingLabel.name}”?`}
          message="Ela será removida deste quadro e de todos os cartões que a usam."
          confirmLabel="Excluir etiqueta"
          onConfirm={() => {
            onDeleteLabel(deletingLabel.id);
            setDeletingLabel(null);
          }}
          onCancel={() => setDeletingLabel(null)}
        />
      )}
    </div>
  );
}
