import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Cliente do Supabase, carregado sob demanda.
 *
 * As credenciais vêm de variáveis de ambiente (veja `.env.example`) e
 * nunca ficam no código. Sem configuração, `getSupabase()` retorna
 * `null` e o app funciona normalmente em modo demo — o login com
 * Google só é ativado quando o projeto Supabase estiver configurado.
 *
 * O carregamento preguiçoso mantém a biblioteca do Supabase fora do
 * pacote inicial: quem usa só o modo demo baixa menos código.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey);

let clientPromise: Promise<SupabaseClient> | null = null;

export function getSupabase(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(url as string, anonKey as string),
    );
  }
  return clientPromise;
}
