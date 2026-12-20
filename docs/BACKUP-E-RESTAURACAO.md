# Backup e restauração — rotina gratuita preparada

**Estado em 20/12/2026:** scripts, workflow opcional e este runbook foram
preparados e testados localmente com fixture sintética em Postgres
descartável 16.4/cliente 16.16: backup criptografado gerado, checksum e
`pg_restore --list` conferidos, restore em banco vazio com contagens
`profiles/boards/board_members/board_invites/activity_log = 1/1/1/1/1`
(e `auth.users=1`), e segunda restauração sem autorização de sobrescrita
recusada.
Isso **não** significa que já exista backup real do Supabase, que o workflow
esteja habilitado ou que uma restauração real tenha sido feita. O plano Free
atual do Supabase não oferece backup restaurável contratado/PITR neste
projeto; a rotina abaixo é a compensação gratuita e manual/assistida.

> Um arquivo de backup só vira capacidade de recuperação depois de checksum
> conferido e restauração testada em alvo descartável. Backup nunca testado é
> apenas um arquivo com esperança.

## O que proteger, em duas camadas

### 1. Banco inteiro do FlowBoard — `pg_dump` custom

É a camada operacional para desastre/migração: schemas `public` + `auth`,
incluindo perfis, quadros/documentos, membros, convites (hash de token),
atividades, funções/policies do schema e usuários do Auth acessíveis ao
usuário de conexão. O dump é gerado com `--format=custom --no-owner
--no-privileges`, manifesto JSON e SHA-256.

Limites honestos:

- `--no-owner/--no-privileges` facilita restaurar em projeto descartável, mas
  grants/roles/extensões/configurações do Supabase podem exigir reaplicação e
  conferência manual das migrations/grants antes de voltar ao ar.
- Configurações fora do Postgres — Google OAuth, variáveis do Cloudflare,
  Site URL/redirects, secrets, `pg_cron`, domínio e usuários de teste — não
  estão no dump e precisam ser recriadas/conferidas.
- Restaurar `auth` em outro projeto Supabase pode exigir ajustes de
  compatibilidade/roles; trate o primeiro restore real como exercício
  controlado, não como botão mágico.

### 2. Dados de uma pessoa — exportação JSON do app

No Perfil, a pessoa exporta um JSON dos próprios dados e pode importar depois
como **cópias novas validadas**, sem sobrescrever quadros. É a alternativa
gratuita para recuperar conteúdo de quadros de uma conta, inclusive demo.

Limites: membros, convites, atividades e foco não são recriados na importação;
não restaura login, papéis, histórico completo nem o banco inteiro. Guarde o
JSON como dado pessoal sensível, fora do GitHub.

## Regras que não podem ser quebradas

1. `DATABASE_URL`, `RESTORE_DATABASE_URL` e `BACKUP_PASSPHRASE` somente em
   variável de ambiente local ou secret do GitHub Actions. Nunca em argumento,
   chat, issue, documento, `.env` versionado ou nome de arquivo.
2. Nunca commitar dump, manifesto de backup real, checksum de backup real,
   exportação JSON real ou artifact. `.gitignore` bloqueia `backups/`,
   `*.dump`, `*.dump.enc` e padrões relacionados, mas isso não substitui
   conferir o diff.
3. Backup contém dados pessoais. Prefira criptografado (`.dump.enc`) e
   armazenamento privado fora do GitHub. A passphrase fica em gerenciador de
   senhas/secret separado — nunca junto do arquivo.
4. Restauração deste runbook é somente em **alvo descartável**. Não aponte
   `RESTORE_DATABASE_URL` para produção para “testar rapidinho”.
5. Antes de migration/DDL, mudança de plano/provedor ou exclusão em massa:
   backup manual + exportação JSON da conta dona, quando aplicável.

## Gerar backup local/manual

Pré-requisitos: Node.js 22.12+, `pg_dump`, `pg_restore` e `psql` em versão
igual ou mais nova que a do servidor Postgres/Supabase.

```bash
# Defina no terminal/secret manager, sem colar em documento/chat:
# DATABASE_URL=...              (conexão adequada ao pg_dump)
# BACKUP_PASSPHRASE=...         (forte, 16+ caracteres, guardada fora do backup)

npm run backup:db -- --output-dir=backups --scope=flowboard --label=manual
```

Saída esperada em `backups/`:

```text
flowboard-AAAAMMDDTHHMMSSZ-manual.dump.enc
flowboard-AAAAMMDDTHHMMSSZ-manual.manifest.json
flowboard-AAAAMMDDTHHMMSSZ-manual.dump.enc.sha256
```

Sem `BACKUP_PASSPHRASE`, o script gera `.dump` em claro e avisa. Use isso só
em máquina/armazenamento já criptografado e mova o arquivo imediatamente.

O script:

- lê a URL só do ambiente e passa host/usuário/senha ao `pg_dump` por
  variáveis `PG*`, não por argv;
- conta tabelas FlowBoard antes do dump para o manifesto (contagem
  pré-backup; escritas durante o dump podem causar diferença legítima);
- valida o dump com `pg_restore --list`;
- criptografa com AES-256-GCM + scrypt quando há passphrase e remove o claro;
- grava manifesto sem host/usuário/senha e checksum SHA-256;
- usa permissões restritas quando o sistema operacional permite e não
  sobrescreve arquivo existente.

Escopo completo do banco acessível, somente quando houver motivo e permissão:

```bash
npm run backup:db -- --output-dir=backups --scope=full --label=manual-full
```

## Verificar sem restaurar

```bash
# Para .dump.enc, BACKUP_PASSPHRASE precisa estar no ambiente.
npm run restore:db -- \
  --backup=backups/flowboard-AAAAMMDDTHHMMSSZ-manual.dump.enc \
  --verify-only=sim
```

