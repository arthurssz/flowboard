# Segurança do FlowBoard

O FlowBoard é um projeto pessoal/de portfólio, ainda em testes controlados.
Ele não deve ser tratado como serviço público pronto para dados sensíveis.

## Como relatar uma vulnerabilidade

Envie relatos de segurança, pedidos de privacidade/LGPD ou suporte para
**[flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com)**, canal monitorado pelo responsável do projeto. Não
envie senhas, tokens, chaves ou dados pessoais de terceiros em issues
públicas; para vulnerabilidades, descreva impacto e reprodução sem expor
segredos.

## Regras do projeto

- Nenhuma senha, chave secreta, token ou dado pessoal real no GitHub.
- A chave pública/anon do Supabase pode estar no cliente; a proteção dos dados
  depende de Row Level Security e grants mínimos no banco.
- A chave `service_role`/secret nunca deve ir para o app, GitHub ou navegador.
- `DATABASE_URL`, `RESTORE_DATABASE_URL` e `BACKUP_PASSPHRASE` só em ambiente
  local/secret; dump/manifesto de backup real nunca entra no GitHub.
- Convites guardam apenas hash do token no banco; o link deve ser tratado como
  credencial temporária.
- Headers de segurança e CSP ficam em `public/_headers` para Cloudflare Pages.
- Dependências devem ser auditadas quando o registro permitir; em 20/12/2026,
  `npm audit` retornou 403 do registro neste ambiente, então a auditoria de
  dependências não foi concluída nessa data.

## Estado conhecido

- Google OAuth ainda em modo Testing/controlado.
- Matriz principal de colaboração provada em 20/12/2026 com duas contas reais
  e API/RLS direta simulada com claims reais. Achado de não-membro em
  `log_activity` corrigido pela `0007` aplicada e retestado. Casos de borda
  provados: saída voluntária, recusa, e-mail divergente,
  expiração/revogação, conflito de versão via API, duplicidade pendente e
  já-membro bloqueados, link com aceite explícito como Editor e reuso
  negado após `0008`/`0009` + service worker v6. QA limpo, restando só o
  quadro **Teste**; suíte local 112/112 testes. Conflito simultâneo na UI
  continua pendente.
- Exclusão completa de conta está disponível no Perfil após a migration
  `0003` testada/aplicada; a exclusão de uma conta real descartável ainda faz
  parte da matriz pendente.
- Exportação JSON e importação como cópias validadas existem. A rotina
  gratuita de backup/restauração do banco foi preparada localmente
  (`pg_dump` custom criptografável, manifesto/checksum, restore só em alvo
  descartável e workflow opcional) e testada com fixture sintética; primeiro
  backup real, restore real, importação real no aparelho, PWA
  instalado/offline e TalkBack/fonte grande continuam pendentes.
- A migration `0004` de retenção foi aplicada e verificada, só para
  `service_role`; `pg_cron` agenda diariamente às 03:17 America/Sao_Paulo.
  Canal público de privacidade/LGPD, segurança e suporte:
  [flowboard.contato@gmail.com](mailto:flowboard.contato@gmail.com).
- A versão 0.5.0 adiciona E2E leve do demo, verificação de links/docs e
  correções estáticas de acessibilidade, publicada e verificada no app real.

## Documentos operacionais

- [Retenção e eliminação](docs/RETENCAO-E-ELIMINACAO.md)
- [Registro de tratamento](docs/REGISTRO-DE-TRATAMENTO.md)
- [Plano de incidentes](docs/PLANO-DE-INCIDENTES.md)
- [Privacidade e exclusão](docs/PRIVACIDADE-E-EXCLUSAO.md)
- [Backup e restauração](docs/BACKUP-E-RESTAURACAO.md)
