import type { BoardRole } from '../types';

/**
 * Regras de permissão por papel (Etapa 3).
 *
 * Estas funções são a versão na interface das regras que o banco
 * impõe com Row Level Security (veja a migration da Etapa 3).
 * A interface esconde o que a pessoa não pode fazer; o banco é quem
 * garante de verdade, mesmo se alguém chamar a API direto.
 *
 * No modo demo não há papéis: `role` é null e tudo é permitido,
 * porque os dados são só da própria pessoa, no aparelho dela.
 */

/** Pode alterar o conteúdo do quadro (cartões, listas, etiquetas)? */
export function canEdit(role: BoardRole | null): boolean {
  return role === null || role === 'owner' || role === 'editor';
}

/** Pode compartilhar, mudar papéis, remover membros e revogar convites? */
export function canManageMembers(role: BoardRole | null): boolean {
  return role === 'owner';
}

/** Pode excluir o quadro inteiro? */
export function canDeleteBoard(role: BoardRole | null): boolean {
  return role === null || role === 'owner';
}

/** É somente leitura (leitor em quadro compartilhado)? */
export function isReadOnly(role: BoardRole | null): boolean {
  return role === 'viewer';
}

/**
 * Papel efetivo depois de aceitar um convite: quem já é membro
 * nunca é rebaixado por um convite novo.
 */
export function roleAfterInvite(
  current: BoardRole | null,
  invited: Exclude<BoardRole, 'owner'>,
): BoardRole {
  if (current === 'owner') return 'owner';
  if (current === 'editor' || invited === 'editor') return 'editor';
  return 'viewer';
}

/** O convite ainda pode ser aceito neste instante? */
export function inviteIsUsable(
  invite: { status: string; expiresAt: string },
  now: Date = new Date(),
): boolean {
  return invite.status === 'pending' && new Date(invite.expiresAt) > now;
}


/** Na nuvem, papel desconhecido/ausente nunca vira demo editável. */
export function canEditCloud(role: BoardRole | null | undefined): boolean {
  return role === 'owner' || role === 'editor';
}
export function isReadOnlyCloud(role: BoardRole | null | undefined): boolean {
  return !canEditCloud(role);
}
export function canDeleteCloudBoard(role: BoardRole | null | undefined): boolean {
  return role === 'owner';
}
export function isBoardRole(value: unknown): value is BoardRole {
  return value === 'owner' || value === 'editor' || value === 'viewer';
}
