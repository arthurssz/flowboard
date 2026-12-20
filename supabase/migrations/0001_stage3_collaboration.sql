-- =====================================================================
-- FlowBoard — Etapa 3: colaboração em tempo real
-- =====================================================================
-- Como aplicar: Supabase Dashboard > SQL Editor > cole este arquivo
-- inteiro > Run. Veja supabase/README.md para o passo a passo.
--
-- Modelo de dados (decisão documentada no README do projeto):
--   * O conteúdo do quadro (listas, cartões, etiquetas, checklist e
--     comentários) vive em `boards.document` (jsonb) com `version`
--     para concorrência otimista. Isso mantém o app simples e a
--     sincronização em tempo real trivial (uma linha por quadro).
--   * O que precisa de segurança e consulta de verdade é relacional:
--     perfis, membros e papéis, convites e histórico de atividades.
--
-- Segurança: Row Level Security em todas as tabelas. A chave pública
-- (anon/publishable) do app NÃO dá acesso a nada sozinha: sem login
-- e sem ser membro do quadro, nenhuma linha é visível ou editável.
-- A chave service_role nunca deve ir para o app nem para o GitHub.
--
-- Este script é o mais idempotente possível: pode ser executado de
-- novo sem apagar dados (tabelas/policies/funções são recriadas com
-- segurança). Ele NÃO apaga tabelas existentes.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  -- { "labels": [...], "lists": [...] } — mesmo formato do app.
  document jsonb not null default '{"labels": [], "lists": []}'::jsonb,
  -- Concorrência otimista: cada salvamento exige a versão esperada.
  version bigint not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.board_members (
  board_id uuid not null references public.boards (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  joined_at timestamptz not null default now(),
  primary key (board_id, user_id)
);

create table if not exists public.board_invites (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards (id) on delete cascade,
  -- Convite por e-mail (email preenchido) ou por link (email nulo).
  email text,
  -- Guardamos só o SHA-256 do token; o token em si só existe no link.
  token_hash text not null unique,
  role text not null check (role in ('editor', 'viewer')),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked')),
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_by uuid not null references auth.users (id) on delete cascade,
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  actor_name text not null default 'Alguém',
  type text not null,
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists board_members_user_idx
  on public.board_members (user_id);
create index if not exists board_invites_board_idx
  on public.board_invites (board_id, status);
create index if not exists board_invites_email_idx
  on public.board_invites (lower(email))
  where email is not null and status = 'pending';
create index if not exists activity_log_board_idx
  on public.activity_log (board_id, created_at desc);
create index if not exists boards_owner_idx
  on public.boards (owner_id);

-- ---------------------------------------------------------------------
-- Funções auxiliares (security definer, search_path fixo)
-- ---------------------------------------------------------------------
-- Elas leem board_members sem cair na própria RLS (evita recursão
-- infinita nas policies) e são a base de todas as regras abaixo.

create or replace function public.board_role(p_board_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.board_members
  where board_id = p_board_id and user_id = auth.uid()
$$;

create or replace function public.is_board_member(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.board_role(p_board_id) is not null
$$;

create or replace function public.can_edit_board(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.board_role(p_board_id) in ('owner', 'editor')
$$;

create or replace function public.is_board_owner(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.board_role(p_board_id) = 'owner'
$$;

-- A pessoa compartilha algum quadro comigo? (para ver nome/avatar
-- de colegas de quadro, e de mais ninguém)
create or replace function public.shares_board_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.board_members mine
    join public.board_members theirs
      on theirs.board_id = mine.board_id
    where mine.user_id = auth.uid()
      and theirs.user_id = p_user_id
  )
$$;

-- ---------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------

-- Perfil automático ao criar conta (login Google).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = coalesce(excluded.display_name, public.profiles.display_name),
        avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Perfis de quem já tinha conta antes desta migration.
insert into public.profiles (id, email, display_name, avatar_url)
select
  id,
  email,
  coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name'),
  raw_user_meta_data ->> 'avatar_url'
from auth.users
on conflict (id) do nothing;

-- Ao criar um quadro: quem criou vira dono e o histórico registra.
create or replace function public.handle_new_board()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.board_members (board_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (board_id, user_id) do nothing;

  insert into public.activity_log (board_id, actor_id, actor_name, type, message)
  values (
    new.id,
    new.owner_id,
    coalesce(
      (select display_name from public.profiles where id = new.owner_id),
      'Alguém'
    ),
    'board_created',
    'criou o quadro'
  );
  return new;
end;
$$;

drop trigger if exists on_board_created on public.boards;
create trigger on_board_created
  after insert on public.boards
  for each row execute function public.handle_new_board();

-- updated_at sempre fresco; dono e data de criação imutáveis.
create or replace function public.touch_board()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  return new;
end;
$$;

drop trigger if exists on_board_updated on public.boards;
create trigger on_board_updated
  before update on public.boards
  for each row execute function public.touch_board();

-- Um quadro nunca fica sem dono: bloqueia remover/rebaixar o último.
create or replace function public.protect_last_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owners_left integer;
begin
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner') then
    select count(*) into owners_left
    from public.board_members
    where board_id = old.board_id
      and role = 'owner'
      and user_id <> old.user_id;
    if owners_left = 0 then
      raise exception 'O quadro precisa de pelo menos um dono.';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_last_owner_update on public.board_members;
create trigger protect_last_owner_update
  before update on public.board_members
  for each row execute function public.protect_last_owner();

drop trigger if exists protect_last_owner_delete on public.board_members;
create trigger protect_last_owner_delete
  before delete on public.board_members
  for each row execute function public.protect_last_owner();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.boards enable row level security;
alter table public.board_members enable row level security;
alter table public.board_invites enable row level security;
alter table public.activity_log enable row level security;

-- profiles: vejo o meu e o de colegas de quadro; só edito o meu.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.shares_board_with(id));

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- boards: membros leem; dono/editor escrevem; só dono exclui.
-- Quem cria é sempre o dono (owner_id = quem está logado).
drop policy if exists boards_select on public.boards;
create policy boards_select on public.boards
  for select to authenticated
  using (public.is_board_member(id));

drop policy if exists boards_insert on public.boards;
create policy boards_insert on public.boards
  for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists boards_update on public.boards;
create policy boards_update on public.boards
  for update to authenticated
  using (public.can_edit_board(id))
  with check (public.can_edit_board(id));

drop policy if exists boards_delete on public.boards;
create policy boards_delete on public.boards
  for delete to authenticated
  using (public.is_board_owner(id));

-- board_members: membros veem a lista; só o dono gerencia papéis.
-- A entrada de novos membros acontece pelas RPCs de convite abaixo
-- (security definer), não por insert direto do app.
drop policy if exists board_members_select on public.board_members;
create policy board_members_select on public.board_members
  for select to authenticated
  using (public.is_board_member(board_id));

drop policy if exists board_members_insert on public.board_members;
create policy board_members_insert on public.board_members
  for insert to authenticated
  with check (public.is_board_owner(board_id));

drop policy if exists board_members_update on public.board_members;
create policy board_members_update on public.board_members
  for update to authenticated
  using (public.is_board_owner(board_id))
  with check (public.is_board_owner(board_id));

drop policy if exists board_members_delete on public.board_members;
create policy board_members_delete on public.board_members
  for delete to authenticated
  using (
    public.is_board_owner(board_id)
    -- Qualquer membro pode sair do quadro por conta própria.
    or user_id = auth.uid()
  );

-- board_invites: só o dono vê, cria, revoga e exclui convites.
-- Quem recebe o link NÃO lê esta tabela: aceita pela RPC segura.
drop policy if exists board_invites_select on public.board_invites;
create policy board_invites_select on public.board_invites
  for select to authenticated
  using (public.is_board_owner(board_id));

drop policy if exists board_invites_insert on public.board_invites;
create policy board_invites_insert on public.board_invites
  for insert to authenticated
  with check (
    public.is_board_owner(board_id)
    and created_by = auth.uid()
  );

drop policy if exists board_invites_update on public.board_invites;
create policy board_invites_update on public.board_invites
  for update to authenticated
  using (public.is_board_owner(board_id))
  with check (public.is_board_owner(board_id));

drop policy if exists board_invites_delete on public.board_invites;
create policy board_invites_delete on public.board_invites
  for delete to authenticated
  using (public.is_board_owner(board_id));

-- activity_log: membros leem; membros registram em seu próprio nome;
-- ninguém edita ou apaga histórico pelo app.
drop policy if exists activity_log_select on public.activity_log;
create policy activity_log_select on public.activity_log
  for select to authenticated
  using (public.is_board_member(board_id));

drop policy if exists activity_log_insert on public.activity_log;
create policy activity_log_insert on public.activity_log
  for insert to authenticated
  with check (
    public.is_board_member(board_id)
    and actor_id = auth.uid()
  );

-- ---------------------------------------------------------------------
-- RPCs de convite (security definer, search_path fixo)
-- ---------------------------------------------------------------------

-- Aceitar convite por link: o token vai no link (?invite=TOKEN) e
-- aqui comparamos só o hash. Exige login: quem aceita entra como
-- membro com o papel do convite. Retorna o id do quadro.
create or replace function public.accept_board_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  invite public.board_invites%rowtype;
  actor_name text;
begin
  if auth.uid() is null then
    raise exception 'Entre com sua conta para aceitar o convite.';
  end if;

  select * into invite
  from public.board_invites
  where token_hash = encode(digest(p_token, 'sha256'), 'hex')
    and status = 'pending'
    and expires_at > now()
  for update;

  if not found then
    raise exception 'Convite inválido, revogado ou expirado.';
  end if;

  -- Se já é membro, mantém o papel atual (nunca rebaixa ninguém).
  insert into public.board_members (board_id, user_id, role)
  values (invite.board_id, auth.uid(), invite.role)
  on conflict (board_id, user_id) do nothing;

  update public.board_invites
  set status = 'accepted',
      accepted_by = auth.uid(),
      accepted_at = now()
  where id = invite.id;

  select coalesce(display_name, email, 'Alguém') into actor_name
  from public.profiles
  where id = auth.uid();

  insert into public.activity_log (board_id, actor_id, actor_name, type, message)
  values (
    invite.board_id,
    auth.uid(),
    coalesce(actor_name, 'Alguém'),
    'member_joined',
    'entrou no quadro pelo convite'
  );

  return invite.board_id;
end;
$$;

revoke all on function public.accept_board_invite(text) from public;
grant execute on function public.accept_board_invite(text) to authenticated;

-- Reivindicar convites por e-mail: ao logar, convites pendentes para
-- o e-mail da conta viram participação automaticamente.
-- Retorna os ids dos quadros em que a pessoa entrou agora.
create or replace function public.claim_email_invites()
returns setof uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  invite record;
  actor_name text;
  my_email text;
begin
  if auth.uid() is null then
    return;
  end if;

  select email into my_email from auth.users where id = auth.uid();
  if my_email is null then
    return;
  end if;

  select coalesce(display_name, email, 'Alguém') into actor_name
  from public.profiles
  where id = auth.uid();

  for invite in
    select *
    from public.board_invites
    where status = 'pending'
      and expires_at > now()
      and email is not null
      and lower(email) = lower(my_email)
    for update
  loop
    insert into public.board_members (board_id, user_id, role)
    values (invite.board_id, auth.uid(), invite.role)
    on conflict (board_id, user_id) do nothing;

    update public.board_invites
    set status = 'accepted',
        accepted_by = auth.uid(),
        accepted_at = now()
    where id = invite.id;

    insert into public.activity_log (board_id, actor_id, actor_name, type, message)
    values (
      invite.board_id,
      auth.uid(),
      coalesce(actor_name, 'Alguém'),
      'member_joined',
      'entrou no quadro pelo convite'
    );

    return next invite.board_id;
  end loop;
end;
$$;

revoke all on function public.claim_email_invites() from public;
grant execute on function public.claim_email_invites() to authenticated;

-- ---------------------------------------------------------------------
-- Tempo real (Realtime): o app assina mudanças nestas tabelas.
-- A RLS continua valendo: cada pessoa só recebe eventos dos quadros
-- dos quais participa.
-- ---------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'boards'
  ) then
    alter publication supabase_realtime add table public.boards;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'board_members'
  ) then
    alter publication supabase_realtime add table public.board_members;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'activity_log'
  ) then
    alter publication supabase_realtime add table public.activity_log;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'board_invites'
  ) then
    alter publication supabase_realtime add table public.board_invites;
  end if;
end;
$$;

-- Para eventos de DELETE/UPDATE trazerem a linha antiga completa
-- (o app usa o id do quadro removido, por exemplo).
alter table public.boards replica identity full;
alter table public.board_members replica identity full;
alter table public.activity_log replica identity full;
alter table public.board_invites replica identity full;
