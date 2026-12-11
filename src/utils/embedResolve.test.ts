import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  embedResolveSlugFor,
  extractIframeSrc,
  isValidEmbedSlug,
  parseEmbedPlayerSources,
  rdembedSlug,
  resolveEmbedInBrowser,
  resolveEmbedSingleFlight,
  resolvedEmbedToStreamSources,
  EMBED_HYBRID_WORST_CASE_MS,
} from './embedResolve.ts';
import { futemaxCatalogToSection } from './futemax.ts';
import type { FutemaxCatalogFile } from './futemax.ts';

// Fixtures no formato verificado em 2026-12-11 (afazenda/appletv2/
// bandba/espn): página exterior com iframe __play, __play com iframe
// penterosa, player com `var sources = [...]`.
const OUTER_HTML = `<html><head><title>A Fazenda</title></head><body>
<script>function detectSandbox(){return window.frameElement&&window.frameElement.hasAttribute('sandbox')}</script>
<iframe src="https://v1.rdembed.online/__play/afazenda?pt=AAA&amp;pc=BBB&amp;ib=CCC" allowfullscreen></iframe>
</body></html>`;

const PLAY_HTML = `<html><body>
<iframe src="https://penterosa.lat/?TOKEN123" allow="autoplay; fullscreen"></iframe>
</body></html>`;

const PLAYER_HTML = `<html><head><script>
var __PLAY_AUTOPLAY_ENABLED = false;
var __PLAY_VAST_ACTIVE = true;
var sources = [{"label":"A Fazenda","type":"application/x-mpegURL","ref":"/abc123","src":""},{"label":"A Fazenda 2","type":"application/x-mpegURL","ref":"/def456","src":""}];
</script></head><body><video></video></body></html>`;

test('embedResolve: passo 1 — iframe __play da página exterior (com &amp; descodificado)', () => {
  assert.equal(
    extractIframeSrc(OUTER_HTML),
    'https://v1.rdembed.online/__play/afazenda?pt=AAA&pc=BBB&ib=CCC'
  );
});

test('embedResolve: passo 2 — iframe penterosa da página __play', () => {
  assert.equal(extractIframeSrc(PLAY_HTML), 'https://penterosa.lat/?TOKEN123');
  assert.equal(extractIframeSrc('<html>sem iframe</html>'), null);
});

test('embedResolve: passo 3 — var sources do player (variantes = Fonte)', () => {
  const sources = parseEmbedPlayerSources(PLAYER_HTML);
  assert.equal(sources.length, 2);
  assert.deepEqual(sources[0], {
    label: 'A Fazenda',
    type: 'application/x-mpegURL',
    ref: '/abc123',
  });
  assert.equal(sources[1].label, 'A Fazenda 2');
  // Sem sources / JSON partido / ref absoluto: lista vazia, nunca crash.
  assert.deepEqual(parseEmbedPlayerSources('<html></html>'), []);
  assert.deepEqual(parseEmbedPlayerSources('var sources = [{quebrado];'), []);
  assert.deepEqual(
    parseEmbedPlayerSources('var sources = [{"label":"X","ref":"https://outro.example/x"}];'),
    []
  );
});

test('embedResolve: slug rdembed e validação', () => {
  assert.equal(rdembedSlug('https://v1.rdembed.online/afazenda'), 'afazenda');
  assert.equal(rdembedSlug('https://v1.rdembed.online/bandba/'), 'bandba');
  assert.equal(rdembedSlug('https://v1.rdembed.online/__play/afazenda?pt=x'), null);
  assert.equal(rdembedSlug('https://exemplo.com/afazenda'), null);
  assert.equal(isValidEmbedSlug('afazenda'), true);
  assert.equal(isValidEmbedSlug('../etc'), false);
  assert.equal(isValidEmbedSlug('a b'), false);
  assert.equal(isValidEmbedSlug(''), false);
});

test('embedResolve: fontes resolvidas tocam o modo stream (src está ligado ao IP de quem resolveu)', () => {
  const sources = resolvedEmbedToStreamSources(
    [
      { index: 2, label: 'A Fazenda 3', type: 'application/x-mpegURL', src: 'https://cdn.example/stream?token=x' },
      { label: 'Má', src: 'http://inseguro.example/x' },
    ],
    'afazenda'
  );
  assert.equal(sources.length, 1);
  assert.equal(sources[0].kind, 'video');
  assert.equal(sources[0].isHls, true);
  // Não toca o src direto (403 de outro IP): toca o resolvedor em
  // modo stream, com o índice da variante no player.
  assert.equal(sources[0].url, '/api/embed-resolve?slug=afazenda&stream=2');
  assert.equal(sources[0].label, 'A Fazenda 3');
  // Resolução falhada/vazia: [] — o cliente cai para o iframe embed.
  assert.deepEqual(resolvedEmbedToStreamSources([], 'afazenda'), []);
  assert.deepEqual(resolvedEmbedToStreamSources(null, 'afazenda'), []);
  assert.deepEqual(resolvedEmbedToStreamSources(undefined, 'afazenda'), []);
});

