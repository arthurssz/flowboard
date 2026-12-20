# Registro de tratamento de dados pessoais

**Estado em 20/12/2026:** registro técnico inicial do FlowBoard, projeto
pessoal/de portfólio em testes controlados. Ele ajuda a inventariar operações,
mas não substitui análise jurídica nem nomeia controlador/operador/encarregado.
O canal público para pedidos do titular, segurança e suporte é
[flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com), monitorado pelo responsável do projeto; os papéis
jurídicos formais ainda precisam ser definidos antes de abrir o app.

## Operações inventariadas

| Operação | Dados | Finalidade | Origem | Compartilhamento/operadores | Medidas atuais |
| --- | --- | --- | --- | --- | --- |
| Login com Google | Nome, e-mail, foto de perfil e identificador da conta, quando fornecidos | Autenticar e identificar a conta | Google/Supabase Auth | Google e Supabase | OAuth, Google ainda em Testing, segredos fora do GitHub |
| Perfil | Nome de exibição, avatar e e-mail da conta | Mostrar autoria e participação | Login e uso do app | Supabase | RLS, grants mínimos, e-mail de colegas oculto na lista de membros |
| Quadros e cartões | Títulos, descrições, prazos, etiquetas, checklist, comentários, automações e versão | Organizar tarefas e sincronizar entre aparelhos | Pessoa usuária e membros convidados | Supabase; Cloudflare serve só arquivos públicos | RLS por membership/papel, validação no cliente e limites básicos no banco |
| Colaboração | Membros, papéis, e-mail convidado, status/expiração do convite e hash do token | Convidar, aceitar/recusar, revogar e controlar acesso | Dono e pessoa convidada | Supabase | Aceite explícito, token só como hash, RPCs estreitas |
| Histórico de atividades | Autor, tipo, mensagem, metadados limitados e data | Auditoria e colaboração em tempo real | Ações no quadro | Supabase | Registro derivado no servidor para eventos sensíveis, leitura só para membros |
| Sincronização e recuperação | Alterações pendentes, conflitos e exportações de recuperação | Não perder trabalho em falha de rede/reload | Aparelho da pessoa | Fica no navegador até sincronizar/exportar | Fila persistente local, indicador de estado e exportação manual |
| Demo e Pomodoro | Quadros locais, preferências e sessões de foco | Usar sem conta e registrar foco | Aparelho da pessoa | Sem envio ao servidor no demo | Apagamento local pelo Perfil e exportação JSON |
| Hospedagem e código | Arquivos públicos do app, documentação e metadados técnicos dos provedores | Publicar demo e portfólio | Build e repositório | Cloudflare Pages e GitHub | Sem dados pessoais reais/segredos no repositório, headers/CSP |
| Backup e restauração | Dump criptografado do banco, manifesto/checksum e exportações JSON | Recuperar de desastre/migração e testar restauração | Supabase/app | Armazenamento privado do responsável; GitHub Actions somente se workflow opcional for habilitado | Passphrase separada, retenção curta proposta, restore só em alvo descartável; rotina preparada/testada sinteticamente, sem backup real ainda |

## Bases, necessidade e minimização

- A necessidade operacional é executar o serviço pedido pela pessoa:
  autenticar, guardar/sincronizar quadros e permitir colaboração convidada.
- A base legal formal de cada operação ainda precisa ser confirmada em revisão
  jurídica; este registro não declara uma base definitiva.
- Não há coleta intencional de dados sensíveis, localização precisa, contatos
  do aparelho ou conteúdo para publicidade. Mesmo assim, texto livre em
  cartões/comentários pode conter qualquer informação que a pessoa escrever;
  a orientação atual é não guardar dados sensíveis ou de terceiros sem
  necessidade.
- E-mails de colegas não são exibidos na lista de membros. O e-mail convidado
  aparece para o dono gerenciar convites pendentes.

## Retenção, direitos e segurança

- Prazos atuais/propostos e lacunas: ver
  [RETENCAO-E-ELIMINACAO.md](RETENCAO-E-ELIMINACAO.md).
- Controles atuais: exportação JSON, apagar demo, excluir quadros próprios,
  revogar convites, sair de quadro e excluir definitivamente a conta do
  FlowBoard pelo Perfil.
- Canal para pedidos do titular, segurança e suporte:
  [flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com), monitorado pelo responsável do projeto.
- Medidas técnicas: RLS, grants mínimos, RPCs `security definer` estreitas,
  hash de token de convite, CSP/headers, varredura de segredos, testes e CI.
- Incidentes: ver [PLANO-DE-INCIDENTES.md](PLANO-DE-INCIDENTES.md).
- Backup/restauração: ver [BACKUP-E-RESTAURACAO.md](BACKUP-E-RESTAURACAO.md).

## Pendências do registro

1. Definir papéis jurídicos e responsável/encarregado formal.
2. Confirmar bases legais, prazos de logs/backups e subprocessadores de cada
   provedor.
3. Concluir auditoria de dependências quando o registro permitir
   (`npm audit` retornou 403 em 20/12/2026); matriz principal, casos de
   borda de colaboração e API/RLS já aprovados. Conflito simultâneo na UI,
   exclusão de conta descartável real, primeiro backup real/restore real,
   PWA instalado/offline, TalkBack/fonte grande, Google Testing e aceite de
   Souza continuam pendentes; não abrir ao público ainda.
4. Revisar o registro a cada nova categoria de dado, provedor, finalidade ou
   abertura para outras pessoas.
