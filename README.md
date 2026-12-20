<p align="center">
  <img src="docs/assets/kanban.svg" alt="Ilustração do quadro Kanban do FlowBoard: listas A fazer, Fazendo e Feito com cartões, etiquetas, prazos e progresso de checklist, no visual roxo do app. Dados fictícios." width="720">
</p>

<h1 align="center">FlowBoard</h1>

<p align="center">
  <strong>Quadro Kanban colaborativo, mobile-first — organize projetos, tarefas e equipes em um só lugar.</strong><br>
  <em>Collaborative, mobile-first Kanban board — organize projects, tasks and teams in one place.</em>
</p>

<p align="center">
  <a href="https://flowboard-souza.pages.dev/"><strong>▶ Abrir a demo · Open the demo</strong></a>
  &nbsp;·&nbsp;
  <a href="mailto:flowboard.contato@gmail.com">flowboard.contato@gmail.com</a>
  &nbsp;·&nbsp;
  <a href="docs/ROADMAP.md">Roadmap</a>
  &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a>
</p>

| | |
| --- | --- |
| **Demo** | https://flowboard-souza.pages.dev/ — modo demo aberto, sem conta. O login Google está em modo de teste controlado (Testing). |
| **Contato · Contact** | [flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com) — privacidade/LGPD, segurança e suporte / privacy, security and support |
| **Versão · Version** | `0.5.0` publicada e verificada / published and verified |
| **Estado · Status** | ✅ **Etapa aceita por Souza em 20/12/2026** como portfólio fechado e utilizável por ele — **sem abertura ao público**. Colaboração provada com duas contas reais e matriz API/RLS; pendências de abertura pública listadas com honestidade abaixo. / ✅ **Stage accepted by Souza on 2026-12-20** as a closed portfolio piece usable by him — **not opened to the public**. Collaboration proven with two real accounts and an API/RLS matrix; public-opening gaps are listed honestly below. |
| **Stack** | React + TypeScript + Vite · Supabase (Auth, Postgres/RLS, realtime) · PWA · Cloudflare Pages |
| **Qualidade · Quality** | 112 testes automatizados · E2E leve do demo com 56 verificações · CI no GitHub Actions / 112 automated tests · lightweight demo E2E with 56 checks · GitHub Actions CI |

> As imagens deste README são ilustrações vetoriais leves (`docs/assets/*.svg`)
> desenhadas a partir do visual roxo real do app, com dados fictícios — não são
> capturas de tela e não contêm dados pessoais.
> The images in this README are lightweight vector illustrations drawn from the
> app's real violet design, with fictional data — they are not screenshots and
> contain no personal data.

## Sobre o projeto · About

O FlowBoard é um aplicativo web de gerenciamento de tarefas em formato Kanban,
criado como projeto de portfólio e desenvolvido 100% a partir de um celular
Android, usando apenas ferramentas gratuitas. O visual é moderno e focado em
UX: tema claro, roxo sólido como cor principal e navegação pensada para o
polegar.

FlowBoard is a Kanban-style task management web app, built as a portfolio
project and developed 100% from an Android phone, using only free tools. The
design is modern and UX-focused: light theme, solid violet as the primary
color, and thumb-first navigation.

## Funcionalidades · Features

- **Kanban completo** — listas personalizáveis, cartões arrastáveis com mouse,
  toque e teclado, alternativa acessível “mover cartão para…”, modelos prontos
  (pessoal, estudos, trabalho, em branco) e desfazer exclusão por 10 segundos.
- **Cartões ricos** — descrição com salvamento automático, prazo inteligente
  (“Hoje”, “Amanhã”, “Atrasado há 2d”), prioridade, etiquetas reutilizáveis,
  checklist com progresso e comentários.
- **Colaboração com papéis** — convite por e-mail ou link com **aceite
  explícito**, dono/editor/leitor, tempo real, histórico de atividades e
  e-mail de colegas nunca exposto na lista de membros.
