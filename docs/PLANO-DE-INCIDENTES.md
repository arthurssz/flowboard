# Plano de resposta a incidentes

**Estado em 20/12/2026:** roteiro operacional inicial para um projeto
pessoal/de portfólio em testes controlados. O canal público de
segurança/titular/suporte é [flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com), monitorado pelo responsável
do projeto. Ainda não há responsável formal nomeado, plantão, backup
restaurável contratado ou revisão jurídica. A rotina gratuita de
backup/restauração foi preparada localmente e testada sinteticamente
([BACKUP-E-RESTAURACAO.md](BACKUP-E-RESTAURACAO.md)), mas nenhum backup real
foi feito nem restore real comprovado. Este plano não promete prazos de
comunicação que hoje não possam ser cumpridos; antes de abrir para outras
pessoas, o mantenedor precisa definir responsáveis formais e critérios de
notificação.

## O que conta como incidente

- Acesso indevido a quadros, perfis, convites ou atividades.
- Vazamento de token, chave, link de convite ou dado pessoal.
- Alteração/exclusão indevida, corrupção de documento ou sincronização que
  sobrescreva trabalho.
- Indisponibilidade relevante de login, banco, tempo real ou hospedagem.
- Dependência, provedor ou conta administrativa comprometida.
- Suspeita razoável de qualquer item acima, mesmo sem confirmação completa.

## Primeiras ações

1. **Preservar evidência mínima:** anotar data/hora, tela/rota, erro visível,
   commit/deploy e passos para reproduzir, sem copiar senhas, tokens ou dados
   pessoais desnecessários para issues públicas.
2. **Conter:** revogar convites/links afetados, encerrar sessões se necessário,
   desativar temporariamente o recurso afetado e evitar novas escritas quando
   houver risco de perda/corrupção.
3. **Proteger credenciais:** se houver suspeita sobre segredo, rotacionar no
   provedor correspondente e verificar que nenhum valor entrou no GitHub, app
   ou chat. Nunca colar segredo em documento de incidente.
4. **Avaliar alcance:** identificar quadros/contas/categorias afetadas com
   consultas agregadas primeiro; só acessar conteúdo quando indispensável e
   registrar o motivo.
5. **Corrigir:** reproduzir em ambiente descartável quando possível, corrigir
   com teste de regressão, publicar em janela controlada e verificar no real
   sem expor dados de terceiros.
6. **Comunicar com honestidade:** se pessoas forem afetadas, informar pelo
   canal público [flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com) e/ou contato direto quando cabível o que
   aconteceu, o que foi contido, o que ainda não se sabe e o que a pessoa
   deve fazer, sem afirmar comunicação que não foi feita.
7. **Encerrar e aprender:** registrar causa, impacto, correções, pendências e
   mudanças em testes/documentação. Não fechar incidente só porque o sintoma
   sumiu.

## Cenários e respostas previstas

| Cenário | Contenção inicial | Verificação |
| --- | --- | --- |
| Link de convite vazado | Revogar o convite e gerar outro somente se necessário | Confirmar status revogado e atividade correspondente |
| Papel/RLS permitindo acesso indevido | Pausar compartilhamento afetado e corrigir policy/RPC com teste descartável | Matriz dono/editor/leitor/não-membro/anon e API direta |
| Documento corrompido ou conflito | Preservar exportação de recuperação e bloquear sobrescrita silenciosa | Validar documento, versão e fila antes de restaurar |
| Segredo exposto | Rotacionar/revogar no provedor e varrer repositório/build | Confirmar que o valor antigo não autentica mais |
| Provedor indisponível | Mostrar erro recuperável e manter fila local | Retomar sincronização sem duplicar/perder alterações |
| Exclusão indevida | Parar novas exclusões do fluxo afetado e avaliar exportações/backups existentes | Confirmar escopo; restaurar primeiro em alvo descartável e não prometer recuperação sem backup comprovado |

## Limitações atuais

- Canal público de segurança/titular/suporte: [flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com).
- Sem responsável formal, substituto, plantão ou acordo de nível de serviço.
- Plano gratuito atual do Supabase sem backup restaurável contratado/PITR.
  Scripts/runbook gratuitos estão preparados e testados sinteticamente, mas
  sem primeiro backup real/restore real; restauração completa não é garantida
  e o RPO/RTO honesto está em [BACKUP-E-RESTAURACAO.md](BACKUP-E-RESTAURACAO.md).
- Auditoria de dependências ainda bloqueada pelo registro neste ambiente
  (`npm audit` retornou 403 em 20/12/2026).
- Matriz principal, casos de borda de colaboração e API/RLS aprovados em
  20/12/2026, incluindo correção `0007` de `log_activity` e link provado
  após `0008`/`0009` + service worker v6; conflito simultâneo na UI,
  exclusão de conta descartável real, PWA instalado/offline,
  TalkBack/fonte grande, Google Testing, aceite de Souza e exercício
  simulado do plano continuam pendentes. Não abrir ao público ainda.

## Antes de abrir para outras pessoas

Definir responsáveis formais, fazer primeiro backup real e testar
restauração em alvo descartável/exportação, concluir
auditoria de dependências, revisar retenção e comunicação a
titulares/autoridade com apoio jurídico quando aplicável, e exercitar este
plano com um incidente simulado.
