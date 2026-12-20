# Segurança do FlowBoard

O FlowBoard é um projeto pessoal/de portfólio, ainda em testes controlados.
Ele não deve ser tratado como serviço público pronto para dados sensíveis.

## Como relatar uma vulnerabilidade

Ainda não há um canal público dedicado de segurança definido. Antes de abrir
o projeto para outras pessoas, um canal precisa ser publicado aqui e na
política de privacidade. Não envie senhas, tokens, chaves ou dados pessoais de
terceiros em issues públicas.

## Regras do projeto

- Nenhuma senha, chave secreta, token ou dado pessoal real no GitHub.
- A chave pública/anon do Supabase pode estar no cliente; a proteção dos dados
  depende de Row Level Security e grants mínimos no banco.
- A chave `service_role`/secret nunca deve ir para o app, GitHub ou navegador.
- Convites guardam apenas hash do token no banco; o link deve ser tratado como
  credencial temporária.
- Headers de segurança e CSP ficam em `public/_headers` para Cloudflare Pages.
- Dependências devem ser auditadas quando o registro permitir; em 20/12/2026,
  `npm audit` retornou 403 do registro neste ambiente, então a auditoria de
  dependências não foi concluída nessa data.

## Estado conhecido

- Google OAuth ainda em modo Testing/controlado.
- Colaboração ainda precisa de matriz com duas contas reais e API direta.
- Exclusão completa de conta está disponível no Perfil após a migration
  `0003` testada/aplicada; a exclusão de uma conta real descartável ainda faz
  parte da matriz pendente.
- Backup/restauração comprovado e canal do titular continuam pendentes antes
  de abertura pública.

## Documentos operacionais

- [Retenção e eliminação](docs/RETENCAO-E-ELIMINACAO.md)
- [Registro de tratamento](docs/REGISTRO-DE-TRATAMENTO.md)
- [Plano de incidentes](docs/PLANO-DE-INCIDENTES.md)
- [Privacidade e exclusão](docs/PRIVACIDADE-E-EXCLUSAO.md)
