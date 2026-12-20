# FlowBoard

> Quadro Kanban colaborativo — organize projetos, tarefas e equipes em um só lugar.
> Collaborative Kanban board — organize projects, tasks and teams in one place.

**Status:** ✅ Etapas 1–3 construídas · 🚧 Etapa 4 em andamento
**Status:** ✅ Stages 1–3 built · 🚧 Stage 4 in progress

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
- [ ] Calendário de prazos, estatísticas, automações e Pomodoro
- [ ] App instalável no Android (PWA)

## Como rodar localmente · Running locally

Pré-requisitos: Node.js 18+ e npm.

```bash
npm install
npm run dev
```

Abra o endereço que o Vite mostrar no terminal. Sem nenhuma configuração, o
app roda em **modo demo** com dados de exemplo.

### Ativando o login com Google · Enabling Google sign-in

1. Crie um projeto gratuito no [Supabase](https://supabase.com) e ative o
   provedor Google em *Authentication → Providers*.
2. Copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL` e
   `VITE_SUPABASE_ANON_KEY` com os valores do seu projeto.
3. Reinicie `npm run dev`. O botão "Continuar com Google" passa a funcionar.
4. Para a colaboração (Etapa 3), aplique a migration do banco seguindo
   [supabase/README.md](supabase/README.md) — um passo manual único no
   SQL Editor do Supabase.

## Tecnologias · Tech stack

- **React + TypeScript + Vite** — interface / interface
- **@dnd-kit** — arrastar e soltar com mouse, toque e teclado
- **Supabase** — autenticação, banco de dados e tempo real / auth, database and realtime
- **Cloudflare Pages** — hospedagem gratuita / free hosting

## Estrutura · Project structure

```
src/
  components/   Telas e peças da interface (login, quadros, Kanban,
                compartilhar, atividades…)
  data/         Modelos prontos e dados de exemplo do modo demo
  lib/          Cliente do Supabase (sob demanda), colaboração,
                permissões por papel e utilidades de prazo
  store/        Estado dos quadros: demo local e nuvem sincronizada
  types.ts      Modelo de dados
  styles.css    Sistema visual (cores, espaçamentos, componentes)
supabase/       Migration SQL da colaboração + guia de aplicação
```

## Arquitetura da colaboração · Collaboration architecture

O conteúdo de cada quadro (listas, cartões, etiquetas) é um documento
JSON versionado; membros, papéis, convites e histórico são tabelas
relacionais protegidas por Row Level Security. Edições simultâneas
usam concorrência otimista: ninguém sobrescreve o trabalho de outra
pessoa em silêncio — o app avisa e a pessoa escolhe a versão.
Detalhes e trade-offs em [supabase/README.md](supabase/README.md).

Each board's content (lists, cards, labels) is a versioned JSON
document; members, roles, invites and activity are relational tables
protected by Row Level Security. Simultaneous edits use optimistic
concurrency: nobody silently overwrites someone else's work — the app
warns and the person picks which version to keep. Details and
trade-offs in [supabase/README.md](supabase/README.md).

## Segurança · Security

Este repositório é público e **não contém nenhum dado sensível**: sem senhas,
sem chaves privadas, sem tokens e sem dados pessoais. Configurações sensíveis
vivem apenas em variáveis de ambiente fora do repositório (veja
`.env.example`). O acesso aos dados é controlado por autenticação e regras de
segurança no banco de dados (Row Level Security).

This repository is public and **contains no sensitive data**: no passwords, no
private keys, no tokens and no personal data. Sensitive configuration lives
only in environment variables outside the repository (see `.env.example`).
Data access is controlled by authentication and database security rules
(Row Level Security).

## Roteiro · Roadmap

Veja [docs/ROADMAP.md](docs/ROADMAP.md).
