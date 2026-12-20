# FlowBoard — Roteiro de desenvolvimento

Regras do projeto: **100% gratuito** e **100% desenvolvido a partir de um
celular Android**. O estilo visual de cada tela é aprovado antes da
implementação.

> Estados usados neste roteiro: **código pronto**, **publicado**, **testado
> no ambiente real** e **aceito** são coisas diferentes. Um item só é marcado
> como concluído quando há evidência correspondente.

## Etapa 1 — Fundação 🟢 publicada e testada no uso pessoal
- [x] Estrutura do projeto (React + TypeScript + Vite)
- [x] Login com Google (Supabase Auth, ativado via variáveis de ambiente)
- [x] Tela "Meus quadros": criar, renomear e excluir quadros, com busca e progresso
- [x] Quadro Kanban com listas personalizáveis
- [x] Cartões arrastáveis entre e dentro das listas (mouse, toque e teclado)
- [x] Modelos prontos: pessoal, estudos, trabalho e em branco
- [x] Modo demonstração sem login, com dados salvos no aparelho

## Etapa 2 — Cartões completos 🟢 publicada e testada no uso pessoal
- [x] Detalhe do cartão com salvamento automático: descrição e prazo
      inteligente ("Hoje", "Amanhã", "Atrasado há 2d")
- [x] Etiquetas coloridas reutilizáveis por quadro e prioridade
- [x] Checklist dentro do cartão, com progresso
- [x] Comentários (modelo pronto para a colaboração da Etapa 3)
- [x] Busca e filtros dentro do quadro (arrastar pausa durante o filtro)
- [x] Avisos de prazo dentro do app, no quadro e em "Meus quadros"

## Etapa 3 — Colaboração 🟢 matriz principal e casos de borda provados com duas contas
- [x] Código de quadros na nuvem, convites, papéis, tempo real, histórico e
      migração local→conta publicado
- [x] Login Google testado em modo controlado e quadro da conta persistindo
      após recarregar
