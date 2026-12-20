/**
 * Modelo de dados do FlowBoard (Etapa 1).
 *
 * Na Etapa 3, estas mesmas entidades passam a viver no Supabase
 * (tabelas `boards`, `lists` e `cards`), então os nomes já seguem
 * o formato que será usado no banco.
 */

export interface Card {
  id: string;
  title: string;
  /** Etiqueta curta exibida no cartão (ex.: "Dev", "Login"). */
  label?: string;
  createdAt: string;
}

export interface BoardList {
  id: string;
  title: string;
  /**
   * Marca a lista de conclusão (ex.: "Feito"). Cartões nela contam
   * para o progresso do quadro.
   */
  isDone?: boolean;
  cards: Card[];
}

export interface Board {
  id: string;
  title: string;
  lists: BoardList[];
  createdAt: string;
  updatedAt: string;
}

/** Como a pessoa entrou no app. */
export type Session =
  | { kind: 'demo' }
  | { kind: 'user'; email: string | null; name: string | null };

/** Telas principais do app (navegação inferior + quadro aberto). */
export type Screen =
  | { name: 'boards' }
  | { name: 'board'; boardId: string }
  | { name: 'calendar' }
  | { name: 'profile' };

/** Gera um id único sem depender de biblioteca externa. */
export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
