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

## Etapa 3 — Colaboração ✅
- [x] Quadros na nuvem (Supabase) com sincronização; demo continua local
- [x] Convite por e-mail e por link (token com hash no banco, expiração)
- [x] Papéis: dono, editor e leitor (leitor somente leitura, imposto
      pela interface e pela Row Level Security do banco)
- [x] Atualizações em tempo real, com aviso de conflito em vez de
      sobrescrever edição alheia
- [x] Histórico de atividades do quadro
- [x] Migração dos quadros locais para a conta no primeiro login
- [ ] Aplicar a migration no Supabase e publicar a demo para testar
      com duas pessoas (passo manual, ver supabase/README.md)

## Etapa 4 — Diferenciais e acabamento
- [ ] Calendário de prazos
- [ ] Estatísticas de produtividade
- [ ] Automações (ex.: mover para "Feito" conclui a tarefa)
- [ ] Modo foco com Pomodoro
- [ ] App instalável no Android (PWA)
- [ ] Testes automáticos e integração contínua
- [ ] Documentação completa em português e inglês
