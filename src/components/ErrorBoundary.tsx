import { Component, type ErrorInfo, type ReactNode } from 'react';
import { downloadRecoveryExport } from '../lib/recovery';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Última linha de defesa: se a renderização quebrar, a pessoa ainda pode
 * baixar o bruto guardado no aparelho (demo + fila de sincronização)
 * antes de recarregar. Nada é apagado automaticamente aqui.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('FlowBoard ErrorBoundary', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="login">
        <section className="recovery-card" role="alert">
          <div className="logo-mark" aria-hidden="true">F</div>
          <h1>Algo quebrou na tela</h1>
          <p>
            Seus dados guardados neste aparelho não foram apagados. Baixe a
            recuperação antes de recarregar, para preservar o documento bruto
            e a fila de sincronização.
          </p>
          <p className="recovery-error">{this.state.error.message}</p>
          <div className="recovery-actions">
            <button
              type="button"
              onClick={() =>
                downloadRecoveryExport([
                  {
                    id: 'app-error',
                    title: 'Erro de renderização',
                    source: 'app',
                    raw: { message: this.state.error?.message },
                    errors: [this.state.error?.message ?? 'Erro desconhecido'],
                  },
                ])
              }
            >
              Baixar recuperação
            </button>
            <button type="button" onClick={() => window.location.reload()}>
              Recarregar app
            </button>
          </div>
        </section>
      </main>
    );
  }
}
