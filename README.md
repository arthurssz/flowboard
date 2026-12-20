# FlowBoard

> Quadro Kanban colaborativo — organize projetos, tarefas e equipes em um só lugar.
> Collaborative Kanban board — organize projects, tasks and teams in one place.

**Status:** 🚧 Em desenvolvimento / Under development

## Sobre o projeto · About

O FlowBoard é um aplicativo web de gerenciamento de tarefas em formato Kanban,
criado como projeto de portfólio e desenvolvido 100% a partir de um celular
Android, usando apenas ferramentas gratuitas.

FlowBoard is a Kanban-style task management web app, built as a portfolio
project and developed 100% from an Android phone, using only free tools.

## Funcionalidades planejadas · Planned features

- [ ] Login com conta Google / Google sign-in
- [ ] Quadros, listas personalizáveis e cartões arrastáveis
- [ ] Cartões completos: descrição, prazo, etiquetas, prioridade, checklist e comentários
- [ ] Colaboração: convites por e-mail e link, papéis de dono, editor e leitor
- [ ] Atualizações em tempo real entre membros do quadro
- [ ] Modelos prontos: pessoal, estudos e trabalho
- [ ] Modo demonstração sem login, com dados de exemplo
- [ ] Calendário de prazos, estatísticas, automações e modo foco (Pomodoro)
- [ ] App instalável no Android (PWA)

## Tecnologias · Tech stack

- **React + TypeScript** — interface / interface
- **Supabase** — autenticação, banco de dados e tempo real / auth, database and realtime
- **Cloudflare Pages** — hospedagem gratuita / free hosting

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
