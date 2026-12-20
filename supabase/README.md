# FlowBoard no Supabase — colaboração e reconciliação P0.1

> **Estado real em 20/12/2026:** um script SQL foi executado no projeto
> Supabase do FlowBoard e as cinco tabelas existem, mas o schema real
> **diverge** da migration versionada `0001` em colunas, funções, policies,
> triggers e grants. A matriz principal de Compartilhar, Atividades e
> convite por e-mail foi comprovada com duas contas reais em 20/12/2026;
> casos de borda também foram provados (ver abaixo). Não trate este guia como prova de
> que a migration `0001` foi aplicada como escrita no projeto real.
>
> A fatia P0.1 da Etapa 5 preparou
> [`migrations/0002_stage5_reconciliation.sql`](migrations/0002_stage5_reconciliation.sql),
> transacional/idempotente e sem apagar linhas, para convergir o schema real
> divergente e uma instalação limpa após a `0001`. O **inventário real foi
> refeito em 20/12/2026** e divergiu do inventário anterior (ver
> “Limitações e divergências conhecidas”); a `0002` foi ajustada
> para esse schema — `activity_log.action/detail` legados sincronizados com
> `type/message/metadata`, `boards.updated_by` preservado, funções legadas
> reais removidas e varredura dinâmica de `EXECUTE`. Uma versão anterior da
> `0002` passou em Postgres descartável (schema divergente e `0001`→`0002`,
> incluindo reexecução); a versão ajustada também passou com fixture exata do schema real e foi
> **aplicada ao Supabase real em 20/12/2026**, após autorização explícita,
> conferência de SHA-256 e verificação pós-aplicação. Contagens foram
> preservadas (1 perfil, 1 quadro versão 4, 1 membro, 0 convites,
> 1 atividade), funções legadas ficaram ausentes e não restaram grants ou
> `EXECUTE` para `anon`/`PUBLIC`. Depois, matriz principal com duas contas e API/RLS direta simulada com claims reais foram aprovadas. Não rode a `0001` por cima do banco
> real esperando que ela corrija divergências.

Este guia descreve o desenho versionado, a reconciliação P0.1 aplicada e como
estudá-los em um projeto novo e vazio. O app não cria tabelas sozinho.

## Como estudar/aplicar em projeto novo e vazio

