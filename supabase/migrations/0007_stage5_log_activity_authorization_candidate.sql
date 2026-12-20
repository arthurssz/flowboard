-- FlowBoard 0007 — CANDIDATA, NÃO aplicada.
-- Fecha bypass de autorização por NULL em log_activity.
--
-- Achado real (API/RLS, com rollback): uma pessoa autenticada que não
-- era membro conseguiu inserir atividade em quadro alheio, embora um
-- viewer fosse negado corretamente.
--
-- Causa: board_role() retorna NULL para não-membro. Na 0002,
-- can_edit_board() calculava `NULL in ('owner', 'editor')`, cujo
-- resultado também é NULL. Em PL/pgSQL, `if not NULL then` não entra
-- no bloco de negação. Para viewer, o resultado era false e a negação
-- funcionava, mascarando o defeito.
--
-- Correção mínima e em profundidade:
--   1. helpers booleanos passam a retornar false, nunca NULL;
--   2. log_activity confere diretamente a membership e trata papel
--      ausente explicitamente antes de aceitar qualquer tipo cliente.
--
-- log_activity_internal não é alterada: eventos internos de convite,
-- entrada, papel e revogação continuam gerados somente pelas RPCs do
-- servidor, sem EXECUTE para o cliente.

begin;

create or replace function public.is_board_member(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select coalesce(public.board_role(p_board_id) is not null, false)
$$;

create or replace function public.can_edit_board(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select coalesce(public.board_role(p_board_id) in ('owner', 'editor'), false)
$$;

create or replace function public.is_board_owner(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select coalesce(public.board_role(p_board_id) = 'owner', false)
$$;

-- Atividade do app: somente owner/editor membro. O ator e o nome são
-- derivados da sessão; tipos internos do servidor continuam fora da
-- allowlist do cliente.
create or replace function public.log_activity(
  p_board_id uuid,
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
  v_user_id uuid;
  v_role text;
  v_type text;
  v_message text;
  v_metadata jsonb;
  v_metadata_keys integer;
  v_recent_count integer;
begin
  v_user_id := public.require_authenticated_user();
  v_type := lower(btrim(coalesce(p_type, '')));
  v_message := btrim(coalesce(p_message, ''));
  v_metadata := coalesce(p_metadata, '{}'::jsonb);

  -- Defesa em profundidade: não depender apenas do helper booleano.
  -- Papel ausente (não-membro) é negação explícita, nunca NULL.
  select m.role
    into v_role
  from public.board_members m
  where m.board_id = p_board_id
    and m.user_id = v_user_id
  order by public.board_role_rank(m.role) desc
  limit 1;

  if v_role is null or v_role not in ('owner', 'editor') then
    raise exception 'permission denied: only owner or editor can log activity.'
      using errcode = '42501';
  end if;

  if v_type not in (
    'card_created', 'card_moved', 'card_deleted',
    'card_commented', 'automation'
  ) then
    raise exception 'invalid activity type: tipo de atividade não permitido.'
      using errcode = '22023';
  end if;

  if char_length(v_message) < 1 or char_length(v_message) > 500 then
    raise exception 'invalid activity message: a mensagem deve ter de 1 a 500 caracteres.'
      using errcode = '22023';
  end if;

  if jsonb_typeof(v_metadata) <> 'object'
     or pg_column_size(v_metadata) > 4096 then
    raise exception 'invalid activity metadata: metadata deve ser um objeto de até 4 KiB.'
      using errcode = '22023';
  end if;

  select count(*) into v_metadata_keys
  from jsonb_object_keys(v_metadata);

  if v_metadata_keys > 20 then
    raise exception 'invalid activity metadata: metadata pode ter no máximo 20 chaves.'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      'flowboard-activity:' || p_board_id::text || ':' || v_user_id::text,
      0
    )
  );

  select count(*) into v_recent_count
  from public.activity_log a
  where a.board_id = p_board_id
    and a.actor_id = v_user_id
    and a.created_at > now() - interval '1 minute';

  if v_recent_count >= 120 then
    raise exception 'rate limit: muitas atividades em pouco tempo; tente de novo em instantes.'
      using errcode = '54000';
  end if;

  perform public.log_activity_internal(
    p_board_id, v_user_id, v_type, v_message, v_metadata
  );

  return;
end;
$$;

-- Grants idempotentes: helpers e RPC pública só para authenticated;
-- a função interna permanece fechada ao cliente.
revoke all on function
  public.is_board_member(uuid),
  public.can_edit_board(uuid),
  public.is_board_owner(uuid),
  public.log_activity(uuid, text, text, jsonb)
from public, anon;

grant execute on function
  public.is_board_member(uuid),
  public.can_edit_board(uuid),
  public.is_board_owner(uuid),
  public.log_activity(uuid, text, text, jsonb)
to authenticated;

revoke all on function
  public.log_activity_internal(uuid, uuid, text, text, jsonb)
from public, anon, authenticated;

commit;