Isso confere manifesto, tamanho, SHA-256, descriptografia e
`pg_restore --list`, sem conectar nem alterar banco algum.

## Restaurar em alvo descartável

1. Crie um Postgres/Supabase descartável vazio, separado da produção.
2. Confirme visualmente projeto/host/banco do alvo. Se tiver dúvida, pare.
3. Defina somente no ambiente:

   ```bash
   # RESTORE_DATABASE_URL=...       (alvo descartável, nunca produção)
   # BACKUP_PASSPHRASE=...          (se o arquivo for .dump.enc)
   # FLOWBOARD_RESTORE_TARGET=disposable
   ```

4. Execute com confirmação explícita:

   ```bash
   npm run restore:db -- \
     --backup=backups/flowboard-AAAAMMDDTHHMMSSZ-manual.dump.enc \
     --confirm=RESTAURAR-EM-ALVO-DESCARTAVEL
   ```

O script recusa sem confirmação, sem `FLOWBOARD_RESTORE_TARGET=disposable`,
com checksum divergente ou se tabelas FlowBoard do alvo já tiverem linhas.
Sobrescrever alvo descartável não vazio exige ainda
`--allow-overwrite-disposable=sim`, depois de conferir o destino.

Depois do restore, registre sem dados pessoais: data, arquivo/manifesto,
checksum conferido, contagens antes/depois, duração, erros e validações.
Valide pelo menos: tabelas/contagens, policies/RLS e grants, funções/RPCs,
login de teste, leitura de quadro, convite/atividade e `pg_cron` se aplicável.
Só então considere aquele backup restaurável.

## GitHub Actions opcional

Workflow local preparado: `.github/workflows/backup.yml`.

- Manual: `workflow_dispatch`.
- Agendado: diário às 07:17 UTC (04:17 America/Sao_Paulo), **somente** se a
  variável de repositório `FLOWBOARD_BACKUP_ENABLED=true` for definida.
- Secrets obrigatórios: `FLOWBOARD_DATABASE_URL` e
  `FLOWBOARD_BACKUP_PASSPHRASE`. Sem passphrase forte, o workflow falha em vez
  de gerar dump em claro.
- Artifact: apenas `.dump.enc`, manifesto e checksum, retenção de **7 dias**.
- Permissão do workflow: `contents: read`; environment `production-backup`
  pode receber proteção/revisores no GitHub.

Alerta importante: o repositório do FlowBoard é público. Não trate artifact de
Actions como cofre privado. Mesmo criptografado, ele contém dados pessoais e
deve ser baixado para armazenamento privado, com passphrase separada. Se esse
risco não for aceitável, não habilite o agendamento: rode backup local/manual
ou use armazenamento privado externo gratuito controlado pelo responsável.

Também é preciso confirmar, antes de habilitar, que a string de conexão
escolhida funciona com `pg_dump` a partir do runner e que a versão do cliente
PostgreSQL é compatível com o servidor. Falha de workflow precisa ser vista e
tratada; agendamento silenciosamente quebrado não é backup.

## Frequência, retenção e cópias propostas

Enquanto o projeto estiver em testes controlados e gratuito:

| Rotina | Frequência proposta | Retenção proposta |
| --- | --- | --- |
| Backup criptografado do banco | Diário, se habilitado; manual antes de DDL/migração | 7 diários no artifact/armazenamento privado |
| Cópia semanal fora do GitHub | Semanal, baixada para armazenamento privado | 4 semanas |
| Cópia mensal fora do GitHub | Mensal, após restore testado | Até 3 meses, salvo obrigação/incidente |
| Exportação JSON da conta dona | Antes de DDL/mudança relevante e mensal | Conforme necessidade da conta; apagar cópias antigas |
| Teste de restauração descartável | Mensal e após mudança de schema/rotina | Guardar só registro agregado, sem dados pessoais |

Backups também são tratamento de dados pessoais: apagar cópias vencidas,
limitar acesso, não manter “para sempre” e considerar pedidos de exclusão e
incidentes ao decidir retenção excepcional. O prazo máximo proposto acima é
operacional, não parecer jurídico.

## RPO/RTO honestos

- **RPO (perda máxima esperada):** até 24 horas se o backup diário estiver
  habilitado e o último tiver sucesso; maior se estiver desligado, falhar ou
  depender de rotina manual. Não há PITR nem recuperação de alterações entre
  backups.
- **RTO (tempo para voltar):** sem garantia. Depende de criar/configurar alvo,
  recuperar secrets/passphrase, restaurar, reaplicar grants/configurações,
  validar RLS/login e trocar variáveis. Planeje horas de trabalho manual em
  incidente, não minutos, até um exercício real medir o processo.
- Exportação JSON pode recuperar conteúdo de quadros de uma conta mais rápido,
  mas como cópias e sem colaboração/histórico completos.

## Checklist de aceite da rotina

- [ ] Secrets criados fora do repositório e passphrase guardada separadamente.
- [ ] Primeiro backup real gerado sem dump no Git.
- [ ] Checksum/manifesto verificados.
- [ ] Restore em alvo descartável concluído com contagens registradas.
- [ ] Login/RLS/RPCs validados no alvo restaurado.
- [ ] Cópia fora do GitHub e retenção/expiração conferidas.
- [ ] Falha de workflow tem responsável por perceber e corrigir.
- [ ] Souza aceitou RPO/RTO e riscos do artifact antes de abrir ao público.

Até esses itens serem cumpridos, a documentação deve continuar dizendo:
**rotina preparada/testada sinteticamente; backup real e restore real ainda
não comprovados**.
