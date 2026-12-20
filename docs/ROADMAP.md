# FlowBoard — Roteiro de desenvolvimento

Regras do projeto: **100% gratuito** e **100% desenvolvido a partir de um
celular Android**. O estilo visual de cada tela é aprovado antes da
implementação.

## Etapa 1 — Fundação ✅
- [x] Estrutura do projeto (React + TypeScript + Vite)
- [x] Login com Google (Supabase Auth, ativado via variáveis de ambiente)
- [x] Tela "Meus quadros": criar, renomear e excluir quadros, com busca e progresso
- [x] Quadro Kanban com listas personalizáveis
- [x] Cartões arrastáveis entre e dentro das listas (mouse, toque e teclado)
- [x] Modelos prontos: pessoal, estudos, trabalho e em branco
- [x] Modo demonstração sem login, com dados salvos no aparelho

## Etapa 2 — Cartões completos ✅
- [x] Detalhe do cartão com salvamento automático: descrição e prazo
      inteligente ("Hoje", "Amanhã", "Atrasado há 2d")
- [x] Etiquetas coloridas reutilizáveis por quadro e prioridade
- [x] Checklist dentro do cartão, com progresso
- [x] Comentários (modelo pronto para a colaboração da Etapa 3)
- [x] Busca e filtros dentro do quadro (arrastar pausa durante o filtro)
- [x] Avisos de prazo dentro do app, no quadro e em "Meus quadros"

## Etapa 3 — Colaboração ✅ construída
- [x] Quadros na nuvem (Supabase) com sincronização; demo continua local
- [x] Convite por e-mail e por link (token com hash no banco, expiração)
- [x] Papéis: dono, editor e leitor (leitor somente leitura, imposto
      pela interface e pela Row Level Security do banco)
- [x] Atualizações em tempo real, com aviso de conflito em vez de
      sobrescrever edição alheia
- [x] Histórico de atividades do quadro
- [x] Migração dos quadros locais para a conta no primeiro login
- [x] Migration aplicada no projeto Supabase real e tabelas verificadas
- [x] Publicar a demo e ligar variáveis/domínio
      (https://flowboard-souza.pages.dev/)
- [ ] Testar login, sincronização, convites, papéis e tempo real com duas contas

## Etapa 4 — Diferenciais e acabamento ✅ construída
- [x] Calendário mensal com agenda do dia e abertura direta do cartão
- [x] Estatísticas no Perfil e por quadro, sem inventar histórico antigo
- [x] Automações prontas por quadro, ligáveis/desligáveis
- [x] Modo foco com Pomodoro, presets e tempos personalizados
- [x] App instalável no Android (PWA) e abertura offline do app carregado
- [x] Testes automáticos ampliados e integração contínua
- [x] Documentação completa em português e inglês
- [x] Publicação da demo no Cloudflare Pages
- [ ] Teste no celular com login real e instalação PWA

## Etapa 5 — Revisão, segurança e correções 🔎
- [ ] Repetir a análise completa de produto, código, segurança e LGPD
- [ ] Testar colaboração e RLS com duas contas reais
- [ ] Corrigir sincronização, recuperação e risco de perda de dados
- [ ] Validar limites/estrutura do documento e histórico de atividades
- [ ] Revisar convites, exposição de e-mail e aceite explícito
- [ ] Exportação, exclusão de conta, retenção e limpeza de dados
- [ ] Política de privacidade, termos e canal do titular
- [ ] Acessibilidade, desempenho, backup/restauração e plano de incidentes
- [ ] Só abrir para outras pessoas depois desta etapa
