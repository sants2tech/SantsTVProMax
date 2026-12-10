import test from 'node:test';
import assert from 'node:assert/strict';
import { loadListSources, normalizeListSourceKind } from '../services/storage';

// SantsTV Pro Max: a fonte padrão é a lista local FuteMax; 'saimo' deixou
// de ser fonte e volta para 'futemax' como qualquer valor desconhecido.
test('normalizeListSourceKind aceita as cinco fontes e volta para futemax no resto', () => {
  assert.equal(normalizeListSourceKind('futemax'), 'futemax');
  assert.equal(normalizeListSourceKind('stremio'), 'stremio');
  assert.equal(normalizeListSourceKind('kodi'), 'kodi');
  assert.equal(normalizeListSourceKind('xtream'), 'xtream');
  assert.equal(normalizeListSourceKind('m3u'), 'm3u');
  assert.equal(normalizeListSourceKind('XTREAM'), 'xtream');
  assert.equal(normalizeListSourceKind('  m3u  '), 'm3u');
  assert.equal(normalizeListSourceKind('saimo'), 'futemax');
  assert.equal(normalizeListSourceKind('outra'), 'futemax');
  assert.equal(normalizeListSourceKind(''), 'futemax');
  assert.equal(normalizeListSourceKind(undefined), 'futemax');
  assert.equal(normalizeListSourceKind(null), 'futemax');
});

test('loadListSources tem futemax como padrão, sem URL Saimo por omissão', () => {
  const defaults = loadListSources(null);
  assert.equal(defaults.sourceKind, 'futemax');
  assert.equal(defaults.xtream, undefined);
  assert.equal(defaults.m3uUrl, undefined);
  assert.equal(defaults.channelsUrl, '');
  assert.equal(defaults.vodUrl, '');
});
