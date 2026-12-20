import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { boardUpdatedLabel, greetingForHour, relativeTime } from './dates.ts';
import { dragAnnouncements, DRAG_SCREEN_READER_INSTRUCTIONS } from './dragAnnouncements.ts';
import { nextFocusIndex } from '../hooks/useModalDialog.ts';
import type { Board } from '../types.ts';

function read(relative: string): string {
  return readFileSync(new URL(relative, import.meta.url), 'utf8');
}

test('saudação não chama madrugada de bom dia', () => {
  assert.equal(greetingForHour(0), 'Boa noite');
  assert.equal(greetingForHour(4), 'Boa noite');
  assert.equal(greetingForHour(5), 'Bom dia');
  assert.equal(greetingForHour(11), 'Bom dia');
  assert.equal(greetingForHour(12), 'Boa tarde');
  assert.equal(greetingForHour(18), 'Boa noite');
});

test('data de atualização e tempo relativo tratam ontem, futuro e inválido', () => {
  const now = new Date(2026, 11, 20, 14, 0, 0);
  assert.equal(boardUpdatedLabel('2026-12-20T10:00:00', now), 'atualizado hoje');
  assert.equal(boardUpdatedLabel('2026-12-19T23:00:00', now), 'atualizado ontem');
  assert.equal(boardUpdatedLabel('inválido', now), 'atualização desconhecida');
  assert.equal(relativeTime('inválido', now.getTime()), 'data desconhecida');
  assert.match(relativeTime('2027-01-01T00:00:00', now.getTime()), /2027/);
});

test('focus trap circula nos dois sentidos e tolera foco fora da lista', () => {
  assert.equal(nextFocusIndex(0, 3, false), 1);
  assert.equal(nextFocusIndex(2, 3, false), 0);
  assert.equal(nextFocusIndex(0, 3, true), 2);
  assert.equal(nextFocusIndex(-1, 3, false), 0);
  assert.equal(nextFocusIndex(-1, 3, true), 2);
  assert.equal(nextFocusIndex(0, 0, false), -1);
});

test('anúncios de drag são em português e nomeiam cartão e lista', () => {
  const board = {
    id: 'b1',
    lists: [
      {
        id: 'l1',
        title: 'A fazer',
        cards: [{ id: 'c1', title: 'Revisar proposta' }],
      },
      { id: 'l2', title: 'Feito', cards: [] },
    ],
  } as unknown as Board;
  const announcements = dragAnnouncements(board);
  assert.match(
    announcements.onDragStart({ active: { id: 'c1' } } as never) ?? '',
    /Revisar proposta.*A fazer/,
  );
  assert.match(
    announcements.onDragEnd({ active: { id: 'c1' }, over: { id: 'l2' } } as never) ?? '',
    /solto na lista Feito/,
  );
  assert.match(DRAG_SCREEN_READER_INSTRUCTIONS, /Espaço.*Enter/);
});

test('todos os diálogos usam Escape/focus trap consistentes', () => {
  for (const file of [
    '../components/ConfirmDialog.tsx',
    '../components/NewBoardDialog.tsx',
    '../components/CardDetail.tsx',
    '../components/ShareDialog.tsx',
    '../components/ActivityPanel.tsx',
    '../components/AutomationsPanel.tsx',
    '../components/StatsPanel.tsx',
  ]) {
    assert.match(read(file), /useModalDialog/, file);
  }
  const hook = read('../hooks/useModalDialog.ts');
  assert.match(hook, /event\.key === 'Escape'/);
  assert.match(hook, /event\.key !== 'Tab'/);
  assert.match(hook, /previouslyFocused/);
});

