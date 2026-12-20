-- FlowBoard — Etapa 5 / P0.3: privacidade e exclusão
--
-- Autorizada por Souza em 20/12/2026 e testada em Postgres descartável
-- sobre schema pós-0002 (aplicação, reexecução, revogação com atividade,
-- limites do documento e exclusão com anonimização). Ainda NÃO aplicada
-- ao Supabase real nesta etapa; aplicar em janela coordenada com a UI.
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

-- A anonimização de atividades exige uma exceção estreita no guard de
-- imutabilidade da 0002: só actor_id -> null com nome 'Conta excluída'
-- e marca transacional da própria conta (definida em delete_my_account).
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
       or new.created_at is distinct from old.created_at
       or (
         new.actor_id is distinct from old.actor_id
         and not (
           -- Única exceção: anonimização durante delete_my_account, que
           -- marca a transação com o id da própria conta sendo excluída.
           old.actor_id is not null
           and new.actor_id is null
           and new.actor_name = 'Conta excluída'
           and current_setting('flowboard.account_deletion', true) = old.actor_id::text
         )
       ) then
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

revoke all on function public.sync_activity_log() from public, anon, authenticated;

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
    -- Durante a exclusão da própria conta, não repor o uid que está
    -- sendo apagado (o cascade de updated_by precisa poder zerar).
    if current_setting('flowboard.account_deletion', true) = coalesce(auth.uid()::text, '') then
      new.updated_by := new.updated_by;
    else
      new.updated_by := coalesce(auth.uid(), new.updated_by, old.updated_by);
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.touch_board() from public, anon, authenticated;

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

  perform set_config('flowboard.account_deletion', v_user_id::text, true);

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

  perform set_config('flowboard.account_deletion', '', true);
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
