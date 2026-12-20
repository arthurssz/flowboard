import type { Board, BoardAutomations } from '../types';
import { useModalDialog } from '../hooks/useModalDialog';

interface AutomationsPanelProps {
  board: Board;
  readOnly?: boolean;
  onChange: (key: keyof BoardAutomations, enabled: boolean) => void;
  onClose: () => void;
}

const RULES: {
  key: keyof BoardAutomations;
  title: string;
  description: string;
}[] = [
  {
    key: 'completeChecklistOnDone',
    title: 'Concluir ao mover para Feito',
    description: 'Quando um cartão entra na lista de conclusão, todos os itens da checklist são marcados.',
  },
  {
    key: 'moveOnChecklistComplete',
    title: 'Mover ao completar a checklist',
    description: 'Ao concluir o último item, o cartão vai para Revisão. Se não houver Revisão, vai para a lista de conclusão.',
  },
  {
    key: 'prioritizeDueSoon',
    title: 'Destacar prazos próximos',
    description: 'Cartões atrasados, de hoje ou de amanhã sobem dentro da lista e ganham destaque visual.',
  },
];

export function AutomationsPanel({ board, readOnly, onChange, onClose }: AutomationsPanelProps) {
  const dialogRef = useModalDialog<HTMLDivElement>(onClose);
  return (
    <div ref={dialogRef} tabIndex={-1} className="overlay" role="dialog" aria-modal="true" aria-label={`Automações de ${board.title}`}>
      <div className="sheet sheet-automations">
        <header className="share-header">
          <div>
            <h2 className="sheet-title">Automações</h2>
            <p className="share-subtitle">Regras prontas para {board.title}</p>
          </div>
          <button type="button" className="icon-button" aria-label="Fechar automações" data-autofocus onClick={onClose}>×</button>
        </header>

        <div className="automation-list">
          {RULES.map((rule) => {
            const enabled = board.automations[rule.key];
            return (
              <div className="automation-rule" key={rule.key}>
                <div>
                  <strong>{rule.title}</strong>
                  <p>{rule.description}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={rule.title}
                  disabled={readOnly}
                  className={enabled ? 'switch switch-on' : 'switch'}
                  onClick={() => onChange(rule.key, !enabled)}
                >
                  <span />
                </button>
              </div>
            );
          })}
        </div>

        <p className="share-note">
          {readOnly
            ? 'Você está como leitor: pode ver as regras, mas não alterá-las.'
            : 'As regras valem para este quadro no demo e na nuvem. O criador de automações personalizadas fica para uma etapa futura.'}
        </p>
      </div>
    </div>
  );
}
