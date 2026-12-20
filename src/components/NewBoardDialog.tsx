import { useState } from 'react';
import { TEMPLATES, type BoardTemplate } from '../data/templates';
import { useModalDialog } from '../hooks/useModalDialog';

interface NewBoardDialogProps {
  onCreate: (template: BoardTemplate, title: string) => void;
  onCancel: () => void;
}

/** Criar quadro: escolher um modelo pronto e dar um nome. */
export function NewBoardDialog({ onCreate, onCancel }: NewBoardDialogProps) {
  const [template, setTemplate] = useState<BoardTemplate>(TEMPLATES[0]);
  const [title, setTitle] = useState('');
  const dialogRef = useModalDialog<HTMLDivElement>(onCancel);

  return (
    <div className="overlay" role="presentation" onClick={onCancel}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Novo quadro"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="sheet-title">Novo quadro</h2>
        <p className="sheet-message">Comece de um modelo pronto ou em branco.</p>

        <div className="template-grid">
          {TEMPLATES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={
                item.id === template.id
                  ? 'template-card template-card-active'
                  : 'template-card'
              }
              aria-pressed={item.id === template.id}
              onClick={() => setTemplate(item)}
            >
              <strong>{item.name}</strong>
              <span>{item.description}</span>
            </button>
          ))}
        </div>

        <label className="field-label" htmlFor="board-title">
          Nome do quadro
        </label>
        <input
          id="board-title"
          className="text-input"
          type="text"
          placeholder={template.name}
          value={title}
          maxLength={60}
          data-autofocus
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onCreate(template, title);
          }}
        />

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onCreate(template, title)}
        >
          Criar quadro
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
