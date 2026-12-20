# FlowBoard no Supabase — Etapa 3 (colaboração)

Este guia aplica o banco da colaboração no projeto Supabase gratuito
do FlowBoard. É um passo manual único, feito pelo navegador — o app
não cria tabelas sozinho.

## Como aplicar a migration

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

O script é idempotente: rodar de novo não apaga dados nem quebra o
que já existe. Ele nunca apaga tabelas.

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
linha torna o salvamento atômico, o tempo real trivial (uma linha
muda, todo mundo recebe) e o código muito mais simples — ideal para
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

## Segurança (Row Level Security)

Todas as tabelas têm RLS ativado. Resumo das regras, impostas pelo
banco mesmo se alguém chamar a API direto com a chave pública:

- Sem login: **nada** é visível ou editável.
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
- Histórico: membros leem e registram em seu próprio nome; ninguém
  edita ou apaga registros pelo app.
- Perfis: cada pessoa vê o próprio e o de colegas de quadro — e de
  mais ninguém.

## Limitações conhecidas

- Convite por e-mail **não envia e-mail** sozinho (isso exigiria um
  serviço de envio): a pessoa entra automaticamente ao logar com
  aquele e-mail, e o app também gera um link para enviar manualmente
  por onde quiser (WhatsApp, e-mail etc.).
- O app do Google em modo **Testing** só aceita usuários de teste.
  Para qualquer pessoa entrar, é preciso publicar o app no Google
  Cloud (exige página inicial e política de privacidade públicas).
- Quadros muito grandes (milhares de cartões) deixariam o documento
  pesado; fora do escopo atual.
