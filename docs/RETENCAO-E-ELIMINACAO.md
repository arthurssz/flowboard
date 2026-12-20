# Retenção e eliminação de dados

**Estado em 20/12/2026:** documento operacional de projeto pessoal/de
portfólio em testes controlados. Ele descreve o comportamento atual e uma
proposta de prazos para revisão antes de qualquer abertura pública. Não é uma
política jurídica final nem nomeia responsável/encarregado formal. O canal
público de privacidade/LGPD, segurança e suporte é
[flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com), monitorado pelo responsável do projeto.

## Princípios

- Guardar somente o necessário para autenticação, sincronização, colaboração,
  histórico do quadro e recuperação de alterações pendentes.
- Não usar dados do FlowBoard para publicidade nem vender dados pessoais.
- Permitir exportação e exclusão pelo próprio app quando a conta estiver
  acessível.
- Separar claramente o que já é automático do que ainda depende de rotina
  futura; nenhum prazo proposto abaixo deve ser lido como rotina já instalada.

## Inventário e prazos propostos

| Categoria | Onde fica | Retenção atual | Proposta antes da abertura pública |
| --- | --- | --- | --- |
| Perfil e login Google/Supabase Auth | Supabase | Enquanto a conta existir | Apagar na exclusão da conta; revisar contas inativas somente com regra pública e aviso prévio |
| Quadros próprios, listas, cartões, comentários e automações | Supabase | Enquanto o quadro/conta existir | Apagar com o quadro ou com a conta do dono |
| Participações e papéis | Supabase | Enquanto a pessoa participar do quadro | Remover ao sair, ser removida, excluir a conta ou excluir o quadro |
| Convites pendentes | Supabase | Até aceite, recusa, revogação ou expiração | Eliminar registros finalizados após 90 dias pela função da `0004` aplicada; agendamento diário ativo via `pg_cron` às 03:17 America/Sao_Paulo |
| Histórico de atividades | Supabase | Enquanto o quadro existir | Eliminar após 365 dias pela função da `0004` aplicada e verificada; expurgo diário ativo via `pg_cron` às 03:17 America/Sao_Paulo |
| Autoria em quadros de terceiros | Supabase/documento do quadro | Anonimizada como “Conta excluída” na exclusão da conta | Manter somente o conteúdo necessário ao histórico do quadro, sem reidentificar a pessoa |
| Fila de sincronização, recuperação, demo e Pomodoro | Navegador/aparelho | Até sincronizar, apagar dados do demo/site ou o navegador limpar o armazenamento | Manter controles locais de exportação/apagamento e mensagens claras de pendência |
| Cache do PWA | Navegador/aparelho | Conforme service worker e navegador | Não cachear respostas autenticadas da API; revisar a cada mudança de cache |
| Código e documentação | GitHub público | Enquanto o repositório existir | Nunca incluir dados pessoais reais, segredos ou exportações de usuários |
| Backup do banco/exportações reais | Armazenamento privado do responsável; artifact criptografado opcional por 7 dias se workflow for habilitado | Proposta: 7 diários, 4 semanais e até 3 mensais fora do GitHub | Criptografar, limitar acesso, apagar vencidos e nunca commitar dump/manifesto real |
| Logs de provedores | Google, Supabase e Cloudflare | Conforme cada provedor | Inventariar prazos e acessos antes da abertura pública |

## Eliminação disponível hoje

- **Quadro:** o dono pode excluir o quadro; membros, convites e atividades
  ligados a ele são removidos em cascata no banco.
- **Conta:** no Perfil, a pessoa pode exportar os dados e excluir
  definitivamente a conta do FlowBoard digitando `EXCLUIR`. A função do servidor
  apaga perfil/login do FlowBoard, quadros próprios, participações e convites
  ligados à conta, e anonimiza autoria em quadros de outras pessoas. Ela não
  apaga a conta do Google.
- **Demo e dados locais:** o Perfil permite apagar os dados do demo neste
  aparelho. Fila de sincronização e recuperação podem ser exportadas antes de
  limpar o navegador.
- **Convites:** convites pendentes podem ser revogados pelo dono; o link
  exibido é removido da tela ao revogar aquele convite.

## Lacunas que impedem tratar isto como política final

1. Responsável/encarregado formal não definido; canal público: [flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com).
2. Rotina de retenção provada em Postgres descartável e aplicada ao banco
   real (migration `0004`: convites finalizados após 90 dias, atividades após
   365 dias, só `service_role`), com contagens preservadas; `pg_cron` 1.6.4
   foi instalado e agenda diariamente às 03:17 America/Sao_Paulo. Contas
   inativas e
   exportações do usuário seguem sem rotina.
3. Sem inventário fechado de logs e prazos dos provedores. O plano gratuito
   atual do Supabase não oferece backup restaurável contratado/PITR; a rotina
   gratuita de backup/restauração foi preparada e testada sinteticamente
   ([BACKUP-E-RESTAURACAO.md](BACKUP-E-RESTAURACAO.md)), mas primeiro backup
   real, restore real e retenção efetiva ainda não foram executados.
4. Sem revisão jurídica ou aceite de abertura pública. A matriz principal, os casos de borda de colaboração e a API/RLS foram aprovados em 20/12/2026; conflito simultâneo na UI continua pendente.
5. Exclusão em cascata e anonimização foram provadas em Postgres descartável e
   a migration foi aplicada, mas a exclusão de uma conta real descartável
   ainda faz parte da matriz pendente.

## Revisão

Revisar este documento quando houver mudança de canal, provedor/plano,
rotina automática de limpeza, abertura para outras pessoas ou alteração nas
categorias de dados. Registrar a data e o que mudou; não prometer prazo que o
sistema ainda não cumpre.