test('cartão abre por teclado mesmo com filtro e alvos têm 44px', () => {
  const card = read('../components/CardItem.tsx');
  assert.match(card, /dragDisabled && event\.key === ' '/);
  assert.match(card, /event\.key === 'Enter'/);
  assert.match(card, /tabIndex=\{0\}/);
  const css = read('../styles.css');
  assert.match(css, /\.icon-button,\s*\.column-delete \{\s*width: 44px;\s*height: 44px;/);
  assert.match(css, /\.btn-small,[\s\S]*?min-height: 44px;/);
  assert.match(css, /:focus-visible/);
  assert.doesNotMatch(read('../components/StatsPanel.tsx'), /conclusãoões/);
});

test('documentos operacionais são honestos e ligados com canal público definido', () => {
  const retention = read('../../docs/RETENCAO-E-ELIMINACAO.md');
  const record = read('../../docs/REGISTRO-DE-TRATAMENTO.md');
  const incidents = read('../../docs/PLANO-DE-INCIDENTES.md');
  for (const doc of [retention, record, incidents]) {
    assert.match(doc, /flowboard\.contato@gmail\.com/);
    assert.doesNotMatch(doc, /canal.*ainda não|ainda não há.*canal|sem canal público/i);
  }
  assert.match(read('../../README.md'), /RETENCAO-E-ELIMINACAO\.md/);
  assert.match(read('../../README.md'), /REGISTRO-DE-TRATAMENTO\.md/);
  assert.match(read('../../README.md'), /PLANO-DE-INCIDENTES\.md/);
  assert.match(read('../../SECURITY.md'), /PLANO-DE-INCIDENTES\.md/);
  assert.match(read('../../public/privacidade.html'), /REGISTRO-DE-TRATAMENTO\.md/);
  assert.match(read('../../docs/ROADMAP.md'), /documento de retenção/);
});

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

test('contraste AA das cores principais, secundárias e etiquetas', () => {
  const css = read('../styles.css');
  const variable = (name: string) => {
    const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'));
    assert.ok(match, `variável --${name}`);
    return match[1];
  };
  const pairs: [string, string][] = [
    [variable('ink'), variable('background')],
    [variable('muted'), variable('background')],
    [variable('muted'), variable('surface')],
    [variable('faint'), variable('background')],
    [variable('faint'), variable('surface')],
    [variable('faint'), variable('lavender')],
    ['#ffffff', variable('violet')],
    [variable('violet-dark'), variable('surface')],
    [variable('violet'), variable('violet-soft')],
    [variable('teal'), variable('teal-soft')],
    [variable('danger'), variable('surface')],
    ['#ffffff', variable('danger')],
  ];
  for (const [foreground, background] of pairs) {
    assert.ok(
      contrast(foreground, background) >= 4.5,
      `${foreground} sobre ${background}: ${contrast(foreground, background).toFixed(2)}:1`,
    );
  }

  const types = read('../types.ts');
  for (const match of types.matchAll(/background: '(#[0-9a-f]{6})', foreground: '(#[0-9a-f]{6})'/gi)) {
    assert.ok(contrast(match[2], match[1]) >= 4.5, `etiqueta ${match[2]} sobre ${match[1]}`);
  }
});

test('hierarquia de títulos e gráfico semanal têm semântica acessível', () => {
  assert.match(read('../components/BoardScreen.tsx'), /<h1 className="board-heading-title">/);
  assert.match(read('../components/Column.tsx'), /<h2 className="column-heading">/);
  assert.doesNotMatch(read('../components/CardDetail.tsx'), /<h3 className="detail-section">/);
  assert.match(read('../components/StatsPanel.tsx'), /weekly-chart" role="img"/);
  // SVGs decorativos não devem ser anunciados soltos pelo leitor de tela.
  for (const file of ['../components/BottomNav.tsx', '../components/BoardScreen.tsx', '../components/Column.tsx']) {
    for (const match of read(file).matchAll(/<svg\b[^>]*>/g)) {
      assert.match(match[0], /aria-hidden="true"/, `${file}: ${match[0]}`);
    }
  }
});

test('alvos, zoom, fonte grande e foco do importador não regridem', () => {
  const css = read('../styles.css');
  assert.match(css, /\.board-title,\s*\.column-name \{[^}]*min-height: 44px;/s);
  assert.match(css, /font-size: max\(16px, 1em\)/);
  assert.match(css, /@media \(max-width: 420px\)/);
  assert.match(css, /\.template-grid,\s*\.focus-custom-grid \{\s*grid-template-columns: 1fr;/);
  assert.match(css, /\.import-backup:focus-within \.import-file-button/);
  assert.match(css, /outline: 3px solid var\(--violet-dark\)/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.doesNotMatch(read('../../index.html'), /user-scalable\s*=\s*no|maximum-scale/i);
});

test('título do quadro somente leitura não quebra uma letra por linha', () => {
  const css = read('../styles.css');
  const board = read('../components/BoardScreen.tsx');
  assert.match(board, /board-title board-title-static/);
  assert.match(css, /\.screen-board \.screen-header \{[^}]*flex-wrap: wrap;/s);
  assert.match(css, /\.board-heading \{[^}]*flex: 1 1 12rem;[^}]*min-width: min\(12rem, calc\(100% - 52px\)\);/s);
  assert.match(css, /\.board-header-actions \{[^}]*flex-wrap: wrap;[^}]*flex: 0 1 auto;[^}]*min-width: 0;/s);
  assert.match(css, /\.board-title,\s*\.column-name \{[^}]*width: 100%;[^}]*overflow-wrap: break-word;[^}]*word-break: normal;/s);
  assert.doesNotMatch(css, /\.board-title,\s*\.column-name \{[^}]*overflow-wrap: anywhere;/s);
});
