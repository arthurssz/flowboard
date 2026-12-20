import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Verificação offline de links internos/documentação.
 * Não busca URLs externas (isso tornaria o lint dependente de rede); valida
 * sintaxe das externas e existência/âncoras das internas.
 */

const root = fileURLToPath(new URL('..', import.meta.url));
const ignoredDirs = new Set(['.git', 'dist', 'node_modules']);
const files = [];

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (ignoredDirs.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (['.md', '.html'].includes(extname(entry.name))) files.push(path);
  }
}

walk(root);

function slugify(text) {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function anchorsFor(file) {
  const text = readFileSync(file, 'utf8');
  const anchors = new Set();
  for (const match of text.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    anchors.add(slugify(match[1].replace(/[`*_]/g, '')));
  }
  for (const match of text.matchAll(/\bid=["']([^"']+)["']/g)) anchors.add(match[1]);
  return anchors;
}

function linksIn(file, text) {
  const links = [];
  if (file.endsWith('.md')) {
    for (const match of text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g)) {
      links.push(match[1]);
    }
  }
  for (const match of text.matchAll(/\b(?:href|src)=["']([^"']+)["']/g)) {
    links.push(match[1]);
  }
  return links;
}

function publicRouteExists(pathname) {
  if (pathname === '/') return existsSync(join(root, 'index.html'));
  const clean = pathname.replace(/^\//, '');
  const candidates = [
    join(root, 'public', clean),
    join(root, 'public', `${clean}.html`),
    join(root, clean),
  ];
  // Ícones PNG são gerados no build e não versionados.
  if (/^icons\/icon(?:-maskable)?-\d+\.png$/.test(clean)) return true;
  if (clean === 'icons/apple-touch-icon.png') return true;
  if (clean === 'src/main.tsx') return true;
  return candidates.some((candidate) => existsSync(candidate) && statSync(candidate).isFile());
}

const errors = [];
let checked = 0;

for (const file of files.sort()) {
  const text = readFileSync(file, 'utf8');
  for (const rawLink of linksIn(file, text)) {
    const link = rawLink.trim().replace(/^<|>$/g, '');
    if (!link || link.startsWith('mailto:') || link.startsWith('tel:') || link.startsWith('data:')) {
      continue;
    }
    checked += 1;

    if (/^https?:\/\//i.test(link)) {
      try {
        new URL(link);
      } catch {
        errors.push(`${relative(root, file)}: URL externa inválida: ${link}`);
      }
      continue;
    }

    const [pathPart, anchor] = link.split('#', 2);
    let target = file;
    if (pathPart.startsWith('/')) {
      if (!publicRouteExists(decodeURIComponent(pathPart))) {
        errors.push(`${relative(root, file)}: rota/arquivo público inexistente: ${link}`);
        continue;
      }
      if (pathPart === '/') target = join(root, 'index.html');
      else {
        const clean = pathPart.replace(/^\//, '');
        target = [join(root, 'public', clean), join(root, 'public', `${clean}.html`), join(root, clean)]
          .find((candidate) => existsSync(candidate)) ?? file;
      }
    } else if (pathPart) {
      target = resolve(dirname(file), decodeURIComponent(pathPart));
      if (!existsSync(target)) {
        errors.push(`${relative(root, file)}: link interno inexistente: ${link}`);
        continue;
      }
      if (statSync(target).isDirectory()) target = join(target, 'README.md');
    }

    if (anchor && existsSync(target) && ['.md', '.html'].includes(extname(target))) {
      if (!anchorsFor(target).has(decodeURIComponent(anchor).toLowerCase())) {
        errors.push(`${relative(root, file)}: âncora inexistente: ${link}`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`Links internos: ${errors.length} problema(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Links internos/docs: ${checked} links verificados, nenhum quebrado.`);
