// ---------------------------------------------------------------------------
// Regressão (1.2.0): tocar num canal abre o player em tela cheia DIRETO,
// sem passar pelo modal de detalhe. O detalhe continua acessível pelo
// botão de info (i) — nunca como passo obrigatório antes de tocar.
// Estes testes são verificações de fiação no código (o padrão já usado
// em iframeEmbed.test.ts): garantem que os pontos de toque dos canais
// chamam o caminho de play direto e não o openDetail.
// ---------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf-8');

test('App: existe openItemDirect — canais tocam direto, VOD continua no detalhe', () => {
  const src = read('src/App.tsx');
  assert.ok(src.includes('const openItemDirect = useCallback('));
  assert.ok(src.includes("if (effectiveView === 'canais' || item.stream_type === 'live')"));
  assert.ok(src.includes('void playItem(item, \'canais\')'));
  // Os pontos de toque dos canais usam-no; o detalhe de VOD não.
  // (Callbacks estáveis p/ keep-alive: openChannelDirect é o atalho
  // memoizado de openItemDirect(item, 'canais'); Favoritos/Histórico
  // passam o próprio openItemDirect, que resolve item._view || view.)
  assert.ok(
    src.includes("(item: MediaItem) => openItemDirect(item, 'canais')"),
    'openChannelDirect toca canal direto'
  );
  assert.ok(src.includes('onOpenItem={openChannelDirect}'), 'Ao vivo agora/Rádios (Início)');
  assert.ok(src.includes('onOpenItem={openItemDirect}'), 'Favoritos/Histórico');
  assert.ok(src.includes('onOpenItem={(item, v) => openItemDirect(item, v)}'), 'Pesquisa');
});

test('LiveTVGuide: um toque no nome do canal toca direto; duplo toque não existe mais', () => {
  const src = read('src/components/LiveTVGuide.tsx');
  assert.ok(src.includes('onClick={() => onPlayChannel(channel)}'), 'nome do canal toca direto');
  assert.ok(!src.includes('onDoubleClick'), 'não há duplo toque para tocar');
  assert.ok(!src.includes('onSelectChannel'), 'não há seleção em miniatura ao tocar');
  assert.ok(src.includes('aria-label={`Assistir ${itemName(channel)} em tela cheia`}'));
  // Detalhe só pelo botão de info.
  assert.ok(src.includes('onOpenDetail'));
  assert.ok(src.includes('aria-label={`Detalhes de ${itemName(channel)}`}'));
});

test('PlayerModal (guia dentro do player): um toque num canal troca direto (zap)', () => {
  const src = read('src/components/PlayerModal.tsx');
  assert.ok(!src.includes('onSelectChannel'), 'a grade do player não seleciona em miniatura');
  assert.ok(!src.includes('onSelectGuideChannel'), 'prop removida após a mudança');
});

test('Continuar assistindo do Início: toque continua exatamente onde parou (canal direto, filme/série no segundo guardado)', () => {
  const src = read('src/App.tsx');
  // Pedido do utilizador: continuar assistindo retoma exatamente de
  // onde parou, sem passar pelo detalhe (o detalhe continua acessível
  // na aba Histórico). O rail usa continueRailOpen -> playItem, que
  // resolve o retomar de filme/série.
  const start = src.indexOf('title="Continuar assistindo"');
  assert.ok(start >= 0, 'prateleira existe');
  const block = src.slice(start, src.indexOf('onRemoveHistory', start));
  assert.ok(
    block.includes('onOpenItem={continueRailOpen}'),
    'toque no rail continua onde parou, sem detalhe obrigatório'
  );
  assert.ok(src.includes('const continuePlay = useCallback('), 'continuePlay existe');
  assert.ok(
    src.includes('movieResumeStartAt(resume)'),
    'filme retoma no segundo guardado'
  );
});