- **Calendário e estatísticas** — mês com indicadores e agenda do dia;
  progresso, prioridades, etiquetas e ritmo semanal sem inventar histórico.
- **Automações prontas** — três regras por quadro (checklist × conclusão,
  prazos próximos em destaque), ligáveis e desligáveis.
- **Modo foco (Pomodoro)** — presets 15/5, 25/5, 50/10 e tempos manuais,
  pausa longa por ciclos, início a partir de um cartão.
- **Seus dados, suas regras** — modo demo local sem conta, exportação JSON,
  importação como cópias novas validadas e exclusão completa de conta.
- **PWA** — manifest, ícones e service worker próprio com cache mínimo e
  aviso de atualização aguardando confirmação.

In English: customizable Kanban lists with drag-and-drop (mouse, touch,
keyboard) plus an accessible “move card to…” alternative; rich cards with
smart due dates, labels, checklists and comments; role-based collaboration
(owner/editor/viewer) with explicit invite acceptance, realtime and activity
history; calendar, statistics, ready-made automations and a Pomodoro focus
mode; local demo mode, JSON export/import-as-copies and full account deletion;
and a PWA with a minimal-cache custom service worker.

### Telas ilustradas · Illustrated screens

| Calendário · Calendar | Modo foco · Focus mode |
| --- | --- |
| ![Ilustração do calendário mensal do FlowBoard com indicadores de tarefas abertas, concluídas e atrasadas e a agenda do dia ao lado, no visual roxo do app. Dados fictícios.](docs/assets/calendario.svg) | ![Ilustração do modo foco Pomodoro do FlowBoard com temporizador de 25 minutos, presets 15/5, 25/5 e 50/10 e tarefa vinculada, no visual roxo do app. Dados fictícios.](docs/assets/foco.svg) |

![Ilustração do compartilhamento de quadro no FlowBoard: membros com papéis de dono, editor e leitor sem e-mail exposto, convite com aceite explícito e histórico de atividades em tempo real. Pessoas fictícias.](docs/assets/compartilhar.svg)

## Estado comprovado · Proven state

Os itens marcados foram exercitados no app publicado ou em testes
automatizados. Código publicado não é tratado aqui como sinônimo de
funcionalidade testada e aceita.

Checked items were exercised in the published app or automated tests.
Published code is not treated here as proof that a feature was tested
and accepted.

- [x] Tela de login com prévia do app e modo demonstração sem conta
- [x] Login com Google via Supabase Auth (ativado ao configurar as variáveis)
- [x] "Meus quadros" com busca e progresso de cada quadro
- [x] Modelos prontos: pessoal, estudos, trabalho e em branco
- [x] Kanban com listas personalizáveis (adicionar, renomear, excluir)
- [x] Cartões arrastáveis entre e dentro das colunas, com suporte a toque
- [x] Dados do modo demo salvos no aparelho (localStorage)
- [x] Detalhe do cartão com salvamento automático: descrição, prazo inteligente
      ("Hoje", "Amanhã", "Atrasado há 2d"), prioridade e etiquetas coloridas
      reutilizáveis por quadro
- [x] Checklist com progresso e comentários dentro do cartão
- [x] Busca e filtros dentro do quadro (vencendo, alta prioridade, etiqueta)
- [x] Avisos de prazo dentro do app, no quadro e em "Meus quadros"
- [x] Quadros da conta persistem na nuvem após recarregar
- [x] Colaboração principal provada em 20/12/2026 com duas contas reais:
      convite por e-mail com aceite explícito, Leitor somente leitura, Editor
      criando/comentando/movendo, rebaixamento, remoção e perda de acesso,
      membros sem e-mail, tempo real e persistência após recarregar. Atividades
      de criar/comentar/mover/trocar papel foram provadas após correção da fila
      e migration `0006` aplicada. Matriz API/RLS direta simulada com claims
      reais também aprovou os casos principais. Casos de borda provados:
      saída voluntária, recusa, e-mail divergente, expiração/revogação,
      conflito de versão via API, duplicidade pendente e já-membro
      bloqueados, e link com aceite explícito como Editor e reuso negado
      após `0008`/`0009` + service worker v6. QA foi limpo e restou só o
      quadro **Teste**
