# Changelog

Todas as mudanças relevantes do FlowBoard são registradas aqui, separando
código pronto, publicado, testado e aceito quando essa distinção importa.
O formato segue a ideia do Keep a Changelog e o versionamento é semântico
dentro do escopo de portfólio do projeto.

## [Não lançado] — 0.5.0 em preparação

> Estado desta seção em 20/12/2026: versão 0.5.0 publicada/verificada e
> colaboração principal e casos de borda provados com duas contas reais/API-RLS.
> **Etapa aceita por Souza em 20/12/2026** como portfólio fechado e utilizável
> por ele, **sem abertura ao público**. O polimento de vitrine abaixo
> (README/assets) foi feito localmente e ainda não foi publicado.

### Aceite

- Souza aceitou a etapa em 20/12/2026 no escopo de portfólio fechado/uso
  pessoal. Aceite não significa abertura pública: Google continua em
  Testing e as pendências de abertura abaixo seguem abertas, sem prazo.
- PWA provado no Android real em 20/12/2026: Souza instalou pelo Chrome,
  abriu standalone sem barra do navegador, reabriu em modo avião, criou
  offline o cartão “Teste offline”, reconectou, sincronizou e confirmou a
  persistência após reabrir. Banner/fluxo de atualização não foi provado
  nesse teste.

### Adicionado

- Vitrine do README em PT/EN: hero com demo
  (https://flowboard-souza.pages.dev/) e contato
  flowboard.contato@gmail.com, funcionalidades, arquitetura, decisões/
  trade-offs, segurança/LGPD, qualidade (112 testes, E2E leve com 56
  verificações), como rodar e pendências públicas honestas. Nenhuma métrica
  de usuários inventada.
- Ilustrações leves e acessíveis em `docs/assets/` (`kanban.svg`,
  `calendario.svg`, `foco.svg`, `compartilhar.svg`), desenhadas a partir do
  visual roxo real do app, com dados fictícios e sem dados pessoais,
  referenciadas no README com texto alternativo.

- E2E leve do modo demo (`npm run test:e2e`) sem Playwright/navegador:
  servidor local do build, shell/manifest/service worker/páginas públicas e
  fluxo seed → persistência → criar → mover → desfazer → exportar → importar.
- Verificação offline de links internos e documentação
  (`npm run check:links`), incluída no `npm run lint`.
- CHANGELOG e documentação de arquitetura/decisões/trade-offs no README.
- Rotina gratuita de backup/restauração preparada localmente: scripts
  `backup:db`/`restore:db` com `pg_dump` custom, criptografia opcional,
  manifesto/checksum, restore somente em alvo descartável, workflow opcional
  com artifact criptografado de retenção curta e runbook
  `docs/BACKUP-E-RESTAURACAO.md`. Testada com fixture sintética; nenhum backup
  real foi feito nem workflow habilitado.

### Alterado

- Versão local de `0.4.0` para `0.5.0`.
- Pré-requisito de desenvolvimento explicitado como Node.js 22.12+.
- Roadmap e documentação atualizados para refletir PWA/importação/desfazer
  publicados e a matriz principal de colaboração provada com duas contas
  reais e os casos de borda provados, sem esconder as pendências restantes.

### Corrigido

- Acessibilidade estática: contraste AA do texto secundário/placeholder e da
  etiqueta verde, título do quadro como `h1`, listas como `h2`, seções do
  detalhe sem salto de heading, gráfico semanal com `role="img"`, alvos de
  renomear com 44px, campos com fonte mínima de 16px contra zoom automático,
  foco sólido, foco visível do importador de arquivo e reflow para telas
  estreitas/fonte grande.

### Segurança

- A `0004` de retenção foi testada, autorizada e aplicada ao Supabase real
  com contagens preservadas e função só para `service_role`; `pg_cron` está
  instalado e agendado diariamente às 03:17 America/Sao_Paulo (`0005`).
- Matriz principal com duas contas reais aprovada em 20/12/2026: convite por
  e-mail/aceite explícito, Leitor somente leitura, Editor
  criando/comentando/movendo, rebaixamento, remoção/perda de acesso, membros
  sem e-mail, tempo real e persistência. Atividades de criar/comentar/mover/
  trocar papel provadas após correção da fila e `0006` aplicada.
- Matriz API/RLS direta simulada com claims reais aprovou os casos principais.
  O achado de não-membro em `log_activity` foi corrigido pela `0007` aplicada
  e retestado (owner/editor sim; viewer/não-membro/anon não).
- Casos de borda provados em 20/12/2026: saída voluntária, recusa, e-mail
  divergente, expiração/revogação, conflito de versão via API, duplicidade
  pendente e já-membro bloqueados, link com aceite explícito como Editor e
  reuso negado após `0008`/`0009` + service worker v6. QA limpo, restando
  só o quadro **Teste**. Suíte: 112/112 testes.
- Canal público de privacidade/LGPD, segurança e suporte definido:
  flowboard.contato@gmail.com, monitorado pelo responsável do projeto.
- Pendências apenas para uma futura abertura pública (a etapa aceita é
  portfólio fechado): backup real adiado por decisão do projeto (rotina
  preparada/testada sinteticamente; primeiro backup real e restore real em
  alvo descartável por fazer), Google ainda em Testing, banner/fluxo de
  atualização do PWA e TalkBack/fonte grande reais por provar, `npm audit`
  retornando 403 neste ambiente, revisão legal/papéis e exercício de
  incidentes, conflito simultâneo na UI e exclusão de conta real
  descartável. Não abrir ao público antes disso.

## [0.4.0] — Etapas 1–4 e Etapa 5 parcial

### Adicionado

- Fundação Kanban mobile-first, modo demo local, modelos, busca e listas
  personalizáveis.
- Cartões completos: descrição, prazo, prioridade, etiquetas, checklist,
  comentários, busca/filtros e avisos de prazo.
- Código de colaboração com Supabase/Google, convites, papéis, atividades e
  sincronização; reconciliação P0.1, fila recuperável P0.2 e privacidade/
  exportação/exclusão P0.3 na Etapa 5.
- Calendário, estatísticas, automações prontas, Pomodoro e PWA.
- Importação de backup como cópias validadas, “mover cartão para…” acessível,
  aviso de atualização/offline do PWA, code splitting e desfazer exclusão de
  cartão/lista por 10 segundos.

### Limitações conhecidas da 0.4.0

- Google OAuth em modo Testing/controlado.
- Na época da 0.4.0, colaboração ainda não estava comprovada com duas contas/API direta (provada depois, na matriz principal de 20/12/2026).
- Na época da 0.4.0, instalação/offline/atualização do PWA e importação
  real no aparelho ainda não tinham prova completa. Instalação,
  standalone, offline, sincronização ao reconectar e persistência foram
  provados depois, em 20/12/2026; atualização e importação real seguem
  sem essa prova.
- Retenção automática, canal do titular, backup restaurável e auditoria de
  dependências pendentes.
