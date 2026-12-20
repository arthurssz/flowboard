-- FlowBoard 0008 — CANDIDATA, NÃO aplicada.
-- Corrige convites: e-mail de quem já é membro e aceite por link.
--
-- Bugs reais (2026-12-20):
--   1. Convidar por e-mail quem já era membro criava convite
--      pendente (só o pendente duplicado era bloqueado).
--   2. Link de convite aberto logado não mostrava aceite e
--      accept_board_invite com o valor do link retornava inválido:
--      o servidor só aceitava o token puro exato, sem normalizar
--      link inteiro, caixa ou espaços ao redor.
--
-- Correção mínima e idempotente:
--   - create_board_invite nega e-mail de membro atual do quadro;
--   - pendentes antigos para e-mail de membro são revogados;
--   - accept_board_invite extrai o token hex de 64 caracteres do
--     valor recebido (token puro ou link), sem auto-join: continua
--     exigindo login e ação explícita na UI;
--   - convite por link (email null) segue aceitável por qualquer
--     conta logada; convite com e-mail segue preso àquele e-mail;
--   - só o SHA-256 do token fica no banco; expiração, revogação e
--     recusa preservadas em accept_invite_internal (não alterada).

begin;

-- Limpa pendentes que nunca deveriam ter existido: e-mail já membro.
update public.board_invites i
set status = 'revoked',
    revoked_at = now()
where i.status = 'pending'
  and i.email is not null
  and exists (
    select 1
    from public.board_members m
    join auth.users u on u.id = m.user_id
    where m.board_id = i.board_id
      and lower(btrim(u.email)) = lower(btrim(i.email))
  );

create or replace function public.create_board_invite(
  p_board_id uuid,
  p_role text,
  p_email text
)
returns table (
  id uuid,
  board_id uuid,
  email text,
  role text,
  status text,
  expires_at timestamptz,
  created_at timestamptz,
  token text
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_role text;
  v_email text;
  v_token text;
  v_invite public.board_invites%rowtype;
begin
  v_user_id := public.require_authenticated_user();
  v_role := lower(btrim(coalesce(p_role, '')));
  v_email := nullif(lower(btrim(coalesce(p_email, ''))), '');

  if not public.is_board_owner(p_board_id) then
    raise exception 'permission denied: only owner can create invites.'
      using errcode = '42501';
  end if;

  if v_role not in ('editor', 'viewer') then
    raise exception 'invalid role: o papel do convite deve ser editor ou viewer.'
      using errcode = '22023';
  end if;

  if v_email is not null and (
    char_length(v_email) > 254
    or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$'
  ) then
    raise exception 'invalid email: confira o e-mail convidado.'
      using errcode = '22023';
  end if;

  if v_email is not null then
    perform pg_advisory_xact_lock(
      hashtextextended(
        'flowboard-invite:' || p_board_id::text || ':' || v_email,
        0
      )
    );

    update public.board_invites i
    set status = 'expired'
    where i.board_id = p_board_id
      and i.status = 'pending'
      and i.expires_at <= now()
      and lower(i.email) = v_email;

    if exists (
      select 1
      from public.board_invites i
      where i.board_id = p_board_id
        and i.status = 'pending'
        and i.expires_at > now()
        and lower(i.email) = v_email
    ) then
      raise exception 'duplicate invite: já existe um convite pendente para este e-mail neste quadro.'
        using errcode = '23505';
    end if;

    -- Quem já participa não recebe convite pendente novo: o papel
    -- muda em Compartilhar, não por convite duplicado.
    if exists (
      select 1
      from public.board_members m
      join auth.users u on u.id = m.user_id
      where m.board_id = p_board_id
        and lower(btrim(u.email)) = v_email
    ) then
      raise exception 'already member: esta pessoa já participa do quadro.'
        using errcode = '23505';
    end if;
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');

  insert into public.board_invites (
    board_id, email, token_hash, role, status, expires_at,
    created_by, invited_by, created_at
  )
  values (
    p_board_id,
    v_email,
    encode(digest(v_token, 'sha256'), 'hex'),
    v_role,
    'pending',
    now() + interval '14 days',
    v_user_id,
    v_user_id,
    now()
  )
  returning * into v_invite;

  perform public.log_activity_internal(
    p_board_id,
    v_user_id,
    'invite_created',
    'criou um convite para o quadro',
    jsonb_build_object(
      'invite_id', v_invite.id,
      'role', v_invite.role,
      'has_email', v_invite.email is not null
    )
  );

  return query
  select
    v_invite.id,
    v_invite.board_id,
    v_invite.email,
    v_invite.role,
    v_invite.status,
    v_invite.expires_at,
    v_invite.created_at,
    v_token;
end;
$$;

create or replace function public.accept_board_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_token text;
  v_invite_id uuid;
begin
  v_user_id := public.require_authenticated_user();
  -- Aceita o token puro ou o link inteiro colado: extrai o hex de
  -- 64 caracteres de ?invite=TOKEN, #invite=TOKEN ou do valor cru.
  v_token := lower(coalesce(
    (regexp_match(coalesce(p_token, ''), '([0-9a-fA-F]{64})'))[1],
    ''
  ));

  if char_length(v_token) < 16 or char_length(v_token) > 512 then
    raise exception 'invalid invite: convite inválido, revogado ou expirado.'
      using errcode = '22023';
  end if;

  select i.id into v_invite_id
  from public.board_invites i
  where i.token_hash = encode(digest(v_token, 'sha256'), 'hex')
  order by i.created_at desc, i.id desc
  limit 1;

  if v_invite_id is null then
    raise exception 'invalid invite: convite inválido, revogado ou expirado.'
      using errcode = 'P0002';
  end if;

  return public.accept_invite_internal(v_invite_id, v_user_id, false);
end;
$$;

revoke all on function public.create_board_invite(uuid, text, text)
  from public, anon;
revoke all on function public.accept_board_invite(text)
  from public, anon;
grant execute on function public.create_board_invite(uuid, text, text)
  to authenticated;
grant execute on function public.accept_board_invite(text)
  to authenticated;

commit;
