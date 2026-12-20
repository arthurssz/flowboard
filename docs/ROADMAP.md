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

## Etapa 3 — Colaboração 🟡 publicada, não comprovada com duas contas
- [x] Código de quadros na nuvem, convites, papéis, tempo real, histórico e
      migração local→conta publicado
- [x] Login Google testado em modo controlado e quadro da conta persistindo
      após recarregar
- [x] Demo publicada e variáveis/domínio ligados
      (https://flowboard-souza.pages.dev/)
- [x] Compartilhar e Atividades funcionando contra o banco real com uma
      conta após o P0.1 (dono, convite leitor criado/revogado, atividade e
      persistência em regressão descartável)
- [ ] Convite por e-mail e por link comprovados de ponta a ponta com a
      segunda conta aceitando/recusando
- [ ] Papéis dono/editor/leitor e RLS comprovados com duas contas e API direta
- [ ] Atualizações em tempo real e conflito simultâneo comprovados
- [ ] Histórico de atividades confiável e controlado pelo banco na matriz
      com duas contas/API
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
- [ ] Instalação do PWA no Android, abertura offline e atualização testadas
- [ ] Logout/login e demo em contexto limpo retestados

## Etapa 5 — Revisão, segurança e correções 🔎
- [x] Auditoria completa de produto, código, segurança e LGPD (20/12/2026)
- [x] Corrigir documentação e issues para refletir o estado real
- [x] Reconciliar schema real e app sem apagar dados — P0.1: inventário real refeito em 20/12/2026, migration `0002` ajustada para `activity_log.action/detail`, `boards.updated_by` e funções legadas reais, testada com fixture exata e **aplicada ao Supabase real** com contagens preservadas e verificação de policies/grants/funções
- [x] Parar de engolir erros em Compartilhar, Atividades e convites — P0.1 publicado e testado no real com uma conta: criar quadro, convidar, revogar, atividades, persistência e exclusão descartável aprovados; falta matriz com duas contas/API
- [ ] Testar colaboração e RLS com duas contas reais e chamadas diretas à API
- [x] Corrigir sincronização, recuperação e risco de perda de dados — P0.2 publicado e regressão real aprovada (criar quadro/cartão, persistência, Compartilhar/Atividades, exclusão); fila offline coberta por testes locais, sem teste real de queda de rede
- [x] Validar limites/estrutura do documento e histórico de atividades — validação profunda no cliente publicada no P0.2; limites básicos e atividade de revogação da `0003` testados em descartável e aplicados ao real
- [ ] Revisar convites, exposição de e-mail e aceite explícito — P0.1 publicado oculta e-mail de colegas e exige aceite; P0.3 remove link ao revogar e `0003` aplicada registra revogação; falta prova com duas contas/API
- [ ] Exportação, exclusão de conta, retenção e limpeza de dados — exportação JSON, apagar demo, `0003` aplicada e UI de exclusão publicados/verificados com uma conta; documento de retenção e migration candidata `0004` de limpeza automática testados localmente (não aplicada), desfazer exclusão de cartão/lista por 10s; aplicação da `0004` e canal do titular pendentes
- [ ] Política de privacidade, termos e canal do titular — páginas publicadas no P0.3; canal do titular ainda não definido/publicado
- [ ] Acessibilidade, desempenho, backup/restauração e plano de incidentes — correções P1, documentos operacionais, code splitting (-25,2% no JS inicial), aviso de atualização/offline, importação de backup como cópias, “mover cartão para…” e desfazer exclusão publicados e provados em regressões reais de uma conta; versão local 0.5.0 adiciona E2E leve do demo, auditoria estática de acessibilidade e links/docs verificados, ainda sem publicar nesta fatia. Falta provar instalação/offline/importação no aparelho, TalkBack/fonte grande reais, canal/responsável, exercício de incidentes e matriz com duas contas
- [ ] Só abrir para outras pessoas depois dos itens P0 e do aceite com duas contas

## Versão local 0.5.0 — acabamento de portfólio 🔎 não publicada nesta fatia
- [x] E2E leve do demo sem dependência pesada (`npm run test:e2e`)
- [x] Auditoria estática de acessibilidade com testes de contraste/headings/
      alvos/foco/zoom/reflow
- [x] README com arquitetura, decisões, segurança, limitações e como testar;
      CHANGELOG criado; links internos/docs verificados por script
- [ ] Publicar a 0.5.0, regressão real e aceite de Souza
