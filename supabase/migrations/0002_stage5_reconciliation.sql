-- =====================================================================
-- FlowBoard — Etapa 5 / P0.1: reconciliação segura do schema
-- =====================================================================
-- Objetivo: fazer o banco real divergente e uma instalação limpa após
-- a 0001 convergirem para o mesmo contrato usado pelo app, sem apagar
-- linhas e sem remover colunas legadas.
--
-- Decisões centrais:
--   * Colunas canônicas e legadas coexistem e são sincronizadas:
--     profiles.display_name/name, board_members.joined_at/created_at,
--     board_invites.created_by/invited_by, status/timestamps e
--     activity_log.type/message/metadata com action/detail legados.
--   * boards.updated_by legado é preservado e preenchido pelo trigger
--     a partir de auth.uid() quando há sessão, sem grant de escrita.
--   * Membros, convites e atividade são gerenciados por RPCs estreitas
--     security definer. O app não insere membro/convite/atividade
--     diretamente, nem lê e-mail de colegas pela lista de membros.
--   * Convite por e-mail nunca entra sozinho: a pessoa lista, aceita
--     ou recusa explicitamente. A função antiga de reivindicação
--     automática é removida.
--   * boards.version é fonte única do servidor: nasce 1 e cada update
--     soma 1 ao valor anterior, ignorando qualquer versão do cliente.
--   * Constraints/FKs novas entram NOT VALID e só são validadas se os
--     dados existentes já estiverem limpos. Órfãos/inválidos legados
--     não são apagados para "fazer a migration passar"; eles ficam
--     visíveis nas verificações comentadas no fim do arquivo.
--
-- Como aplicar (somente com autorização explícita para DDL):
-- Supabase Dashboard > SQL Editor > cole o arquivo inteiro > Run.
-- O script é transacional: se qualquer etapa falhar, nada é aplicado.
-- Ele também é idempotente para o schema real divergente inventariado
-- em 20/12/2026, para a instalação limpa da 0001 e para uma segunda
-- execução da própria 0002. Esta revisão local ainda não foi aplicada
-- ao Supabase real.
-- =====================================================================

begin;

-- Evita duas aplicações simultâneas e não espera indefinidamente por
-- uma transação longa do app. Se houver lock, a migration falha e pode
-- ser tentada de novo em uma janela tranquila, sem aplicar metade.
select pg_advisory_xact_lock(hashtextextended('flowboard:0002_stage5_reconciliation', 0));
set local lock_timeout = '15s';
set local search_path = public, extensions, pg_temp;

-- gen_random_bytes/digest para tokens de convite. Se a extensão já
-- estiver no schema extensions (padrão Supabase), ela não é movida;
-- as funções abaixo usam search_path = public, extensions.
create extension if not exists pgcrypto with schema public;

