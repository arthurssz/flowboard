import { spawn } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const FLOWBOARD_TABLES = [
  'profiles',
  'boards',
  'board_members',
  'board_invites',
  'activity_log',
];

export const RESTORE_CONFIRMATION = 'RESTAURAR-EM-ALVO-DESCARTAVEL';

const ENCRYPTED_MAGIC = 'FLOWBOARD-BACKUP-ENC-v1\n';

export function parseArgs(argv, allowed) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) {
      throw new Error(`Argumento inesperado: ${token}. Segredos nunca devem ir na linha de comando.`);
    }
    const [rawName, inlineValue] = token.slice(2).split('=', 2);
    const name = rawName.trim();
    if (!allowed.has(name)) throw new Error(`Opção desconhecida: --${name}`);
    if (name === 'help') {
      args.help = true;
      continue;
    }
    const value = inlineValue ?? argv[index + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`Opção --${name} exige um valor.`);
    }
    if (/postgres(?:ql)?:\/\//i.test(value)) {
      throw new Error('DATABASE_URL/RESTORE_DATABASE_URL só pode vir de variável de ambiente/secret, nunca de argumento.');
    }
    args[name] = value;
    if (inlineValue === undefined) index += 1;
  }
  return args;
}

/**
 * Converte a URL em variáveis PG* para o processo filho. Assim a senha não
 * aparece em argv (visível em `ps`), logs ou manifesto.
 */
export function parseDatabaseUrl(rawUrl, envName = 'DATABASE_URL') {
  if (!rawUrl) {
    throw new Error(`${envName} não definida. Defina somente no ambiente ou em secret; nunca no repositório/chat.`);
  }
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`${envName} inválida.`);
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error(`${envName} deve usar postgres:// ou postgresql://.`);
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!url.hostname || !database || !url.username) {
    throw new Error(`${envName} precisa conter host, usuário e banco.`);
  }

  const env = {
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGDATABASE: database,
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGAPPNAME: 'flowboard-backup',
    PGCONNECT_TIMEOUT: '15',
  };

  const sslmode = url.searchParams.get('sslmode');
  if (sslmode) env.PGSSLMODE = sslmode;
  else if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname)) env.PGSSLMODE = 'require';

  const sslrootcert = url.searchParams.get('sslrootcert');
  if (sslrootcert) env.PGSSLROOTCERT = sslrootcert;

  return {
    env,
    // Somente metadados não secretos úteis para conferência humana.
    target: {
      host: url.hostname,
      port: env.PGPORT,
      database,
      user: env.PGUSER,
      sslmode: env.PGSSLMODE ?? 'prefer',
    },
    secrets: [rawUrl, env.PGPASSWORD].filter(Boolean),
  };
}

export function sanitize(text, secrets = []) {
  let output = String(text ?? '');
  for (const secret of secrets) {
    if (secret) output = output.split(secret).join('[segredo omitido]');
  }
  return output.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[DATABASE_URL omitida]');
}

export function runCommand(command, args, { env = {}, secrets = [], capture = true } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: { ...process.env, ...env },
      stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
      shell: false,
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk) => { stdout += chunk; });
    child.stderr?.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => {
      reject(new Error(`Não foi possível executar ${command}: ${sanitize(error.message, secrets)}`));
    });
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else {
        reject(new Error(
          `${command} falhou (código ${code}). ${sanitize(stderr || stdout, secrets).trim()}`,
        ));
      }
    });
  });
}

export async function sha256File(file) {
  const hash = createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', resolve);
  });
  return hash.digest('hex');
}

export function backupBaseName(date = new Date()) {
  const stamp = date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  return `flowboard-${stamp}`;
}

export async function writePrivateFile(file, content) {
  await writeFile(file, content, { mode: 0o600 });
  await chmod(file, 0o600).catch(() => undefined);
}

export async function encryptFile(input, output, passphrase) {
  if (!passphrase || passphrase.length < 16) {
    throw new Error('BACKUP_PASSPHRASE deve ter pelo menos 16 caracteres quando a criptografia é usada.');
  }
  const plaintext = await readFile(input);
  const salt = randomBytes(16);
  const nonce = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const header = {
    version: 1,
    kdf: 'scrypt',
    kdfParams: { N: 32768, r: 8, p: 1, keyLength: 32 },
    cipher: 'aes-256-gcm',
    salt: salt.toString('base64'),
    nonce: nonce.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  };
  const payload = Buffer.concat([
    Buffer.from(ENCRYPTED_MAGIC, 'utf8'),
    Buffer.from(`${JSON.stringify(header)}\n`, 'utf8'),
    ciphertext,
  ]);
  await writePrivateFile(output, payload);
}

