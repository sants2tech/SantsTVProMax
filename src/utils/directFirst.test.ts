// ---------------------------------------------------------------------------
// Regressão (1.2.1): no reteste 2026-12-11 a Globo SP apareceu na
// "Fonte 4 de 4" (o embed) como se abrisse no embed por defeito. Causa
// apurada no código + curl: o player NÃO abre no embed — abre sempre na
// Fonte 1, a primeira direta (.m3u8), e avança sozinho quando uma fonte
// falha (fatal → repetição pelo proxy → próxima; sem progresso → watchdog
// 25 s → próxima). Naquele navegador as 3 diretas da Globo falharam no
// momento (ficaram em "A ligar… / A tentar novamente…") e o avanço caiu
// no embed depois de mais de 1 minuto, sem dizer porquê. Verificado por
// curl em 2026-12-11 00:15-00:18 -03: as 3 playlists da Globo SP devolvem
// 200 com #EXTM3U e o primeiro segmento de cada uma devolve 200 (UHD e
// HD diretos em g3; HD+ com redirect g3→g7), tal como as da SporTV
// (UHD g3→g0, 4K g3→g2) — e o /api/proxy ao vivo devolve 200 com
// #EXTM3U para Globo UHD e SporTV 4K, com os segmentos reescritos. Ou
// seja: nem os links nem o proxy estavam mortos; a falha foi do momento
// naquele navegador (e o avanço silencioso escondeu-a).
//
// A correção 1.2.1: (a) o avanço para o embed mostra o motivo no
// player ("As fontes diretas não responderam — a abrir o player do
// canal…"); (b) estes testes prendem o comportamento — a Globo SP
// resolve direta-primeiro e o player arranca na Fonte 1.
// ---------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { futemaxEntryToMediaItem } from './futemax.ts';
import type { FutemaxCatalogFile } from './futemax.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf-8');
const file = JSON.parse(read('public/reidosembeds-channels.json')) as FutemaxCatalogFile;

test('1.2.1 Globo SP: resolveItemSources devolve direta-primeiro, embed por último', async () => {
  const { resolveItemSources } = await import('../services/streamingApi.ts');
  const entry = file.channels.find((c) => c.canal === 'Globo SP')!;
  assert.ok(entry);
  assert.deepEqual(entry.links_diretos, [
    'https://live.lixe.net/hls/g3/GLOBO%20SP%20UHD%20TV/index.m3u8',
    'https://live.lixe.net/hls/g3/GLOBO%20SP%20HD%20TV/index.m3u8',
    'https://live.lixe.net/hls/g3/GLOBO%20SP%20HD%2B%20TV/index.m3u8',
  ]);
  const sources = resolveItemSources(futemaxEntryToMediaItem(entry));
  assert.equal(sources.length, 4);
  assert.equal(sources[0].kind, 'video');
  assert.equal(sources[0].label, 'Direto · GLOBO SP UHD');
  assert.equal(sources[0].url, entry.links_diretos![0]);
  assert.equal(sources[1].label, 'Direto · GLOBO SP HD');
  assert.equal(sources[2].label, 'Direto · GLOBO SP HD+');
  assert.equal(sources[3].kind, 'iframe');
  assert.equal(sources[3].url, 'https://v1.rdembed.online/globosp');
});

test('1.2.1 SporTV: resolveItemSources devolve direta-primeiro (controlo do reteste)', async () => {
  const { resolveItemSources } = await import('../services/streamingApi.ts');
  const entry = file.channels.find((c) => c.canal === 'SporTV')!;
  const sources = resolveItemSources(futemaxEntryToMediaItem(entry));
  assert.equal(sources.length, 5);
  assert.equal(sources[0].kind, 'video');
  assert.equal(sources[0].label, 'Direto · SporTV UHD');
  assert.equal(sources[1].label, 'Direto · SporTV 4K');
  assert.equal(sources[4].kind, 'iframe');
  assert.equal(sources[4].url, 'https://v1.rdembed.online/sportv');
});

test('1.2.1 PlayerModal: abre sempre na Fonte 1 (sourceIndex 0) e avisa quando cai no embed', () => {
  const src = read('src/components/PlayerModal.tsx');
  // Abertura: o efeito [item, view] repõe o índice e carrega a Fonte 1.
  assert.ok(src.includes('setSourceIndex(0);'));
  assert.ok(src.includes('void loadSource(0);'));
  // Não há índice de fonte persistido: abrir um canal nunca herda a
  // fonte com que outro canal (ou uma sessão anterior) ficou.
  assert.ok(!src.includes('localStorage'), 'nenhum índice de fonte guardado');
  // Queda para o embed: marcada no avanço automático e mostrada no iframe.
  assert.ok(src.includes('embedFallbackRef'));
  assert.ok(src.includes("As fontes diretas não responderam — a abrir o player do canal…"));
  // Troca manual para o embed não mostra o aviso de queda.
  assert.ok(src.includes('embedFallbackRef.current = false;'));
});