1. Abra o [Supabase Dashboard](https://supabase.com/dashboard) e entre
   no projeto **flowboard**.
2. No menu lateral, abra **SQL Editor** → **New query**.
3. Cole e execute, nesta ordem, o conteúdo inteiro de
   [`migrations/0001_stage3_collaboration.sql`](migrations/0001_stage3_collaboration.sql)
   e depois de [`migrations/0002_stage5_reconciliation.sql`](migrations/0002_stage5_reconciliation.sql).
   Em banco existente divergente, **não** rode a `0001`; a candidata é só a
   `0002`, após autorização e verificações.
4. Clique em **Run**. Deve terminar sem erro ("Success. No rows returned").
5. Confira em **Table Editor** que surgiram as tabelas `profiles`,
   `boards`, `board_members`, `board_invites` e `activity_log`.
6. Confira em **Database → Replication** (ou **Realtime**) que as
   tabelas `boards`, `board_members` e `activity_log` estão na publicação
   `supabase_realtime` (`board_invites` ficou fora na verificação real)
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

Nas migrations aplicadas `0002`–`0009`, todas as tabelas têm RLS, policies
só para `authenticated`, grants mínimos por coluna e RPCs estreitas. Em
20/12/2026, a matriz principal com duas contas reais e a matriz API/RLS direta
simulada com claims reais aprovaram os casos principais:

- Sem login: anon negado em leitura e RPCs; zero grants/`EXECUTE` para
  `anon`/`PUBLIC` nas verificações.
- Quadro: só membros leem; dono/editor escrevem; **leitor não
  escreve**; só o dono exclui o quadro e gerencia membros/convites.
- Um quadro nunca fica sem dono (gatilho bloqueia remover/rebaixar
  o último dono).
- Convite por link é aceito pela função `accept_board_invite`
  (security definer, `search_path` fixo): valida hash, prazo e
  status, entra com o papel do convite e nunca rebaixa quem já é
  membro. O token em si nunca fica no banco.
- Convite por e-mail **não** entra sozinho: `list_my_email_invites`,
  `accept_email_invite` e `decline_email_invite` exigem aceite/recusa
  explícitos; `claim_email_invites` é removida pela `0002`.
- Histórico: `log_activity` deriva ator/nome da conta, limita tipos,
  mensagem, metadata e taxa; eventos de sistema são reservados ao servidor.
  Atividades de criar/comentar/mover/trocar papel foram provadas após correção
  da fila e `0006` aplicada. A matriz API achou não-membro conseguindo chamar
  `log_activity`; a `0007` aplicada corrigiu e o reteste aprovou owner/editor
  sim e viewer/não-membro/anon não. A retenção `0004` foi aplicada e
  `pg_cron` agenda diariamente às 03:17 America/Sao_Paulo (`0005`).
- Casos de borda provados em 20/12/2026: saída voluntária, recusa, e-mail
  divergente, expiração/revogação, conflito de versão via API, duplicidade
  pendente e já-membro bloqueados, link com aceite explícito como Editor e
  reuso negado após `0008`/`0009` + service worker v6. QA limpo, restando
  só o quadro **Teste**. Conflito simultâneo na UI continua pendente.
- Perfis/membros: colegas veem nome/avatar e papel, sem e-mail pela lista
  de membros nem grant de leitura do e-mail em `profiles`.

## Limitações e divergências conhecidas

- Inventário real refeito em 20/12/2026 (substitui o inventário anterior,
  que estava errado): `profiles` tem `display_name` (sem `name`); `boards`
  tem `title` default `'Meu board'`, `document` default `{"columns":[]}`,
  `version` bigint e `updated_by` nullable; `board_members` não tem
  `joined_at`; `board_invites` tem `status`
  pending/accepted/revoked/expired, `role` aceitando até `owner` e não tem
  `created_by`/`revoked_at`/`declined_at`; `activity_log` tem `id` bigint
  identity always, `actor_name` e `action` NOT NULL com check
  (create/save/invite/join/member_role/member_remove/invite_revoke/rename)
  + `detail`, sem `type/message/metadata`. Funções reais incluem
  `accept_board_invite`, `can_view_board`, `create_board`, `invite_to_board`,
  `list_my_boards`, `save_board`, `set_updated_at` e `touch_board`, com
  policies `public` e grants amplos para `anon`/`authenticated`. Contagens
  no inventário: 1 perfil/quadro/membro/atividade, 0 convites, `version` 4;
  plano Free sem backup contratado/PITR; rotina gratuita preparada em [../docs/BACKUP-E-RESTAURACAO.md](../docs/BACKUP-E-RESTAURACAO.md), sem backup real ainda.
- A `0002` local ajustada preserva e sincroniza `action/detail` com
  `type/message/metadata`, preserva `boards.updated_by` (preenchido pelo
  trigger via `auth.uid()`, sem grant de escrita do app), converte convite
  legado `owner` para `viewer` com check novo prevalecendo, remove as
  funções legadas reais e faz varredura dinâmica de `EXECUTE` em `public`
  (allowlist canônica para `authenticated`). Também endereça grants
  mínimos, limites básicos do documento, versão controlada pelo servidor,
  convites/membros/atividade por RPC e e-mail de colegas oculto. Essa versão
  ajustada foi autorizada, aplicada e verificada no ambiente real em
  20/12/2026; depois, a matriz principal com duas contas + API/RLS direta
  simulada com claims reais e os casos de borda foram aprovados.

- Convite por e-mail **não envia e-mail** sozinho (isso exigiria um
  serviço de envio): no P0.1 local, a pessoa entra com aquele e-mail, vê o
  convite pendente e aceita ou recusa explicitamente; o app também gera um
  link para enviar manualmente por onde quiser (WhatsApp, e-mail etc.).
- O app do Google em modo **Testing** só aceita usuários de teste.
  Para qualquer pessoa entrar, é preciso publicar o app no Google
  Cloud (exige página inicial e política de privacidade públicas).
- Quadros muito grandes (milhares de cartões) deixariam o documento
  pesado; fora do escopo atual.


## P0.1 local — aplicação e verificação futuras

Ordem segura proposta, **somente após autorização explícita de Souza para
DDL/publicação**:

1. Registrar contagens e inventário agregado do banco real (refeito em
   20/12/2026: 1 perfil/quadro/membro/atividade, 0 convites, `version` 4).
   O plano Free não tem backup contratado/PITR: antes de DDL, seguir
   [../docs/BACKUP-E-RESTAURACAO.md](../docs/BACKUP-E-RESTAURACAO.md) e não
   depender só da transação da migration/exportação manual.
2. A `0002` ajustada já passou em Postgres descartável com fixture exata do
   schema real inventariado, além dos cenários schema divergente genérico e
   instalação limpa `0001`→`0002`, incluindo reexecução (uma versão anterior
   já passou nos dois últimos).
3. Aplicar a `0002` inteira no SQL Editor; se falhar, a transação deve
   reverter tudo — não aplicar trechos manualmente sem nova revisão.
4. Rodar os SELECTs agregados comentados no fim da migration e conferir
   policies/grants/FKs/checks/realtime, sem expor e-mail/token/documento.
5. Publicar o app P0.1 somente em janela coordenada com a migration, porque
   app novo espera as RPCs da `0002`.
6. Matriz principal já executada em 20/12/2026 com duas contas reais:
   convite por e-mail/aceite, papéis, remoção, realtime, histórico e API/RLS
   direta simulada com claims reais como anon/editor/viewer/não-membro.
   Casos de borda fechados em 20/12/2026: link/recusa/expiração/revogação/
   duplicidade pendente/já-membro/e-mail divergente, saída voluntária e
   conflito de versão via API; conflito simultâneo na UI continua pendente.


## P0.3 — autorizada, testada e aplicada

`migrations/0003_stage5_privacy_candidate.sql` implementa evento de revogação,
limites básicos do documento e RPC de exclusão completa da própria conta.
Foi autorizada em 20/12/2026 e testada em Postgres descartável sobre schema
pós-0002 e **aplicada ao Supabase real em 20/12/2026**, após autorização específica e conferência de hash. Reaplicar
em janela coordenada com a UI de exclusão e verificada depois; matriz
principal com duas contas foi aprovada depois, mas exclusão de conta real
descartável continua pendente.


## Estado das migrations

- `0001`: desenho inicial; não considerar aplicada como escrita no projeto
  real divergente.
- `0002`: reconciliação ajustada ao inventário real, testada com fixture
  exata, autorizada, aplicada e verificada em 20/12/2026.
- `0003`: privacidade/exclusão/limites, testada em Postgres descartável,
  autorizada, aplicada e verificada em 20/12/2026.
- `0004`: retenção testada em Postgres descartável, autorizada, aplicada e
  verificada em 20/12/2026; função só `service_role`, contagens preservadas.
  `pg_cron` está instalado e agendado diariamente às 03:17 America/Sao_Paulo (`0005`).
- `0006`: atividade de troca de papel, testada, autorizada, aplicada e
  provada na matriz com duas contas em 20/12/2026.
- `0007`: autorização de `log_activity` só para owner/editor membro, testada,
  autorizada, aplicada e retestada em 20/12/2026 após achado de não-membro.
- `0008`: convite para já-membro bloqueado e correções do convite por link,
  testada, autorizada e aplicada em 20/12/2026.
- `0009`: contrato do token do link (valor exibido corresponde ao hash
  gravado; `token_hash` não sai do banco), testada, autorizada e aplicada
  em 20/12/2026; com service worker v6, link foi aceito explicitamente
  como Editor e reuso foi negado.
- Suíte local após as correções: 112/112 testes. QA limpo, restando só o
  quadro **Teste**. Google continua em Testing, sem backup restaurável
  contratado/PITR no plano Free; rotina gratuita de backup/restauração
  preparada/testada sinteticamente em
  [../docs/BACKUP-E-RESTAURACAO.md](../docs/BACKUP-E-RESTAURACAO.md), sem
  backup real/workflow habilitado ainda. Canal público
  flowboard.contato@gmail.com, `npm audit` bloqueado com
  403, PWA instalado/offline e TalkBack/fonte grande sem prova completa,
  exclusão de conta descartável real e conflito simultâneo na UI pendentes,
  sem aceite de Souza e sem abertura pública ainda.