- [x] Demo publicada e variáveis/domínio ligados
      (https://flowboard-souza.pages.dev/)
- [x] Compartilhar e Atividades funcionando contra o banco real com uma
      conta após o P0.1 (dono, convite leitor criado/revogado, atividade e
      persistência em regressão descartável)
- [x] Convite por e-mail comprovado de ponta a ponta com aceite explícito da
      segunda conta em 20/12/2026; recusa, expiração/revogação,
      duplicidade pendente, já-membro e e-mail divergente também provados.
      Link com aceite explícito como Editor e reuso negado após
      `0008`/`0009` + service worker v6; saída voluntária provada
- [x] Papéis dono/editor/leitor provados com duas contas reais; RLS/API direta
      simulada com claims reais aprovou os casos principais em 20/12/2026
- [x] Atualizações em tempo real e persistência provadas; conflito de
      versão via API provado, conflito simultâneo na UI continua pendente
- [x] Histórico de atividades de criar/comentar/mover/trocar papel provado
      após correção da fila e `0006`; autorização de `log_activity` corrigida
      pela `0007` e retestada para owner/editor/viewer/não-membro/anon
- [ ] Migração dos quadros locais para a conta comprovada sem perda
- [x] Schema real reconciliado sem apagar dados pela migration `0002`
      ajustada ao inventário real, aplicada e verificada em 20/12/2026

> Um script SQL foi executado no Supabase real e as cinco tabelas existem,
> mas o schema original divergia da migration `0001`. Não considerar a
> `0001` como aplicada como escrita; a reconciliação foi a `0002`.

## Etapa 4 — Diferenciais e acabamento 🟢 publicada e testada no uso pessoal
- [x] Calendário mensal com agenda do dia e abertura direta do cartão
- [x] Estatísticas no Perfil e por quadro, sem inventar histórico antigo
- [x] Automações prontas por quadro, ligáveis/desligáveis
- [x] Modo foco com Pomodoro, presets e tempos personalizados
- [x] Manifest, ícones e service worker do PWA publicados
- [x] Testes automáticos de lógica pura e integração contínua
- [x] README em português e inglês; roadmap e guia Supabase em português
- [x] Publicação da demo no Cloudflare Pages
- [x] Login real no celular testado em modo controlado
- [x] PWA instalado pelo Chrome no Android e testado em 20/12/2026:
      abertura standalone sem barra do navegador, reabertura em modo
      avião, criação offline do cartão “Teste offline”, sincronização ao
      reconectar e persistência após reabrir
- [ ] Banner/fluxo de atualização do PWA testado no Android real
- [ ] Logout/login e demo em contexto limpo retestados

## Etapa 5 — Revisão, segurança e correções 🔎
- [x] Auditoria completa de produto, código, segurança e LGPD (20/12/2026)
- [x] Corrigir documentação e issues para refletir o estado real
- [x] Reconciliar schema real e app sem apagar dados — P0.1: inventário real refeito em 20/12/2026, migration `0002` ajustada para `activity_log.action/detail`, `boards.updated_by` e funções legadas reais, testada com fixture exata e **aplicada ao Supabase real** com contagens preservadas e verificação de policies/grants/funções
- [x] Parar de engolir erros em Compartilhar, Atividades e convites — P0.1 publicado e testado no real; matriz principal com duas contas aprovada depois
- [x] Testar colaboração principal e RLS com duas contas reais e API/RLS
      direta simulada com claims reais — aprovado em 20/12/2026, incluindo
      correção `0007` do achado de não-membro em `log_activity`; suíte 112/112
- [x] Fechar casos de borda de colaboração — saída voluntária, recusa,
      e-mail divergente, expiração/revogação, conflito de versão via API,
      duplicidade pendente e já-membro bloqueados, link com aceite explícito
      como Editor e reuso negado após `0008`/`0009` + service worker v6;
      QA limpo, restando só o quadro **Teste**. Conflito simultâneo na UI
      continua pendente
- [x] Corrigir sincronização, recuperação e risco de perda de dados — P0.2 publicado e regressão real aprovada (criar quadro/cartão, persistência, Compartilhar/Atividades, exclusão); fila offline coberta por testes locais, com queda real de rede provada no PWA instalado em 20/12/2026 (modo avião, criação offline, sincronização ao reconectar e persistência)
- [x] Validar limites/estrutura do documento e histórico de atividades — validação profunda no cliente publicada no P0.2; limites básicos e atividade de revogação da `0003` testados em descartável e aplicados ao real
- [x] Revisar convites, exposição de e-mail e aceite explícito — membros sem e-mail e aceite explícito provados com duas contas; P0.3 remove link ao revogar e `0003` registra revogação; casos de borda do convite provados acima
- [ ] Exportação, exclusão de conta, retenção e limpeza de dados — exportação JSON, apagar demo, `0003` aplicada e UI de exclusão publicados/verificados com uma conta; documento de retenção e migration `0004` testada/autorizada/aplicada com contagens preservadas, desfazer exclusão de cartão/lista por 10s; agendamento diário via `pg_cron` ativo
- [x] Política de privacidade, termos e canal do titular — páginas publicadas no P0.3; canal público flowboard.contato@gmail.com para privacidade/LGPD, segurança e suporte, monitorado pelo responsável do projeto
- [ ] Acessibilidade, desempenho, backup/restauração e plano de incidentes — correções P1, documentos operacionais, code splitting (-25,2% no JS inicial), aviso de atualização/offline, importação de backup como cópias, “mover cartão para…” e desfazer exclusão publicados e provados em regressões reais de uma conta; versão 0.5.0 publicada/verificada adiciona E2E leve do demo, auditoria estática de acessibilidade e links/docs verificados. Rotina gratuita de backup/restauração preparada localmente (`pg_dump` custom criptografável, manifesto/checksum, restore só em alvo descartável, workflow opcional e runbook) e testada com fixture sintética, sem backup real/workflow habilitado. Instalação/offline do PWA foram provados no Android em 20/12/2026; falta provar banner/fluxo de atualização, importação no aparelho, TalkBack/fonte grande reais, responsável jurídico formal, primeiro backup real + restore real descartável, `npm audit`, exercício de incidentes e conflito simultâneo na UI
- [ ] Só abrir para outras pessoas depois das pendências
      operacionais/jurídicas e do Google fora de Testing (o aceite da etapa
      como portfólio fechado já ocorreu; abertura pública é decisão futura)

## Versão 0.5.0 — acabamento de portfólio ✅ publicada, verificada e aceita
- [x] E2E leve do demo sem dependência pesada (`npm run test:e2e`)
- [x] Auditoria estática de acessibilidade com testes de contraste/headings/
      alvos/foco/zoom/reflow
- [x] README com arquitetura, decisões, segurança, limitações e como testar;
      CHANGELOG criado; links internos/docs verificados por script
- [x] Publicar a 0.5.0 e regressão real principal
- [x] **Aceite de Souza em 20/12/2026**: etapa aceita como portfólio fechado
      e utilizável por ele, sem abertura ao público
- [x] Polimento local de vitrine (20/12/2026, ainda não publicado): README
      PT/EN com hero, demo, contato flowboard.contato@gmail.com,
      funcionalidades, arquitetura/decisões, segurança/LGPD, qualidade
      (112 testes, E2E com 56 verificações) e pendências honestas;
      ilustrações SVG acessíveis em `docs/assets/` (Kanban, calendário,
      foco, compartilhar) a partir do visual roxo real, sem dados pessoais

## Depois do aceite — só se um dia abrir ao público
- [ ] Backup real (adiado por decisão do projeto): primeiro backup real +
      restore real em alvo descartável; rotina já preparada e testada
      sinteticamente
- [ ] Google OAuth fora de Testing
- [x] PWA instalado/offline provado no Android real em 20/12/2026
      (Chrome, standalone, modo avião, criação offline, sincronização ao
      reconectar e persistência)
- [ ] Banner/fluxo de atualização do PWA e TalkBack/fonte grande provados
      no Android real
- [ ] Auditoria de dependências (`npm audit` retornou 403 neste ambiente em
      20/12/2026)
- [ ] Revisão legal: papéis formais, textos e exercício do plano de
      incidentes
- [ ] Conflito simultâneo de edição na UI e exclusão de conta real
      descartável de ponta a ponta