- [x] Calendário mensal com agenda do dia, atrasadas em destaque e abertura
      direta do cartão
- [x] Estatísticas no Perfil e por quadro: estado atual, prioridades,
      etiquetas, ritmo dos últimos 7 dias e sessões de foco
- [x] Automações prontas por quadro: concluir checklist ao mover para Feito,
      mover ao completar a checklist e destacar/subir prazos próximos
- [x] Pomodoro com presets 15/5, 25/5, 50/10 e tempos personalizados,
      pausa curta/longa e início a partir de um cartão
- [x] Manifest, ícones e service worker do PWA publicados
- [x] PWA instalado pelo Chrome no Android em 20/12/2026: abertura
      standalone sem barra do navegador, reabertura em modo avião,
      criação offline do cartão “Teste offline”, sincronização ao
      reconectar e persistência após reabrir
- [x] Testes automatizados locais e regressões reais descartáveis do P0.1/P0.2; P0.3 adiciona exportação, páginas legais, headers e exclusão completa testada em Postgres descartável; migration `0003` autorizada, testada e aplicada ao Supabase real em 20/12/2026
- [x] Importação de backup JSON como cópias novas validadas, sem sobrescrever
      quadros; “mover cartão para…” acessível; desfazer exclusão de
      cartão/lista por 10 segundos
- [x] Rotina gratuita de backup/restauração preparada localmente: `pg_dump`
      custom criptografável, manifesto/checksum, restore só em alvo descartável
      e workflow opcional; testada com fixture sintética, **sem backup real
      feito nem workflow habilitado ainda**
- [x] Code splitting das telas/painéis pesados e aviso de atualização do PWA
      aguardando confirmação, sem trocar a versão no meio de uma edição
- [x] E2E leve local do demo e auditoria estática de acessibilidade
      (contraste AA, headings, alvos, foco, zoom/reflow) na versão local 0.5.0
- [x] Migration `0004` de retenção: testada em Postgres descartável,
      autorizada e **aplicada** ao Supabase real; função só `service_role`,
      e `pg_cron` 1.6.4 agendado diariamente às 03:17 America/Sao_Paulo (`0005`)

## Etapa 4 em detalhe · Stage 4 in detail

### Calendário · Calendar

O mês mostra indicadores de tarefas abertas, concluídas e atrasadas. Abaixo,
a agenda do dia selecionado reúne cartões de todos os quadros visíveis.
Concluídas aparecem riscadas/apagadas; tocar em uma tarefa abre seu detalhe.
Prazos continuam sendo dias `AAAA-MM-DD`, sem hora, para evitar deslocamento
por fuso horário.

The month view shows open, completed and overdue indicators. Below it, the
selected day's agenda gathers cards from every visible board. Completed tasks
are muted/struck through; tapping a task opens its detail. Due dates remain
`YYYY-MM-DD` calendar days with no time, avoiding timezone shifts.

### Estatísticas · Statistics

O Perfil mostra o resumo geral e cada quadro tem seu próprio painel. Métricas
de progresso, atrasadas e distribuições representam o **estado atual**. O ritmo
semanal usa `completedAt` apenas quando essa data foi realmente registrada;
cartões concluídos antes da Etapa 4 não ganham um histórico inventado.

The Profile shows the overall summary and each board has its own panel.
Progress, overdue and distribution metrics describe the **current state**. The
weekly rhythm uses `completedAt` only when it was actually recorded; cards
completed before Stage 4 do not receive invented history.

### Automações · Automations

Cada quadro tem três regras prontas, ligáveis e desligáveis, salvas no
documento do quadro (demo e nuvem):

