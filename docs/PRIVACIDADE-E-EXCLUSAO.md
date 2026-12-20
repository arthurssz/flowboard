# Privacidade, exportação e exclusão — P0.3 local

Estado em 20/12/2026: implementado localmente, **não publicado** nesta fatia.

## O que já existe no cliente

- Exportação JSON pelo Perfil para demo e conta Google.
- Páginas públicas candidatas `public/privacidade.html` e `public/termos.html`.
- Apagar dados do demo neste aparelho.
- Link de convite removido da tela quando o convite exibido é revogado.
- Headers/CSP em `public/_headers`.
- `LICENSE` e `SECURITY.md`.

## O que ainda não existe

- Canal do titular definido/publicado.
- Exclusão completa da conta no app.
- Rotina automática de retenção/limpeza de convites finalizados e atividades.
- Registro formal de tratamento, plano de incidentes e revisão jurídica.
- Matriz com duas contas reais/API direta.
- Auditoria de dependências concluída: `npm audit` retornou 403 neste ambiente em 20/12/2026.

## Desenho da exclusão completa

A migration candidata
`supabase/migrations/0003_stage5_privacy_candidate.sql` está **não aplicada**.
Ela propõe:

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

Antes de aplicar: autorização específica para DDL, backup/inventário, teste em
Postgres descartável com fixture do schema real, teste com duas contas e plano
para sessões/tokens já emitidos. Não chamar a RPC no cliente antes disso.
