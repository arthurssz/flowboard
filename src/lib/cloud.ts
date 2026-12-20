import type { SupabaseClient } from '@supabase/supabase-js';
import { assertValidBoard, validateBoard } from './documentValidation';
import type { RecoveryItem } from './recovery';
import {
  buildInviteLink,
  extractInviteToken,
  inviteTokenFromRpc,
  mapActivityRow,
  mapInviteRow,
  mapMemberRow,
  mapPendingEmailInviteRow,
  normalizeEmail,
} from './collaboration';
import { isBoardRole } from './permissions';
import type {
  ActivityEntry,
  Board,
  BoardInvite,
  BoardMember,
  BoardRole,
  PendingEmailInvite,
} from '../types';

/**
 * Acesso ao Supabase da Etapa 3 (colaboração).
 *
 * Todas as consultas passam pela Row Level Security do banco:
 * a pessoa só enxerga quadros dos quais participa, e só escreve
 * onde o papel dela permite. Este arquivo não decide permissão —
 * quem decide é o banco (veja a migration em supabase/).
 */

export interface CloudBoardRow {
  id: string;
  owner_id: string;
  title: string;
  document: { labels?: unknown; lists?: unknown; automations?: unknown };
  version: number;
  created_at: string;
  updated_at: string;
}

export function parseCloudBoardRow(row: CloudBoardRow): {
  board: Board | null;
  recoveryItem: RecoveryItem | null;
} {
  const candidate = {
    id: row.id,
    title: row.title,
    labels: row.document?.labels,
    lists: row.document?.lists,
    automations: row.document?.automations,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  const validation = validateBoard(candidate);
  if (!validation.ok || !validation.board) {
    return {
      board: null,
      recoveryItem: {
        id: row.id,
        title: typeof row.title === 'string' && row.title ? row.title : 'Quadro inválido na nuvem',
        source: 'cloud',
        raw: row,
        errors: validation.errors,
      },
    };
  }
  return { board: validation.board, recoveryItem: null };
}

export function boardFromRow(row: CloudBoardRow): Board {
  const parsed = parseCloudBoardRow(row);
  if (!parsed.board) {
    throw new Error(
      `Documento do quadro inválido: ${parsed.recoveryItem?.errors.join(' ') ?? 'erro desconhecido'}`,
    );
  }
  return parsed.board;
}

export function documentFromBoard(board: Board): {
  labels: Board['labels'];
  lists: Board['lists'];
  automations: Board['automations'];
} {
  const valid = assertValidBoard(board);
  return {
    labels: valid.labels,
    lists: valid.lists,
    automations: valid.automations,
  };
}

export interface CloudSnapshot {
  boards: Board[];
  versions: Record<string, number>;
  roles: Record<string, BoardRole>;
  invalidBoards: RecoveryItem[];
}

/** Quadros da pessoa + versão e papel dela em cada um. */
export async function fetchCloudBoards(
  supabase: SupabaseClient,
  userId: string,
): Promise<CloudSnapshot> {
  const [boardsResult, membersResult] = await Promise.all([
    supabase
      .from('boards')
      .select('id, owner_id, title, document, version, created_at, updated_at')
      .order('updated_at', { ascending: false }),
    supabase
      .from('board_members')
      .select('board_id, role')
      .eq('user_id', userId),
  ]);

  if (boardsResult.error) throw boardsResult.error;
  if (membersResult.error) throw membersResult.error;

  const rows = (boardsResult.data ?? []) as CloudBoardRow[];
  const parsedRows = rows.map(parseCloudBoardRow);
  const invalidBoards = parsedRows
    .map((item) => item.recoveryItem)
    .filter((item): item is RecoveryItem => item !== null);
  const validRows = rows.filter((_, index) => parsedRows[index].board !== null);
  const roles: Record<string, BoardRole> = {};
  for (const member of membersResult.data ?? []) {
    if (typeof member.board_id === 'string' && isBoardRole(member.role)) {
      roles[member.board_id] = member.role;
    }
  }

  const versions: Record<string, number> = {};
  for (const row of validRows) versions[row.id] = row.version;

  return {
    boards: parsedRows
      .map((item) => item.board)
      .filter((board): board is Board => board !== null),
    versions,
    roles,
    invalidBoards,
  };
}

export async function insertCloudBoard(
  supabase: SupabaseClient,
  board: Board,
  ownerId: string,
): Promise<number> {
  // Não usar RETURNING aqui: a policy de leitura exige membership, que só
  // é criada pelo trigger AFTER INSERT. Com .select() no insert, o
  // Postgres checa a visibilidade antes da membership existir e rejeita
  // a criação com RLS 42501. Inserimos e só então lemos a versão.
  const { error } = await supabase.from('boards').insert({
    id: board.id,
    owner_id: ownerId,
    title: board.title,
    document: documentFromBoard(board),
  });
  if (error) throw error;
  const { data, error: versionError } = await supabase
    .from('boards')
    .select('version')
    .eq('id', board.id)
    .single();
  if (versionError) throw versionError;
  return (data as { version: number }).version;
}

/**
 * Salva o quadro exigindo a versão esperada (concorrência otimista).
 * Retorna a nova versão, ou null se outra pessoa salvou antes
 * (conflito — quem chama decide como resolver, sem perder edição).
 */
export async function saveCloudBoard(
  supabase: SupabaseClient,
  board: Board,
  expectedVersion: number,
): Promise<number | null> {
  const { data, error } = await supabase
    .from('boards')
    .update({
      title: board.title,
      document: documentFromBoard(board),
      // A versão é incrementada somente pelo trigger no banco (0002).
    })
    .eq('id', board.id)
    .eq('version', expectedVersion)
    .select('version');
  if (error) throw error;
  if (!data || data.length === 0) return null;
  return (data[0] as { version: number }).version;
}

export async function fetchCloudBoard(
  supabase: SupabaseClient,
  boardId: string,
): Promise<{ board: Board; version: number } | null> {
  const { data, error } = await supabase
    .from('boards')
    .select('id, owner_id, title, document, version, created_at, updated_at')
    .eq('id', boardId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as CloudBoardRow;
  return { board: boardFromRow(row), version: row.version };
}

export async function deleteCloudBoard(
  supabase: SupabaseClient,
  boardId: string,
): Promise<void> {
  const { error } = await supabase.from('boards').delete().eq('id', boardId);
  if (error) throw error;
}

/** Membros do quadro via RPC estreita, sem e-mail de colegas. */
export async function fetchMembers(
  supabase: SupabaseClient,
  boardId: string,
): Promise<BoardMember[]> {
  const { data, error } = await supabase.rpc('list_board_members', {
    p_board_id: boardId,
  });
  if (error) throw error;
  return (data ?? [])
    .map((row: Record<string, unknown>) => mapMemberRow(row))
    .filter((member: BoardMember | null): member is BoardMember => member !== null);
}

export async function fetchInvites(
  supabase: SupabaseClient,
  boardId: string,
): Promise<BoardInvite[]> {
  const { data, error } = await supabase.rpc('list_board_invites', {
    p_board_id: boardId,
  });
  if (error) throw error;
  return (data ?? [])
    .map((row: Record<string, unknown>) => mapInviteRow(row))
    .filter((invite: BoardInvite | null): invite is BoardInvite => invite !== null);
}

/**
 * Cria convite via RPC. O token nasce no banco, volta uma única vez
 * nesta resposta e só o hash fica gravado.
 */
export async function createInvite(
  supabase: SupabaseClient,
  boardId: string,
  role: BoardInvite['role'],
  email: string | null,
): Promise<{ invite: BoardInvite; link: string }> {
  const { data, error } = await supabase.rpc('create_board_invite', {
    p_board_id: boardId,
    p_role: role,
    p_email: email ? normalizeEmail(email) : null,
  });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as
    | Record<string, unknown>
    | undefined;
  const invite = row ? mapInviteRow(row) : null;
  // Contrato 0009: invite_token é o token em claro, retornado uma
  // única vez; token_hash nunca sai do banco nem vira link.
  const token = inviteTokenFromRpc(row?.invite_token);
  if (!invite || !token) throw new Error('Resposta inválida ao criar convite.');
  return {
    invite,
    link: buildInviteLink(
      window.location.origin,
      window.location.pathname,
      token,
    ),
  };
}

export async function revokeInvite(
  supabase: SupabaseClient,
  inviteId: string,
): Promise<void> {
  const { error } = await supabase.rpc('revoke_board_invite', {
    p_invite_id: inviteId,
  });
  if (error) throw error;
}

export async function changeMemberRole(
  supabase: SupabaseClient,
  boardId: string,
  userId: string,
  role: Exclude<BoardRole, 'owner'>,
): Promise<void> {
  const { error } = await supabase.rpc('change_board_member_role', {
    p_board_id: boardId,
    p_user_id: userId,
    p_role: role,
  });
  if (error) throw error;
}

export async function removeMember(
  supabase: SupabaseClient,
  boardId: string,
  userId: string,
): Promise<void> {
  const { error } = await supabase.rpc('remove_board_member', {
    p_board_id: boardId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function leaveBoard(
  supabase: SupabaseClient,
  boardId: string,
): Promise<void> {
  const { error } = await supabase.rpc('leave_board', { p_board_id: boardId });
  if (error) throw error;
}

export async function fetchActivity(
  supabase: SupabaseClient,
  boardId: string,
  limit = 50,
): Promise<ActivityEntry[]> {
  const { data, error } = await supabase.rpc('list_board_activity', {
    p_board_id: boardId,
    p_limit: limit,
  });
  if (error) throw error;
  return (data ?? [])
    .map((row: Record<string, unknown>) => mapActivityRow(row))
    .filter((entry: ActivityEntry | null): entry is ActivityEntry => entry !== null);
}

export async function logActivity(
  supabase: SupabaseClient,
  boardId: string,
  type: string,
  message: string,
): Promise<void> {
  const { error } = await supabase.rpc('log_activity', {
    p_board_id: boardId,
    p_type: type,
    p_message: message,
    p_metadata: {},
  });
  if (error) throw error;
}

/** Aceita convite por link somente após ação explícita na UI. */
export async function acceptInvite(
  supabase: SupabaseClient,
  token: string,
): Promise<string> {
  const clean = extractInviteToken(token);
  if (!clean) throw new Error('invalid invite: convite inválido, revogado ou expirado.');
  const { data, error } = await supabase.rpc('accept_board_invite', {
    p_token: clean,
  });
  if (error) throw error;
  if (typeof data !== 'string') throw new Error('Resposta inválida ao aceitar convite.');
  return data;
}

export async function listMyEmailInvites(
  supabase: SupabaseClient,
): Promise<PendingEmailInvite[]> {
  const { data, error } = await supabase.rpc('list_my_email_invites');
  if (error) throw error;
  return (data ?? [])
    .map((row: Record<string, unknown>) => mapPendingEmailInviteRow(row))
    .filter((invite: PendingEmailInvite | null): invite is PendingEmailInvite => invite !== null);
}

export async function acceptEmailInvite(
  supabase: SupabaseClient,
  inviteId: string,
): Promise<string> {
  const { data, error } = await supabase.rpc('accept_email_invite', {
    p_invite_id: inviteId,
  });
  if (error) throw error;
  if (typeof data !== 'string') throw new Error('Resposta inválida ao aceitar convite.');
  return data;
}

export async function declineEmailInvite(
  supabase: SupabaseClient,
  inviteId: string,
): Promise<void> {
  const { error } = await supabase.rpc('decline_email_invite', {
    p_invite_id: inviteId,
  });
  if (error) throw error;
}

/** Exclui a própria conta no servidor (migration 0003). Irreversível. */
export async function deleteMyAccount(
  supabase: SupabaseClient,
  confirmation: string,
): Promise<void> {
  const { error } = await supabase.rpc('delete_my_account', {
    p_confirmation: confirmation,
  });
  if (error) throw error;
}
