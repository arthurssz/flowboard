#!/usr/bin/env node
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RESTORE_CONFIRMATION,
  assertRestoreSafety,
  assertTargetCanBeOverwritten,
  decryptFile,
  isEncryptedBackup,
  parseArgs,
  parseDatabaseUrl,
  queryFlowBoardCounts,
  runCommand,
  verifyBackupFile,
} from './backup-lib.mjs';

const HELP = `Restauração do FlowBoard somente em alvo descartável

Verificar sem restaurar:
  npm run restore:db -- --backup=backups/flowboard-....dump[.enc] --verify-only=sim

Restaurar em banco descartável:
  FLOWBOARD_RESTORE_TARGET=disposable \
  RESTORE_DATABASE_URL='...' \
  BACKUP_PASSPHRASE='...' \
  npm run restore:db -- \
    --backup=backups/flowboard-....dump.enc \
    --confirm=${RESTORE_CONFIRMATION}

Segurança:
  - RESTORE_DATABASE_URL/BACKUP_PASSPHRASE só por ambiente/secret.
  - Manifesto e SHA-256 são obrigatórios e conferidos antes de conectar.
  - Alvo com tabelas FlowBoard não vazias é recusado, salvo
    --allow-overwrite-disposable=sim após conferir o destino.
  - Nunca aponte RESTORE_DATABASE_URL para produção neste roteiro.
`;

function defaultManifestFor(backupFile) {
  return backupFile.replace(/\.dump(?:\.enc)?$/, '.manifest.json');
}

async function main() {
  const args = parseArgs(process.argv.slice(2), new Set([
    'help',
    'backup',
    'manifest',
    'confirm',
    'verify-only',
    'allow-overwrite-disposable',
  ]));
  if (args.help) {
    console.log(HELP);
    return;
  }
  if (!args.backup) throw new Error('Informe --backup=caminho/do/arquivo.dump[.enc].');

  const backupFile = path.resolve(args.backup);
  const manifestFile = path.resolve(args.manifest ?? defaultManifestFor(backupFile));
  const manifest = await verifyBackupFile(backupFile, manifestFile);
  console.log(`Checksum OK: ${manifest.sha256}`);
  console.log(`Backup: ${manifest.createdAt}, escopo ${manifest.scope}, criptografado=${manifest.encrypted}`);

  const pgRestoreBin = process.env.PG_RESTORE_BIN || 'pg_restore';
  let tempDir = null;
  let plainFile = backupFile;
  try {
    if (isEncryptedBackup(backupFile) || manifest.encrypted) {
      tempDir = await mkdtemp(path.join(os.tmpdir(), 'flowboard-restore-'));
      await chmod(tempDir, 0o700).catch(() => undefined);
      plainFile = path.join(tempDir, 'backup.dump');
      await decryptFile(backupFile, plainFile, process.env.BACKUP_PASSPHRASE);
    }

    await runCommand(pgRestoreBin, ['--list', plainFile]);
    console.log('pg_restore --list OK: dump legível.');

    if (args['verify-only'] === 'sim') {
      console.log('Verificação concluída; nenhum banco foi alterado.');
      return;
    }

    assertRestoreSafety({ args });
    const connection = parseDatabaseUrl(
      process.env.RESTORE_DATABASE_URL,
      'RESTORE_DATABASE_URL',
    );
    console.log(
      `Alvo descartável declarado: host=${connection.target.host} ` +
      `banco=${connection.target.database} usuário=${connection.target.user}`,
    );

    const beforeCounts = await queryFlowBoardCounts(connection);
    console.log(`Contagens antes: ${JSON.stringify(beforeCounts)}`);
    assertTargetCanBeOverwritten(beforeCounts, args);

    await runCommand(pgRestoreBin, [
      '--clean',
      '--if-exists',
      '--no-owner',
      '--no-privileges',
      '--single-transaction',
      '--exit-on-error',
      // pg_restore exige -d; o nome do banco não é segredo e host/usuário/senha
      // continuam somente nas variáveis PG* do ambiente filho.
      `--dbname=${connection.target.database}`,
      plainFile,
    ], { env: connection.env, secrets: connection.secrets });

    const afterCounts = await queryFlowBoardCounts(connection);
    console.log(`Contagens depois: ${JSON.stringify(afterCounts)}`);
    if (manifest.preBackupCounts) {
      const differences = Object.entries(manifest.preBackupCounts)
        .filter(([table, count]) => count !== null && afterCounts[table] !== count)
        .map(([table, count]) => `${table}: manifesto=${count}, restaurado=${afterCounts[table]}`);
      if (differences.length > 0) {
        console.warn(
          'ATENÇÃO: contagens diferem das pré-backup (escritas durante o dump também causam isso): ' +
          differences.join('; '),
        );
      } else {
        console.log('Contagens conferem com o manifesto pré-backup.');
      }
    }
    console.log('Restauração em alvo descartável concluída. Valide login/RLS/app antes de qualquer uso real.');
  } finally {
    if (tempDir) await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`Erro: ${error.message}`);
    process.exit(1);
  });
}
