import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadListSources,
  normalizeListSourceKind,
  normalizeSaimoSources,
} from '../services/storage';

// SantsTV Pro Max 1.4.0: a fonte padrão é a lista Saimo (a mesma do
// SantsCine). A lista antiga ('futemax', Rei dos Embeds) foi removida:
// quem a tinha guardada migra para 'saimo' — nunca app vazio.
test('normalizeListSourceKind aceita as cinco fontes e migra a antiga para saimo', () => {
  assert.equal(normalizeListSourceKind('saimo'), 'saimo');
  assert.equal(normalizeListSourceKind('stremio'), 'stremio');
  assert.equal(normalizeListSourceKind('kodi'), 'kodi');
  assert.equal(normalizeListSourceKind('xtream'), 'xtream');
  assert.equal(normalizeListSourceKind('m3u'), 'm3u');
  assert.equal(normalizeListSourceKind('XTREAM'), 'xtream');
  assert.equal(normalizeListSourceKind('  m3u  '), 'm3u');
  // Migração da fonte antiga e de valores desconhecidos.
  assert.equal(normalizeListSourceKind('futemax'), 'saimo');
  assert.equal(normalizeListSourceKind('outra'), 'saimo');
  assert.equal(normalizeListSourceKind(''), 'saimo');
  assert.equal(normalizeListSourceKind(undefined), 'saimo');
  assert.equal(normalizeListSourceKind(null), 'saimo');
});

test('loadListSources tem saimo como padrão, restritos desligado', () => {
  const defaults = loadListSources(null);
  assert.equal(defaults.sourceKind, 'saimo');
  assert.deepEqual(defaults.saimoSources, {
    canais: true,
    radios: true,
    restritos: false,
    vod: true,
  });
  assert.equal(defaults.xtream, undefined);
  assert.equal(defaults.m3uUrl, undefined);
  assert.equal(defaults.channelsUrl, '');
  assert.equal(defaults.vodUrl, '');
});

test('normalizeSaimoSources respeita interruptores guardados e preenche o resto', () => {
  assert.deepEqual(normalizeSaimoSources({ radios: false, restritos: true }), {
    canais: true,
    radios: false,
    restritos: true,
    vod: true,
  });
  assert.deepEqual(normalizeSaimoSources(null), {
    canais: true,
    radios: true,
    restritos: false,
    vod: true,
  });
  assert.deepEqual(normalizeSaimoSources('lixo'), {
    canais: true,
    radios: true,
    restritos: false,
    vod: true,
  });
});