-- Se pgcrypto estiver em public, digest/gen_random_bytes não ficam
-- chamáveis pelo app; só as RPCs security definer (dono postgres) usam.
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
      and p.proname in ('digest', 'gen_random_bytes')
  loop
    execute format(
      'revoke all on function public.%I(%s) from public, anon, authenticated',
      r.function_name,
      r.identity_args
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Tabelas: cria somente se alguma não existir
-- ---------------------------------------------------------------------
-- Em banco existente, estes CREATEs não alteram nada. As colunas que
-- faltarem são adicionadas logo abaixo, sem defaults que escondam os
-- valores legados antes do backfill.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  name text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  document jsonb not null default '{"labels": [], "lists": []}'::jsonb,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create table if not exists public.board_members (
  board_id uuid not null references public.boards (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null,
  invited_by uuid references auth.users (id) on delete set null,
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);

create table if not exists public.board_invites (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards (id) on delete cascade,
  email text,
  token_hash text not null unique,
  role text not null,
  status text not null default 'pending',
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_by uuid references auth.users (id) on delete set null,
  invited_by uuid references auth.users (id) on delete set null,
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  declined_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_log (
  id bigint generated by default as identity primary key,
  board_id uuid not null references public.boards (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  actor_name text not null default 'Alguém',
  type text not null,
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  action text not null default 'save',
  detail text,
  created_at timestamptz not null default now()
);

-- União canônica + legada. Sem defaults aqui de propósito: primeiro
-- copiamos name->display_name, created_at->joined_at etc.; defaults
-- entram depois do backfill.
alter table public.profiles
  add column if not exists email text,
  add column if not exists name text,
  add column if not exists display_name text,
  add column if not exists avatar_url text,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

alter table public.boards
  add column if not exists owner_id uuid,
  add column if not exists title text,
  add column if not exists document jsonb,
  add column if not exists version bigint,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz,
  add column if not exists updated_by uuid;

alter table public.board_members
  add column if not exists role text,
  add column if not exists invited_by uuid,
  add column if not exists joined_at timestamptz,
  add column if not exists created_at timestamptz;

alter table public.board_invites
  add column if not exists email text,
  add column if not exists token_hash text,
  add column if not exists role text,
  add column if not exists status text,
  add column if not exists expires_at timestamptz,
  add column if not exists created_by uuid,
  add column if not exists invited_by uuid,
  add column if not exists accepted_by uuid,
  add column if not exists accepted_at timestamptz,
  add column if not exists revoked_at timestamptz,
  add column if not exists declined_at timestamptz,
  add column if not exists created_at timestamptz;

alter table public.activity_log
  add column if not exists board_id uuid,
  add column if not exists actor_id uuid,
  add column if not exists actor_name text,
  add column if not exists type text,
  add column if not exists message text,
  add column if not exists metadata jsonb,
  add column if not exists action text,
  add column if not exists detail text,
  add column if not exists created_at timestamptz;

-- ---------------------------------------------------------------------
-- Remove policies/triggers/funções antigas antes do backfill
-- ---------------------------------------------------------------------
-- Policies legadas podem ser "public" e com nomes desconhecidos; por
-- isso removemos todas as policies das cinco tabelas e recriamos só o
-- conjunto canônico no fim. Triggers legados também saem antes do
-- backfill para não incrementarem version nem bloquearem a correção.
-- Triggers internos de FK (tgisinternal) são preservados.

do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles', 'boards', 'board_members', 'board_invites', 'activity_log')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;

  for r in
    select c.relname as table_name, t.tgname as trigger_name
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('profiles', 'boards', 'board_members', 'board_invites', 'activity_log')
      and not t.tgisinternal
  loop
    execute format('drop trigger if exists %I on public.%I', r.trigger_name, r.table_name);
  end loop;

  -- Em auth.users removemos só o nosso trigger de perfil, nunca os
  -- triggers internos do Supabase Auth.
  for r in
    select t.tgname as trigger_name
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_proc p on p.oid = t.tgfoid
    where n.nspname = 'auth'
      and c.relname = 'users'
      and not t.tgisinternal
      and (t.tgname = 'on_auth_user_created' or p.proname = 'handle_new_user')
  loop
    execute format('drop trigger if exists %I on auth.users', r.trigger_name);
  end loop;

  -- Funções legadas perigosas e funções que serão recriadas com a
  -- assinatura exata. DROP ROUTINE cobre função/procedimento e usa os
  -- argumentos reais, então assinaturas legadas desconhecidas também
  -- são removidas. shares_board_with NÃO está na lista legada: é o
  -- helper canônico e é recriado abaixo.
  for r in
    select p.proname as function_name,
           pg_get_function_identity_arguments(p.oid) as identity_args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind in ('f', 'p')
      and p.proname in (
        'accept_invite', 'create_invite', 'list_invites', 'revoke_invite',
        'shares_board', 'claim_email_invites', 'protect_board_owner',
        'can_view_board', 'create_board', 'invite_to_board',
        'list_my_boards', 'save_board', 'set_updated_at',
        'board_role', 'is_board_member', 'can_edit_board', 'is_board_owner',
        'shares_board_with', 'handle_new_user', 'handle_new_board',
        'touch_board', 'protect_last_owner', 'sync_profile_names',
        'sync_board_member_timestamps', 'sync_board_invite', 'sync_activity_log',
        'current_actor_name', 'board_role_rank', 'log_activity_internal',
        'accept_invite_internal', 'require_authenticated_user',
        'list_board_members', 'list_board_invites', 'create_board_invite',
        'revoke_board_invite', 'change_board_member_role',
        'remove_board_member', 'leave_board', 'accept_board_invite',
        'list_my_email_invites', 'accept_email_invite',
        'decline_email_invite', 'log_activity', 'list_board_activity'
      )
  loop
    execute format(
      'drop routine if exists public.%I(%s) cascade',
      r.function_name,
      r.identity_args
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Helpers temporários da migration (apagados antes do commit)
-- ---------------------------------------------------------------------
-- Eles encapsulam o padrão seguro: criar NOT VALID, validar somente
-- se não houver violação/órfão, e nunca apagar dado para forçar.

create or replace function pg_temp.flowboard_ensure_check(
  p_table text,
  p_constraint text,
  p_expression text
)
returns void
language plpgsql
as $fn$
declare
  v_validated boolean;
  v_has_violation boolean;
begin
  -- Se já existe um CHECK com o nome canônico mas definição legada
  -- (ex.: board_invites.role ainda aceitando 'owner' ou status sem
  -- 'declined'), a definição nova prevalece. Recriar dentro da mesma
  -- transação, depois do backfill, não apaga linhas; dado inválido
  -- legado continua preservado porque o novo check entra NOT VALID.
  if exists (
    select 1
    from pg_constraint
    where conrelid = format('public.%I', p_table)::regclass
      and conname = p_constraint
      and contype = 'c'
  ) then
    execute format(
      'alter table public.%I drop constraint %I',
      p_table, p_constraint
    );
  end if;

  execute format(
    'alter table public.%I add constraint %I check (%s) not valid',
    p_table, p_constraint, p_expression
  );

  select convalidated into v_validated
  from pg_constraint
  where conrelid = format('public.%I', p_table)::regclass
    and conname = p_constraint;

  if not coalesce(v_validated, false) then
    execute format(
      'select exists (select 1 from public.%I where not coalesce((%s), true))',
      p_table, p_expression
    ) into v_has_violation;

    if v_has_violation then
      raise notice 'FlowBoard 0002: check % em % ficou NOT VALID por dado legado inválido (nada foi apagado).',
        p_constraint, p_table;
    else
      execute format(
        'alter table public.%I validate constraint %I',
        p_table, p_constraint
      );
    end if;
  end if;
end;
$fn$;

create or replace function pg_temp.flowboard_ensure_fk(
  p_table text,
  p_constraint text,
  p_column text,
  p_ref_schema text,
  p_ref_table text,
  p_ref_column text,
  p_on_delete text
)
returns void
language plpgsql
as $fn$
declare
  v_constraint text;
  v_validated boolean;
  v_has_orphan boolean;
begin
  -- Reaproveita FK equivalente já existente, mesmo com outro nome
  -- (instalação limpa da 0001), para não duplicar constraints.
  select c.conname, c.convalidated
    into v_constraint, v_validated
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace tn on tn.oid = t.relnamespace
  join pg_class rt on rt.oid = c.confrelid
  join pg_namespace rn on rn.oid = rt.relnamespace
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
  join pg_attribute ra on ra.attrelid = c.confrelid and ra.attnum = any (c.confkey)
  where c.contype = 'f'
    and tn.nspname = 'public'
    and t.relname = p_table
    and a.attname = p_column
    and rn.nspname = p_ref_schema
    and rt.relname = p_ref_table
    and ra.attname = p_ref_column
    and array_length(c.conkey, 1) = 1
  limit 1;

  if v_constraint is null then
    v_constraint := p_constraint;
    execute format(
      'alter table public.%I add constraint %I foreign key (%I) references %I.%I (%I) on delete %s not valid',
      p_table, p_constraint, p_column, p_ref_schema, p_ref_table, p_ref_column, p_on_delete
    );
    v_validated := false;
  end if;

  if not coalesce(v_validated, false) then
    execute format(
      'select exists (
         select 1
         from public.%I child
         left join %I.%I parent on parent.%I = child.%I
         where child.%I is not null and parent.%I is null
       )',
      p_table, p_ref_schema, p_ref_table,
      p_ref_column, p_column, p_column, p_ref_column
    ) into v_has_orphan;

    if v_has_orphan then
      raise notice 'FlowBoard 0002: FK % em % ficou NOT VALID por órfão legado (nada foi apagado).',
        v_constraint, p_table;
    else
      execute format(
        'alter table public.%I validate constraint %I',
        p_table, v_constraint
      );
    end if;
  end if;
end;
$fn$;

create or replace function pg_temp.flowboard_ensure_index(
  p_index text,
  p_definition text,
  p_duplicate_query text default null
)
returns void
language plpgsql
as $fn$
declare
  v_has_duplicate boolean;
begin
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = p_index
      and c.relkind in ('i', 'I')
  ) then
    return;
  end if;

  if p_duplicate_query is not null then
    execute p_duplicate_query into v_has_duplicate;
    if coalesce(v_has_duplicate, false) then
      raise notice 'FlowBoard 0002: índice único % não criado por duplicidade legada (nada foi apagado); a RPC continua bloqueando novos duplicados.',
        p_index;
      return;
    end if;
  end if;

  execute p_definition;
end;
$fn$;

create or replace function pg_temp.flowboard_ensure_pk(
  p_table text,
  p_constraint text,
  p_columns text[]
)
returns void
language plpgsql
as $fn$
declare
  v_column_list text;
  v_null_test text;
  v_has_problem boolean;
begin
  if exists (
    select 1
    from pg_constraint
    where conrelid = format('public.%I', p_table)::regclass
      and contype = 'p'
  ) then
    return;
  end if;

  select string_agg(format('%I', c), ', '),
         string_agg(format('%I is null', c), ' or ')
    into v_column_list, v_null_test
  from unnest(p_columns) as c;

  execute format(
    'select exists (select 1 from public.%I where %s)
        or exists (select 1 from public.%I group by %s having count(*) > 1)',
    p_table, v_null_test, p_table, v_column_list
  ) into v_has_problem;

  if v_has_problem then
    raise notice 'FlowBoard 0002: PK % em % não criada por nulo/duplicidade legada (nada foi apagado).',
      p_constraint, p_table;
    return;
  end if;

  execute format(
    'alter table public.%I add constraint %I primary key (%s)',
    p_table, p_constraint, v_column_list
  );
end;
$fn$;

create or replace function pg_temp.flowboard_set_not_null_if_clean(
  p_table text,
  p_column text
)
returns void
language plpgsql
as $fn$
declare
  v_is_nullable boolean;
  v_has_null boolean;
begin
  select not a.attnotnull into v_is_nullable
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = p_table
    and a.attname = p_column
    and not a.attisdropped;

  if not coalesce(v_is_nullable, false) then
    return;
  end if;

  execute format(
    'select exists (select 1 from public.%I where %I is null)',
    p_table, p_column
  ) into v_has_null;

  if v_has_null then
    raise notice 'FlowBoard 0002: %.% continua nullable por nulo legado (nada foi apagado).',
      p_table, p_column;
  else
    execute format(
      'alter table public.%I alter column %I set not null',
      p_table, p_column
    );
  end if;
end;
$fn$;

-- ---------------------------------------------------------------------
-- Normalização de tipos óbvios (json -> jsonb, version -> bigint)
-- ---------------------------------------------------------------------

do $$
declare
  v_type text;
begin
  select format_type(a.atttypid, a.atttypmod) into v_type
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'boards' and a.attname = 'document';
  if v_type = 'json' then
    alter table public.boards
      alter column document type jsonb using document::jsonb;
  end if;

  select format_type(a.atttypid, a.atttypmod) into v_type
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'activity_log' and a.attname = 'metadata';
  if v_type = 'json' then
    alter table public.activity_log
      alter column metadata type jsonb using metadata::jsonb;
  end if;

  select format_type(a.atttypid, a.atttypmod) into v_type
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'boards' and a.attname = 'version';
  if v_type in ('smallint', 'integer') then
    alter table public.boards
      alter column version type bigint using version::bigint;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Backfill sem apagar dados
-- ---------------------------------------------------------------------

-- Perfis de contas que já existiam: cria os que faltam a partir do
-- Auth e completa campos vazios, sem sobrescrever nome/avatar que a
-- pessoa já tenha ajustado no perfil.
insert into public.profiles (id, email, name, display_name, avatar_url, created_at, updated_at)
select
  u.id,
  nullif(lower(btrim(u.email)), ''),
  coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
  coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
  u.raw_user_meta_data ->> 'avatar_url',
  coalesce(u.created_at, now()),
  now()
from auth.users u
where not exists (
  select 1 from public.profiles p where p.id = u.id
);

update public.profiles p
set email = coalesce(nullif(lower(btrim(u.email)), ''), p.email),
    display_name = coalesce(
      nullif(btrim(p.display_name), ''),
      nullif(btrim(p.name), ''),
      u.raw_user_meta_data ->> 'full_name',
      u.raw_user_meta_data ->> 'name'
    ),
    name = coalesce(
      nullif(btrim(p.name), ''),
      nullif(btrim(p.display_name), ''),
      u.raw_user_meta_data ->> 'full_name',
      u.raw_user_meta_data ->> 'name'
    ),
    avatar_url = coalesce(
      nullif(btrim(p.avatar_url), ''),
      u.raw_user_meta_data ->> 'avatar_url'
    )
from auth.users u
where u.id = p.id;

-- Sincroniza display_name <-> name também para perfil órfão de Auth.
update public.profiles
set email = nullif(lower(btrim(email)), ''),
    display_name = coalesce(nullif(btrim(display_name), ''), nullif(btrim(name), '')),
    name = coalesce(nullif(btrim(name), ''), nullif(btrim(display_name), '')),
    avatar_url = nullif(btrim(avatar_url), ''),
    created_at = coalesce(created_at, updated_at, now()),
    updated_at = coalesce(updated_at, created_at, now())
where email is distinct from nullif(lower(btrim(email)), '')
   or display_name is distinct from coalesce(nullif(btrim(display_name), ''), nullif(btrim(name), ''))
   or name is distinct from coalesce(nullif(btrim(name), ''), nullif(btrim(display_name), ''))
   or avatar_url is distinct from nullif(btrim(avatar_url), '')
   or created_at is null
   or updated_at is null;

-- Quadros: título aparado, documento com labels/lists quando faltam
-- (preservando automations e chaves futuras), version mínima e datas.
-- Título maior que 120 ou documento com labels/lists de tipo errado
-- NÃO é truncado/apagado: o check correspondente fica NOT VALID.
update public.boards
set title = case
      when title is null or btrim(title) = '' then 'Quadro sem título'
      else btrim(title)
    end,
    document = case
      when document is null then '{"labels": [], "lists": []}'::jsonb
      when jsonb_typeof(document) = 'object'
        then '{"labels": [], "lists": []}'::jsonb || document
      else document
    end,
    version = case when version is null or version < 1 then 1 else version end,
    created_at = coalesce(created_at, updated_at, now()),
    updated_at = coalesce(updated_at, created_at, now())
where title is null
   or btrim(title) = ''
   or title <> btrim(title)
   or document is null
   or (jsonb_typeof(document) = 'object' and (not (document ? 'labels') or not (document ? 'lists')))
   or version is null
   or version < 1
   or created_at is null
   or updated_at is null;

-- Membros: papel normalizado (inválido vira viewer, menor privilégio;
-- dono do quadro vira owner) e joined_at <-> created_at sincronizados.
update public.board_members m
set role = case
      when lower(btrim(coalesce(m.role, ''))) in ('owner', 'editor', 'viewer')
        then lower(btrim(m.role))
      when b.owner_id = m.user_id then 'owner'
      else 'viewer'
    end,
    joined_at = coalesce(m.joined_at, m.created_at, now()),
    created_at = coalesce(m.created_at, m.joined_at, now()),
    invited_by = case
      when b.owner_id = m.user_id then coalesce(m.invited_by, b.owner_id)
      else m.invited_by
    end
from public.boards b
where b.id = m.board_id;

update public.board_members
set role = case
      when lower(btrim(coalesce(role, ''))) in ('owner', 'editor', 'viewer')
        then lower(btrim(role))
      else 'viewer'
    end,
    joined_at = coalesce(joined_at, created_at, now()),
    created_at = coalesce(created_at, joined_at, now())
where not exists (
  select 1 from public.boards b where b.id = board_members.board_id
);

-- O dono primário (boards.owner_id) precisa ser membro owner. Só
-- insere se a conta ainda existe no Auth, para não criar órfão novo.
update public.board_members m
set role = 'owner',
    invited_by = coalesce(m.invited_by, b.owner_id)
from public.boards b
where b.id = m.board_id
  and b.owner_id = m.user_id
  and m.role <> 'owner';

insert into public.board_members (board_id, user_id, role, invited_by, joined_at, created_at)
select b.id, b.owner_id, 'owner', b.owner_id,
       coalesce(b.created_at, now()), coalesce(b.created_at, now())
from public.boards b
where b.owner_id is not null
  and exists (select 1 from auth.users u where u.id = b.owner_id)
  and not exists (
    select 1
    from public.board_members m
    where m.board_id = b.id and m.user_id = b.owner_id
  );

-- Convites: e-mail normalizado, papel seguro, criador sincronizado
-- nas duas colunas e status derivado dos timestamps legados.
update public.board_invites
set email = nullif(lower(btrim(email)), ''),
    role = case
      when lower(btrim(coalesce(role, ''))) in ('editor', 'viewer')
        then lower(btrim(role))
      else 'viewer'
    end,
    created_at = coalesce(created_at, now()),
    expires_at = coalesce(expires_at, coalesce(created_at, now()) + interval '14 days'),
    created_by = coalesce(created_by, invited_by),
    invited_by = coalesce(invited_by, created_by),
    token_hash = nullif(btrim(token_hash), '');

update public.board_invites
set status = case
      when accepted_at is not null or accepted_by is not null then 'accepted'
      when declined_at is not null then 'declined'
      when revoked_at is not null then 'revoked'
      when expires_at <= now() then 'expired'
      else 'pending'
    end
where status is null
   or lower(btrim(status)) not in ('pending', 'accepted', 'revoked', 'declined', 'expired')
   or lower(btrim(status)) = 'pending';

update public.board_invites
set status = lower(btrim(status)),
    accepted_at = case
      when lower(btrim(status)) = 'accepted'
        then coalesce(accepted_at, created_at, now())
      else accepted_at
    end,
    revoked_at = case
      when lower(btrim(status)) = 'revoked'
        then coalesce(revoked_at, created_at, now())
      else revoked_at
    end,
    declined_at = case
      when lower(btrim(status)) = 'declined'
        then coalesce(declined_at, created_at, now())
      else declined_at
    end,
    token_hash = coalesce(
      token_hash,
      encode(digest(gen_random_uuid()::text || gen_random_uuid()::text, 'sha256'), 'hex')
    );

-- Atividade: nome do ator a partir do perfil (sem usar e-mail),
-- metadata sempre objeto e textos mínimos para linhas legadas vazias.
update public.activity_log a
set actor_name = coalesce(
      nullif(btrim(p.display_name), ''),
      nullif(btrim(p.name), ''),
      'Alguém'
    )
from public.profiles p
where p.id = a.actor_id
  and (a.actor_name is null or btrim(a.actor_name) = '' or a.actor_name = 'Alguém');

-- action/detail são colunas legadas reais (action NOT NULL com check
-- próprio no banco inventariado). Elas NÃO são removidas: o backfill
-- traduz action/detail -> type/message/metadata quando o canônico
-- está vazio e type/message -> action/detail quando o legado está
-- vazio/inválido. Valores legados válidos são preservados; o
-- mapeamento também fica em metadata.legacy_action/legacy_detail.
update public.activity_log
set actor_name = coalesce(nullif(btrim(actor_name), ''), 'Alguém'),
    type = coalesce(
      nullif(lower(btrim(coalesce(type, ''))), ''),
      case lower(btrim(coalesce(action, '')))
        when 'create' then 'board_created'
        when 'join' then 'member_joined'
        when 'invite' then 'invite_created'
        else 'automation'
      end
    ),
    message = coalesce(
      nullif(btrim(coalesce(message, '')), ''),
      nullif(btrim(coalesce(detail, '')), ''),
      case lower(btrim(coalesce(action, '')))
        when 'create' then 'criou o quadro'
        when 'join' then 'entrou no quadro'
        when 'invite' then 'criou um convite'
        when 'member_role' then 'alterou o papel de um membro'
        when 'member_remove' then 'removeu um membro'
        when 'invite_revoke' then 'revogou um convite'
        when 'rename' then 'renomeou o quadro'
        when 'save' then 'salvou alterações no quadro'
        else 'registrou uma atividade'
      end
    ),
    action = case
      when lower(btrim(coalesce(action, ''))) in (
        'create', 'save', 'invite', 'join', 'member_role',
        'member_remove', 'invite_revoke', 'rename'
      ) then lower(btrim(action))
      else case lower(btrim(coalesce(type, '')))
        when 'board_created' then 'create'
        when 'member_joined' then 'join'
        when 'invite_created' then 'invite'
        else 'save'
      end
    end,
    detail = coalesce(
      nullif(btrim(coalesce(detail, '')), ''),
      nullif(btrim(coalesce(message, '')), ''),
      case lower(btrim(coalesce(action, '')))
        when 'create' then 'criou o quadro'
        when 'join' then 'entrou no quadro'
        when 'invite' then 'criou um convite'
        when 'member_role' then 'alterou o papel de um membro'
        when 'member_remove' then 'removeu um membro'
        when 'invite_revoke' then 'revogou um convite'
        when 'rename' then 'renomeou o quadro'
        when 'save' then 'salvou alterações no quadro'
        else 'registrou uma atividade'
      end
    ),
    metadata = (
      jsonb_build_object(
        'legacy_action', nullif(lower(btrim(coalesce(action, ''))), ''),
        'legacy_detail', nullif(btrim(coalesce(detail, '')), '')
      )
      || case
           when metadata is null then '{}'::jsonb
           when jsonb_typeof(metadata) = 'object' then metadata
           else jsonb_build_object('legacy_metadata', metadata)
         end
    ),
    created_at = coalesce(created_at, now());

-- ---------------------------------------------------------------------
-- activity_log.id: bigint com identity/sequence nos dois mundos
-- ---------------------------------------------------------------------
-- Banco real já tem bigint: garante identity ou sequence e avança a
-- sequence para depois do maior id. Instalação limpa da 0001 tem
-- uuid: o uuid é preservado em legacy_id (renomeando a coluna, sem
-- apagar a linha) e um novo id bigint é numerado pela ordem de
-- criação. A RPC list_board_activity retorna esse bigint.

do $$
declare
  v_type text;
  v_attnum smallint;
  v_is_identity text;
  v_default text;
  v_sequence text;
  v_max_id bigint;
  v_last_value bigint;
  v_is_called boolean;
  r record;
begin
  select format_type(a.atttypid, a.atttypmod), a.attnum
    into v_type, v_attnum
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'activity_log'
    and a.attname = 'id'
    and not a.attisdropped;

  if v_type = 'uuid' then
    -- Solta PK/unique e índices que só apontam para o id uuid.
    for r in
      select conname
      from pg_constraint
      where conrelid = 'public.activity_log'::regclass
        and contype in ('p', 'u')
        and conkey = array[v_attnum]
    loop
      execute format('alter table public.activity_log drop constraint %I', r.conname);
    end loop;

    for r in
      select c.relname as index_name
      from pg_index i
      join pg_class c on c.oid = i.indexrelid
      where i.indrelid = 'public.activity_log'::regclass
        and i.indkey::text = v_attnum::text
    loop
      execute format('drop index if exists public.%I', r.index_name);
    end loop;

    if exists (
      select 1 from pg_attribute
      where attrelid = 'public.activity_log'::regclass
        and attname = 'legacy_id'
        and not attisdropped
    ) then
      update public.activity_log set legacy_id = id where legacy_id is null;
      alter table public.activity_log drop column id;
    else
      alter table public.activity_log rename column id to legacy_id;
    end if;

    alter table public.activity_log add column id bigint;

    update public.activity_log a
    set id = numbered.rn
    from (
      select ctid,
             row_number() over (order by created_at nulls last, legacy_id) as rn
      from public.activity_log
    ) numbered
    where a.ctid = numbered.ctid;

    alter table public.activity_log alter column id set not null;
    alter table public.activity_log
      alter column id add generated by default as identity;

  elsif v_type in ('smallint', 'integer') then
    alter table public.activity_log
      alter column id type bigint using id::bigint;

  elsif v_type <> 'bigint' then
    raise exception 'FlowBoard 0002: tipo inesperado em activity_log.id (%); migration abortada sem alterar dados.', v_type;
  end if;

  -- Preenche id nulo legado depois do maior id existente. Em coluna
  -- GENERATED ALWAYS (schema real), nem mesmo um UPDATE sem linhas é
  -- aceito pelo Postgres; além disso id é NOT NULL nesse desenho.
  if exists (select 1 from public.activity_log where id is null)
     and not exists (
       select 1
       from pg_attribute
       where attrelid = 'public.activity_log'::regclass
         and attname = 'id'
         and attidentity = 'a'
         and not attisdropped
     ) then
    update public.activity_log a
    set id = base.max_id + numbered.rn
    from (
      select ctid, row_number() over (order by created_at nulls last, ctid) as rn
      from public.activity_log
      where id is null
    ) numbered
    cross join (
      select coalesce(max(id), 0) as max_id from public.activity_log
    ) base
    where a.ctid = numbered.ctid;
  end if;

  select is_identity, column_default
    into v_is_identity, v_default
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'activity_log'
    and column_name = 'id';

  if coalesce(v_is_identity, 'NO') = 'NO' and v_default is null then
    alter table public.activity_log
      alter column id add generated by default as identity;
  elsif coalesce(v_is_identity, 'NO') = 'NO'
        and v_default like 'nextval(%'
        and pg_get_serial_sequence('public.activity_log', 'id') is null then
    -- Sequence solta, não ligada à coluna: troca por identity para a
    -- garantia ficar no schema, não em um default frágil.
    alter table public.activity_log alter column id drop default;
    alter table public.activity_log
      alter column id add generated by default as identity;
  end if;

  v_sequence := pg_get_serial_sequence('public.activity_log', 'id');
  if v_sequence is not null then
    select max(id) into v_max_id from public.activity_log;
    execute format('select last_value, is_called from %s', v_sequence)
      into v_last_value, v_is_called;
    if v_max_id is not null
       and (v_max_id > v_last_value
            or (v_max_id = v_last_value and not coalesce(v_is_called, false))) then
      perform setval(v_sequence::regclass, v_max_id, true);
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Defaults canônicos
-- ---------------------------------------------------------------------

alter table public.profiles
  alter column created_at set default now(),
  alter column updated_at set default now();

alter table public.boards
  alter column id set default gen_random_uuid(),
  alter column document set default '{"labels": [], "lists": []}'::jsonb,
  alter column version set default 1,
  alter column created_at set default now(),
  alter column updated_at set default now();

alter table public.board_members
  alter column role set default 'viewer',
  alter column joined_at set default now(),
  alter column created_at set default now();

alter table public.board_invites
  alter column id set default gen_random_uuid(),
  alter column role set default 'viewer',
  alter column status set default 'pending',
  alter column expires_at set default (now() + interval '14 days'),
  alter column created_at set default now();

alter table public.activity_log
  alter column actor_name set default 'Alguém',
  alter column metadata set default '{}'::jsonb,
  alter column action set default 'save',
  alter column created_at set default now();

-- ---------------------------------------------------------------------
-- Checks (NOT VALID + validação somente se o legado estiver limpo)
-- ---------------------------------------------------------------------
-- O inventário real tinha board_invites.role aceitando 'owner' e
-- status sem 'declined'. Checks legados com outros nomes que ainda
-- imponham esses conjuntos antigos são removidos aqui (depois do
-- backfill que já converteu owner -> viewer); os checks canônicos
-- abaixo passam a prevalecer. O check legado de activity_log.action
-- é preservado: os valores mapeados pertencem ao conjunto dele.

do $$
declare
  r record;
begin
  for r in
    select c.conname, pg_get_constraintdef(c.oid) as definition
    from pg_constraint c
    where c.conrelid = 'public.board_invites'::regclass
      and c.contype = 'c'
  loop
    if (r.definition ~* '\mrole\M' and r.definition like '%''owner''%')
       or (r.definition ~* '\mstatus\M'
           and r.definition like '%''pending''%'
           and r.definition not like '%''declined''%') then
      execute format(
        'alter table public.board_invites drop constraint %I',
        r.conname
      );
    end if;
  end loop;
end;
$$;

select pg_temp.flowboard_ensure_check('profiles', 'profiles_email_format_check',
  $expr$email is null or (char_length(email) <= 254 and email = lower(btrim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$')$expr$);
select pg_temp.flowboard_ensure_check('profiles', 'profiles_display_name_length_check',
  $expr$display_name is null or char_length(display_name) <= 120$expr$);
select pg_temp.flowboard_ensure_check('profiles', 'profiles_name_length_check',
  $expr$name is null or char_length(name) <= 120$expr$);
select pg_temp.flowboard_ensure_check('profiles', 'profiles_avatar_url_length_check',
  $expr$avatar_url is null or char_length(avatar_url) <= 2048$expr$);

select pg_temp.flowboard_ensure_check('boards', 'boards_title_length_check',
  $expr$char_length(btrim(title)) between 1 and 120$expr$);
select pg_temp.flowboard_ensure_check('boards', 'boards_document_shape_check',
  $expr$jsonb_typeof(document) = 'object' and jsonb_typeof(document -> 'labels') = 'array' and jsonb_typeof(document -> 'lists') = 'array'$expr$);
select pg_temp.flowboard_ensure_check('boards', 'boards_document_size_check',
  $expr$pg_column_size(document) <= 1048576$expr$);
select pg_temp.flowboard_ensure_check('boards', 'boards_version_check',
  $expr$version >= 1$expr$);

select pg_temp.flowboard_ensure_check('board_members', 'board_members_role_check',
  $expr$role in ('owner', 'editor', 'viewer')$expr$);

select pg_temp.flowboard_ensure_check('board_invites', 'board_invites_role_check',
  $expr$role in ('editor', 'viewer')$expr$);
select pg_temp.flowboard_ensure_check('board_invites', 'board_invites_status_check',
  $expr$status in ('pending', 'accepted', 'revoked', 'declined', 'expired')$expr$);
select pg_temp.flowboard_ensure_check('board_invites', 'board_invites_email_format_check',
  $expr$email is null or (char_length(email) <= 254 and email = lower(btrim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$')$expr$);
select pg_temp.flowboard_ensure_check('board_invites', 'board_invites_token_hash_check',
  $expr$char_length(token_hash) between 32 and 256 and token_hash !~ '[[:space:]]'$expr$);
select pg_temp.flowboard_ensure_check('board_invites', 'board_invites_expiry_check',
  $expr$expires_at > created_at$expr$);
select pg_temp.flowboard_ensure_check('board_invites', 'board_invites_terminal_timestamps_check',
  $expr$(status <> 'accepted' or accepted_at is not null) and (status <> 'revoked' or revoked_at is not null) and (status <> 'declined' or declined_at is not null)$expr$);

select pg_temp.flowboard_ensure_check('activity_log', 'activity_log_type_check',
  $expr$char_length(type) between 1 and 64 and type ~ '^[a-z][a-z0-9_]*$'$expr$);
select pg_temp.flowboard_ensure_check('activity_log', 'activity_log_message_length_check',
  $expr$char_length(btrim(message)) between 1 and 1000$expr$);
select pg_temp.flowboard_ensure_check('activity_log', 'activity_log_actor_name_length_check',
  $expr$char_length(btrim(actor_name)) between 1 and 120$expr$);
select pg_temp.flowboard_ensure_check('activity_log', 'activity_log_metadata_check',
  $expr$jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 16384$expr$);
select pg_temp.flowboard_ensure_check('activity_log', 'activity_log_action_check',
  $expr$action in ('create', 'save', 'invite', 'join', 'member_role', 'member_remove', 'invite_revoke', 'rename')$expr$);
select pg_temp.flowboard_ensure_check('activity_log', 'activity_log_detail_length_check',
  $expr$detail is null or char_length(btrim(detail)) between 1 and 1000$expr$);

-- ---------------------------------------------------------------------
-- FKs seguras (NOT VALID + validação somente sem órfãos)
-- ---------------------------------------------------------------------

select pg_temp.flowboard_ensure_fk('profiles', 'profiles_id_fkey',
  'id', 'auth', 'users', 'id', 'cascade');
select pg_temp.flowboard_ensure_fk('boards', 'boards_owner_id_fkey',
  'owner_id', 'auth', 'users', 'id', 'cascade');
select pg_temp.flowboard_ensure_fk('boards', 'boards_updated_by_fkey',
  'updated_by', 'auth', 'users', 'id', 'set null');
select pg_temp.flowboard_ensure_fk('board_members', 'board_members_board_id_fkey',
  'board_id', 'public', 'boards', 'id', 'cascade');
select pg_temp.flowboard_ensure_fk('board_members', 'board_members_user_id_fkey',
  'user_id', 'auth', 'users', 'id', 'cascade');
select pg_temp.flowboard_ensure_fk('board_members', 'board_members_invited_by_fkey',
  'invited_by', 'auth', 'users', 'id', 'set null');
select pg_temp.flowboard_ensure_fk('board_invites', 'board_invites_board_id_fkey',
  'board_id', 'public', 'boards', 'id', 'cascade');
select pg_temp.flowboard_ensure_fk('board_invites', 'board_invites_created_by_fkey',
  'created_by', 'auth', 'users', 'id', 'set null');
select pg_temp.flowboard_ensure_fk('board_invites', 'board_invites_invited_by_fkey',
  'invited_by', 'auth', 'users', 'id', 'set null');
select pg_temp.flowboard_ensure_fk('board_invites', 'board_invites_accepted_by_fkey',
  'accepted_by', 'auth', 'users', 'id', 'set null');
select pg_temp.flowboard_ensure_fk('activity_log', 'activity_log_board_id_fkey',
  'board_id', 'public', 'boards', 'id', 'cascade');
select pg_temp.flowboard_ensure_fk('activity_log', 'activity_log_actor_id_fkey',
  'actor_id', 'auth', 'users', 'id', 'set null');

-- ---------------------------------------------------------------------
-- PKs, índices e NOT NULL condicionais
-- ---------------------------------------------------------------------

select pg_temp.flowboard_ensure_pk('profiles', 'profiles_pkey', array['id']);
select pg_temp.flowboard_ensure_pk('boards', 'boards_pkey', array['id']);
select pg_temp.flowboard_ensure_pk('board_members', 'board_members_pkey', array['board_id', 'user_id']);
select pg_temp.flowboard_ensure_pk('board_invites', 'board_invites_pkey', array['id']);
select pg_temp.flowboard_ensure_pk('activity_log', 'activity_log_pkey', array['id']);

select pg_temp.flowboard_ensure_index('profiles_email_lower_idx',
  'create index profiles_email_lower_idx on public.profiles (lower(email)) where email is not null');
select pg_temp.flowboard_ensure_index('boards_owner_updated_idx',
  'create index boards_owner_updated_idx on public.boards (owner_id, updated_at desc)');
select pg_temp.flowboard_ensure_index('boards_updated_by_idx',
  'create index boards_updated_by_idx on public.boards (updated_by) where updated_by is not null');
select pg_temp.flowboard_ensure_index('board_members_user_idx',
  'create index board_members_user_idx on public.board_members (user_id, board_id)');
select pg_temp.flowboard_ensure_index('board_members_board_role_idx',
  'create index board_members_board_role_idx on public.board_members (board_id, role)');
select pg_temp.flowboard_ensure_index('board_invites_board_status_expires_idx',
  'create index board_invites_board_status_expires_idx on public.board_invites (board_id, status, expires_at)');
select pg_temp.flowboard_ensure_index('board_invites_email_pending_idx',
  'create index board_invites_email_pending_idx on public.board_invites (lower(email), status, expires_at) where email is not null');
select pg_temp.flowboard_ensure_index('activity_log_board_created_idx',
  'create index activity_log_board_created_idx on public.activity_log (board_id, created_at desc, id desc)');
select pg_temp.flowboard_ensure_index('activity_log_actor_created_idx',
  'create index activity_log_actor_created_idx on public.activity_log (actor_id, created_at desc) where actor_id is not null');

-- Únicos somente se o legado não tiver duplicidade. Se tiver, a
-- migration avisa (NOTICE) e as RPCs continuam bloqueando duplicado
-- novo com advisory lock + checagem explícita.
select pg_temp.flowboard_ensure_index('board_invites_token_hash_uidx',
  'create unique index board_invites_token_hash_uidx on public.board_invites (token_hash)',
  $q$select exists (select 1 from public.board_invites where token_hash is not null group by token_hash having count(*) > 1)$q$);
select pg_temp.flowboard_ensure_index('board_invites_pending_email_uidx',
  'create unique index board_invites_pending_email_uidx on public.board_invites (board_id, lower(email)) where email is not null and status = ''pending''',
  $q$select exists (select 1 from public.board_invites where email is not null and status = 'pending' group by board_id, lower(email) having count(*) > 1)$q$);

select pg_temp.flowboard_set_not_null_if_clean('profiles', 'id');
select pg_temp.flowboard_set_not_null_if_clean('profiles', 'created_at');
select pg_temp.flowboard_set_not_null_if_clean('profiles', 'updated_at');
select pg_temp.flowboard_set_not_null_if_clean('boards', 'id');
select pg_temp.flowboard_set_not_null_if_clean('boards', 'owner_id');
select pg_temp.flowboard_set_not_null_if_clean('boards', 'title');
select pg_temp.flowboard_set_not_null_if_clean('boards', 'document');
select pg_temp.flowboard_set_not_null_if_clean('boards', 'version');
select pg_temp.flowboard_set_not_null_if_clean('boards', 'created_at');
select pg_temp.flowboard_set_not_null_if_clean('boards', 'updated_at');
select pg_temp.flowboard_set_not_null_if_clean('board_members', 'board_id');
select pg_temp.flowboard_set_not_null_if_clean('board_members', 'user_id');
select pg_temp.flowboard_set_not_null_if_clean('board_members', 'role');
select pg_temp.flowboard_set_not_null_if_clean('board_members', 'joined_at');
select pg_temp.flowboard_set_not_null_if_clean('board_members', 'created_at');
select pg_temp.flowboard_set_not_null_if_clean('board_invites', 'id');
select pg_temp.flowboard_set_not_null_if_clean('board_invites', 'board_id');
select pg_temp.flowboard_set_not_null_if_clean('board_invites', 'token_hash');
select pg_temp.flowboard_set_not_null_if_clean('board_invites', 'role');
select pg_temp.flowboard_set_not_null_if_clean('board_invites', 'status');
select pg_temp.flowboard_set_not_null_if_clean('board_invites', 'expires_at');
select pg_temp.flowboard_set_not_null_if_clean('board_invites', 'created_at');
select pg_temp.flowboard_set_not_null_if_clean('activity_log', 'id');
select pg_temp.flowboard_set_not_null_if_clean('activity_log', 'board_id');
select pg_temp.flowboard_set_not_null_if_clean('activity_log', 'actor_name');
select pg_temp.flowboard_set_not_null_if_clean('activity_log', 'type');
select pg_temp.flowboard_set_not_null_if_clean('activity_log', 'message');
select pg_temp.flowboard_set_not_null_if_clean('activity_log', 'metadata');
select pg_temp.flowboard_set_not_null_if_clean('activity_log', 'action');
select pg_temp.flowboard_set_not_null_if_clean('activity_log', 'created_at');

-- ---------------------------------------------------------------------
-- Helpers de autorização (security definer, search_path fixo)
-- ---------------------------------------------------------------------
-- Eles só enxergam o papel da própria pessoa logada (auth.uid()), por
-- isso podem ser executados por authenticated e usados nas policies
-- sem recursão de RLS e sem revelar papel de terceiros.

create or replace function public.board_role(p_board_id uuid)
returns text
language sql
stable
security definer
set search_path = public, extensions
as $$
  select m.role
  from public.board_members m
  where m.board_id = p_board_id
    and m.user_id = auth.uid()
  order by case m.role
             when 'owner' then 3
             when 'editor' then 2
             when 'viewer' then 1
             else 0
           end desc
  limit 1
$$;

create or replace function public.is_board_member(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select public.board_role(p_board_id) is not null
$$;

create or replace function public.can_edit_board(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select public.board_role(p_board_id) in ('owner', 'editor')
$$;

create or replace function public.is_board_owner(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select public.board_role(p_board_id) = 'owner'
$$;

create or replace function public.shares_board_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select auth.uid() is not null
     and p_user_id is not null
     and exists (
       select 1
       from public.board_members mine
       join public.board_members theirs
         on theirs.board_id = mine.board_id
       where mine.user_id = auth.uid()
         and theirs.user_id = p_user_id
     )
$$;

-- ---------------------------------------------------------------------
-- Funções internas (sem EXECUTE para o app)
-- ---------------------------------------------------------------------

create or replace function public.require_authenticated_user()
returns uuid
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
begin
  if auth.uid() is null then
    raise exception 'permission denied: entre com sua conta para continuar.'
      using errcode = '28000';
  end if;
  return auth.uid();
end;
$$;

create or replace function public.board_role_rank(p_role text)
returns integer
language sql
immutable
security definer
set search_path = public, extensions
as $$
  select case p_role
           when 'owner' then 3
           when 'editor' then 2
           when 'viewer' then 1
           else 0
         end
$$;

-- Nome exibido do ator: perfil, nunca e-mail.
create or replace function public.current_actor_name(p_user_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_name text;
begin
  if p_user_id is null then
    return 'Alguém';
  end if;

  select coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.name), ''))
    into v_name
  from public.profiles p
  where p.id = p_user_id
  limit 1;

  return left(coalesce(v_name, 'Alguém'), 120);
end;
$$;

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
  -- action/detail legados são preenchidos no mesmo insert para nunca
  -- violar o NOT NULL/check de activity_log.action do banco real.
  v_action := case lower(btrim(coalesce(p_type, '')))
    when 'board_created' then 'create'
    when 'member_joined' then 'join'
    when 'invite_created' then 'invite'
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

-- Núcleo compartilhado de aceite (link e e-mail). Quem chama já
-- identificou o convite; aqui travamos a linha, revalidamos status,
-- prazo e e-mail, entramos sem nunca rebaixar e registramos a
-- atividade. Convite finalizado nunca volta a pending.
create or replace function public.accept_invite_internal(
  p_invite_id uuid,
  p_user_id uuid,
  p_require_email boolean
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_invite public.board_invites%rowtype;
  v_my_email text;
  v_current_role text;
begin
  select i.* into v_invite
  from public.board_invites i
  where i.id = p_invite_id
  for update;

  if not found then
    raise exception 'invalid invite: convite inválido.'
      using errcode = 'P0002';
  end if;

  if v_invite.status = 'accepted' then
    raise exception 'invalid invite: este convite já foi aceito.'
      using errcode = '55000';
  elsif v_invite.status = 'revoked' then
    raise exception 'revoked invite: este convite foi revogado.'
      using errcode = '55000';
  elsif v_invite.status = 'declined' then
    raise exception 'declined invite: este convite foi recusado.'
      using errcode = '55000';
  elsif v_invite.status = 'expired' or v_invite.expires_at <= now() then
    -- Não atualizamos status aqui: o raise abortaria a transação e
    -- desfaria o update. O prazo já torna o convite inutilizável e
    -- list/create marcam expired de forma persistente.
    raise exception 'expired invite: este convite expirou. Peça um novo convite ao dono do quadro.'
      using errcode = '55000';
  elsif v_invite.status <> 'pending' then
    raise exception 'invalid invite: convite inválido.'
      using errcode = '55000';
  end if;

  if p_require_email and v_invite.email is null then
    raise exception 'invalid invite: este convite é por link, não por e-mail.'
      using errcode = '22023';
  end if;

  if v_invite.email is not null then
    select lower(btrim(u.email)) into v_my_email
    from auth.users u
    where u.id = p_user_id;

    if v_my_email is null or v_my_email <> lower(btrim(v_invite.email)) then
      raise exception 'email mismatch: este convite foi criado para outro e-mail. Entre com a conta convidada.'
        using errcode = '42501';
    end if;
  end if;

  -- Serializa aceite/remoção/mudança de papel da mesma pessoa no
  -- mesmo quadro, mesmo se a PK legada não tiver sido criada.
  perform pg_advisory_xact_lock(
    hashtextextended(
      'flowboard-member:' || v_invite.board_id::text || ':' || p_user_id::text,
      0
    )
  );

  select m.role into v_current_role
  from public.board_members m
  where m.board_id = v_invite.board_id
    and m.user_id = p_user_id
  order by public.board_role_rank(m.role) desc
  limit 1
  for update;

  if v_current_role is null then
    insert into public.board_members (
      board_id, user_id, role, invited_by, joined_at, created_at
    )
    values (
      v_invite.board_id,
      p_user_id,
      v_invite.role,
      coalesce(v_invite.created_by, v_invite.invited_by),
      now(),
      now()
    );
  elsif public.board_role_rank(v_invite.role) > public.board_role_rank(v_current_role) then
    -- Promove (ex.: viewer aceita convite editor); nunca rebaixa.
    update public.board_members m
    set role = v_invite.role,
        invited_by = coalesce(m.invited_by, v_invite.created_by, v_invite.invited_by)
    where m.board_id = v_invite.board_id
      and m.user_id = p_user_id;
  end if;

  update public.board_invites i
  set status = 'accepted',
      accepted_by = p_user_id,
      accepted_at = now(),
      revoked_at = null,
      declined_at = null,
      created_by = coalesce(i.created_by, i.invited_by),
      invited_by = coalesce(i.invited_by, i.created_by)
  where i.id = v_invite.id;

  perform public.log_activity_internal(
    v_invite.board_id,
    p_user_id,
    'member_joined',
    'entrou no quadro pelo convite',
    jsonb_build_object('invite_id', v_invite.id, 'role', v_invite.role)
  );

  return v_invite.board_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Triggers de sincronização e proteção
-- ---------------------------------------------------------------------

-- profiles: display_name <-> name, e-mail normalizado, id/created_at
-- imutáveis e updated_at do servidor.
create or replace function public.sync_profile_names()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');
  new.display_name := nullif(left(btrim(coalesce(new.display_name, '')), 120), '');
  new.name := nullif(left(btrim(coalesce(new.name, '')), 120), '');
  new.avatar_url := nullif(btrim(coalesce(new.avatar_url, '')), '');

  if tg_op = 'INSERT' then
    new.display_name := coalesce(new.display_name, new.name);
    new.name := coalesce(new.name, new.display_name);
    new.created_at := coalesce(new.created_at, now());
    new.updated_at := coalesce(new.updated_at, new.created_at, now());
  else
    if new.id is distinct from old.id then
      raise exception 'permission denied: o id do perfil é imutável.'
        using errcode = '42501';
    end if;
    if new.display_name is distinct from old.display_name
       and new.display_name is not null then
      new.name := new.display_name;
    elsif new.name is distinct from old.name
          and new.name is not null then
      new.display_name := new.name;
    end if;
    new.display_name := coalesce(new.display_name, new.name);
    new.name := coalesce(new.name, new.display_name);
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;

  return new;
end;
$$;

-- board_members: joined_at <-> created_at e identidade imutável.
create or replace function public.sync_board_member_timestamps()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  new.role := lower(btrim(coalesce(new.role, '')));

  if tg_op = 'INSERT' then
    new.joined_at := coalesce(new.joined_at, new.created_at, now());
    new.created_at := coalesce(new.created_at, new.joined_at, now());
  else
    if new.board_id is distinct from old.board_id
       or new.user_id is distinct from old.user_id then
      raise exception 'permission denied: a identidade do membro é imutável.'
        using errcode = '42501';
    end if;
    if new.joined_at is distinct from old.joined_at
       and new.joined_at is not null then
      new.created_at := new.joined_at;
    elsif new.created_at is distinct from old.created_at
          and new.created_at is not null then
      new.joined_at := new.created_at;
    end if;
    new.joined_at := coalesce(new.joined_at, new.created_at, now());
    new.created_at := coalesce(new.created_at, new.joined_at, now());
  end if;

  return new;
end;
$$;

-- board_invites: created_by <-> invited_by, status <-> timestamps,
-- núcleo imutável e convite finalizado nunca ressuscita.
create or replace function public.sync_board_invite()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');
  new.role := lower(btrim(coalesce(new.role, '')));
  new.status := lower(btrim(coalesce(new.status, 'pending')));
  new.token_hash := nullif(btrim(coalesce(new.token_hash, '')), '');

  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
    new.expires_at := coalesce(new.expires_at, new.created_at + interval '14 days');
    new.created_by := coalesce(new.created_by, new.invited_by);
    new.invited_by := coalesce(new.invited_by, new.created_by);

    if new.status = 'pending' then
      if new.accepted_at is not null or new.accepted_by is not null then
        new.status := 'accepted';
      elsif new.declined_at is not null then
        new.status := 'declined';
      elsif new.revoked_at is not null then
        new.status := 'revoked';
      end if;
    end if;
  else
    if new.id is distinct from old.id
       or new.board_id is distinct from old.board_id
       or new.token_hash is distinct from old.token_hash
       or new.created_at is distinct from old.created_at then
      raise exception 'permission denied: o núcleo do convite é imutável.'
        using errcode = '42501';
    end if;
    if new.email is distinct from old.email
       or new.role is distinct from old.role
       or new.expires_at is distinct from old.expires_at then
      raise exception 'permission denied: e-mail, papel e prazo do convite são imutáveis; crie um novo convite.'
        using errcode = '42501';
    end if;
    if (old.created_by is not null and new.created_by is distinct from old.created_by)
       or (old.invited_by is not null and new.invited_by is distinct from old.invited_by) then
      raise exception 'permission denied: o criador do convite é imutável.'
        using errcode = '42501';
    end if;

    new.created_by := coalesce(new.created_by, new.invited_by, old.created_by, old.invited_by);
    new.invited_by := coalesce(new.invited_by, new.created_by, old.invited_by, old.created_by);

    -- Update que só marca timestamp terminal também muda o status.
    if old.status = 'pending' and new.status = 'pending' then
      if new.accepted_at is not null or new.accepted_by is not null then
        new.status := 'accepted';
      elsif new.declined_at is not null then
        new.status := 'declined';
      elsif new.revoked_at is not null then
        new.status := 'revoked';
      end if;
    end if;

    if old.status in ('accepted', 'revoked', 'declined')
       and new.status is distinct from old.status then
      raise exception 'invalid invite: convite já finalizado não pode mudar de status.'
        using errcode = '55000';
    end if;
    if old.status = 'expired' and new.status is distinct from 'expired' then
      raise exception 'expired invite: convite expirado não pode ser reativado.'
        using errcode = '55000';
    end if;
  end if;

  if new.status = 'accepted' then
    new.accepted_at := coalesce(new.accepted_at, now());
    new.revoked_at := null;
    new.declined_at := null;
  elsif new.status = 'revoked' then
    new.revoked_at := coalesce(new.revoked_at, now());
    new.accepted_at := null;
    new.accepted_by := null;
    new.declined_at := null;
  elsif new.status = 'declined' then
    new.declined_at := coalesce(new.declined_at, now());
    new.accepted_at := null;
    new.accepted_by := null;
    new.revoked_at := null;
  elsif new.status in ('pending', 'expired') then
    new.accepted_at := null;
    new.accepted_by := null;
    new.revoked_at := null;
    new.declined_at := null;
  end if;

  return new;
end;
$$;

-- activity_log: type/message/metadata canônicos sincronizados com
-- action/detail legados, sem apagar nenhum dos dois lados. Insert só
-- com action/detail deriva type/message; insert só com type/message
-- deriva action/detail. Em update, o lado alterado sincroniza o outro
-- apenas se o outro não tiver sido alterado explicitamente.
create or replace function public.sync_activity_log()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_action text := nullif(lower(btrim(coalesce(new.action, ''))), '');
  v_type text := nullif(lower(btrim(coalesce(new.type, ''))), '');
begin
  new.actor_name := coalesce(nullif(btrim(coalesce(new.actor_name, '')), ''), 'Alguém');
  new.metadata := case
    when new.metadata is null then '{}'::jsonb
    when jsonb_typeof(new.metadata) = 'object' then new.metadata
    else jsonb_build_object('legacy_metadata', new.metadata)
  end;
  new.created_at := coalesce(new.created_at, now());

  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
       or new.board_id is distinct from old.board_id
       or new.actor_id is distinct from old.actor_id
       or new.created_at is distinct from old.created_at then
      raise exception 'permission denied: o núcleo do histórico é imutável.'
        using errcode = '42501';
    end if;

    -- Um lado mudou e o outro não: o lado mudado manda.
    if v_type is distinct from nullif(lower(btrim(coalesce(old.type, ''))), '')
       and v_action is not distinct from nullif(lower(btrim(coalesce(old.action, ''))), '') then
      v_action := null;
    elsif v_action is distinct from nullif(lower(btrim(coalesce(old.action, ''))), '')
          and v_type is not distinct from nullif(lower(btrim(coalesce(old.type, ''))), '') then
      v_type := null;
    end if;

    if nullif(btrim(coalesce(new.message, '')), '')
         is distinct from nullif(btrim(coalesce(old.message, '')), '')
       and nullif(btrim(coalesce(new.detail, '')), '')
         is not distinct from nullif(btrim(coalesce(old.detail, '')), '') then
      new.detail := new.message;
    elsif nullif(btrim(coalesce(new.detail, '')), '')
            is distinct from nullif(btrim(coalesce(old.detail, '')), '')
          and nullif(btrim(coalesce(new.message, '')), '')
            is not distinct from nullif(btrim(coalesce(old.message, '')), '') then
      new.message := new.detail;
    end if;
  end if;

  if v_action is not null and v_action not in (
    'create', 'save', 'invite', 'join', 'member_role',
    'member_remove', 'invite_revoke', 'rename'
  ) then
    -- Preserva o valor bruto em metadata antes de mapear para um
    -- action válido; a coluna legada nunca recebe valor fora do check.
    new.metadata := jsonb_build_object('legacy_action', v_action) || new.metadata;
    v_action := null;
  end if;

  new.type := coalesce(
    v_type,
    case v_action
      when 'create' then 'board_created'
      when 'join' then 'member_joined'
      when 'invite' then 'invite_created'
      else 'automation'
    end
  );
  new.action := coalesce(
    v_action,
    case new.type
      when 'board_created' then 'create'
      when 'member_joined' then 'join'
      when 'invite_created' then 'invite'
      else 'save'
    end
  );
  new.message := coalesce(
    nullif(btrim(coalesce(new.message, '')), ''),
    nullif(btrim(coalesce(new.detail, '')), ''),
    case new.action
      when 'create' then 'criou o quadro'
      when 'join' then 'entrou no quadro'
      when 'invite' then 'criou um convite'
      when 'member_role' then 'alterou o papel de um membro'
      when 'member_remove' then 'removeu um membro'
      when 'invite_revoke' then 'revogou um convite'
      when 'rename' then 'renomeou o quadro'
      when 'save' then 'salvou alterações no quadro'
      else 'registrou uma atividade'
    end
  );
  new.detail := coalesce(
    nullif(btrim(coalesce(new.detail, '')), ''),
    new.message
  );

  return new;
end;
$$;

-- boards: fonte única de version/updated_at. Insert nasce version=1;
-- update soma exatamente 1 à versão anterior, independente do cliente.
-- O app continua usando a versão esperada no WHERE para concorrência
-- otimista, mas não envia version no corpo do update.
create or replace function public.touch_board()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  new.title := btrim(coalesce(new.title, ''));
  new.document := coalesce(new.document, '{"labels": [], "lists": []}'::jsonb);
  if jsonb_typeof(new.document) = 'object' then
    new.document := '{"labels": [], "lists": []}'::jsonb || new.document;
  end if;

  if tg_op = 'INSERT' then
    new.id := coalesce(new.id, gen_random_uuid());
    new.version := 1;
    new.created_at := now();
    new.updated_at := now();
    -- updated_by legado: sessão atual manda; sem sessão (servidor),
    -- preserva valor explícito ou cai para o dono. O app não precisa
    -- de grant de escrita nesta coluna.
    new.updated_by := coalesce(auth.uid(), new.updated_by, new.owner_id);
  else
    if new.id is distinct from old.id
       or new.owner_id is distinct from old.owner_id
       or new.created_at is distinct from old.created_at then
      raise exception 'permission denied: id, dono e data de criação do quadro são imutáveis.'
        using errcode = '42501';
    end if;
    new.version := greatest(coalesce(old.version, 1), 1) + 1;
    new.updated_at := now();
    new.updated_by := coalesce(auth.uid(), new.updated_by, old.updated_by);
  end if;

  return new;
end;
$$;

-- Perfil automático ao criar conta, já sincronizado name/display_name.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name'
  );

  insert into public.profiles (
    id, email, name, display_name, avatar_url, created_at, updated_at
  )
  select
    new.id,
    nullif(lower(btrim(coalesce(new.email, ''))), ''),
    v_name,
    v_name,
    new.raw_user_meta_data ->> 'avatar_url',
    now(),
    now()
  where not exists (
    select 1 from public.profiles p where p.id = new.id
  );

  update public.profiles p
  set email = coalesce(nullif(lower(btrim(coalesce(new.email, ''))), ''), p.email),
      display_name = coalesce(nullif(btrim(coalesce(p.display_name, '')), ''), v_name),
      name = coalesce(nullif(btrim(coalesce(p.name, '')), ''), v_name),
      avatar_url = coalesce(
        nullif(btrim(coalesce(p.avatar_url, '')), ''),
        new.raw_user_meta_data ->> 'avatar_url'
      ),
      updated_at = now()
  where p.id = new.id;

  return new;
end;
$$;

-- Ao criar quadro: dono vira membro owner e o histórico registra.
-- Se o perfil ainda não existir, ele é completado a partir do Auth.
create or replace function public.handle_new_board()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  insert into public.profiles (
    id, email, name, display_name, avatar_url, created_at, updated_at
  )
  select
    u.id,
    nullif(lower(btrim(coalesce(u.email, ''))), ''),
    coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
    coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
    u.raw_user_meta_data ->> 'avatar_url',
    now(),
    now()
  from auth.users u
  where u.id = new.owner_id
    and not exists (
      select 1 from public.profiles p where p.id = new.owner_id
    );

  insert into public.board_members (
    board_id, user_id, role, invited_by, joined_at, created_at
  )
  select new.id, new.owner_id, 'owner', new.owner_id, now(), now()
  where not exists (
    select 1
    from public.board_members m
    where m.board_id = new.id and m.user_id = new.owner_id
  );

  update public.board_members m
  set role = 'owner',
      invited_by = coalesce(m.invited_by, new.owner_id)
  where m.board_id = new.id
    and m.user_id = new.owner_id
    and m.role <> 'owner';

  perform public.log_activity_internal(
    new.id,
    new.owner_id,
    'board_created',
    'criou o quadro',
    '{}'::jsonb
  );

  return new;
end;
$$;

-- Último dono (e dono primário) nunca é removido/rebaixado. Exceções
-- são apenas cascatas legítimas: quadro excluído ou conta excluída,
-- quando a linha pai já não existe durante o cascade.
create or replace function public.protect_last_owner()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_primary_owner uuid;
  v_other_owners integer;
begin
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner') then

    if tg_op = 'DELETE' and (
      not exists (select 1 from public.boards b where b.id = old.board_id)
      or not exists (select 1 from auth.users u where u.id = old.user_id)
    ) then
      return old;
    end if;

    select b.owner_id into v_primary_owner
    from public.boards b
    where b.id = old.board_id;

    select count(*) into v_other_owners
    from public.board_members m
    where m.board_id = old.board_id
      and m.role = 'owner'
      and m.user_id <> old.user_id;

    if v_primary_owner = old.user_id or v_other_owners = 0 then
      raise exception 'permission denied: o quadro precisa manter seu dono; transfira a propriedade ou exclua o quadro.'
        using errcode = '42501';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists flowboard_profiles_before_write on public.profiles;
create trigger flowboard_profiles_before_write
  before insert or update on public.profiles
  for each row execute function public.sync_profile_names();

drop trigger if exists flowboard_boards_before_write on public.boards;
create trigger flowboard_boards_before_write
  before insert or update on public.boards
  for each row execute function public.touch_board();

drop trigger if exists flowboard_boards_after_insert on public.boards;
create trigger flowboard_boards_after_insert
  after insert on public.boards
  for each row execute function public.handle_new_board();

drop trigger if exists flowboard_board_members_before_write on public.board_members;
create trigger flowboard_board_members_before_write
  before insert or update on public.board_members
  for each row execute function public.sync_board_member_timestamps();

drop trigger if exists flowboard_protect_last_owner on public.board_members;
create trigger flowboard_protect_last_owner
  before update or delete on public.board_members
  for each row execute function public.protect_last_owner();

drop trigger if exists flowboard_board_invites_before_write on public.board_invites;
create trigger flowboard_board_invites_before_write
  before insert or update on public.board_invites
  for each row execute function public.sync_board_invite();

drop trigger if exists flowboard_activity_log_before_write on public.activity_log;
create trigger flowboard_activity_log_before_write
  before insert or update on public.activity_log
  for each row execute function public.sync_activity_log();

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- RPCs do app (assinaturas exatas, security definer)
-- ---------------------------------------------------------------------

-- Membros sem e-mail: nome/avatar/papel/entrada, só para membro.
create or replace function public.list_board_members(p_board_id uuid)
returns table (
  user_id uuid,
  role text,
  display_name text,
  avatar_url text,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
begin
  perform public.require_authenticated_user();

  if not public.is_board_member(p_board_id) then
    raise exception 'permission denied: not a member of this board.'
      using errcode = '42501';
  end if;

  return query
  with ranked as (
    select
      m.user_id as member_user_id,
      m.role as member_role,
      coalesce(m.joined_at, m.created_at) as member_joined_at,
      row_number() over (
        partition by m.user_id
        order by public.board_role_rank(m.role) desc,
                 coalesce(m.joined_at, m.created_at) asc
      ) as rn
    from public.board_members m
    where m.board_id = p_board_id
  )
  select
    r.member_user_id,
    r.member_role,
    coalesce(
      nullif(btrim(p.display_name), ''),
      nullif(btrim(p.name), ''),
      'Pessoa convidada'
    ),
    p.avatar_url,
    r.member_joined_at
  from ranked r
  left join public.profiles p on p.id = r.member_user_id
  where r.rn = 1
  order by public.board_role_rank(r.member_role) desc,
           r.member_joined_at asc,
           coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.name), ''), 'Pessoa convidada') asc;
end;
$$;

-- Convites pendentes e dentro do prazo, só para o dono. Pendentes
-- vencidos são marcados expired aqui, de forma persistente.
create or replace function public.list_board_invites(p_board_id uuid)
returns table (
  id uuid,
  board_id uuid,
  email text,
  role text,
  status text,
  expires_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public.require_authenticated_user();

  if not public.is_board_owner(p_board_id) then
    raise exception 'permission denied: only owner can list invites.'
      using errcode = '42501';
  end if;

  update public.board_invites i
  set status = 'expired'
  where i.board_id = p_board_id
    and i.status = 'pending'
    and i.expires_at <= now();

  return query
  select
    i.id,
    i.board_id,
    i.email,
    i.role,
    i.status,
    i.expires_at,
    i.created_at
  from public.board_invites i
  where i.board_id = p_board_id
    and i.status = 'pending'
    and i.expires_at > now()
  order by i.created_at desc, i.id desc;
end;
$$;

-- Cria convite com token de 32 bytes gerado no servidor. O token em
-- claro volta uma única vez nesta resposta; no banco fica só o
-- SHA-256. Sem e-mail = convite por link. Com e-mail = pendente para
-- aquela conta aceitar/recusar explicitamente, sem duplicar pendente.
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

create or replace function public.revoke_board_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_invite public.board_invites%rowtype;
begin
  perform public.require_authenticated_user();

  select i.* into v_invite
  from public.board_invites i
  where i.id = p_invite_id
  for update;

  if not found or not public.is_board_owner(v_invite.board_id) then
    raise exception 'permission denied: only owner can revoke invites.'
      using errcode = '42501';
  end if;

  if v_invite.status <> 'pending' or v_invite.expires_at <= now() then
    raise exception 'invalid invite: só convite pendente e dentro do prazo pode ser revogado.'
      using errcode = '55000';
  end if;

  update public.board_invites i
  set status = 'revoked',
      revoked_at = now()
  where i.id = v_invite.id;

  return;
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

  update public.board_members m
  set role = v_role
  where m.board_id = p_board_id
    and m.user_id = p_user_id;

  return;
end;
$$;

create or replace function public.remove_board_member(
  p_board_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_target_role text;
  v_primary_owner uuid;
  v_removed integer;
begin
  perform public.require_authenticated_user();

  if not public.is_board_owner(p_board_id) then
    raise exception 'permission denied: only owner can remove members.'
      using errcode = '42501';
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

  if v_target_role = 'owner' or p_user_id = v_primary_owner then
    raise exception 'permission denied: o dono não pode ser removido do quadro.'
      using errcode = '42501';
  end if;

  delete from public.board_members m
  where m.board_id = p_board_id
    and m.user_id = p_user_id;

  get diagnostics v_removed = row_count;
  if v_removed = 0 then
    raise exception 'permission denied: not a member of this board.'
      using errcode = 'P0002';
  end if;

  return;
end;
$$;

create or replace function public.leave_board(p_board_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_role text;
  v_primary_owner uuid;
  v_removed integer;
begin
  v_user_id := public.require_authenticated_user();
  v_role := public.board_role(p_board_id);

  if v_role is null then
    raise exception 'permission denied: not a member of this board.'
      using errcode = '42501';
  end if;

  select b.owner_id into v_primary_owner
  from public.boards b
  where b.id = p_board_id;

  if v_role = 'owner' or v_primary_owner = v_user_id then
    raise exception 'permission denied: o dono não sai do quadro sem transferir a propriedade ou excluir o quadro.'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      'flowboard-member:' || p_board_id::text || ':' || v_user_id::text,
      0
    )
  );

  delete from public.board_members m
  where m.board_id = p_board_id
    and m.user_id = v_user_id
    and m.role <> 'owner';

  get diagnostics v_removed = row_count;
  if v_removed = 0 then
    raise exception 'permission denied: not a member of this board.'
      using errcode = '42501';
  end if;

  return;
end;
$$;

-- Aceite por link: compara só o hash, exige login, confere e-mail
-- quando o convite tem e-mail e nunca rebaixa quem já é membro.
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
  v_token := btrim(coalesce(p_token, ''));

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

-- Convites por e-mail da própria conta, pendentes e dentro do prazo.
-- Listar não aceita nada: aceite/recusa são ações explícitas abaixo.
create or replace function public.list_my_email_invites()
returns table (
  invite_id uuid,
  board_id uuid,
  board_title text,
  role text,
  expires_at timestamptz,
  created_at timestamptz,
  invited_by_name text
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_email text;
begin
  v_user_id := public.require_authenticated_user();

  select lower(btrim(u.email)) into v_email
  from auth.users u
  where u.id = v_user_id;

  if v_email is null or v_email = '' then
    return;
  end if;

  return query
  select
    i.id,
    i.board_id,
    b.title,
    i.role,
    i.expires_at,
    i.created_at,
    coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.name), ''))
  from public.board_invites i
  join public.boards b on b.id = i.board_id
  left join public.profiles p
    on p.id = coalesce(i.created_by, i.invited_by)
  where i.email is not null
    and lower(i.email) = v_email
    and i.status = 'pending'
    and i.expires_at > now()
  order by i.created_at desc, i.id desc
  limit 100;
end;
$$;

create or replace function public.accept_email_invite(p_invite_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
begin
  v_user_id := public.require_authenticated_user();
  return public.accept_invite_internal(p_invite_id, v_user_id, true);
end;
$$;

create or replace function public.decline_email_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_email text;
  v_invite public.board_invites%rowtype;
begin
  v_user_id := public.require_authenticated_user();

  select lower(btrim(u.email)) into v_email
  from auth.users u
  where u.id = v_user_id;

  select i.* into v_invite
  from public.board_invites i
  where i.id = p_invite_id
  for update;

  if not found
     or v_invite.email is null
     or v_email is null
     or lower(btrim(v_invite.email)) <> v_email then
    raise exception 'email mismatch: este convite foi criado para outro e-mail.'
      using errcode = '42501';
  end if;

  if v_invite.status = 'declined' then
    raise exception 'declined invite: este convite já foi recusado.'
      using errcode = '55000';
  elsif v_invite.status <> 'pending' or v_invite.expires_at <= now() then
    raise exception 'invalid invite: só convite pendente e dentro do prazo pode ser recusado.'
      using errcode = '55000';
  end if;

  update public.board_invites i
  set status = 'declined',
      declined_at = now()
  where i.id = v_invite.id;

  return;
end;
$$;

-- Atividade do app: só membro, ator/nome derivados da conta, tipos de
-- cliente limitados (board_created/member_joined/invite_created são
-- gerados pelo servidor), mensagem/metadata limitados e rate limit
-- simples por pessoa+quadro.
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

  if not public.can_edit_board(p_board_id) then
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

create or replace function public.list_board_activity(
  p_board_id uuid,
  p_limit integer default 50
)
returns table (
  id bigint,
  board_id uuid,
  actor_id uuid,
  actor_name text,
  type text,
  message text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_limit integer;
begin
  perform public.require_authenticated_user();
  v_limit := least(100, greatest(1, coalesce(p_limit, 50)));

  if not public.is_board_member(p_board_id) then
    raise exception 'permission denied: not a member of this board.'
      using errcode = '42501';
  end if;

  return query
  select
    a.id,
    a.board_id,
    a.actor_id,
    case
      when a.actor_name is null
        or btrim(a.actor_name) = ''
        or a.actor_name = 'Alguém'
      then public.current_actor_name(a.actor_id)
      else a.actor_name
    end,
    a.type,
    a.message,
    a.created_at
  from public.activity_log a
  where a.board_id = p_board_id
  order by a.created_at desc, a.id desc
  limit v_limit;
end;
$$;

-- ---------------------------------------------------------------------
-- Row Level Security: só authenticated, sem policy public/anon
-- ---------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.boards enable row level security;
alter table public.board_members enable row level security;
alter table public.board_invites enable row level security;
alter table public.activity_log enable row level security;

-- profiles: vejo nome/avatar meu e de colegas de quadro; e-mail não
-- tem grant de leitura para authenticated. Só edito meu nome/avatar.
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.shares_board_with(id));

create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

create policy profiles_update on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- boards: membros leem; dono/editor escrevem título/documento; só o
-- dono exclui. Criar quadro exige owner_id = própria conta.
create policy boards_select on public.boards
  for select to authenticated
  using (public.is_board_member(id));

create policy boards_insert on public.boards
  for insert to authenticated
  with check (owner_id = auth.uid());

create policy boards_update on public.boards
  for update to authenticated
  using (public.can_edit_board(id))
  with check (public.can_edit_board(id));

create policy boards_delete on public.boards
  for delete to authenticated
  using (public.is_board_owner(id));

-- board_members: leitura para membro (sem invited_by pelo grant de
-- coluna). Nenhum insert/update/delete direto: nem o dono insere
-- membro na mão; entrada é por convite e gestão é por RPC.
create policy board_members_select on public.board_members
  for select to authenticated
  using (public.is_board_member(board_id));

-- board_invites: leitura direta só do dono e sem token_hash/criador
-- pelo grant de coluna. Criar/revogar/aceitar/recusar é por RPC.
create policy board_invites_select on public.board_invites
  for select to authenticated
  using (public.is_board_owner(board_id));

-- activity_log: leitura para membro, sem metadata/action/detail pelo
-- grant de coluna. Registrar é pela RPC log_activity; histórico não
-- se edita.
create policy activity_log_select on public.activity_log
  for select to authenticated
  using (public.is_board_member(board_id));

-- ---------------------------------------------------------------------
-- Grants mínimos
-- ---------------------------------------------------------------------

revoke all on schema public from public, anon, authenticated;
grant usage on schema public to authenticated;

revoke all on table
  public.profiles,
  public.boards,
  public.board_members,
  public.board_invites,
  public.activity_log
from public, anon, authenticated;

revoke all on all sequences in schema public
from public, anon, authenticated;

-- profiles sem e-mail/created_at/updated_at para authenticated.
grant select (id, display_name, name, avatar_url)
  on public.profiles to authenticated;
grant insert (id, display_name, name, avatar_url)
  on public.profiles to authenticated;
grant update (display_name, name, avatar_url)
  on public.profiles to authenticated;

-- boards: leitura completa para membro via RLS (inclui updated_by
-- legado); escrita só de título/documento. version/owner_id/
-- created_at/updated_at/updated_by não têm grant de escrita e ainda
-- são protegidos/preenchidos pelo trigger.
grant select on public.boards to authenticated;
grant insert (id, owner_id, title, document)
  on public.boards to authenticated;
grant update (title, document)
  on public.boards to authenticated;
grant delete on public.boards to authenticated;

grant select (board_id, user_id, role, joined_at, created_at)
  on public.board_members to authenticated;

grant select (
  id, board_id, email, role, status, expires_at, created_at,
  accepted_at, revoked_at, declined_at
) on public.board_invites to authenticated;

grant select (id, board_id, actor_id, actor_name, type, message, created_at)
  on public.activity_log to authenticated;

-- Helpers usados nas policies e RPCs do app: EXECUTE só para
-- authenticated. Funções internas e de trigger não são chamáveis.
revoke all on function
  public.board_role(uuid),
  public.is_board_member(uuid),
  public.can_edit_board(uuid),
  public.is_board_owner(uuid),
  public.shares_board_with(uuid),
  public.list_board_members(uuid),
  public.list_board_invites(uuid),
  public.create_board_invite(uuid, text, text),
  public.revoke_board_invite(uuid),
  public.change_board_member_role(uuid, uuid, text),
  public.remove_board_member(uuid, uuid),
  public.leave_board(uuid),
  public.accept_board_invite(text),
  public.list_my_email_invites(),
  public.accept_email_invite(uuid),
  public.decline_email_invite(uuid),
  public.log_activity(uuid, text, text, jsonb),
  public.list_board_activity(uuid, integer)
from public, anon;

grant execute on function
  public.board_role(uuid),
  public.is_board_member(uuid),
  public.can_edit_board(uuid),
  public.is_board_owner(uuid),
  public.shares_board_with(uuid),
  public.list_board_members(uuid),
  public.list_board_invites(uuid),
  public.create_board_invite(uuid, text, text),
  public.revoke_board_invite(uuid),
  public.change_board_member_role(uuid, uuid, text),
  public.remove_board_member(uuid, uuid),
  public.leave_board(uuid),
  public.accept_board_invite(text),
  public.list_my_email_invites(),
  public.accept_email_invite(uuid),
  public.decline_email_invite(uuid),
  public.log_activity(uuid, text, text, jsonb),
  public.list_board_activity(uuid, integer)
to authenticated;

revoke all on function
  public.require_authenticated_user(),
  public.board_role_rank(text),
  public.current_actor_name(uuid),
  public.log_activity_internal(uuid, uuid, text, text, jsonb),
  public.accept_invite_internal(uuid, uuid, boolean),
  public.sync_profile_names(),
  public.sync_board_member_timestamps(),
  public.sync_board_invite(),
  public.sync_activity_log(),
  public.touch_board(),
  public.handle_new_user(),
  public.handle_new_board(),
  public.protect_last_owner()
from public, anon, authenticated;

-- Varredura dinâmica final de EXECUTE: qualquer rotina restante em
-- public (legada desconhecida, de extensão ou de trigger) perde
-- EXECUTE de public/anon; authenticated só mantém a allowlist
-- canônica abaixo. Funções de trigger não precisam de EXECUTE do
-- usuário para disparar. Exceção de segurança: função referenciada
-- por default/check/generated/index expression mantém EXECUTE de
-- authenticated, porque essas expressões são avaliadas com os
-- privilégios de quem escreve e revogar quebraria inserts legítimos
-- (ex.: default de extensão). service_role não é alterado.
do $$
declare
  r record;
  v_allowlist text[] := array[
    'board_role(uuid)',
    'is_board_member(uuid)',
    'can_edit_board(uuid)',
    'is_board_owner(uuid)',
    'shares_board_with(uuid)',
    'list_board_members(uuid)',
    'list_board_invites(uuid)',
    'create_board_invite(uuid, text, text)',
    'revoke_board_invite(uuid)',
    'change_board_member_role(uuid, uuid, text)',
    'remove_board_member(uuid, uuid)',
    'leave_board(uuid)',
    'accept_board_invite(text)',
    'list_my_email_invites()',
    'accept_email_invite(uuid)',
    'decline_email_invite(uuid)',
    'log_activity(uuid, text, text, jsonb)',
    'list_board_activity(uuid, integer)'
  ];
begin
  for r in
    select
      p.proname as function_name,
      pg_get_function_identity_arguments(p.oid) as identity_args,
      p.proname || '(' || coalesce((
        select string_agg(format_type(t, null), ', ' order by ord)
        from unnest(p.proargtypes::oid[]) with ordinality as args(t, ord)
      ), '') || ')' as signature,
      exists (
        select 1
        from pg_depend d
        where d.refobjid = p.oid
          and d.classid in (
            'pg_attrdef'::regclass,
            'pg_constraint'::regclass,
            'pg_index'::regclass
          )
      ) as used_in_expression
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind in ('f', 'p')
  loop
    execute format(
      'revoke all on function public.%I(%s) from public, anon',
      r.function_name,
      r.identity_args
    );

    if r.signature = any (v_allowlist) then
      execute format(
        'grant execute on function public.%I(%s) to authenticated',
        r.function_name,
        r.identity_args
      );
    elsif not r.used_in_expression then
      execute format(
        'revoke all on function public.%I(%s) from authenticated',
        r.function_name,
        r.identity_args
      );
    end if;
  end loop;
end;
$$;

-- Objetos futuros criados pelo mesmo papel da migration não nascem
-- abertos para public/anon/authenticated; grant passa a ser explícito.
do $$
begin
  execute format(
    'alter default privileges for role %I in schema public revoke all on tables from public, anon, authenticated',
    current_user
  );
  execute format(
    'alter default privileges for role %I in schema public revoke all on sequences from public, anon, authenticated',
    current_user
  );
  execute format(
    'alter default privileges for role %I in schema public revoke execute on functions from public, anon, authenticated',
    current_user
  );

  -- service_role é o papel administrativo do servidor; garante usage
  -- do schema se ele existir, sem abrir nada para o app.
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant usage on schema public to service_role';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------
-- Publicação supabase_realtime + replica identity full para eventos
-- de update/delete trazerem a linha antiga e a RLS conseguir filtrar
-- por quadro/dono. profiles fica fora: o app não assina perfis.

do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['boards', 'board_members', 'board_invites', 'activity_log']
    loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format(
          'alter publication supabase_realtime add table public.%I',
          v_table
        );
      end if;
    end loop;
  else
    raise notice 'FlowBoard 0002: publicação supabase_realtime não existe neste banco; realtime não configurado.';
  end if;
end;
$$;

alter table public.boards replica identity full;
alter table public.board_members replica identity full;
alter table public.board_invites replica identity full;
alter table public.activity_log replica identity full;

-- Helpers temporários não fazem parte do schema final.
drop function if exists pg_temp.flowboard_ensure_check(text, text, text);
drop function if exists pg_temp.flowboard_ensure_fk(text, text, text, text, text, text, text);
drop function if exists pg_temp.flowboard_ensure_index(text, text, text);
drop function if exists pg_temp.flowboard_ensure_pk(text, text, text[]);
drop function if exists pg_temp.flowboard_set_not_null_if_clean(text, text);

commit;

-- =====================================================================
-- Verificação pós-aplicação (rodar separadamente, só leitura)
-- =====================================================================
-- Os SELECTs abaixo estão comentados de propósito: a migration não
-- imprime dados. Rode um por um no SQL Editor depois do commit.
-- Eles são agregados e não expõem e-mail, token ou documento.
--
-- 1) Contagens gerais:
-- select 'profiles' as tabela, count(*) as linhas from public.profiles
-- union all select 'boards', count(*) from public.boards
-- union all select 'board_members', count(*) from public.board_members
-- union all select 'board_invites', count(*) from public.board_invites
-- union all select 'activity_log', count(*) from public.activity_log;
--
-- 2) Colunas canônicas + legadas presentes:
-- select table_name, column_name, data_type, is_nullable
-- from information_schema.columns
-- where table_schema = 'public'
--   and table_name in ('profiles', 'boards', 'board_members', 'board_invites', 'activity_log')
-- order by table_name, ordinal_position;
--
-- 3) Constraints não validadas (esperado: nenhuma; se houver, é dado
--    legado inválido/órfão preservado para correção manual):
-- select conrelid::regclass as tabela, conname, contype, convalidated
-- from pg_constraint
-- where connamespace = 'public'::regnamespace
--   and not convalidated
-- order by tabela::text, conname;
--
-- 4) Órfãos agregados:
-- select
--   (select count(*) from public.board_members m
--     left join public.boards b on b.id = m.board_id where b.id is null) as membros_sem_quadro,
--   (select count(*) from public.board_members m
--     left join auth.users u on u.id = m.user_id where u.id is null) as membros_sem_conta,
--   (select count(*) from public.board_invites i
--     left join public.boards b on b.id = i.board_id where b.id is null) as convites_sem_quadro,
--   (select count(*) from public.activity_log a
--     left join public.boards b on b.id = a.board_id where b.id is null) as atividades_sem_quadro,
--   (select count(*) from public.boards b
--     left join auth.users u on u.id = b.owner_id where u.id is null) as quadros_sem_dono_no_auth;
--
-- 5) Quadros sem membro owner / dono primário divergente:
-- select count(*) as quadros_com_problema_de_dono
-- from public.boards b
-- where not exists (
--   select 1 from public.board_members m
--   where m.board_id = b.id and m.user_id = b.owner_id and m.role = 'owner'
-- );
--
-- 6) Convites por status e duplicados pendentes por e-mail:
-- select status, count(*) from public.board_invites group by status order by status;
-- select count(*) as grupos_duplicados_pendentes
-- from (
--   select board_id, lower(email)
--   from public.board_invites
--   where email is not null and status = 'pending'
--   group by board_id, lower(email)
--   having count(*) > 1
-- ) duplicados;
--
-- 7) Policies (esperado: somente authenticated, sem public/anon):
-- select tablename, policyname, cmd, roles
-- from pg_policies
-- where schemaname = 'public'
--   and tablename in ('profiles', 'boards', 'board_members', 'board_invites', 'activity_log')
-- order by tablename, policyname;
--
-- 8) Grants de tabela/coluna para anon/public (esperado: nenhum) e
--    resumo de authenticated:
-- select grantee, table_name, privilege_type
-- from information_schema.role_table_grants
-- where table_schema = 'public'
--   and grantee in ('anon', 'authenticated', 'PUBLIC')
-- order by grantee, table_name, privilege_type;
-- select grantee, table_name, column_name, privilege_type
-- from information_schema.column_privileges
-- where table_schema = 'public'
--   and grantee in ('anon', 'authenticated', 'PUBLIC')
-- order by grantee, table_name, column_name, privilege_type;
--
-- 9) Funções legadas removidas (esperado: zero linhas) e RPCs novas:
-- select proname, pg_get_function_identity_arguments(oid) as argumentos
-- from pg_proc
-- where pronamespace = 'public'::regnamespace
--   and proname in ('accept_invite', 'create_invite', 'list_invites',
--                   'revoke_invite', 'shares_board', 'claim_email_invites',
--                   'protect_board_owner', 'can_view_board', 'create_board',
--                   'invite_to_board', 'list_my_boards', 'save_board',
--                   'set_updated_at');
-- select proname, pg_get_function_identity_arguments(oid) as argumentos,
--        pg_get_function_result(oid) as retorno
-- from pg_proc
-- where pronamespace = 'public'::regnamespace
--   and proname in ('list_board_members', 'list_board_invites',
--                   'create_board_invite', 'revoke_board_invite',
--                   'change_board_member_role', 'remove_board_member',
--                   'leave_board', 'accept_board_invite',
--                   'list_my_email_invites', 'accept_email_invite',
--                   'decline_email_invite', 'log_activity',
--                   'list_board_activity')
-- order by proname;
--
-- 10) EXECUTE das funções (esperado: authenticated nas RPCs/helpers;
--     nenhum public/anon; internas/trigger sem authenticated):
-- select routine_name, grantee, privilege_type
-- from information_schema.routine_privileges
-- where routine_schema = 'public'
--   and grantee in ('anon', 'authenticated', 'PUBLIC')
-- order by routine_name, grantee;
--
-- 11) activity_log.id bigint + identity/sequence:
-- select column_name, data_type, is_identity, identity_generation, column_default
-- from information_schema.columns
-- where table_schema = 'public' and table_name = 'activity_log' and column_name = 'id';
-- select pg_get_serial_sequence('public.activity_log', 'id') as sequencia,
--        (select max(id) from public.activity_log) as maior_id;
--
-- 12) activity_log legado sincronizado e boards.updated_by preservado
--     (esperado: zeros nas inconsistências; updated_by pode ser nulo
--     em quadro legado nunca editado após a reconciliação):
-- select
--   count(*) filter (where action is null) as action_nulo,
--   count(*) filter (where detail is null) as detail_nulo,
--   count(*) filter (where type is null or message is null) as canonico_nulo
-- from public.activity_log;
-- select count(*) as quadros, count(updated_by) as com_updated_by
-- from public.boards;
--
-- 13) Realtime e replica identity:
-- select schemaname, tablename
-- from pg_publication_tables
-- where pubname = 'supabase_realtime' and schemaname = 'public'
-- order by tablename;
-- select relname, relreplident
-- from pg_class
-- where relnamespace = 'public'::regnamespace
--   and relname in ('boards', 'board_members', 'board_invites', 'activity_log')
-- order by relname;
