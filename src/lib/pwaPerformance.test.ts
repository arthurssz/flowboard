import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function read(relative: string): string {
  return readFileSync(new URL(relative, import.meta.url), 'utf8');
}

test('service worker espera confirmação e nunca cacheia API/auth/query', () => {
  const sw = read('../../public/sw.js');
  const install = sw.slice(sw.indexOf("addEventListener('install'"), sw.indexOf("addEventListener('activate'"));
  assert.doesNotMatch(install, /skipWaiting/);
  assert.match(sw, /event\.data\?\.type === 'SKIP_WAITING'/);
  assert.match(sw, /url\.origin !== self\.location\.origin/);
  assert.match(sw, /if \(url\.search\) return false/);
  assert.match(sw, /url\.pathname\.startsWith\('\/auth\/'\)/);
  assert.match(sw, /url\.pathname\.startsWith\('\/api\/'\)/);
  assert.match(sw, /'\/offline\.html'/);
  assert.match(sw, /cache\.match\('\/offline\.html'\)/);
});

test('aviso de atualização e offline é claro e confirmado pela pessoa', () => {
  const banner = read('../components/PwaUpdateBanner.tsx');
  assert.match(banner, /Uma nova versão do FlowBoard está pronta/);
  assert.match(banner, /Atualizar agora/);
  assert.match(banner, /postMessage\(\{ type: 'SKIP_WAITING' \}\)/);
  assert.match(banner, /Você está offline/);
  assert.match(read('../../public/offline.html'), /Você está offline/);
});

test('telas e painéis pesados usam code splitting', () => {
  const app = read('../App.tsx');
  const board = read('../components/BoardScreen.tsx');
  for (const name of ['BoardScreen', 'CalendarScreen', 'CardDetail', 'FocusScreen', 'ProfileScreen']) {
    assert.match(app, new RegExp(`const ${name} = lazy`));
  }
  for (const name of ['ActivityPanel', 'AutomationsPanel', 'CardDetail', 'ShareDialog', 'StatsPanel']) {
    assert.match(board, new RegExp(`const ${name} = lazy`));
  }
  assert.match(app, /<Suspense fallback=\{<ScreenLoading \/>\}>/);
});

test('mover cartão para lista e posição é acessível no detalhe', () => {
  const detail = read('../components/CardDetail.tsx');
  assert.match(detail, /Mover cartão para…/);
  assert.match(detail, /Lista de destino/);
  assert.match(detail, /Posição/);
  assert.match(detail, /onMoveCard\(moveListId, moveIndex\)/);
  assert.match(read('../components/BoardScreen.tsx'), /store\.moveCard\(board\.id, openCard\.card\.id/);
});

test('banner offline não nasce de navigator.onLine nem bloqueia botões', async () => {
  const { readFileSync } = await import('node:fs');
  const banner = readFileSync(new URL('../components/PwaUpdateBanner.tsx', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert.doesNotMatch(banner, /useState\(\s*typeof navigator/);
  assert.match(banner, /const \[online, setOnline\] = useState\(true\)/);
  assert.match(styles, /\.pwa-banner-offline \{[^}]*pointer-events: none/);
});
