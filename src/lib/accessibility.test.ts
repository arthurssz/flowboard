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

test('documentos operacionais são honestos e ligados sem inventar canal', () => {
  const retention = read('../../docs/RETENCAO-E-ELIMINACAO.md');
  const record = read('../../docs/REGISTRO-DE-TRATAMENTO.md');
  const incidents = read('../../docs/PLANO-DE-INCIDENTES.md');
  for (const doc of [retention, record, incidents]) {
    assert.match(doc, /não.*canal|canal.*não|sem canal/i);
    assert.doesNotMatch(doc, /[\w.+-]+@[\w-]+\.[\w.-]+/);
  }
  assert.match(read('../../README.md'), /RETENCAO-E-ELIMINACAO\.md/);
  assert.match(read('../../README.md'), /REGISTRO-DE-TRATAMENTO\.md/);
  assert.match(read('../../README.md'), /PLANO-DE-INCIDENTES\.md/);
  assert.match(read('../../SECURITY.md'), /PLANO-DE-INCIDENTES\.md/);
  assert.match(read('../../public/privacidade.html'), /REGISTRO-DE-TRATAMENTO\.md/);
  assert.match(read('../../docs/ROADMAP.md'), /documento de retenção/);
});
