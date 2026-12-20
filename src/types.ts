/**
 * Modelo de dados do FlowBoard.
 *
 * O conteúdo do quadro (listas, cartões, etiquetas) é um documento
 * único: no aparelho (demo) ele vive no localStorage; na nuvem
 * (Etapa 3) vive em `boards.document` (jsonb) no Supabase, com
 * membros, convites e atividades em tabelas relacionais protegidas
 * por Row Level Security. Veja supabase/README.md.
 */

export type Priority = 'low' | 'medium' | 'high';

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
};

/**
 * Paleta fixa das etiquetas — sem laranja/coral, seguindo a
 * identidade aprovada. Vermelho fica reservado ao alerta de prazo.
 */
export type LabelColor = 'violet' | 'blue' | 'teal' | 'green' | 'pink' | 'slate';

export const LABEL_COLORS: Record<
  LabelColor,
  { name: string; background: string; foreground: string; dot: string }
> = {
  violet: { name: 'Roxo', background: '#f1eafd', foreground: '#6d28d9', dot: '#7c3aed' },
  blue: { name: 'Azul', background: '#e8f0fe', foreground: '#1d4ed8', dot: '#2563eb' },
  teal: { name: 'Verde-petróleo', background: '#e6f4f1', foreground: '#0f766e', dot: '#0f766e' },
  green: { name: 'Verde', background: '#e7f6ec', foreground: '#14713a', dot: '#16a34a' },
  pink: { name: 'Rosa', background: '#fdeef4', foreground: '#be185d', dot: '#db2777' },
  slate: { name: 'Cinza', background: '#eef0f4', foreground: '#475569', dot: '#64748b' },
};

/** Etiqueta reutilizável dentro de um quadro. */
export interface Label {
  id: string;
  name: string;
  color: LabelColor;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

/**
 * Comentário de um cartão. `authorId`/`authorName` já preparam a
 * colaboração da Etapa 3, quando várias pessoas comentam no quadro.
 */
export interface CardComment {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface Card {
  id: string;
  title: string;
  description: string;
  /** Prazo no formato AAAA-MM-DD (sem hora), ou null. */
  dueDate: string | null;
  priority: Priority | null;
  /** Ids das etiquetas do quadro aplicadas neste cartão. */
  labelIds: string[];
  checklist: ChecklistItem[];
  comments: CardComment[];
  createdAt: string;
  /**
   * Quando o cartão entrou numa lista de conclusão (Etapa 4).
   * Cartões antigos concluídos antes desta etapa ficam sem valor:
   * não inventamos uma data histórica que não foi registrada.
   */
  completedAt?: string | null;
}

export interface BoardList {
  id: string;
  title: string;
  /**
   * Marca a lista de conclusão (ex.: "Feito"). Cartões nela contam
   * para o progresso do quadro e não geram alerta de prazo.
   */
  isDone?: boolean;
  cards: Card[];
}

/** Automações prontas da Etapa 4, configuradas por quadro. */
export interface BoardAutomations {
  /** Mover para a lista de conclusão marca toda a checklist. */
  completeChecklistOnDone: boolean;
  /** Completar a checklist move para Revisão (ou conclusão). */
  moveOnChecklistComplete: boolean;
  /** Prazo atrasado/hoje/amanhã destaca e sobe na lista. */
  prioritizeDueSoon: boolean;
}

export const DEFAULT_BOARD_AUTOMATIONS: BoardAutomations = {
  completeChecklistOnDone: true,
  moveOnChecklistComplete: true,
  prioritizeDueSoon: true,
};

export interface Board {
  id: string;
  title: string;
  /** Etiquetas reutilizáveis deste quadro. */
  labels: Label[];
  lists: BoardList[];
  /** Regras prontas da Etapa 4; documentos antigos recebem o padrão. */
  automations: BoardAutomations;
  createdAt: string;
  updatedAt: string;
}

/** Papel de uma pessoa dentro de um quadro compartilhado. */
export type BoardRole = 'owner' | 'editor' | 'viewer';

export const ROLE_LABELS: Record<BoardRole, string> = {
  owner: 'Dono',
  editor: 'Editor',
  viewer: 'Leitor',
};

/** Membro de um quadro na nuvem (com nome para exibir o avatar). */
export interface BoardMember {
  userId: string;
  role: BoardRole;
  name: string;
  /** E-mail de colegas nunca é exposto pela RPC de membros. */
  email?: string | null;
  avatarUrl: string | null;
  joinedAt: string;
}

/** Convite pendente (por e-mail ou por link). */
export interface BoardInvite {
  id: string;
  boardId: string;
  email: string | null;
  role: Exclude<BoardRole, 'owner'>;
  status: 'pending' | 'accepted' | 'revoked' | 'expired' | 'declined';
  expiresAt: string;
  createdAt: string;
}

/** Registro do histórico de atividades do quadro. */
export interface ActivityEntry {
  id: string;
  boardId: string;
  actorId: string | null;
  actorName: string;
  type: string;
  message: string;
  createdAt: string;
}

/** Como a pessoa entrou no app. */
export type Session =
  | { kind: 'demo' }
  | { kind: 'user'; id: string; email: string | null; name: string | null };

/** Identidade usada como autora de comentários. */
export interface CurrentUser {
  id: string;
  name: string;
}

/** Telas principais do app (navegação inferior + quadro aberto). */
export type Screen =
  | { name: 'boards' }
  | { name: 'board'; boardId: string }
  | { name: 'calendar' }
  | { name: 'profile' }
  | { name: 'focus'; boardId?: string; cardId?: string };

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

/** Cartão novo com todos os campos da Etapa 2 vazios. */
export function emptyCard(title: string): Card {
  return {
    id: newId(),
    title,
    description: '',
    dueDate: null,
    priority: null,
    labelIds: [],
    checklist: [],
    comments: [],
    createdAt: nowIso(),
    completedAt: null,
  };
}


/** Convite por e-mail aguardando aceite explícito da pessoa convidada. */
export interface PendingEmailInvite {
  id: string;
  boardId: string;
  boardTitle: string;
  role: Exclude<BoardRole, 'owner'>;
  invitedByName: string | null;
  expiresAt: string;
  createdAt: string;
}

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';
export type CollaborationSection = 'members' | 'invites' | 'activity';
export interface CollaborationState {
  members: LoadState;
  invites: LoadState;
  activity: LoadState;
  errors: Partial<Record<CollaborationSection, string>>;
}
export const IDLE_COLLABORATION: CollaborationState = {
  members: 'idle',
  invites: 'idle',
  activity: 'idle',
  errors: {},
};
export type RealtimeState = 'idle' | 'connecting' | 'subscribed' | 'error' | 'closed';
