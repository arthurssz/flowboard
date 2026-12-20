# Changelog

Todas as mudanças relevantes do FlowBoard são registradas aqui, separando
código pronto, publicado, testado e aceito quando essa distinção importa.
O formato segue a ideia do Keep a Changelog e o versionamento é semântico
dentro do escopo de portfólio do projeto.

## [Não lançado] — 0.5.0 em preparação

> Estado desta seção em 20/12/2026: código local conferido por testes,
> lint, build e E2E leve. **Ainda não publicado nesta fatia** e sem aceite
> final de Souza.

### Adicionado

- E2E leve do modo demo (`npm run test:e2e`) sem Playwright/navegador:
  servidor local do build, shell/manifest/service worker/páginas públicas e
  fluxo seed → persistência → criar → mover → desfazer → exportar → importar.
- Verificação offline de links internos e documentação
  (`npm run check:links`), incluída no `npm run lint`.
- CHANGELOG e documentação de arquitetura/decisões/trade-offs no README.

### Alterado

- Versão local de `0.4.0` para `0.5.0`.
- Pré-requisito de desenvolvimento explicitado como Node.js 22.12+.
- Roadmap atualizado para refletir PWA/importação/desfazer já publicados e
  provados em regressões reais de uma conta, sem marcar colaboração como
  comprovada.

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
- Colaboração/RLS continuam sem prova com duas contas/API direta; canal do
  titular/segurança continua pendente.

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
- Colaboração não comprovada com duas contas/API direta.
- Instalação/offline/atualização do PWA e importação real no aparelho ainda
  sem prova completa.
- Retenção automática, canal do titular, backup restaurável e auditoria de
  dependências pendentes.
