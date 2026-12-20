#!/usr/bin/env node
import { chmod, mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  backupBaseName,
  encryptFile,
  parseArgs,
  parseDatabaseUrl,
  queryFlowBoardCounts,
  runCommand,
  sha256File,
  writePrivateFile,
} from './backup-lib.mjs';

const HELP = `Backup lógico do FlowBoard (pg_dump em formato custom)

Uso:
  DATABASE_URL='...' npm run backup:db -- [--output-dir=backups] [--scope=flowboard|full]

Segurança:
  - DATABASE_URL e BACKUP_PASSPHRASE só por ambiente/secret, nunca por argumento.
  - Sem BACKUP_PASSPHRASE gera .dump; com ela gera .dump.enc (AES-256-GCM/scrypt)
    e remove o dump em claro.
  - Gera manifesto JSON e .sha256 ao lado do backup.
  - backups/, *.dump e *.dump.enc são ignorados pelo Git; nunca commite dump.

Escopos:
  - flowboard (padrão): schemas public + auth, sem owner/privilégios.
  - full: banco inteiro acessível ao usuário, sem owner/privilégios.
`;

async function main() {
  const args = parseArgs(process.argv.slice(2), new Set(['help', 'output-dir', 'scope', 'label']));
  if (args.help) {
    console.log(HELP);
    return;
  }

  const scope = args.scope ?? 'flowboard';
  if (!['flowboard', 'full'].includes(scope)) {
    throw new Error('--scope deve ser flowboard ou full.');
  }
  const label = (args.label ?? 'manual').replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 40) || 'manual';
  const connection = parseDatabaseUrl(process.env.DATABASE_URL, 'DATABASE_URL');
  const outputDir = path.resolve(args['output-dir'] ?? 'backups');
  await mkdir(outputDir, { recursive: true, mode: 0o700 });
  await chmod(outputDir, 0o700).catch(() => undefined);

  const base = `${backupBaseName()}-${label}`;
  const plainFile = path.join(outputDir, `${base}.dump`);
  const tempFile = path.join(outputDir, `.${base}.dump.tmp`);
  const encrypted = Boolean(process.env.BACKUP_PASSPHRASE);
  const finalFile = encrypted ? `${plainFile}.enc` : plainFile;
  const manifestFile = path.join(outputDir, `${base}.manifest.json`);
  const checksumFile = `${finalFile}.sha256`;

  for (const file of [plainFile, finalFile, manifestFile, checksumFile]) {
    try {
      await stat(file);
      throw new Error(`Arquivo já existe e não será sobrescrito: ${file}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  const pgDumpBin = process.env.PG_DUMP_BIN || 'pg_dump';
  const pgRestoreBin = process.env.PG_RESTORE_BIN || 'pg_restore';
  const version = await runCommand(pgDumpBin, ['--version'], { secrets: connection.secrets })
    .then(({ stdout }) => stdout.trim())
    .catch(() => 'pg_dump (versão não identificada)');

  let preBackupCounts = null;
  let countsWarning = null;
  try {
    preBackupCounts = await queryFlowBoardCounts(connection);
  } catch (error) {
    countsWarning = `Contagens pré-backup indisponíveis: ${error.message}`;
  }

  const dumpArgs = [
    '--format=custom',
    '--compress=9',
    '--no-owner',
    '--no-privileges',
    '--file', tempFile,
  ];
  if (scope === 'flowboard') dumpArgs.push('--schema=public', '--schema=auth');

  try {
    await runCommand(pgDumpBin, dumpArgs, {
      env: connection.env,
      secrets: connection.secrets,
    });
    await chmod(tempFile, 0o600).catch(() => undefined);

    // Um dump que o pg_restore não consegue listar não é backup utilizável.
    await runCommand(pgRestoreBin, ['--list', tempFile], { secrets: connection.secrets });

    if (encrypted) {
      await encryptFile(tempFile, finalFile, process.env.BACKUP_PASSPHRASE);
      await rm(tempFile, { force: true });
    } else {
      await rename(tempFile, finalFile);
    }
    await chmod(finalFile, 0o600).catch(() => undefined);

    const info = await stat(finalFile);
    const digest = await sha256File(finalFile);
    const manifest = {
      app: 'FlowBoard',
      kind: 'database-backup',
      version: 1,
      createdAt: new Date().toISOString(),
      file: path.basename(finalFile),
      format: 'pg_dump-custom',
      scope,
      schemas: scope === 'flowboard' ? ['public', 'auth'] : ['*'],
      encrypted,
      encryption: encrypted
        ? { cipher: 'aes-256-gcm', kdf: 'scrypt', passphraseEnv: 'BACKUP_PASSPHRASE' }
        : null,
      bytes: info.size,
      sha256: digest,
      pgDumpVersion: version,
      source: {
        // Host/usuário/senha ficam fora do manifesto de propósito.
        database: connection.target.database,
        sslmode: connection.target.sslmode,
      },
      preBackupCounts,
      countsWarning,
      warnings: [
        'Contém dados pessoais e conteúdo dos quadros; trate como arquivo sensível.',
        'Nunca commitar, anexar em issue pública ou enviar por canal inseguro.',
        'Backup só é considerado restaurável depois de teste em alvo descartável.',
      ],
    };
    await writePrivateFile(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
    await writePrivateFile(checksumFile, `${digest}  ${path.basename(finalFile)}\n`);

    console.log(`Backup criado: ${finalFile}`);
    console.log(`Manifesto: ${manifestFile}`);
    console.log(`SHA-256: ${digest}`);
    console.log(encrypted
      ? 'Criptografia: AES-256-GCM com BACKUP_PASSPHRASE (guarde a passphrase fora do backup).'
      : 'ATENÇÃO: dump sem criptografia; mova para armazenamento privado/criptografado.');
    if (countsWarning) console.warn(countsWarning);
  } catch (error) {
    await rm(tempFile, { force: true }).catch(() => undefined);
    throw error;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`Erro: ${error.message}`);
    process.exit(1);
  });
}
