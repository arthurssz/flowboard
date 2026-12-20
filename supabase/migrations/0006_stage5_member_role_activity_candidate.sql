-- FlowBoard 0006 — CANDIDATA, NÃO aplicada.
-- Registra mudança de papel atomicamente no servidor.
--
-- Motivo: change_board_member_role (0002) alterava board_members sem
-- gravar activity_log. O cliente não pode corrigir isso com segurança:
-- log_activity só aceita tipos de cartão/automation, não member_role;
-- usar automation seria semanticamente errado e um registro separado
-- poderia duplicar em retry ou existir sem a mudança ter acontecido.
-- Aqui update + atividade acontecem na mesma transação da RPC, com
-- ator derivado da sessão e sem e-mail na mensagem/metadata.

begin;

-- Mantém type/action sincronizados para o novo evento de servidor.
create or replace function public.log_activity_internal(
  p_board_id uuid,
  p_actor_id uuid,
  p_type text,
  p_message text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_action text;
begin
  v_action := case lower(btrim(coalesce(p_type, '')))
    when 'board_created' then 'create'
    when 'member_joined' then 'join'
    when 'invite_created' then 'invite'
    when 'member_role' then 'member_role'
    else 'save'
  end;

  insert into public.activity_log (
    board_id, actor_id, actor_name, type, message, metadata,
    action, detail
  )
  values (
    p_board_id,
    p_actor_id,
    public.current_actor_name(p_actor_id),
    p_type,
    p_message,
    coalesce(p_metadata, '{}'::jsonb),
    v_action,
    p_message
  );
end;
$$;

create or replace function public.change_board_member_role(
  p_board_id uuid,
  p_user_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_role text;
  v_target_role text;
  v_primary_owner uuid;
  v_target_name text;
  v_from_label text;
  v_to_label text;
begin
  v_user_id := public.require_authenticated_user();
  v_role := lower(btrim(coalesce(p_role, '')));

  if not public.is_board_owner(p_board_id) then
    raise exception 'permission denied: only owner can change member roles.'
      using errcode = '42501';
  end if;

  if v_role not in ('editor', 'viewer') then
    raise exception 'invalid role: o novo papel deve ser editor ou viewer.'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      'flowboard-member:' || p_board_id::text || ':' || p_user_id::text,
      0
    )
  );

  select b.owner_id into v_primary_owner
  from public.boards b
  where b.id = p_board_id
  for update;

  select m.role into v_target_role
  from public.board_members m
  where m.board_id = p_board_id
    and m.user_id = p_user_id
  order by public.board_role_rank(m.role) desc
  limit 1
  for update;

  if v_target_role is null then
    raise exception 'permission denied: not a member of this board.'
      using errcode = 'P0002';
  end if;

  if v_target_role = 'owner'
     or p_user_id = v_primary_owner
     or p_user_id = v_user_id then
    raise exception 'permission denied: o dono não pode ser rebaixado por esta ação.'
      using errcode = '42501';
  end if;

  -- Repetir o mesmo papel é idempotente e não gera ruído no histórico.
  if v_target_role = v_role then
    return;
  end if;

  update public.board_members m
  set role = v_role
  where m.board_id = p_board_id
    and m.user_id = p_user_id;

  v_target_name := public.current_actor_name(p_user_id);
  v_from_label := case v_target_role
    when 'editor' then 'Editor'
    when 'viewer' then 'Leitor'
    else v_target_role
  end;
  v_to_label := case v_role
    when 'editor' then 'Editor'
    when 'viewer' then 'Leitor'
    else v_role
  end;

  perform public.log_activity_internal(
    p_board_id,
    v_user_id,
    'member_role',
    format(
      'alterou o papel de %s de %s para %s',
      v_target_name,
      v_from_label,
      v_to_label
    ),
    jsonb_build_object(
      'target_user_id', p_user_id,
      'from_role', v_target_role,
      'to_role', v_role
    )
  );

  return;
end;
$$;

-- A assinatura e os grants da 0002 permanecem: só authenticated executa
-- a RPC pública; a função interna continua fechada ao cliente.
revoke all on function public.log_activity_internal(uuid, uuid, text, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.change_board_member_role(uuid, uuid, text)
  from public, anon;
grant execute on function public.change_board_member_role(uuid, uuid, text)
  to authenticated;

commit;
