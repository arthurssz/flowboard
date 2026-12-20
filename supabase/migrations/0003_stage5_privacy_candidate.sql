-- FlowBoard — Etapa 5 / P0.3: privacidade e exclusão (CANDIDATA)
--
-- NÃO APLICADA. Não executar sem autorização específica para DDL,
-- inventário/backup, teste em Postgres descartável com fixture do
-- schema real e matriz com duas contas.
--
-- Objetivos:
-- 1) revogar convite gera atividade invite_revoked;
-- 2) limites básicos do documento no banco sem quebrar legado;
-- 3) exclusão completa da própria conta por RPC estreita.

begin;

select pg_advisory_xact_lock(hashtextextended('flowboard:0003_stage5_privacy_candidate', 0));
set local lock_timeout = '15s';
set local search_path = public, extensions, pg_temp;

-- ---------------------------------------------------------------------
-- 1) Revogação registra atividade (sem expor e-mail/token)
-- ---------------------------------------------------------------------

create or replace function public.revoke_board_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_invite public.board_invites%rowtype;
begin
  v_user_id := public.require_authenticated_user();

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

  perform public.log_activity_internal(
    v_invite.board_id,
    v_user_id,
    'invite_revoked',
    'revogou um convite',
    jsonb_build_object('invite_id', v_invite.id, 'role', v_invite.role)
  );

  return;
end;
$$;

revoke all on function public.revoke_board_invite(uuid) from public, anon;
grant execute on function public.revoke_board_invite(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2) Limites básicos do documento (NOT VALID para legado)
-- ---------------------------------------------------------------------
-- O cliente já valida profundamente. Aqui ficam barreiras de tamanho e
-- forma para chamadas diretas à API não gravarem documentos absurdos.
-- NOT VALID evita falhar a migration por dado legado; validar depois de
-- inventariar violações.

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'boards_document_shape_check'
      and conrelid = 'public.boards'::regclass
  ) then
    alter table public.boards
      add constraint boards_document_shape_check
      check (
        jsonb_typeof(document) = 'object'
        and jsonb_typeof(document -> 'lists') = 'array'
        and (document -> 'labels' is null or jsonb_typeof(document -> 'labels') = 'array')
        and pg_column_size(document) <= 2097152
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'boards_title_length_check'
      and conrelid = 'public.boards'::regclass
  ) then
    alter table public.boards
      add constraint boards_title_length_check
      check (char_length(btrim(title)) between 1 and 200) not valid;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 3) Exclusão completa da própria conta
-- ---------------------------------------------------------------------
-- Apaga quadros próprios e participações; anonimiza autoria em quadros
-- de terceiros para não apagar conteúdo alheio. A confirmação textual
-- reduz clique acidental, mas a UI ainda deve exigir exportação prévia
-- opcional, confirmação forte e logout após sucesso.

create or replace function public.delete_my_account(p_confirmation text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_email text;
begin
  v_user_id := public.require_authenticated_user();

  if coalesce(p_confirmation, '') <> 'EXCLUIR' then
    raise exception 'invalid confirmation: confirme com EXCLUIR.'
      using errcode = '22023';
  end if;

  select lower(btrim(coalesce(u.email, '')))
    into v_email
  from auth.users u
  where u.id = v_user_id;

  -- Atividades em quadros que continuarão existindo: anonimizar.
  update public.activity_log a
  set actor_id = null,
      actor_name = 'Conta excluída',
      metadata = '{}'::jsonb
  where a.actor_id = v_user_id
    and exists (
      select 1 from public.boards b
      where b.id = a.board_id and b.owner_id <> v_user_id
    );

  -- Comentários em quadros de terceiros: anonimizar autoria no documento.
  update public.boards b
  set document = jsonb_set(
        b.document,
        '{lists}',
        coalesce((
          select jsonb_agg(
            jsonb_set(
              list_item,
              '{cards}',
              coalesce((
                select jsonb_agg(
                  jsonb_set(
                    card_item,
                    '{comments}',
                    coalesce((
                      select jsonb_agg(
                        case
                          when comment_item ->> 'authorId' = v_user_id::text
                          then comment_item
                               || jsonb_build_object(
                                    'authorId', 'deleted-account',
                                    'authorName', 'Conta excluída'
                                  )
                          else comment_item
                        end
                      )
                      from jsonb_array_elements(
                        coalesce(card_item -> 'comments', '[]'::jsonb)
                      ) as comment_item
                    ), '[]'::jsonb)
                  )
                )
                from jsonb_array_elements(
                  coalesce(list_item -> 'cards', '[]'::jsonb)
                ) as card_item
              ), '[]'::jsonb)
            )
          )
          from jsonb_array_elements(
            coalesce(b.document -> 'lists', '[]'::jsonb)
          ) as list_item
        ), '[]'::jsonb)
      )
  where b.owner_id <> v_user_id
    and b.document::text like '%' || v_user_id::text || '%';

  -- Convites ligados à conta/e-mail. Convites de quadros próprios também
  -- cairiam por cascata ao apagar os quadros, mas apagar antes é explícito.
  delete from public.board_invites i
  where i.created_by = v_user_id
     or i.invited_by = v_user_id
     or i.accepted_by = v_user_id
     or (v_email <> '' and lower(btrim(coalesce(i.email, ''))) = v_email);

  -- Quadros próprios: cascata apaga membros, convites e atividades.
  delete from public.boards b
  where b.owner_id = v_user_id;

  -- Participações restantes em quadros de terceiros.
  delete from public.board_members m
  where m.user_id = v_user_id;

  delete from public.profiles p
  where p.id = v_user_id;

  delete from auth.users u
  where u.id = v_user_id;

  return;
end;
$$;

revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;

commit;

-- Verificações pós-aplicação (somente comentários; não executadas aqui):
-- select proname from pg_proc
-- where pronamespace = 'public'::regnamespace
--   and proname in ('revoke_board_invite', 'delete_my_account');
-- select conname, convalidated from pg_constraint
-- where conrelid = 'public.boards'::regclass
--   and conname like 'boards_%_check';
