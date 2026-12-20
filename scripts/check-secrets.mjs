import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const ignoredDirs = new Set(['.git', 'node_modules', 'dist', 'coverage', 'backups']);
const ignoredFiles = new Set(['package-lock.json']);
const patterns = [
  ['private key', /-----BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----/],
  ['GitHub token', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/],
  ['GitHub fine-grained token', /\bgithub_pat_[A-Za-z0-9_]{20,}\b/],
  ['OpenAI-style key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['JWT', /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\b/],
  ['Postgres URL with password', /postgres(?:ql)?:\/\/[^:\s/'"]+:[^@\s/'"]+@/i],
  [
    'assigned database URL',
    /\b(?:DATABASE_URL|RESTORE_DATABASE_URL|FLOWBOARD_DATABASE_URL)\s*[:=]\s*['"][^'"]{12,}['"]/i,
  ],
  [
    'assigned secret',
    /\b(?:SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE_KEY|CLIENT_SECRET|API_SECRET|PRIVATE_KEY)\s*[:=]\s*['"][^'"]{12,}['"]/i,
  ],
];

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!ignoredDirs.has(entry.name)) files.push(...(await walk(path.join(dir, entry.name))));
    } else if (entry.isFile() && !ignoredFiles.has(entry.name)) {
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

const findings = [];
for (const file of await walk(root)) {
  const info = await stat(file);
  if (info.size > 2_000_000) continue;
  const content = await readFile(file, 'utf8').catch(() => '');
  if (!content || content.includes('\0')) continue;
  for (const [label, pattern] of patterns) {
    if (pattern.test(content)) {
      findings.push(`${path.relative(root, file)}: ${label}`);
    }
  }
}

if (findings.length) {
  console.error('Possíveis segredos encontrados:');
  findings.forEach((finding) => console.error(`- ${finding}`));
  process.exit(1);
}
console.log('Varredura de segredos: nenhum padrão conhecido encontrado.');
