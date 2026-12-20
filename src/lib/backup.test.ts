import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
// @ts-expect-error Scripts operacionais são JavaScript ESM sem tipos.
import * as backup from '../../scripts/backup-lib.mjs';

const readProject = (relative: string) =>
  readFile(new URL(`../../${relative}`, import.meta.url), 'utf8');

test('DATABASE_URL vira ambiente PG* sem senha em argumentos/manifesto', () => {
  const parsed = backup.parseDatabaseUrl(
    ['postgresql://usuario:', 'senha%20forte', '@db.exemplo.test:6543/postgres?sslmode=require'].join(''),
  );
  assert.equal(parsed.env.PGHOST, 'db.exemplo.test');
  assert.equal(parsed.env.PGPORT, '6543');
  assert.equal(parsed.env.PGDATABASE, 'postgres');
  assert.equal(parsed.env.PGUSER, 'usuario');
  assert.equal(parsed.env.PGPASSWORD, 'senha forte');
  assert.equal(parsed.env.PGSSLMODE, 'require');
  assert.equal(parsed.target.host, 'db.exemplo.test');
  assert.doesNotMatch(JSON.stringify(parsed.target), /senha/);
  assert.throws(
    () => backup.parseArgs(['--output-dir=' + ['postgresql://u:', 'p', '@host/db'].join('')], new Set(['output-dir'])),
    /só pode vir de variável de ambiente/,
  );
});

test('criptografia do backup faz roundtrip e rejeita passphrase errada', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'flowboard-backup-test-'));
  try {
    const plain = path.join(dir, 'fixture.dump');
    const encrypted = path.join(dir, 'fixture.dump.enc');
    const restored = path.join(dir, 'restored.dump');
    await writeFile(plain, 'fixture sintética sem dados reais');
    await backup.encryptFile(plain, encrypted, 'passphrase-de-teste-forte');
    assert.doesNotMatch(await readFile(encrypted, 'utf8'), /fixture sintética/);
    await backup.decryptFile(encrypted, restored, 'passphrase-de-teste-forte');
    assert.equal(await readFile(restored, 'utf8'), 'fixture sintética sem dados reais');
    await assert.rejects(
      backup.decryptFile(encrypted, path.join(dir, 'wrong.dump'), 'passphrase-errada-forte'),
      /passphrase incorreta ou arquivo alterado/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manifesto/checksum bloqueiam backup alterado', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'flowboard-backup-test-'));
  try {
    const file = path.join(dir, 'flowboard-fixture.dump');
    const manifestFile = path.join(dir, 'flowboard-fixture.manifest.json');
    await writeFile(file, 'conteúdo sintético');
    const digest = await backup.sha256File(file);
    await writeFile(manifestFile, JSON.stringify({
      app: 'FlowBoard',
      kind: 'database-backup',
      version: 1,
      file: path.basename(file),
      bytes: Buffer.byteLength('conteúdo sintético'),
      sha256: digest,
    }));
    assert.equal((await backup.verifyBackupFile(file, manifestFile)).sha256, digest);
    await writeFile(file, 'conteúdo alterado!');
    await assert.rejects(backup.verifyBackupFile(file, manifestFile), /Tamanho diverge|Checksum/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('restore exige confirmação, alvo descartável e não sobrescreve por padrão', () => {
  assert.throws(
    () => backup.assertRestoreSafety({ args: {}, env: {} }),
    /Restauração bloqueada/,
  );
  assert.throws(
    () => backup.assertRestoreSafety({
      args: { confirm: backup.RESTORE_CONFIRMATION },
      env: {},
    }),
    /FLOWBOARD_RESTORE_TARGET=disposable/,
  );
  assert.doesNotThrow(() => backup.assertRestoreSafety({
    args: { confirm: backup.RESTORE_CONFIRMATION },
    env: { FLOWBOARD_RESTORE_TARGET: 'disposable' },
  }));
  assert.throws(
    () => backup.assertTargetCanBeOverwritten({ boards: 1 }, {}),
    /não está vazio/,
  );
  assert.doesNotThrow(() => backup.assertTargetCanBeOverwritten({ boards: 0, profiles: null }, {}));
});

test('gitignore, workflow e runbook mantêm backup fora do Git e sem promessa real', async () => {
  const [gitignore, workflow, runbook, backupScript, restoreScript] = await Promise.all([
    readProject('.gitignore'),
    readProject('.github/workflows/backup.yml'),
    readProject('docs/BACKUP-E-RESTAURACAO.md'),
    readProject('scripts/backup-database.mjs'),
    readProject('scripts/restore-database.mjs'),
  ]);
  assert.match(gitignore, /^backups\/$/m);
  assert.match(gitignore, /^\*\.dump$/m);
  assert.match(gitignore, /^\*\.dump\.enc$/m);
  assert.match(workflow, /FLOWBOARD_BACKUP_ENABLED/);
  assert.match(workflow, /retention-days: 7/);
  assert.match(workflow, /DADOS PESSOAIS/);
  assert.match(workflow, /secrets\.FLOWBOARD_DATABASE_URL/);
  assert.match(workflow, /secrets\.FLOWBOARD_BACKUP_PASSPHRASE/);
  assert.doesNotMatch(workflow, /path:\s*\n\s+backups\/\*\.dump\s*$/m);
  assert.match(runbook, /não.*backup real|backup real.*ainda\s+não comprovados/i);
  assert.match(runbook, /RPO/);
  assert.match(runbook, /RTO/);
  assert.match(backupScript, /--format=custom/);
  assert.match(backupScript, /pg_restore.*--list|pgRestoreBin.*--list/s);
  assert.match(restoreScript, /RESTORE_DATABASE_URL/);
  assert.match(restoreScript, /verifyBackupFile/);
  assert.match(restoreScript, /--dbname=\$\{connection\.target\.database\}/);
});
