# FlowBoard no Supabase — desenho da Etapa 3 (colaboração)

> **Estado real em 20/12/2026:** um script SQL foi executado no projeto
> Supabase do FlowBoard e as cinco tabelas existem, mas o schema real
> **diverge** da migration versionada `0001` em colunas, funções, policies,
> triggers e grants. Compartilhar, Atividades e convites não estão
> comprovados e falham contra esse banco. Não trate este guia como prova de
> que a migration `0001` foi aplicada como escrita no projeto real.
>
> A reconciliação segura, sem apagar dados, é trabalho da Etapa 5 e exige
> inventário do schema, migration própria, autorização explícita para DDL e
> teste com duas contas. Não rode a `0001` por cima do banco real esperando
> que ela corrija divergências.

Este guia descreve o desenho versionado e como estudá-lo em um projeto novo
e vazio. O app não cria tabelas sozinho.

## Como estudar/aplicar em projeto novo e vazio

1. Abra o [Supabase Dashboard](https://supabase.com/dashboard) e entre
   no projeto **flowboard**.
2. No menu lateral, abra **SQL Editor** → **New query**.
3. Cole o conteúdo inteiro de
   [`migrations/0001_stage3_collaboration.sql`](migrations/0001_stage3_collaboration.sql).
4. Clique em **Run**. Deve terminar sem erro ("Success. No rows returned").
5. Confira em **Table Editor** que surgiram as tabelas `profiles`,
   `boards`, `board_members`, `board_invites` e `activity_log`.
6. Confira em **Database → Replication** (ou **Realtime**) que as
   tabelas `boards`, `board_members`, `board_invites` e
   `activity_log` estão na publicação `supabase_realtime`
   (a migration já faz isso; é só conferir).

O script usa `if not exists` em partes da criação, mas isso **não** o torna
uma migration de reconciliação: ele não adiciona colunas/constraints a
tabelas divergentes já existentes, não define todos os grants mínimos e pode
falhar ou manter estrutura errada sobre um schema diferente. Antes de usar em
qualquer banco com dados, inventarie colunas, constraints, policies, funções,
triggers, grants e publication e compare com o arquivo.

## Ligando o app ao projeto

No ambiente onde o app roda (`.env` local ou variáveis da hospedagem):

```bash
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=<chave anon/publishable do projeto>
```

A chave fica em **Project Settings → API Keys** (publishable/anon).
Ela é pública por design: quem protege os dados é a Row Level
Security. **Nunca** use a chave `service_role`/secret no app, no
GitHub ou em qualquer código que rode no navegador — ela ignora
todas as regras de segurança.

Também confira em **Authentication → URL Configuration**:

- **Site URL**: o endereço público do app (na publicação).
- **Redirect URLs**: o mesmo endereço com `/**` no fim
  (ex.: `https://flowboard.exemplo/**`), além de
  `http://localhost:5173/**` para desenvolvimento.

E no Google Cloud, na credencial Web do FlowBoard, adicione o
domínio público em **Authorized JavaScript origins** quando publicar.

## Modelo de dados e por quê

| Tabela | Papel |
| --- | --- |
| `profiles` | Nome/e-mail/avatar de quem tem conta (criado no login). |
| `boards` | Um quadro: dono, título, **documento jsonb** (listas, cartões, etiquetas, checklist, comentários, automações) e `version`. |
| `board_members` | Quem participa e com qual papel: `owner`, `editor`, `viewer`. |
| `board_invites` | Convites por e-mail/link. Guarda só o **hash SHA-256** do token. |
| `activity_log` | Histórico do quadro (criado, membro entrou, cartão criado/movido/comentado). |

**Por que o conteúdo é jsonb e não tabelas de listas/cartões?**
O quadro inteiro é editado como um documento só no app (arrastar
cartões mexe em várias listas de uma vez). Guardar o documento numa
linha torna o salvamento atômico, simplifica o desenho de tempo real (uma linha
muda e pode ser transmitida aos membros) e deixa o código mais simples — ideal para
o tamanho deste projeto. O que precisa de segurança e consulta de
verdade (membros, papéis, convites, histórico) é relacional.

Trade-offs assumidos, com os olhos abertos:

- **Conflito de edição simultânea** é resolvido por versão: quem
  salva com a versão antiga não sobrescreve nada; o app avisa e a
  pessoa escolhe qual versão manter. Não há fusão automática de
  edições no mesmo cartão ao mesmo tempo.
- **Consultas finas** ("todos os cartões vencendo em todos os
  quadros") exigiriam varrer documentos. Para o calendário da
  Etapa 4, o app lê os quadros da pessoa e calcula no cliente —
  suficiente na escala de uso pessoal/equipes pequenas.
- Se um dia o FlowBoard crescer, normalizar cartões em tabela
  própria é o caminho — a interface do app já isola essa mudança
  na camada de store.

## Segurança pretendida (Row Level Security)

No desenho da migration `0001`, todas as tabelas têm RLS ativado. Resumo das
regras pretendidas — **ainda não comprovadas no banco real divergente**:

- Sem login: nada deveria ser visível ou editável; isso depende também de
  grants/EXECUTE mínimos, que precisam ser explicitados e testados.
- Quadro: só membros leem; dono/editor escrevem; **leitor não
  escreve**; só o dono exclui o quadro e gerencia membros/convites.
- Um quadro nunca fica sem dono (gatilho bloqueia remover/rebaixar
  o último dono).
- Convite por link é aceito pela função `accept_board_invite`
  (security definer, `search_path` fixo): valida hash, prazo e
  status, entra com o papel do convite e nunca rebaixa quem já é
  membro. O token em si nunca fica no banco.
- Convite por e-mail é reivindicado no login por
  `claim_email_invites`, só quando o e-mail da conta confere.
- Histórico: no desenho atual, membros leem e inserem com `actor_id`
  próprio, mas `actor_name`, tipo e mensagem ainda são escolhidos pelo
  cliente; controlar isso no banco é item da Etapa 5.
- Perfis: cada pessoa vê o próprio e o de colegas de quadro — e de
  mais ninguém.

## Limitações e divergências conhecidas

- O banco real diverge da `0001`: por exemplo, usa `profiles.name`,
  `board_members.created_at/invited_by`, convites com
  `invited_by/accepted_at/revoked_at` e funções como `accept_invite`,
  `create_invite` e `shares_board`, enquanto o app/migration esperam
  `display_name`, `joined_at`, `status/created_by`, `actor_name`,
  `accept_board_invite`, `claim_email_invites` e `shares_board_with`.
- Mesmo a `0001` como desenho precisa de endurecimento: grants mínimos,
  EXECUTE restrito dos helpers, validação/limites do documento, versão não
  manipulável, convites/membros/atividade controlados pelo banco e e-mail de
  colegas oculto por padrão.

- Convite por e-mail **não envia e-mail** sozinho (isso exigiria um
  serviço de envio): a pessoa entra automaticamente ao logar com
  aquele e-mail, e o app também gera um link para enviar manualmente
  por onde quiser (WhatsApp, e-mail etc.).
- O app do Google em modo **Testing** só aceita usuários de teste.
  Para qualquer pessoa entrar, é preciso publicar o app no Google
  Cloud (exige página inicial e política de privacidade públicas).
- Quadros muito grandes (milhares de cartões) deixariam o documento
  pesado; fora do escopo atual.
