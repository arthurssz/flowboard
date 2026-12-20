import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

import { boardFromTemplate, demoBoards, TEMPLATES } from '../src/data/templates.ts';
import { buildDataExport } from '../src/lib/dataExport.ts';
import { parseFlowBoardImport } from '../src/lib/dataImport.ts';
import { validateBoards } from '../src/lib/documentValidation.ts';
import {
  addCardOp,
  addListOp,
  captureDeletedCard,
  captureDeletedList,
  canRestoreDeleted,
  deleteCardOp,
  deleteListOp,
  moveCardOp,
  restoreDeletedOp,
} from '../src/store/boardOps.ts';

/**
 * E2E leve do demo, sem Playwright/navegador:
 * 1. sobe o build estático em um servidor local efêmero;
 * 2. busca shell, manifest, service worker e páginas públicas por HTTP;
 * 3. exercita a mesma lógica integrada usada pelo demo (seed, persistência
 *    serializada, criar/mover/desfazer e exportar/importar).
 *
 * Ele não substitui teste em navegador/aparelho real: toque, drag visual,
 * instalação PWA e TalkBack continuam exigindo regressão manual/real.
 */

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
let checks = 0;

function check(condition, message) {
  checks += 1;
  assert.ok(condition, message);
}

function equal(actual, expected, message) {
  checks += 1;
  assert.equal(actual, expected, message);
}

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

