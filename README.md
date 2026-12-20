# FlowBoard

> Quadro Kanban colaborativo — organize projetos, tarefas e equipes em um só lugar.
> Collaborative Kanban board — organize projects, tasks and teams in one place.

**Status:** 🟢 Etapas 1, 2 e 4 publicadas e testadas no uso pessoal · 🟡 Etapa 3 colaboração com P0.1/P0.2 publicados e regressões reais com uma conta, mas **não comprovada** com duas contas/API direta · 🔎 Etapa 5/P0.3 privacidade/exportação/exclusão publicados e verificados com uma conta; canal do titular e matriz com duas contas pendentes  
**Status:** 🟢 Stages 1, 2 and 4 published and tested in personal use · 🟡 Stage 3 collaboration with P0.1/P0.2 published and real one-account regressions, but **not proven** with two accounts/direct API · 🔎 Stage 5/P0.3 privacy/export/deletion published and verified with one account; data-subject channel and two-account matrix pending

**Demo:** https://flowboard-souza.pages.dev/  
O login Google está em modo de teste controlado; o modo demo é aberto.
Google sign-in is in controlled testing mode; demo mode is open.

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
- [ ] Colaboração completa (Etapa 5): P0.1/P0.2 publicados e regressões
      reais com uma conta aprovadas; convites, papéis, tempo real e histórico
      ainda não foram comprovados com duas contas/API direta
- [x] Calendário mensal com agenda do dia, atrasadas em destaque e abertura
      direta do cartão
- [x] Estatísticas no Perfil e por quadro: estado atual, prioridades,
      etiquetas, ritmo dos últimos 7 dias e sessões de foco
- [x] Automações prontas por quadro: concluir checklist ao mover para Feito,
      mover ao completar a checklist e destacar/subir prazos próximos
- [x] Pomodoro com presets 15/5, 25/5, 50/10 e tempos personalizados,
      pausa curta/longa e início a partir de um cartão
- [x] Manifest, ícones e service worker do PWA publicados
- [ ] Instalação no Android e abertura offline desde a primeira visita
      ainda precisam de teste real
- [x] Testes automatizados locais e regressões reais descartáveis do P0.1/P0.2; P0.3 adiciona exportação, páginas legais, headers e exclusão completa testada em Postgres descartável; migration `0003` autorizada, testada e aplicada ao Supabase real em 20/12/2026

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
offline explícita e aviso de nova versão aguardando confirmação, mas isso
ainda não foi comprovado em todos os cenários de primeira visita/atualização
no aparelho real. O service worker cacheia apenas shell/páginas legais e
assets estáticos da própria origem; não cacheia Supabase, autenticação,
APIs, query strings ou tokens. Quadros da nuvem ainda precisam de conexão
para sincronizar. No Perfil, um JSON exportado pelo FlowBoard pode ser
importado como cópias novas validadas, sem sobrescrever quadros existentes;
membros, convites, atividades e foco não são recriados.

FlowBoard includes a manifest, icons and a custom service worker. Icon PNGs
are generated locally by `scripts/generate-icons.mjs` using only native
Node.js APIs; they are not committed and are recreated automatically before
`dev`, `build` and `preview` (or manually with `npm run generate:icons`).
After a complete visit, the app shell is expected to load offline; this
has not yet been proven for every first-visit/update scenario. Only same-origin static
assets are cached; Supabase, authentication, APIs and tokens are never cached.
Cloud boards still need a connection to sync.

## Como rodar localmente · Running locally

Pré-requisitos: Node.js 18+ e npm.

```bash
npm install
npm run dev
```

Abra o endereço que o Vite mostrar no terminal. Sem nenhuma configuração, o
app roda em **modo demo** com dados de exemplo.

Verificações:

```bash
npm test
npm run lint
npm run build
npm run preview
```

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
testado em modo controlado. A fatia P0.1 da Etapa 5 preparou a migration de reconciliação `0002` e o app para RPCs/aceite explícito/erros visíveis. O inventário real refeito em 20/12/2026 divergiu do anterior (ex.: `activity_log.action/detail`, `boards.updated_by`, funções legadas próprias); a `0002` foi ajustada para esse schema, testada com fixture exata e **aplicada ao Supabase real em 20/12/2026** com sucesso, preservando 1 perfil, 1 quadro (versão 4), 1 membro, 0 convites e 1 atividade. Verificação pós-aplicação confirmou funções legadas ausentes, policies só para `authenticated` e nenhum grant/`EXECUTE` para `anon`/`PUBLIC`. Colaboração ainda não foi comprovada com duas contas/API direta.