test('1.3.5 REVERTIDO: nenhum canal resolve — só-embed abre o iframe exterior já, direto mantém autoplay', () => {
  const jsonPath = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../public/reidosembeds-channels.json'
  );
  const file = JSON.parse(readFileSync(jsonPath, 'utf-8')) as FutemaxCatalogFile;
  const section = futemaxCatalogToSection(file);
  let embedOnly = 0;
  let withDirect = 0;
  for (const item of section.items) {
    const sources = item.santstv_sources || [];
    const slug = embedResolveSlugFor(sources);
    if (sources[0]?.kind === 'iframe') {
      embedOnly += 1;
      // Sem resolveSlug: o PlayerModal não chama /api/embed-resolve e
      // mostra o iframe exterior imediatamente (comportamento 1.1.0).
      assert.equal(slug, null, item.name);
      assert.equal(sources[0].resolveSlug, undefined, item.name);
      assert.ok(sources[0].url.startsWith('https://v1.rdembed.online/'), item.name);
    } else {
      withDirect += 1;
      assert.equal(slug, null, item.name);
      assert.equal(sources.find((s) => s.kind === 'iframe')?.resolveSlug, undefined, item.name);
    }
  }
  assert.equal(embedOnly, 192);
  assert.equal(withDirect, 135);
  // Os 8 diretos novos de 2026-12-11 (playlists 200 #EXTM3U verificadas).
  for (const name of ['Max 2', 'Max 3', 'Max 4', 'Max 5', 'Paramount+ 3', 'Canal E!', 'Futura', 'Gazeta']) {
    const item = section.items.find((i) => i.name === name)!;
    assert.equal(item.santstv_sources![0].kind, 'video', name);
    assert.ok(item.santstv_sources![0].url.startsWith('https://live.lixe.net/hls/g3/'), name);
  }
});


test('1.3.4 híbrido: POST final no navegador, variante própria primeiro', async () => {
  const calls: Array<{ url: string; init?: Record<string, unknown> }> = [];
  const fetchFn = async (url: string, init?: Record<string, unknown>) => {
    calls.push({ url, init });
    if (url.startsWith('/api/embed-resolve')) {
      assert.ok(url.includes('refs=1'));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          sources: [
            { index: 0, label: 'Band BA', ref: '/ref-ba' },
            { index: 1, label: 'Band PA', ref: '/ref-pa' },
          ],
        }),
      };
    }
    // POST idêntico ao player penterosa: simples, sem corpo, omit.
    assert.equal(init?.method, 'POST');
    assert.equal(init?.credentials, 'omit');
    assert.deepEqual(init?.headers, { Accept: 'application/json' });
    return {
      ok: true,
      status: 200,
      json: async () => ({ src: `https://cdn.example${url.replace('https://penterosa.lat', '')}.m3u8` }),
    };
  };
  const sources = await resolveEmbedInBrowser('bandba', fetchFn as never);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].label, 'Band BA');
  assert.equal(sources[0].kind, 'video');
  assert.equal(sources[0].resolvedEmbed, true);
  assert.ok(sources[0].url.startsWith('https://cdn.example/'));
  assert.equal(calls.filter((c) => c.url.startsWith('https://penterosa.lat/')).length, 2);
});

test('1.3.4 híbrido: CORS bloqueado no POST → [] rápido (fallback exterior já)', async () => {
  const fetchFn = async (url: string) => {
    if (url.startsWith('/api/embed-resolve')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ sources: [{ index: 0, label: 'Globo AL', ref: '/ref-al' }] }),
      };
    }
    throw new TypeError('Failed to fetch'); // CORS
  };
  assert.deepEqual(await resolveEmbedInBrowser('globoal', fetchFn as never), []);
  assert.ok(EMBED_HYBRID_WORST_CASE_MS <= 30000);
});

test('1.3.4 single-flight: resolução dupla partilha a promessa (sem consumir tokens 2x)', async () => {
  let count = 0;
  const resolver = async () => {
    count += 1;
    return [{ url: 'https://cdn.example/x.m3u8', label: 'X', kind: 'video' as const }];
  };
  const [a, b] = await Promise.all([
    resolveEmbedSingleFlight('espn-test', resolver, 1000),
    resolveEmbedSingleFlight('espn-test', resolver, 1001),
  ]);
  assert.equal(count, 1);
  assert.deepEqual(a, b);
});
