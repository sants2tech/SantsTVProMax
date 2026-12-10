import test from 'node:test';
import assert from 'node:assert/strict';
import { channelLogoFor } from './channelLogos';

const TNT =
  'https://upload.wikimedia.org/wikipedia/commons/a/a2/TNT_Sports_%282023%29_alt.svg';
const PRIME =
  'https://upload.wikimedia.org/wikipedia/commons/9/90/Prime_Video_logo_%282024%29.svg';

test('os 5 canais sem logo no catálogo ganham logo oficial', () => {
  assert.equal(channelLogoFor('TNT Sports 2'), TNT);
  assert.equal(channelLogoFor('TNT Sports 3'), TNT);
  assert.equal(channelLogoFor('TNT Sports 4'), TNT);
  assert.equal(channelLogoFor('ESTADIO TNT SPORT 02 PPV'), TNT);
  assert.equal(channelLogoFor('PRIME VIDEO 01'), PRIME);
});

test('nomes fora do mapa não ganham logo inventado', () => {
  // 'Amazon Prime Video 01' é outro canal e já tem logo no catálogo.
  assert.equal(channelLogoFor('Amazon Prime Video 01'), '');
  assert.equal(channelLogoFor('Globo'), '');
  assert.equal(channelLogoFor(''), '');
  assert.equal(channelLogoFor('TNT Sports 5'), '');
});
