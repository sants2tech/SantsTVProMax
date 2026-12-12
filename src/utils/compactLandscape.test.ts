// ---------------------------------------------------------------------------
// Modo compacto — celular deitado (paisagem baixa), pedido do Cleisson
// em 2026-12-12: logos/cards/capas menores e layout mais compacto.
// 1.4.5: segunda passagem, "ainda mais compacto" (~25% mais denso).
//
// Implementação em CSS puro: hooks semânticos `sants-*` nos componentes +
// uma única seção em index.css sob
// `@media (orientation: landscape) and (max-height: 500px)`.
// Estes testes são verificações de fiação no código (o padrão já usado em
// tapToPlay.test.ts): garantem que o limiar exclui retrato e telas altas
// (tablet/TV/desktop), que as regras-chave de encolhimento existem e que
// os hooks estão ligados nos componentes certos.
// ---------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf-8');

const css = read('src/index.css');
const compactStart = css.indexOf('@media (orientation: landscape) and (max-height: 500px)');
const compact = compactStart >= 0 ? css.slice(compactStart) : '';

test('compacto: uma única media query de paisagem baixa (retrato e telas altas fora)', () => {
  assert.ok(compactStart >= 0, 'media query do modo compacto existe');
  assert.equal(
    css.split('@media (orientation: landscape) and (max-height: 500px)').length - 1,
    1,
    'só uma seção compacta'
  );
  // Nenhuma regra sants-* fora da seção compacta: desktop/TV/retrato
  // mantêm exatamente os tamanhos atuais.
  const before = css.slice(0, compactStart);
  assert.ok(!before.includes('.sants-card-'), 'sem regras de card fora do compacto');
  assert.ok(!before.includes('.sants-hero'), 'sem regras de hero fora do compacto');
  assert.ok(!before.includes('.sants-sidebar'), 'sem regras de sidebar fora do compacto');
});

test('compacto: hero, cards, logos e grelha encolhem', () => {
  for (const rule of [
    '.sants-hero {',
    'min-height: 128px',
    '.sants-card-poster {',
    'width: 84px',
    '.sants-card-channel {',
    'width: 138px',
    '.sants-card-channel-media {',
    'height: 48px',
    '.sants-channel-logo {',
    'max-height: 34px',
    '.sants-card-history {',
    'width: 144px',
    'grid-template-columns: repeat(auto-fill, minmax(80px, 1fr))',
    '.sants-grid-logo {',
    '.sants-sidebar {',
    'width: 120px',
    '.sants-guide-row {',
    'grid-template-columns: 120px repeat(4, 1fr)',
    '.sants-detail-media {',
    'height: 106px',
    '.sants-futebol-hero {',
    'min-height: 132px',
  ]) {
    assert.ok(compact.includes(rule), `regra compacta presente: ${rule}`);
  }
});

test('compacto: hooks ligados nos componentes (sem tocar no player nem na navegação espacial)', () => {
  const expectations: Array<[string, string[]]> = [
    ['src/App.tsx', ['sants-main', 'sants-page']],
    ['src/components/HeaderNav.tsx', ['sants-sidebar', 'sants-nav-item', 'sants-topbar', 'sants-bottomnav']],
    ['src/components/HeroCarousel.tsx', ['sants-hero', 'sants-hero-content', 'sants-hero-title']],
    ['src/components/ContentRail.tsx', ['sants-rail', 'sants-card-poster', 'sants-card-channel', 'sants-channel-logo']],
    ['src/components/MediaGrid.tsx', ['sants-grid-head', 'sants-grid', 'sants-grid-logo', 'sants-chip']],
    ['src/components/SearchView.tsx', ['sants-grid', 'sants-grid-logo']],
    ['src/components/LiveTVGuide.tsx', ['sants-guide', 'sants-guide-row', 'sants-guide-logo']],
    ['src/components/DetailModal.tsx', ['sants-detail-media', 'sants-detail-body']],
    ['src/components/FutebolView.tsx', ['sants-futebol-hero', 'sants-match-card']],
    ['src/components/HistoryView.tsx', ['sants-history-grid']],
  ];
  for (const [file, hooks] of expectations) {
    const src = read(file);
    for (const hook of hooks) {
      assert.ok(src.includes(hook), `${file} tem o hook ${hook}`);
    }
  }
  // Player e navegação por controle/teclado ficam intocados.
  assert.ok(!read('src/hooks/useTVKeyboardNavigation.ts').includes('sants-card'));
  assert.ok(!read('src/hooks/useTVKeyboardNavigation.ts').includes('sants-hero'));
  assert.ok(!read('src/components/PlayerModal.tsx').includes('sants-card'));
});
