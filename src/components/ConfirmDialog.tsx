import { useModalDialog } from '../hooks/useModalDialog';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmação para ações destrutivas (excluir quadro, lista ou cartão).
 * Aparece como uma folha inferior no celular, perto do polegar.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useModalDialog<HTMLDivElement>(onCancel);
  return (
    <div className="overlay" role="presentation" onClick={onCancel}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="sheet"
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="sheet-title">{title}</h2>
        <p className="sheet-message">{message}</p>
        <button type="button" className="btn btn-danger" onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" className="btn btn-ghost" data-autofocus onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