async function startStaticServer() {
  try {
    await stat(join(dist, 'index.html'));
  } catch {
    throw new Error('dist/index.html não existe. Rode `npm run build` antes do E2E.');
  }

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
      const relative = normalize(decodeURIComponent(pathname)).replace(/^[/\\]+/, '');
      const file = join(dist, relative);
      if (!file.startsWith(dist)) throw new Error('path traversal');
      const body = await readFile(file);
      response.writeHead(200, {
        'content-type': MIME[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      });
      response.end(body);
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('not found');
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

async function fetchText(baseUrl, path) {
  const response = await fetch(`${baseUrl}${path}`);
  equal(response.status, 200, `${path} deve responder 200`);
  return response.text();
}

async function checkShell(baseUrl) {
  const html = await fetchText(baseUrl, '/');
  check(html.includes('<html lang="pt-BR">'), 'shell declara pt-BR');
  check(html.includes('<div id="root"></div>'), 'shell tem raiz do React');
  check(html.includes('<title>FlowBoard</title>'), 'shell tem título');
  check(html.includes('name="viewport"'), 'shell declara viewport');
  check(!/user-scalable\s*=\s*no|maximum-scale/i.test(html), 'zoom não é bloqueado');
  check(html.includes('href="/manifest.webmanifest"'), 'shell liga o manifest');

  const assetPaths = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(
    (match) => match[1],
  );
  check(assetPaths.some((path) => path.endsWith('.js')), 'shell referencia JS');
  check(assetPaths.some((path) => path.endsWith('.css')), 'shell referencia CSS');
  for (const path of assetPaths) {
    const body = await fetchText(baseUrl, path);
    check(body.length > 100, `${path} não está vazio`);
  }

  const manifest = JSON.parse(await fetchText(baseUrl, '/manifest.webmanifest'));
  equal(manifest.name, 'FlowBoard', 'manifest nomeia o app');
  equal(manifest.lang, 'pt-BR', 'manifest declara idioma');
  equal(manifest.display, 'standalone', 'manifest é instalável/standalone');
  check(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'manifest tem ícones');

  const serviceWorker = await fetchText(baseUrl, '/sw.js');
  check(serviceWorker.includes('/offline.html'), 'service worker conhece a página offline');
  check(!/supabase\.co.*cache|cache.*supabase\.co/i.test(serviceWorker), 'SW não cacheia Supabase');

  for (const [path, expected] of [
    ['/offline.html', 'Você está offline'],
    ['/privacidade.html', 'Privacidade'],
    ['/termos.html', 'Termos'],
    ['/favicon.svg', '<svg'],
  ]) {
    const body = await fetchText(baseUrl, path);
    check(body.includes(expected), `${path} contém “${expected}”`);
  }

  const assetFiles = await readdir(join(dist, 'assets'));
  const bundleText = (
    await Promise.all(
      assetFiles
        .filter((file) => file.endsWith('.js'))
        .map((file) => readFile(join(dist, 'assets', file), 'utf8')),
    )
  ).join('\n');
  for (const text of ['Explorar modo demo', 'Portfólio', 'Mover cartão para', 'Desfazer']) {
    check(bundleText.includes(text), `bundle contém fluxo “${text}”`);
  }
}

function checkDemoFlow() {
  const seed = demoBoards();
  equal(seed.length, 3, 'demo nasce com três quadros');
  assert.deepEqual(seed.map((board) => board.title), ['Portfólio', 'Estudos', 'Pessoal']);
  checks += 1;
  check(validateBoards(seed).ok, 'seed do demo passa na validação profunda');
  check(
    seed.some((board) => board.lists.some((list) => list.cards.some((card) => card.checklist.length > 0))),
    'seed demonstra checklist',
  );
  check(
    seed.some((board) => board.lists.some((list) => list.cards.some((card) => card.comments.length > 0))),
    'seed demonstra comentários',
  );
  check(seed.some((board) => board.labels.length > 0), 'seed demonstra etiquetas');

  // Persistência do demo: o mesmo JSON que iria ao localStorage volta válido.
  const storage = new Map();
  storage.set('flowboard.boards.v1', JSON.stringify(seed));
  const reloaded = validateBoards(JSON.parse(storage.get('flowboard.boards.v1')));
  check(reloaded.ok, 'demo recarrega do JSON persistido');
  equal(reloaded.boards.length, 3, 'reload preserva os três quadros');

  const blank = TEMPLATES.find((template) => template.id === 'blank');
  assert.ok(blank);
  let board = boardFromTemplate(blank, 'E2E demo');
  board = addListOp(board, 'Validação');
  const validationList = board.lists.at(-1);
  assert.ok(validationList);
  const added = addCardOp(board, validationList.id, 'Cartão criado no E2E');
  board = added.board;
  const created = added.card;
  assert.ok(created);
  equal(created.title, 'Cartão criado no E2E', 'criar cartão funciona');

  const doing = board.lists.find((list) => list.title === 'Fazendo');
  assert.ok(doing);
  board = moveCardOp(board, created.id, doing.id, 0);
  equal(board.lists.find((list) => list.id === doing.id)?.cards[0]?.id, created.id, 'mover cartão funciona');
  check(
    !board.lists.find((list) => list.id === validationList.id)?.cards.some((card) => card.id === created.id),
    'cartão sai da lista de origem',
  );

  const cardSnapshot = captureDeletedCard(board, created.id);
  assert.ok(cardSnapshot);
  board = deleteCardOp(board, created.id);
  check(!board.lists.some((list) => list.cards.some((card) => card.id === created.id)), 'excluir cartão funciona');
  check(canRestoreDeleted(board, cardSnapshot), 'exclusão de cartão é desfazível');
  board = restoreDeletedOp(board, cardSnapshot);
  equal(board.lists.find((list) => list.id === doing.id)?.cards[0]?.id, created.id, 'desfazer restaura cartão e posição');

  const listSnapshot = captureDeletedList(board, validationList.id);
  assert.ok(listSnapshot);
  board = deleteListOp(board, validationList.id);
  check(!board.lists.some((list) => list.id === validationList.id), 'excluir lista funciona');
  board = restoreDeletedOp(board, listSnapshot);
  check(board.lists.some((list) => list.id === validationList.id), 'desfazer restaura lista');

  const exported = buildDataExport({
    session: { kind: 'demo' },
    exportedAt: '2026-12-20T15:00:00.000Z',
    boards: [{ board, role: null, version: null, members: [], invites: [], activity: [] }],
    localData: { 'flowboard.boards.v1': seed },
  });
  const exportedText = JSON.stringify(exported);
  check(!exportedText.includes('token_hash'), 'exportação não carrega hash de convite');
  const preview = parseFlowBoardImport(exportedText);
  assert.deepEqual(preview.errors, []);
  checks += 1;
  equal(preview.counts.boards, 1, 'importação conta o quadro exportado');
  equal(preview.boards[0]?.title, 'E2E demo (cópia importada)', 'importação cria cópia nomeada');
  check(preview.boards[0]?.id !== board.id, 'importação regenera o id do quadro');
  check(
    preview.boards[0]?.lists.every((list) => !board.lists.some((original) => original.id === list.id)),
    'importação regenera ids das listas',
  );
  check(validateBoards([board, ...preview.boards]).ok, 'original e cópia coexistem sem sobrescrever');
}

const { server, baseUrl } = await startStaticServer();
try {
  await checkShell(baseUrl);
  checkDemoFlow();
  console.log(`E2E demo leve: ${checks} verificações aprovadas (${baseUrl}).`);
} finally {
  await new Promise((resolve) => server.close(resolve));
}