In the real FlowBoard project, a SQL script was executed in Supabase and the
five tables exist, but the real schema **diverges** from versioned migration
`0001` (different columns, functions, policies and grants). We therefore do
not claim migration `0001` was applied as written. The demo is published on
Cloudflare Pages, production variables are wired, the domain is authorized in
Google/Supabase and Google sign-in was tested in controlled mode. Stage 5/P0.1 prepared reconciliation migration `0002` and app changes for RPCs, explicit invite acceptance and visible errors. The real schema re-inventoried on 2026-12-20 differed from the earlier inventory (e.g. `activity_log.action/detail`, `boards.updated_by`, its own legacy functions); `0002` was adjusted for that schema, tested against an exact fixture and **applied successfully to the real Supabase project on 2026-12-20**, preserving the existing rows. Collaboration is not yet proven with two accounts/direct API calls.

## Tecnologias · Tech stack

- **React + TypeScript + Vite** — interface / interface
- **@dnd-kit** — arrastar e soltar com mouse, toque e teclado
- **Supabase** — autenticação e banco de dados; tempo real ainda não comprovado / auth and database; realtime not yet proven
- **PWA** — manifest e service worker próprios / custom manifest and service worker
- **GitHub Actions** — testes, typecheck, build e varredura de segredos / CI checks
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
scripts/        Geração de ícones e verificações locais
supabase/       Desenho/migration SQL da colaboração + guia e ressalvas
```

## Arquitetura pretendida da colaboração · Intended collaboration architecture

No desenho versionado, o conteúdo de cada quadro (listas, cartões, etiquetas
e automações) é um documento JSON versionado; membros, papéis, convites e
histórico são tabelas relacionais protegidas por Row Level Security. Edições
simultâneas usam concorrência otimista. Isso **não** é ainda uma garantia
comprovada no ambiente real: o schema atual diverge do desenho, a proteção
completa contra perda (fila persistente, retry e recuperação ao fechar) é
item da Etapa 5 e colaboração/RLS ainda precisam de teste com duas contas.
Detalhes e trade-offs em [supabase/README.md](supabase/README.md).

In the versioned design, each board's content is a versioned JSON document;
members, roles, invites and activity are relational tables protected by Row
Level Security, and simultaneous edits use optimistic concurrency. This is
**not** yet a proven guarantee in the real environment: the current schema
diverges from the design, complete loss protection is Stage 5 work, and
collaboration/RLS still need two-account testing.

## Segurança e limitações · Security and limitations

Este repositório é público e não deve conter senhas, chaves privadas, tokens
ou dados pessoais. Configurações reais vivem apenas em variáveis de ambiente
fora do repositório (veja `.env.example`). Autenticação e Row Level Security
fazem parte do desenho, mas as regras reais ainda precisam ser reconciliadas
e provadas com duas contas e chamadas diretas à API.

A auditoria completa foi feita em 20/12/2026. P0.1/P0.2/P0.3 já trataram
reconciliação, erros visíveis, sincronização recuperável, validação,
exportação/exclusão e headers; ainda faltam matriz com duas contas/API,
canal do titular, limpeza automática, acessibilidade completa e prova de
PWA/backup no aparelho real antes de abrir para outras pessoas. Documentos operacionais:
[privacidade e exclusão](docs/PRIVACIDADE-E-EXCLUSAO.md),
[retenção e eliminação](docs/RETENCAO-E-ELIMINACAO.md),
[registro de tratamento](docs/REGISTRO-DE-TRATAMENTO.md) e
[plano de incidentes](docs/PLANO-DE-INCIDENTES.md).

This public repository must not contain passwords, private keys, tokens or
personal data. Authentication and Row Level Security are part of the design,
but the real rules still need reconciliation and proof with two accounts and
direct API calls. The full audit was completed on 2026-12-20; Stage 5 must
fix the blockers before opening the app to other people.

## Roteiro · Roadmap

Veja [docs/ROADMAP.md](docs/ROADMAP.md).
