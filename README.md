# FlowBoard

> Quadro Kanban colaborativo — organize projetos, tarefas e equipes em um só lugar.
> Collaborative Kanban board — organize projects, tasks and teams in one place.

**Status:** ✅ Etapas 1–4 construídas e publicadas · 🧪 teste real de login em andamento · 🔎 Etapa 5 de revisão/segurança planejada  
**Status:** ✅ Stages 1–4 built and published · 🧪 real sign-in testing in progress · 🔎 Stage 5 review/security planned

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

## O que já funciona · What works today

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
- [x] Colaboração: quadros na nuvem com sincronização em tempo real,
      convite por e-mail e por link, papéis de dono/editor/leitor
      (leitor somente leitura), histórico de atividades e migração
      dos quadros locais para a conta no primeiro login
- [x] Calendário mensal com agenda do dia, atrasadas em destaque e abertura
      direta do cartão
- [x] Estatísticas no Perfil e por quadro: estado atual, prioridades,
      etiquetas, ritmo dos últimos 7 dias e sessões de foco
- [x] Automações prontas por quadro: concluir checklist ao mover para Feito,
      mover ao completar a checklist e destacar/subir prazos próximos
- [x] Pomodoro com presets 15/5, 25/5, 50/10 e tempos personalizados,
      pausa curta/longa e início a partir de um cartão
- [x] PWA instalável, com abertura offline do app já carregado
- [x] Testes automatizados e CI no GitHub Actions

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
`npm run generate:icons`). Depois da primeira abertura, o app shell pode
carregar offline e mostrar dados já disponíveis no aparelho. O service worker
cacheia apenas assets estáticos da própria origem; não cacheia Supabase,
autenticação, APIs ou tokens. Quadros da nuvem ainda precisam de conexão para
sincronizar, e edição offline completa da nuvem não é prometida nesta etapa.

FlowBoard includes a manifest, icons and a custom service worker. Icon PNGs
are generated locally by `scripts/generate-icons.mjs` using only native
Node.js APIs; they are not committed and are recreated automatically before
`dev`, `build` and `preview` (or manually with `npm run generate:icons`).
After the first visit, the app shell can load offline. Only same-origin static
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
4. Para a colaboração, aplique a migration do banco seguindo
   [supabase/README.md](supabase/README.md).

No projeto real do FlowBoard, a migration da Etapa 3 já foi aplicada no
Supabase, a demo foi publicada no Cloudflare Pages, as variáveis foram ligadas
no ambiente publicado e o domínio foi autorizado no Google/Supabase. Ainda
faltam concluir os testes de login, sincronização, convites e tempo real com
contas reais.

In the real FlowBoard project, the Stage 3 migration has already been applied
to Supabase, the demo has been published on Cloudflare Pages, production
environment variables are wired and the domain is authorized in Google/Supabase.
Real-account sign-in, sync, invite and realtime testing still needs completion.

## Tecnologias · Tech stack

- **React + TypeScript + Vite** — interface / interface
- **@dnd-kit** — arrastar e soltar com mouse, toque e teclado
- **Supabase** — autenticação, banco de dados e tempo real / auth, database and realtime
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
  store/        Estado dos quadros: demo local e nuvem sincronizada
  types.ts      Modelo de dados
  styles.css    Sistema visual (cores, espaçamentos, componentes)
public/         Manifest e service worker do PWA (ícones PNG são gerados)
scripts/        Geração de ícones e verificações locais
supabase/       Migration SQL da colaboração + guia de aplicação
```

## Arquitetura da colaboração · Collaboration architecture

O conteúdo de cada quadro (listas, cartões, etiquetas e automações) é um
documento JSON versionado; membros, papéis, convites e histórico são tabelas
relacionais protegidas por Row Level Security. Edições simultâneas usam
concorrência otimista: ninguém sobrescreve o trabalho de outra pessoa em
silêncio — o app avisa e a pessoa escolhe a versão. Detalhes e trade-offs em
[supabase/README.md](supabase/README.md).

Each board's content (lists, cards, labels and automations) is a versioned
JSON document; members, roles, invites and activity are relational tables
protected by Row Level Security. Simultaneous edits use optimistic
concurrency: nobody silently overwrites someone else's work — the app warns
and the person chooses a version.

## Segurança e limitações · Security and limitations

Este repositório é público e não deve conter senhas, chaves privadas, tokens
ou dados pessoais. Configurações reais vivem apenas em variáveis de ambiente
fora do repositório (veja `.env.example`). O acesso aos dados é controlado por
autenticação e Row Level Security.

A Etapa 5 fará uma nova análise completa e as correções necessárias antes de
abrir o app para outras pessoas, incluindo testes reais de colaboração/RLS,
sincronização e recuperação, retenção, exportação/exclusão de conta, LGPD,
privacidade/termos, acessibilidade, desempenho e plano de incidentes.

This public repository must not contain passwords, private keys, tokens or
personal data. Stage 5 will repeat the full review and apply the necessary
fixes before opening the app to other people.

## Roteiro · Roadmap

Veja [docs/ROADMAP.md](docs/ROADMAP.md).
