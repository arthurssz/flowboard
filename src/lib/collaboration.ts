import type {
  ActivityEntry,
  BoardInvite,
  BoardMember,
  CollaborationSection,
  CollaborationState,
  PendingEmailInvite,
} from '../types';
import { isBoardRole } from './permissions.ts';

export const ACTIVITY_TYPES = [
  'board_created',
  'member_joined',
  'invite_created',
  'card_created',
  'card_moved',
  'card_deleted',
  'card_commented',
  'automation',
] as const;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

const INVITE_TOKEN_RE = /^[0-9a-f]{64}$/;

/**
 * Extrai o token de convite do valor cru, de uma URL completa
 * (?invite=TOKEN ou #invite=TOKEN) ou de texto colado ao redor.
 * Retorna null quando não há token hex de 64 caracteres — a UI
 * avisa em vez de guardar um valor que nunca vai aceitar.
 */
export function extractInviteToken(value: string | null | undefined): string | null {
  if (!value) return null;
  let decoded = value.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Valor mal codificado: segue com o texto cru.
  }
  // Ancorado: token cru exato ou valor do parâmetro invite=.
  // Nunca recorta os primeiros 64 hex de um valor mais longo —
  // foi assim que um valor fora do contrato virava link inválido.
  const param = decoded.match(/[?&#]invite=([^&#\s]+)/i);
  const candidate = (param ? param[1] : decoded).trim().toLowerCase();
  return INVITE_TOKEN_RE.test(candidate) ? candidate : null;
}

/**
 * Token retornado pela RPC create_board_invite (invite_token):
 * precisa ser exatamente o hex de 64 caracteres cujo SHA-256 o
 * servidor gravou. Qualquer outro formato é resposta inválida —
 * nunca exibir link a partir de hash ou valor truncado/recortado.
 */
export function inviteTokenFromRpc(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const candidate = value.trim().toLowerCase();
  return INVITE_TOKEN_RE.test(candidate) ? candidate : null;
}

export function buildInviteLink(
  origin: string,
  pathname: string,
  token: string,
): string {
  const clean = inviteTokenFromRpc(token);
  if (!clean) throw new Error('Resposta inválida ao criar convite.');
  return `${origin}${pathname}?invite=${encodeURIComponent(clean)}`;
}

export function isValidEmail(value: string): boolean {
  const email = normalizeEmail(value);
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function inviteDisplayStatus(
  invite: { status: string; expiresAt: string },
  now = new Date(),
): BoardInvite['status'] {
  if (
    invite.status === 'accepted' ||
    invite.status === 'revoked' ||
    invite.status === 'declined'
  ) {
    return invite.status;
  }
  return new Date(invite.expiresAt) <= now ? 'expired' : 'pending';
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function mapMemberRow(row: Record<string, unknown>): BoardMember | null {
  if (typeof row.user_id !== 'string' || !isBoardRole(row.role)) return null;
  return {
    userId: row.user_id,
    role: row.role,
    name: text(row.display_name).trim() || 'Pessoa convidada',
    avatarUrl: typeof row.avatar_url === 'string' ? row.avatar_url : null,
    joinedAt: text(row.joined_at, new Date(0).toISOString()),
  };
}

export function mapInviteRow(row: Record<string, unknown>): BoardInvite | null {
  if (
    typeof row.id !== 'string' ||
    typeof row.board_id !== 'string' ||
    (row.role !== 'editor' && row.role !== 'viewer')
  ) return null;
  const expiresAt = text(row.expires_at);
  return {
    id: row.id,
    boardId: row.board_id,
    email: typeof row.email === 'string' ? row.email : null,
    role: row.role,
    status: inviteDisplayStatus({ status: text(row.status, 'pending'), expiresAt }),
    expiresAt,
    createdAt: text(row.created_at),
  };
}

export function mapActivityRow(row: Record<string, unknown>): ActivityEntry | null {
  if (typeof row.board_id !== 'string') return null;
  return {
    id: String(row.id ?? ''),
    boardId: row.board_id,
    actorId: typeof row.actor_id === 'string' ? row.actor_id : null,
    actorName: text(row.actor_name).trim() || 'Alguém',
    type: text(row.type, 'automation'),
    message: text(row.message),
    createdAt: text(row.created_at),
  };
}

export function mapPendingEmailInviteRow(
  row: Record<string, unknown>,
): PendingEmailInvite | null {
  if (
    typeof row.invite_id !== 'string' ||
    typeof row.board_id !== 'string' ||
    (row.role !== 'editor' && row.role !== 'viewer')
  ) return null;
  return {
    id: row.invite_id,
    boardId: row.board_id,
    boardTitle: text(row.board_title, 'Quadro compartilhado'),
    role: row.role,
    invitedByName:
      typeof row.invited_by_name === 'string' ? row.invited_by_name : null,
    expiresAt: text(row.expires_at),
    createdAt: text(row.created_at),
  };
}

export function collaborationLoading(
  state: CollaborationState,
  section: CollaborationSection,
): CollaborationState {
  const errors = { ...state.errors };
  delete errors[section];
  return { ...state, [section]: 'loading', errors };
}

export function collaborationReady(
  state: CollaborationState,
  section: CollaborationSection,
): CollaborationState {
  const errors = { ...state.errors };
  delete errors[section];
  return { ...state, [section]: 'ready', errors };
}

export function collaborationError(
  state: CollaborationState,
  section: CollaborationSection,
  message: string,
): CollaborationState {
  return {
    ...state,
    [section]: 'error',
    errors: { ...state.errors, [section]: message },
  };
}

export function friendlyCollaborationError(error: unknown, fallback: string): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : '';
  const lower = message.toLowerCase();
  if (lower.includes('already member') || lower.includes('já participa') || lower.includes('já é membro')) {
    return 'Esta pessoa já participa do quadro. Para mudar o papel, use a lista de membros.';
  }
  if (lower.includes('duplicate') || lower.includes('already') || lower.includes('pendente')) {
    return 'Já existe um convite pendente para este e-mail neste quadro.';
  }
  if (lower.includes('expired') || lower.includes('expir')) {
    return 'Este convite expirou. Peça um novo convite ao dono do quadro.';
  }
  if (lower.includes('revoked') || lower.includes('revogad')) {
    return 'Este convite foi revogado.';
  }
  if (lower.includes('email mismatch') || lower.includes('e-mail')) {
    return 'Este convite foi criado para outro e-mail. Entre com a conta convidada.';
  }
  if (lower.includes('not a member') || lower.includes('only owner') || lower.includes('permission')) {
    return 'Você não tem permissão para fazer isso neste quadro.';
  }
  if (lower.includes('invalid invite') || lower.includes('invalid token')) {
    return 'Este convite é inválido, foi revogado ou expirou.';
  }
  return fallback;
}

export function isRetryableInviteError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : '';
  const lower = message.toLowerCase();
  return !(
    lower.includes('invalid invite') ||
    lower.includes('invalid token') ||
    lower.includes('expired') ||
    lower.includes('revoked') ||
    lower.includes('email mismatch') ||
    lower.includes('declined')
  );
}