1. mover para a lista de conclusão marca a checklist como concluída;
2. completar a checklist move para Revisão, ou para a conclusão se não houver
   Revisão;
3. prazos atrasados, de hoje ou de amanhã destacam e sobem dentro da lista,
   com ordenação estável e sem loops.

O criador de automações personalizadas fica para uma etapa futura. Leitores
podem ver as regras, mas não alterá-las.

Each board has three ready-made rules, saved in the board document for both
demo and cloud modes. A custom automation builder is planned for later.
Viewers can inspect rules but cannot change them.

### Pomodoro

O modo foco pode ser aberto pelo Perfil, pelo quadro ou pelo detalhe de um
cartão. Há presets 15/5, 25/5 e 50/10, tempos personalizados salvos no
aparelho, pausa/continuar/reiniciar/encerrar, pausa longa por ciclos, som e
vibração quando o navegador permite. Ao terminar um foco vinculado a uma
tarefa, o app pergunta se ela foi concluída e registra a sessão localmente
para as estatísticas. Nesta etapa, sessões e preferências **não** são enviadas
ao Supabase e não há promessa de alarme com o app fechado.

Focus mode can start from the Profile, a board or a card. Presets, custom
times, short/long breaks, sound and vibration are supported when the browser
allows them. Sessions and preferences stay on the device in this stage; no
closed-app alarm is promised.

### PWA e offline · PWA and offline

O FlowBoard tem manifest, ícones e service worker próprio. Os PNGs dos ícones
são artefatos gerados localmente por `scripts/generate-icons.mjs`, usando só
APIs nativas do Node.js; eles não são versionados e são recriados
automaticamente antes de `dev`, `build` e `preview` (ou manualmente com
`npm run generate:icons`). Depois de uma visita completa, o app shell tende a
carregar offline e mostrar dados já disponíveis no aparelho; há página
offline explícita e aviso de nova versão aguardando confirmação. Em
20/12/2026, Souza instalou o PWA pelo Chrome no Android, abriu em modo
standalone sem barra do navegador, reabriu em modo avião, criou offline o
cartão “Teste offline”, reconectou, sincronizou e confirmou a persistência
após reabrir. O banner/fluxo de atualização ainda não foi provado nesse
teste. O service worker cacheia apenas shell/páginas legais e
assets estáticos da própria origem; não cacheia Supabase, autenticação,
APIs, query strings ou tokens. Quadros da nuvem ainda precisam de conexão
para sincronizar. No Perfil, um JSON exportado pelo FlowBoard pode ser
importado como cópias novas validadas, sem sobrescrever quadros existentes;
membros, convites, atividades e foco não são recriados.

FlowBoard includes a manifest, icons and a custom service worker. Icon PNGs
are generated locally by `scripts/generate-icons.mjs` using only native
Node.js APIs; they are not committed and are recreated automatically before
`dev`, `build` and `preview` (or manually with `npm run generate:icons`).
After a complete visit, the app shell loads offline. On 2026-12-20, Souza
installed the PWA from Chrome on Android, opened it standalone without the
browser bar, reopened it in airplane mode, created the “Teste offline” card
offline, reconnected, synced, and confirmed it persisted after reopening.
The update banner/flow was not proven by that test. Only same-origin static
assets are cached; Supabase, authentication, APIs and tokens are never cached.
Cloud boards still need a connection to sync.

## Como rodar localmente · Running locally

Pré-requisitos: Node.js 22.12+ e npm. A versão mínima acompanha o Vite 8 e
os testes Node que importam módulos TypeScript diretamente.

```bash
npm install
npm run dev
```

Abra o endereço que o Vite mostrar no terminal. Sem nenhuma configuração, o
app roda em **modo demo** com dados de exemplo.

Verificações:

```bash
npm test          # unidade/integração da lógica (Node test runner)
npm run lint      # typecheck + varredura de segredos + links internos/docs
npm run build     # build de produção em dist/
npm run test:e2e  # build + E2E leve do demo (servidor local + lógica real)
npm run preview   # serve o build localmente
```

