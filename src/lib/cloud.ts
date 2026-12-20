import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeBoards } from '../store/useBoards';
import type {
  ActivityEntry,
  Board,
  BoardInvite,
  BoardMember,
  BoardRole,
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

export function boardFromRow(row: CloudBoardRow): Board {
  const [board] = normalizeBoards([
    {
      id: row.id,
      title: row.title,
      labels: row.document?.labels,
      lists: row.document?.lists,
      automations: row.document?.automations,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
  ]);
  return board;
}

export function documentFromBoard(board: Board): {
  labels: Board['labels'];
  lists: Board['lists'];
  automations: Board['automations'];
} {
  return {
    labels: board.labels,
    lists: board.lists,
    automations: board.automations,
  };
}

/** SHA-256 em hexadecimal — o banco guarda só o hash do token. */
export async function hashToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** Token de convite longo e imprevisível, para ir no link. */
export function newInviteToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export interface CloudSnapshot {
  boards: Board[];
  versions: Record<string, number>;
  roles: Record<string, BoardRole>;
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
  const roles: Record<string, BoardRole> = {};
  for (const member of membersResult.data ?? []) {
    roles[member.board_id as string] = member.role as BoardRole;
  }

  const versions: Record<string, number> = {};
  for (const row of rows) versions[row.id] = row.version;

  return { boards: rows.map(boardFromRow), versions, roles };
}

export async function insertCloudBoard(
  supabase: SupabaseClient,
  board: Board,
  ownerId: string,
): Promise<number> {
  const { data, error } = await supabase
    .from('boards')
    .insert({
      id: board.id,
      owner_id: ownerId,
      title: board.title,
      document: documentFromBoard(board),
    })
    .select('version')
    .single();
  if (error) throw error;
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
      version: expectedVersion + 1,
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

/** Membros do quadro com nome/e-mail para os avatares. */
export async function fetchMembers(
  supabase: SupabaseClient,
  boardId: string,
): Promise<BoardMember[]> {
  const { data: members, error } = await supabase
    .from('board_members')
    .select('user_id, role, joined_at')
    .eq('board_id', boardId)
    .order('joined_at', { ascending: true });
  if (error) throw error;

  const ids = (members ?? []).map((member) => member.user_id as string);
  const profiles = new Map<string, { email: string | null; display_name: string | null; avatar_url: string | null }>();
  if (ids.length > 0) {
    const { data: profileRows, error: profileError } = await supabase
      .from('profiles')
      .select('id, email, display_name, avatar_url')
      .in('id', ids);
    if (profileError) throw profileError;
    for (const profile of profileRows ?? []) {
      profiles.set(profile.id as string, profile);
    }
  }

  return (members ?? []).map((member) => {
    const profile = profiles.get(member.user_id as string);
    return {
      userId: member.user_id as string,
      role: member.role as BoardRole,
      name: profile?.display_name ?? profile?.email ?? 'Pessoa convidada',
      email: profile?.email ?? null,
      avatarUrl: profile?.avatar_url ?? null,
      joinedAt: member.joined_at as string,
    };
  });
}

export async function fetchInvites(
  supabase: SupabaseClient,
  boardId: string,
): Promise<BoardInvite[]> {
  const { data, error } = await supabase
    .from('board_invites')
    .select('id, board_id, email, role, status, expires_at, created_at')
    .eq('board_id', boardId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((invite) => ({
    id: invite.id as string,
    boardId: invite.board_id as string,
    email: (invite.email as string | null) ?? null,
    role: invite.role as BoardInvite['role'],
    status: invite.status as BoardInvite['status'],
    expiresAt: invite.expires_at as string,
    createdAt: invite.created_at as string,
  }));
}

/**
 * Cria um convite e devolve o link completo.
 * O token só existe neste link; no banco fica apenas o hash dele.
 */
export async function createInvite(
  supabase: SupabaseClient,
  boardId: string,
  createdBy: string,
  role: BoardInvite['role'],
  email: string | null,
): Promise<{ invite: BoardInvite; link: string }> {
  const token = newInviteToken();
  const tokenHash = await hashToken(token);
  const { data, error } = await supabase
    .from('board_invites')
    .insert({
      board_id: boardId,
      email: email?.trim().toLowerCase() || null,
      token_hash: tokenHash,
      role,
      created_by: createdBy,
    })
    .select('id, board_id, email, role, status, expires_at, created_at')
    .single();
  if (error) throw error;

  const link = `${window.location.origin}${window.location.pathname}?invite=${token}`;
  return {
    link,
    invite: {
      id: data.id as string,
      boardId: data.board_id as string,
      email: (data.email as string | null) ?? null,
      role: data.role as BoardInvite['role'],
      status: data.status as BoardInvite['status'],
      expiresAt: data.expires_at as string,
      createdAt: data.created_at as string,
    },
  };
}

export async function revokeInvite(
  supabase: SupabaseClient,
  inviteId: string,
): Promise<void> {
  const { error } = await supabase
    .from('board_invites')
    .update({ status: 'revoked' })
    .eq('id', inviteId);
  if (error) throw error;
}

export async function changeMemberRole(
  supabase: SupabaseClient,
  boardId: string,
  userId: string,
  role: BoardRole,
): Promise<void> {
  const { error } = await supabase
    .from('board_members')
    .update({ role })
    .eq('board_id', boardId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function removeMember(
  supabase: SupabaseClient,
  boardId: string,
  userId: string,
): Promise<void> {
  const { error } = await supabase
    .from('board_members')
    .delete()
    .eq('board_id', boardId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function fetchActivity(
  supabase: SupabaseClient,
  boardId: string,
  limit = 50,
): Promise<ActivityEntry[]> {
  const { data, error } = await supabase
    .from('activity_log')
    .select('id, board_id, actor_id, actor_name, type, message, created_at')
    .eq('board_id', boardId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((entry) => ({
    id: entry.id as string,
    boardId: entry.board_id as string,
    actorId: (entry.actor_id as string | null) ?? null,
    actorName: entry.actor_name as string,
    type: entry.type as string,
    message: entry.message as string,
    createdAt: entry.created_at as string,
  }));
}

export async function logActivity(
  supabase: SupabaseClient,
  boardId: string,
  actor: { id: string; name: string },
  type: string,
  message: string,
): Promise<void> {
  const { error } = await supabase.from('activity_log').insert({
    board_id: boardId,
    actor_id: actor.id,
    actor_name: actor.name,
    type,
    message,
  });
  if (error) throw error;
}

/** Aceita convite por link (RPC segura no banco). Retorna o quadro. */
export async function acceptInvite(
  supabase: SupabaseClient,
  token: string,
): Promise<string> {
  const { data, error } = await supabase.rpc('accept_board_invite', {
    p_token: token,
  });
  if (error) throw error;
  return data as string;
}

/** Reivindica convites por e-mail da conta logada. */
export async function claimEmailInvites(
  supabase: SupabaseClient,
): Promise<string[]> {
  const { data, error } = await supabase.rpc('claim_email_invites');
  if (error) throw error;
  return (data ?? []) as string[];
}