export async function decryptFile(input, output, passphrase) {
  if (!passphrase) {
    throw new Error('Backup criptografado: defina BACKUP_PASSPHRASE somente no ambiente/secret.');
  }
  const payload = await readFile(input);
  const magic = Buffer.from(ENCRYPTED_MAGIC, 'utf8');
  if (!payload.subarray(0, magic.length).equals(magic)) {
    throw new Error('Arquivo não é um backup criptografado FlowBoard v1.');
  }
  const headerEnd = payload.indexOf(0x0a, magic.length);
  if (headerEnd < 0) throw new Error('Cabeçalho do backup criptografado inválido.');
  const header = JSON.parse(payload.subarray(magic.length, headerEnd).toString('utf8'));
  if (header.version !== 1 || header.kdf !== 'scrypt' || header.cipher !== 'aes-256-gcm') {
    throw new Error('Formato de criptografia do backup não suportado.');
  }
  const salt = Buffer.from(header.salt, 'base64');
  const nonce = Buffer.from(header.nonce, 'base64');
  const tag = Buffer.from(header.tag, 'base64');
  const params = header.kdfParams ?? {};
  const key = scryptSync(passphrase, salt, params.keyLength ?? 32, {
    N: params.N ?? 32768,
    r: params.r ?? 8,
    p: params.p ?? 1,
    maxmem: 64 * 1024 * 1024,
  });
  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAuthTag(tag);
  try {
    const plaintext = Buffer.concat([
      decipher.update(payload.subarray(headerEnd + 1)),
      decipher.final(),
    ]);
    await writePrivateFile(output, plaintext);
  } catch {
    throw new Error('Falha ao descriptografar backup: passphrase incorreta ou arquivo alterado.');
  }
}

export function isEncryptedBackup(file) {
  return file.endsWith('.dump.enc');
}

export async function readManifest(manifestFile) {
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
  if (manifest.app !== 'FlowBoard' || manifest.kind !== 'database-backup' || manifest.version !== 1) {
    throw new Error('Manifesto de backup inválido ou de outro aplicativo.');
  }
  if (!manifest.file || !/^[a-f0-9]{64}$/.test(manifest.sha256 ?? '')) {
    throw new Error('Manifesto sem arquivo/checksum SHA-256 válido.');
  }
  return manifest;
}

export async function verifyBackupFile(backupFile, manifestFile) {
  const manifest = await readManifest(manifestFile);
  if (path.basename(backupFile) !== manifest.file) {
    throw new Error(`Arquivo diverge do manifesto: esperado ${manifest.file}.`);
  }
  const info = await stat(backupFile);
  if (manifest.bytes !== info.size) {
    throw new Error(`Tamanho diverge do manifesto: esperado ${manifest.bytes}, encontrado ${info.size}.`);
  }
  const digest = await sha256File(backupFile);
  if (digest !== manifest.sha256) {
    throw new Error('Checksum SHA-256 diverge: backup alterado/corrompido; restauração bloqueada.');
  }
  return manifest;
}

export async function queryFlowBoardCounts(connection, psqlBin = process.env.PSQL_BIN || 'psql') {
  const values = FLOWBOARD_TABLES.map((table) => `('${table}')`).join(',');
  const sql = `
    select wanted.table_name,
           case when to_regclass('public.' || wanted.table_name) is null then null
                else (xpath('/row/count/text()',
                      query_to_xml(format('select count(*) as count from public.%I', wanted.table_name),
                                   false, true, '')))[1]::text::bigint
           end
      from (values ${values}) as wanted(table_name)
     order by wanted.table_name;`;
  const { stdout } = await runCommand(psqlBin, [
    '--no-psqlrc', '--tuples-only', '--no-align', '--field-separator=\t',
    '--set=ON_ERROR_STOP=1', '--command', sql,
  ], { env: connection.env, secrets: connection.secrets });
  const counts = {};
  for (const line of stdout.trim().split('\n').filter(Boolean)) {
    const [table, rawCount] = line.split('\t');
    counts[table] = rawCount === '' || rawCount === undefined ? null : Number(rawCount);
  }
  return counts;
}

export function assertRestoreSafety({ args, env = process.env }) {
  if (args.confirm !== RESTORE_CONFIRMATION) {
    throw new Error(
      `Restauração bloqueada: use --confirm=${RESTORE_CONFIRMATION} somente em alvo descartável.`,
    );
  }
  if (env.FLOWBOARD_RESTORE_TARGET !== 'disposable') {
    throw new Error(
      'Restauração bloqueada: defina FLOWBOARD_RESTORE_TARGET=disposable somente para o banco descartável de teste/recuperação.',
    );
  }
}

export function assertTargetCanBeOverwritten(counts, args) {
  const nonEmpty = Object.entries(counts).filter(([, count]) => Number(count) > 0);
  if (nonEmpty.length > 0 && args['allow-overwrite-disposable'] !== 'sim') {
    const summary = nonEmpty.map(([table, count]) => `${table}=${count}`).join(', ');
    throw new Error(
      `Alvo descartável não está vazio (${summary}). Pare e confira o destino; ` +
      'para sobrescrever conscientemente use --allow-overwrite-disposable=sim.',
    );
  }
}