O E2E leve não usa Playwright nem instala navegador: ele serve `dist/` em
`127.0.0.1`, busca shell/manifest/service worker/páginas públicas por HTTP e
exercita seed/persistência/criar/mover/desfazer/exportar/importar com as
mesmas funções do app. Ele **não** prova toque/drag visual nem TalkBack;
instalação/offline do PWA foram provados separadamente no Android real em
20/12/2026, colaboração principal foi provada no navegador real com duas
contas, e TalkBack/fonte grande continuam dependendo de regressão real.

### Ativando o login com Google · Enabling Google sign-in

1. Crie um projeto gratuito no [Supabase](https://supabase.com) e ative o
   provedor Google em *Authentication → Providers*.
2. Copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL` e
   `VITE_SUPABASE_ANON_KEY` com os valores do seu projeto.
3. Reinicie `npm run dev`. O botão "Continuar com Google" passa a funcionar.
4. Para estudar o desenho da colaboração em um projeto novo e vazio,
   leia [supabase/README.md](supabase/README.md). Não aplique a migration
   `0001` sobre um banco existente sem antes inventariar e reconciliar o
   schema.

No projeto real do FlowBoard, um script SQL foi executado no Supabase e as
cinco tabelas existem, mas o schema real **diverge** da migration versionada
`0001` (colunas, funções, policies e grants diferentes). Portanto, não
afirmamos que a migration `0001` foi aplicada como escrita. A demo está
publicada no Cloudflare Pages, as variáveis estão ligadas no ambiente
publicado, o domínio foi autorizado no Google/Supabase e o login Google foi
testado em modo controlado. A fatia P0.1 da Etapa 5 preparou a migration de reconciliação `0002` e o app para RPCs/aceite explícito/erros visíveis. O inventário real refeito em 20/12/2026 divergiu do anterior (ex.: `activity_log.action/detail`, `boards.updated_by`, funções legadas próprias); a `0002` foi ajustada para esse schema, testada com fixture exata e **aplicada ao Supabase real em 20/12/2026** com sucesso, preservando 1 perfil, 1 quadro (versão 4), 1 membro, 0 convites e 1 atividade. Verificação pós-aplicação confirmou funções legadas ausentes, policies só para `authenticated` e nenhum grant/`EXECUTE` para `anon`/`PUBLIC`. Em 20/12/2026, a matriz principal com duas contas reais e a matriz API/RLS direta simulada com claims reais foram aprovadas; casos de borda de colaboração foram provados; QA foi limpo e restou só o quadro **Teste**.

In the real FlowBoard project, a SQL script was executed in Supabase and the
five tables exist, but the real schema **diverges** from versioned migration
`0001` (different columns, functions, policies and grants). We therefore do
not claim migration `0001` was applied as written. The demo is published on
Cloudflare Pages, production variables are wired, the domain is authorized in
Google/Supabase and Google sign-in was tested in controlled mode. Stage 5/P0.1 prepared reconciliation migration `0002` and app changes for RPCs, explicit invite acceptance and visible errors. The real schema re-inventoried on 2026-12-20 differed from the earlier inventory (e.g. `activity_log.action/detail`, `boards.updated_by`, its own legacy functions); `0002` was adjusted for that schema, tested against an exact fixture and **applied successfully to the real Supabase project on 2026-12-20**, preserving the existing rows. On 2026-12-20, the main two-real-account matrix and the direct API/RLS matrix simulated with real claims passed; collaboration edge cases were proven; QA was cleaned up, leaving only the **Teste** board.

## Tecnologias · Tech stack

- **React + TypeScript + Vite** — interface / interface
- **@dnd-kit** — arrastar e soltar com mouse, toque e teclado
- **Supabase** — autenticação, banco de dados e tempo real provado na matriz de colaboração / auth, database and realtime proven in the collaboration matrix
- **PWA** — manifest e service worker próprios / custom manifest and service worker
- **GitHub Actions** — testes, typecheck, build, segredos e links / CI checks
- **Cloudflare Pages** — hospedagem gratuita da demo publicada /
  free hosting for the published demo

## Estrutura · Project structure

```text
src/
  components/   Telas e peças da interface (login, quadros, Kanban,
                calendário, estatísticas, automações, foco…)
  data/         Modelos prontos e dados de exemplo do modo demo
  hooks/        Pomodoro e instalação PWA
  lib/          Supabase, colaboração, permissões, datas, calendário,
                estatísticas, automações e Pomodoro
  store/        Estado dos quadros: demo local e nuvem
  types.ts      Modelo de dados
  styles.css    Sistema visual (cores, espaçamentos, componentes)
public/         Manifest e service worker do PWA (ícones PNG são gerados)
docs/           Roadmap, privacidade, retenção, tratamento, incidentes e backup
docs/assets/    Ilustrações SVG do README (Kanban, calendário, foco, compartilhar)
scripts/        Ícones, segredos, links, E2E leve e backup/restauração do banco
supabase/       Migrations SQL da colaboração + guia e ressalvas
```

## Arquitetura e decisões · Architecture and decisions

```text
React + TypeScript (PWA, mobile-first)
        │
        ├─ Modo demo ── localStorage no aparelho
        │
        └─ Conta Google ── Supabase Auth
                              │
                              ├─ boards.document (jsonb) + version
                              ├─ profiles / board_members / board_invites
                              └─ activity_log + RPCs estreitas + RLS
Cloudflare Pages serve o build estático e os headers de segurança.
```

| Decisão | Por quê | Trade-off assumido |
| --- | --- | --- |
| Conteúdo do quadro em documento JSONB versionado | Arrastar cartões altera várias listas; salvar o documento é atômico e simplifica realtime/concorrência otimista. | Sem fusão automática de edições simultâneas no mesmo cartão; consultas finas por cartão varrem documentos no cliente. |
| Membros, convites e atividade relacionais | Papéis, expiração, revogação e histórico precisam de regras e consultas próprias no banco. | Mais schema/RPCs para manter e testar, especialmente RLS com duas contas. |
| Demo e nuvem compartilham operações puras (`boardOps`) | Criar/mover/desfazer/automações se comportam igual nos dois modos. | A camada de store precisa traduzir persistência local e fila de sincronização sem vazar detalhes para as telas. |
| Fila persistente de sincronização no aparelho | Edições sobrevivem a reload/offline temporário e podem ser reenviadas com retry. | Se o navegador apagar o armazenamento local antes do envio, a fila local se perde; conflito exige escolha da pessoa. |
| PWA com service worker próprio e cache mínimo | Shell/páginas legais/assets funcionam melhor offline sem guardar dados da conta. | Instalação, standalone, offline, sincronização ao reconectar e persistência foram provados no Android real em 20/12/2026; banner/fluxo de atualização ainda falta provar. |
| Importação sempre como cópias com ids novos | Restaurar backup nunca sobrescreve nem colide com quadros existentes. | Membros, convites, atividades e foco do arquivo não são recriados. |

In English: board content is a versioned JSONB document for atomic saves and
optimistic concurrency, while members, invites and activity stay relational
for authorization and history. Demo and cloud share pure board operations;
cloud edits use a persistent local sync queue. The main trade-offs are no
automatic merge for simultaneous edits to the same card, client-side scans for
fine-grained card queries, and simultaneous UI conflict plus operational/legal
items still needing closure before public opening. Details: [supabase/README.md](supabase/README.md).

## Qualidade · Quality

Números abaixo são contagens de testes/verificações executados — não são
métricas de usuários, desempenho ou adoção, que este projeto não afirma.

- **112 testes automatizados** (`npm test`, Node test runner) cobrindo
  operações do quadro, colaboração/permissões, datas, calendário,
  estatísticas, automações, Pomodoro, exportação/importação, validação de
  documentos e acessibilidade estática (contraste AA, headings, alvos de
  toque, foco, zoom/reflow).
- **E2E leve do demo com 56 verificações** (`npm run test:e2e`, sem
  Playwright): serve o build localmente e exercita shell/manifest/service
  worker/páginas públicas e o fluxo criar → mover → desfazer → exportar →
  importar com as mesmas funções do app. Não prova toque/drag visual nem
  TalkBack; instalação/offline do PWA foram provados separadamente no
  Android real em 20/12/2026.
- **Lint** (`npm run lint`): typecheck TypeScript, varredura de segredos e
  verificação offline de links internos/documentação.
- **CI** no GitHub Actions roda testes, typecheck, build, segredos e links a
  cada push; o build de produção é `npm run build`.
- Colaboração e RLS foram provados fora da suíte local: matriz com **duas
  contas reais** e matriz API/RLS direta simulada com claims reais em
  20/12/2026 (detalhes em “Segurança e limitações”).

In English: 112 automated tests (Node test runner), a lightweight demo E2E
with 56 checks (no Playwright), typecheck + secret scan + internal-link
check as lint, and GitHub Actions CI. These are test counts, not user or
performance metrics. Collaboration/RLS were additionally proven with two real
accounts and a direct API/RLS matrix on 2026-12-20.

## Segurança e limitações · Security and limitations

Este repositório é público e não deve conter senhas, chaves privadas, tokens
ou dados pessoais. Configurações reais vivem apenas em variáveis de ambiente
fora do repositório (veja `.env.example`). A chave anon/publishable do
Supabase é pública por design; quem deve proteger os dados é RLS + grants
mínimos + RPCs estreitas. A chave `service_role`/secret nunca vai para o app,
GitHub ou navegador. Convites guardam só hash do token no banco, e-mail de
colegas não é exposto na lista de membros e aceite de convite é explícito.

Estado honesto em 20/12/2026:

- Migrations `0002` (reconciliação), `0003` (privacidade/exclusão/limites),
  `0006` (atividade de troca de papel), `0007` (autorização de
  `log_activity`), `0008` (convite já-membro/link) e `0009` (contrato do
  token do link) foram testadas, autorizadas e aplicadas ao Supabase real
  com verificações pós-aplicação. A matriz principal com duas contas reais
  provou convite por e-mail/aceite explícito, Leitor, Editor, rebaixamento,
  remoção/perda de acesso, membros sem e-mail, tempo real e persistência.
  A matriz API/RLS direta simulada com claims reais provou que Editor não lê
  quadro alheio nem e-mail de colegas, não insere membro nem manipula
  `version`/`owner_id`, RPCs legadas estão inexistentes, anon é negado e
  viewer/não-membro não editam. O achado de não-membro conseguir chamar
  `log_activity` foi corrigido pela `0007` e retestado: owner/editor sim;
  viewer/não-membro/anon não. Casos de borda provados em 20/12/2026:
  saída voluntária, recusa, e-mail divergente, expiração/revogação,
  conflito de versão via API, duplicidade pendente e já-membro bloqueados,
  link com aceite explícito como Editor e reuso negado após `0008`/`0009`
  + service worker v6. QA limpo, restando só o quadro **Teste**.
  Suíte local: 112/112 testes.
- Exportação JSON, importação como cópias, apagar demo e exclusão completa de
  conta existem; a exclusão de uma conta real descartável ainda faz parte da
  matriz pendente.
- A migration `0004` de retenção foi testada, autorizada e aplicada; a função
  existe só para `service_role`; `pg_cron` 1.6.4 roda diariamente às 03:17
  America/Sao_Paulo pelo job `flowboard-retention-daily` (`0005`).
- Canal público de privacidade/LGPD, segurança e suporte:
  [flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com),
  monitorado pelo responsável do projeto.

### Estado aceito e pendências para abertura pública

Em 20/12/2026, Souza **aceitou a etapa** do FlowBoard como portfólio fechado
e utilizável por ele. Isso **não** é abertura ao público: o login Google
continua restrito e nenhuma métrica de usuários é afirmada aqui. Antes de
abrir para outras pessoas, continuam pendentes — sem prazo prometido:

- **Backup real adiado** — a rotina gratuita de backup/restauração está
  preparada e testada com fixture sintética, mas o primeiro backup real e o
  restore real em alvo descartável foram adiados por decisão do projeto.
- **Google em Testing** — o OAuth ainda não saiu do modo de teste controlado.
- **Atualização do PWA e TalkBack reais** — instalação pelo Chrome,
  abertura standalone, modo avião/offline, criação offline, sincronização
  ao reconectar e persistência foram provados no Android em 20/12/2026.
  Ainda faltam provar o banner/fluxo de atualização e leitura com
  TalkBack/fonte grande no aparelho.
- **Auditoria de dependências** — `npm audit` retornou 403 neste ambiente em
  20/12/2026; repetir quando o registro permitir.
- **Revisão legal** — papéis formais de controlador/operador, revisão
  jurídica dos textos e exercício do plano de incidentes pendentes.
- Também seguem abertos: conflito simultâneo de edição na UI e exclusão de
  uma conta real descartável de ponta a ponta.

Documentos operacionais:
[privacidade e exclusão](docs/PRIVACIDADE-E-EXCLUSAO.md),
[retenção e eliminação](docs/RETENCAO-E-ELIMINACAO.md),
[registro de tratamento](docs/REGISTRO-DE-TRATAMENTO.md),
[plano de incidentes](docs/PLANO-DE-INCIDENTES.md),
[backup e restauração](docs/BACKUP-E-RESTAURACAO.md) e
[SECURITY.md](SECURITY.md). Mudanças por versão: [CHANGELOG.md](CHANGELOG.md).

This public repository must not contain passwords, private keys, tokens or
personal data. The Supabase anon/publishable key is public by design; data
protection depends on RLS, minimal grants and narrow RPCs. Migrations `0002`, `0003`, retention `0004`, role-activity `0006`,
activity-authorization `0007`, invite fixes `0008` and invite-token contract
`0009` were tested, authorized and applied to the real project. The main
collaboration matrix passed with two real accounts, and the direct API/RLS
matrix simulated with real claims passed its main cases, including the
non-member `log_activity` fix. Edge cases were also proven: voluntary leave,
decline, mismatched email, expiry/revocation, API version conflict, pending
duplicate and already-member invites blocked, and link acceptance explicitly
as Editor with reuse denied after `0008`/`0009` + service worker v6. QA was
cleaned up, leaving only the **Teste** board. Local suite: 112/112 tests.
Retention runs daily at 03:17 America/Sao_Paulo via `pg_cron` (`0005`).
Public privacy/security/support contact:
[flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com), monitored
by the project owner.

**Accepted state and public-opening gaps:** on 2026-12-20 Souza accepted this
stage as a closed portfolio piece usable by him — this is **not** a public
launch, Google sign-in stays restricted, and no user metrics are claimed.
Still pending before opening to other people, with no promised date: the
first real backup/restore drill (deliberately deferred; the routine is
prepared and synthetically tested), Google OAuth leaving Testing mode,
PWA update-banner/flow and TalkBack/large-text proof on a real device
(installed-PWA standalone/offline creation, reconnect sync and persistence
were proven on Android on 2026-12-20), the
dependency audit (`npm audit` returned 403 in this environment on
2026-12-20), formal legal review/roles and an incident-plan exercise, plus
simultaneous-edit conflict in the UI and end-to-end deletion of a disposable
real account.

## Roteiro · Roadmap

Veja [docs/ROADMAP.md](docs/ROADMAP.md).
