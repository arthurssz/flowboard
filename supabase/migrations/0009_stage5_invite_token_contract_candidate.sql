-- FlowBoard 0009 — CANDIDATA, NÃO aplicada.
-- Contrato do token de convite à prova de divergência do banco real.
--
-- Bug real após a 0008 (2026-12-20): convite por link pendente
-- (email null, editor), mas SHA-256 do valor exibido no link não
-- conferia com board_invites.token_hash. O código versionado da
-- 0002/0008 gera v_token, grava digest(v_token) e retorna v_token;
-- logo o valor exibido não era esse v_token no ambiente real
-- (overload/trigger legado ou resposta fora do contrato). Esta
-- migration elimina essas fontes e torna o contrato verificável:
--   - remove TODOS os overloads de create/accept_board_invite e
--     recria só a assinatura canônica;
--   - remove triggers não canônicos de board_invites (um trigger
--     legado poderia reescrever token_hash no insert);
--   - retorno renomeado para invite_token (nunca token_hash);
--   - assert transacional: token_hash gravado == SHA-256 do
--     invite_token retornado, senão a criação inteira faz rollback
--     em vez de exibir um link que nunca aceita;
--   - mantém já-membro, duplicado, aceite explícito sem auto-join,
--     e-mail preso ao convite, expiração/revogação/recusa.

begin;

-- Elimina overloads legados das RPCs de convite: o PostgREST não
-- pode resolver para uma versão antiga que retorne outro valor.
do $$
declare
  r record;
begin
  for r in
    select p.proname as function_name,
           pg_get_function_identity_arguments(p.oid) as identity_args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('create_board_invite', 'accept_board_invite')
  loop
    execute format(
      'drop routine if exists public.%I(%s) cascade',
      r.function_name,
      r.identity_args
    );
  end loop;

  -- Só o trigger canônico de sincronização pode tocar convites;
  -- qualquer outro poderia reescrever token_hash após o insert.
  for r in
    select t.tgname as trigger_name
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'board_invites'
      and not t.tgisinternal
      and t.tgname <> 'flowboard_board_invites_before_write'
  loop
    execute format(
      'drop trigger if exists %I on public.board_invites',
      r.trigger_name
    );
  end loop;
end;
$$;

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
  invite_token text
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
  v_token_hash text;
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
  v_token_hash := encode(digest(v_token, 'sha256'), 'hex');

  insert into public.board_invites (
    board_id, email, token_hash, role, status, expires_at,
    created_by, invited_by, created_at
  )
  values (
    p_board_id,
    v_email,
    v_token_hash,
    v_role,
    'pending',
    now() + interval '14 days',
    v_user_id,
    v_user_id,
    now()
  )
  returning * into v_invite;

  -- Contrato: o hash gravado é o SHA-256 do token retornado.
  -- Se algo reescrever token_hash, falhar alto com rollback em
  -- vez de entregar um link inválido.
  if v_invite.token_hash is distinct from v_token_hash then
    raise exception 'invite token mismatch: hash gravado diverge do token retornado.'
      using errcode = '55000';
  end if;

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
