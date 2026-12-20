import { useState } from 'react';
import { getSupabase, isSupabaseConfigured } from '../lib/supabase';

interface LoginScreenProps {
  onEnterDemo: () => void;
  /** Chegou por link de convite: entrar com Google aceita o convite. */
  invitePending?: boolean;
  sessionNotice?: string | null;
}

/**
 * Tela de entrada: prévia do app antes de entrar, Google como ação
 * principal e modo demo como alternativa sem compromisso.
 */
export function LoginScreen({ onEnterDemo, invitePending, sessionNotice }: LoginScreenProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function signInWithGoogle() {
    let supabase;
    try {
      supabase = await getSupabase();
    } catch {
      setNotice('Não foi possível preparar o login com Google. Tente de novo.');
      return;
    }
    if (!supabase) {
      setNotice(
        'O login com Google será ativado assim que o Supabase for configurado. ' +
          'Enquanto isso, explore o modo demo — ele já funciona por completo.',
      );
      return;
    }

    setLoading(true);
    setNotice(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (error) {
      setLoading(false);
      setNotice('Não foi possível iniciar o login com Google. Tente de novo.');
    }
    // Sem erro, o navegador é redirecionado para o Google.
  }

  return (
    <main className="login">
      <div className="login-card">
        <div className="logo-mark" aria-hidden="true">
          F
        </div>
        <h1 className="login-title">FlowBoard</h1>
        <p className="login-subtitle">
          {invitePending
            ? 'Você foi convidado para um quadro. Entre com Google e confirme o aceite do convite.'
            : 'Veja como seus projetos ficam organizados — depois entre em segundos.'}
        </p>

        <div className="login-preview" aria-hidden="true">
          <div className="preview-column preview-todo">
            <span>A fazer</span>
            <strong>Publicar demo</strong>
          </div>
          <div className="preview-column preview-doing">
            <span>Fazendo</span>
            <strong>Arrastar cartões</strong>
          </div>
          <div className="preview-column preview-done">
            <span>Feito</span>
            <strong>Repositório ✓</strong>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={signInWithGoogle}
          disabled={loading}
        >
          {loading ? 'Abrindo o Google…' : 'Continuar com Google'}
        </button>
        <button type="button" className="btn btn-outline" onClick={onEnterDemo}>
          Explorar modo demo
        </button>

        {(sessionNotice || notice) && (
          <p className="login-notice" role="status">
            {sessionNotice ?? notice}
          </p>
        )}

        <p className="legal-links login-legal-links">
          <a href="/privacidade.html">Privacidade</a>
          <span aria-hidden="true"> · </span>
          <a href="/termos.html">Termos</a>
        </p>

        <p className="login-footnote">
          {isSupabaseConfigured
            ? 'Grátis · Sem instalar · Funciona no Android'
            : 'Grátis · Sem instalar · Modo demo já disponível'}
        </p>
      </div>
    </main>
  );
}
