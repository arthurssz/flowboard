# Privacidade, exportação e exclusão — P0.3

Estado em 20/12/2026: exportação/páginas/headers publicados; exclusão completa implementada e migration `0003` autorizada, testada em Postgres descartável e **aplicada ao Supabase real em 20/12/2026**, com contagens preservadas.

## O que já existe no cliente

- Exportação JSON pelo Perfil para demo e conta Google.
- Páginas públicas `public/privacidade.html` e `public/termos.html`.
- UI de exclusão completa no Perfil, com exportação recomendada e confirmação digitando `EXCLUIR`, publicada após a aplicação da `0003` e verificada sem excluir a conta real.
- Apagar dados do demo neste aparelho.
- Link de convite removido da tela quando o convite exibido é revogado.
- Headers/CSP em `public/_headers`.
- `LICENSE` e `SECURITY.md`.
- Canal público de privacidade/LGPD, segurança e suporte:
  [flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com), monitorado pelo responsável do projeto.

## O que ainda não existe

- Exclusão de uma conta real descartável dentro da matriz com duas contas.
- Revisão jurídica e definição de papéis jurídicos/responsável formal; registro técnico e plano inicial estão em [REGISTRO-DE-TRATAMENTO.md](REGISTRO-DE-TRATAMENTO.md) e [PLANO-DE-INCIDENTES.md](PLANO-DE-INCIDENTES.md).
- Conflito simultâneo na UI (conflito de versão via API já provado).
- Primeiro backup real e restore real em alvo descartável (rotina gratuita
  preparada/testada sinteticamente em
  [BACKUP-E-RESTAURACAO.md](BACKUP-E-RESTAURACAO.md)), PWA
  instalado/offline, TalkBack/fonte grande, Google fora de Testing e aceite
  de Souza; não abrir ao público ainda.
- Auditoria de dependências concluída: `npm audit` retornou 403 neste ambiente em 20/12/2026.

## Desenho da exclusão completa

A migration
`supabase/migrations/0003_stage5_privacy_candidate.sql` foi autorizada,
testada em Postgres descartável sobre schema pós-0002 e **aplicada ao Supabase
real em 20/12/2026** com hash conferido e contagens preservadas. Ela implementa:

1. `revoke_board_invite` registrar `invite_revoked` via função interna.
2. Limites básicos de tamanho/estrutura do documento no banco, como `NOT VALID`
   para não quebrar dados legados antes de inventário.
3. `delete_my_account(p_confirmation)` exigindo confirmação textual `EXCLUIR`,
   executando em transação:
   - anonimizar atividades da pessoa em quadros de terceiros;
   - anonimizar autoria de comentários em quadros de terceiros;
   - apagar convites criados/aceitos ou endereçados ao e-mail da conta;
   - apagar quadros próprios (cascata para membros/convites/atividades);
   - remover participações em quadros de terceiros;
   - apagar perfil e usuário do Supabase Auth.

Evidência descartável: aplicação e reexecução, atividade de revogação sem
e-mail/token, limites de documento/título, confirmação errada rejeitada,
exclusão apagando quadros próprios/participações/perfil/Auth, anonimização em
quadros alheios sem apagar dados de terceiros e EXECUTE só para `authenticated`.
A UI foi publicada e verificada no real sem excluir a conta de Souza; matriz principal com duas contas foi aprovada depois, mas exclusão de conta real descartável continua pendente. Retenção/eliminação detalhada em
[RETENCAO-E-ELIMINACAO.md](RETENCAO-E-ELIMINACAO.md).
