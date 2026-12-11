import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  RESOLVED_HLS_CONFIG,
  RESOLVED_SOURCE_BUDGET_MS,
  isResolvedEmbedSource,
  miniPlaybackPlan,
  resolvedAdvanceDecision,
  tryingSourceStatus,
} from './resolvedFailover';
import { resolvedEmbedToStreamSources } from './embedResolve';
import type { StreamSource } from '../types/media';

describe('failover rápido das fontes resolvidas (1.3.1)', () => {
  it('orçamento de 12 s por variante, sem progresso avança', () => {
    assert.equal(RESOLVED_SOURCE_BUDGET_MS, 12000);
    // Dentro do orçamento: espera.
    assert.deepEqual(
      resolvedAdvanceDecision({ index: 0, total: 9, elapsedMs: 11999, hasRealProgress: false }),
      { action: 'wait', nextIndex: null }
    );
    // Orçamento esgotado sem progresso: próxima variante (A Fazenda 1→2).
    assert.deepEqual(
      resolvedAdvanceDecision({ index: 0, total: 9, elapsedMs: 12000, hasRealProgress: false }),
      { action: 'next', nextIndex: 1 }
    );
    // Com progresso real nunca avança, mesmo passado o orçamento.
    assert.deepEqual(
      resolvedAdvanceDecision({ index: 0, total: 9, elapsedMs: 60000, hasRealProgress: true }),
      { action: 'wait', nextIndex: null }
    );
  });

  it('percorre todas as variantes e só depois cai no iframe embed', () => {
    // A Fazenda: 8 resolvidas + iframe = 9 fontes. Cada stall avança
    // uma; a última resolvida (índice 7) cai no iframe (índice 8); o
    // iframe esgotado é o fim (cartão), nunca um loop.
    let index = 0;
    const visited = [index];
    for (let step = 0; step < 20; step++) {
      const d = resolvedAdvanceDecision({
        index,
        total: 9,
        elapsedMs: RESOLVED_SOURCE_BUDGET_MS,
        hasRealProgress: false,
      });
      if (d.action !== 'next' || d.nextIndex === null) {
        assert.equal(d.action, 'exhausted');
        assert.equal(index, 8);
        break;
      }
      index = d.nextIndex;
      visited.push(index);
    }
    assert.deepEqual(visited, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    // Pior caso até ao embed: 8 variantes × 12 s — nunca os ~3 min
    // preso na fonte 1 do teste no aparelho.
    assert.ok(8 * RESOLVED_SOURCE_BUDGET_MS <= 96000);
  });

  it('texto de progresso honesto enquanto percorre as variantes', () => {
    assert.equal(tryingSourceStatus(1, 9), 'A tentar fonte 2 de 9…');
    assert.equal(tryingSourceStatus(8, 9), 'A tentar fonte 9 de 9…');
  });

  it('fontes resolvidas vêm marcadas e com retries curtos do hls.js', () => {
    const sources = resolvedEmbedToStreamSources(
      [{ label: 'A Fazenda', src: 'https://example.invalid/stream.m3u8' }],
      'afazenda'
    );
    assert.equal(sources.length, 1);
    assert.equal(isResolvedEmbedSource(sources[0]), true);
    assert.equal(
      isResolvedEmbedSource({ url: 'https://live.lixe.net/hls/g3/X/index.m3u8', kind: 'video' }),
      false
    );
    assert.ok(RESOLVED_HLS_CONFIG.manifestLoadingMaxRetry <= 1);
    assert.ok(RESOLVED_HLS_CONFIG.fragLoadingMaxRetry <= 2);
    assert.ok(RESOLVED_HLS_CONFIG.manifestLoadingTimeOut <= 6000);
  });
});

describe('mini player (1.3.5 revertido)', () => {
  it('canal só-embed: plano é o iframe do embed, sem resolver', () => {
    const sources: StreamSource[] = [
      {
        url: 'https://v1.rdembed.online/afazenda',
        kind: 'iframe',
        resolveSlug: 'afazenda',
        label: 'A Fazenda',
      },
    ];
    assert.deepEqual(miniPlaybackPlan(sources), {
      kind: 'iframe',
      url: 'https://v1.rdembed.online/afazenda',
    });
  });

  it('canal com link direto: plano é o vídeo direto (como o SporTV)', () => {
    const sources: StreamSource[] = [
      { url: 'https://live.lixe.net/hls/g3/SporTV/index.m3u8', kind: 'video' },
      { url: 'https://v1.rdembed.online/sportv', kind: 'iframe' },
    ];
    assert.deepEqual(miniPlaybackPlan(sources), {
      kind: 'video',
      url: 'https://live.lixe.net/hls/g3/SporTV/index.m3u8',
    });
  });

  it('iframe sem slug continua iframe; sem fontes é none', () => {
    assert.deepEqual(
      miniPlaybackPlan([{ url: 'https://example.invalid/embed', kind: 'iframe' }]),
      { kind: 'iframe', url: 'https://example.invalid/embed' }
    );
    assert.deepEqual(miniPlaybackPlan([]), { kind: 'none' });
    assert.deepEqual(miniPlaybackPlan(undefined), { kind: 'none' });
  });
});

import {
  EMBED_FALLBACK_SANDBOX,
  EMBED_PLAY_URL_MAX_AGE_MS,
  MAX_AUTO_RESOLVED_ATTEMPTS,
  RACE_BUDGET_MS,
  hasVisibleFrame,
  isBlackFramePixels,
  orderSourcesAfterRace,
  probeResolvedVariant,
  raceDecision,
  raceResolvedVariants,
  validEmbedPlayUrl,
  worstCaseToEmbedFallbackMs,
} from './resolvedFailover';

describe('1.3.2 — prazo duro só com fotograma visível', () => {
  it('pixels pretos não são progresso; um logo passa', () => {
    assert.equal(isBlackFramePixels(new Uint8ClampedArray([0, 0, 0, 255, 5, 5, 5, 255])), true);
    assert.equal(isBlackFramePixels(new Uint8ClampedArray([0, 0, 0, 255, 200, 30, 30, 255])), false);
  });

  it('stream preto a avançar não conta como progresso (A Fazenda fonte 7)', () => {
    const blackCanvas = () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: () => undefined,
        getImageData: () => ({ data: new Uint8ClampedArray(32 * 18 * 4) }),
      }),
    });
    const video = { videoWidth: 1280, videoHeight: 720, readyState: 4 };
    // currentTime a avançar não entra nesta função: preto = sem progresso,
    // por isso o prazo de 12 s dispara mesmo com timeupdate.
    assert.equal(hasVisibleFrame(video, blackCanvas), false);
    assert.equal(
      resolvedAdvanceDecision({ index: 6, total: 9, elapsedMs: 12000, hasRealProgress: false })
        .action,
      'next'
    );
    const litCanvas = () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: () => undefined,
        getImageData: () => ({
          data: new Uint8ClampedArray(32 * 18 * 4).fill(120),
        }),
      }),
    });
    assert.equal(hasVisibleFrame(video, litCanvas), true);
    // Sem dimensões ainda não há imagem; canvas contaminado não inventa falha.
    assert.equal(hasVisibleFrame({ videoWidth: 0, videoHeight: 0, readyState: 0 }), false);
    assert.equal(
      hasVisibleFrame(video, () => {
        throw new Error('tainted');
      }),
      true
    );
  });

  it('pior caso até ao embed é limitado e declarado', () => {
    // resolução 10 s + corrida 12 s + 3 tentativas × 12 s = 58 s.
    assert.equal(worstCaseToEmbedFallbackMs(10000), 58000);
    assert.ok(RACE_BUDGET_MS <= 12000);
    assert.equal(MAX_AUTO_RESOLVED_ATTEMPTS, 3);
  });
});

describe('1.3.2 — corrida de sondas das variantes', () => {
  it('variante própria ganha assim que prova; outra espera a graça', () => {
    // PA provou aos 2 s, BA ainda pendente: dentro da graça, espera.
    assert.deepEqual(
      raceDecision({
        results: [{ index: 1, ok: true, elapsedMs: 2000 }],
        total: 5,
        elapsedMs: 3000,
      }),
      { done: false, winnerIndex: null }
    );
    // Graça expirada: PA ganha (não fica 65 s à espera sequencial).
    assert.deepEqual(
      raceDecision({
        results: [{ index: 1, ok: true, elapsedMs: 2000 }],
        total: 5,
        elapsedMs: 5001,
      }),
      { done: true, winnerIndex: 1 }
    );
    // BA falhou: PA ganha já, sem graça.
    assert.deepEqual(
      raceDecision({
        results: [
          { index: 0, ok: false, elapsedMs: 1500 },
          { index: 1, ok: true, elapsedMs: 2000 },
        ],
        total: 5,
        elapsedMs: 2000,
      }),
      { done: true, winnerIndex: 1 }
    );
    // BA provou (mesmo depois da PA): BA fica BA.
    assert.deepEqual(
      raceDecision({
        results: [
          { index: 1, ok: true, elapsedMs: 2000 },
          { index: 0, ok: true, elapsedMs: 4000 },
        ],
        total: 5,
        elapsedMs: 4000,
      }),
      { done: true, winnerIndex: 0 }
    );
    // Nenhuma provou (A Fazenda): sem vencedor → fallback imediato.
    assert.deepEqual(
      raceDecision({
        results: [
          { index: 0, ok: false, elapsedMs: 1000 },
          { index: 1, ok: false, elapsedMs: 1000 },
        ],
        total: 2,
        elapsedMs: 1000,
      }),
      { done: true, winnerIndex: null }
    );
  });

  it('corrida paralela escolhe a primeira provada e ordena as fontes', async () => {
    const delays = [60, 10, 30];
    const outcome = await raceResolvedVariants(
      ['a', 'b', 'c'],
      async (_url, index) => {
        await new Promise((r) => setTimeout(r, delays[index]));
        return index !== 0; // própria falha; b prova primeiro
      },
      { budgetMs: 1000, graceMs: 50, tickMs: 5 }
    );
    assert.equal(outcome.winnerIndex, 1);
    assert.deepEqual(outcome.provenOrder, [1, 2]);
    const ordered = orderSourcesAfterRace(
      ['BA', 'PA', 'PB'],
      ['IFRAME'],
      outcome
    );
    assert.deepEqual(ordered, ['PA', 'PB', 'IFRAME', 'BA']);
  });

  it('sem nenhuma provada, o iframe vem primeiro (fallback imediato)', async () => {
    const outcome = await raceResolvedVariants(['a', 'b'], async () => false, {
      budgetMs: 1000,
      tickMs: 5,
    });
    assert.equal(outcome.winnerIndex, null);
    assert.deepEqual(orderSourcesAfterRace(['A1', 'A2'], ['IFRAME'], outcome), [
      'IFRAME',
      'A1',
      'A2',
    ]);
  });

  it('sonda exige playlist #EXTM3U e segmento buscável pelo navegador', async () => {
    const okFetch = async (url: string) => {
      if (url.includes('stream=')) {
        return {
          ok: true,
          status: 200,
          url,
          text: async () => '#EXTM3U\nhttps://seg.example/1.ts\n',
          arrayBuffer: async () => new ArrayBuffer(0),
        };
      }
      return {
        ok: true,
        status: 206,
        url,
        text: async () => '',
        arrayBuffer: async () => new ArrayBuffer(1024),
      };
    };
    assert.equal(
      await probeResolvedVariant('https://app.example/api/embed-resolve?slug=x&stream=0', okFetch as never),
      true
    );
    // Segmento 403 (host ligado ao IP do resolvedor, caso A Fazenda).
    const blockedFetch = async (url: string) => {
      if (url.includes('stream=')) return okFetch(url);
      return {
        ok: false,
        status: 403,
        url,
        text: async () => '',
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    };
    assert.equal(
      await probeResolvedVariant('https://app.example/api/embed-resolve?slug=x&stream=0', blockedFetch as never),
      false
    );
  });
});

describe('1.3.2 — fallback limpo __play com sandbox sem popups', () => {
  it('só aceita __play do rdembed e sandbox não tem allow-popups', () => {
    assert.ok(validEmbedPlayUrl('https://v1.rdembed.online/__play/afazenda?pt=a&pc=b&ib=c'));
    assert.equal(validEmbedPlayUrl('https://v1.rdembed.online/afazenda'), null);
    assert.equal(validEmbedPlayUrl('https://example.invalid/__play/afazenda'), null);
    assert.equal(validEmbedPlayUrl(null), null);
    assert.equal(EMBED_FALLBACK_SANDBOX, 'allow-scripts allow-same-origin');
    assert.ok(!EMBED_FALLBACK_SANDBOX.includes('allow-popups'));
  });
});

describe('1.3.3 — regressão 1.3.2: sonda sem Range + token __play fresco', () => {
  it('sonda busca o segmento com GET simples, SEM Range (sem preflight)', async () => {
    const seen: Array<{ url: string; headers?: Record<string, string> }> = [];
    const fetchFn = async (url: string, init?: { headers?: Record<string, string> }) => {
      seen.push({ url, headers: init?.headers });
      if (url.includes('stream=')) {
        return {
          ok: true, status: 200, url,
          text: async () => '#EXTM3U\nhttps://stmv8.samcast.com.br/bandpa/seg.ts\n',
          arrayBuffer: async () => new ArrayBuffer(0),
        };
      }
      // Host tipo Band PA: GET simples 206/200 ACAO=*; com Range o
      // preflight não autoriza "range" e o navegador bloqueia.
      return {
        ok: true, status: 200, url,
        body: {
          getReader: () => ({
            read: async () => ({ done: false, value: { byteLength: 188 } }),
            cancel: async () => undefined,
          }),
        },
        text: async () => '',
        arrayBuffer: async () => new ArrayBuffer(188),
      };
    };
    assert.equal(
      await probeResolvedVariant(
        'https://app.example/api/embed-resolve?slug=bandba&stream=1',
        fetchFn as never
      ),
      true
    );
    const segCall = seen.find((c) => c.url.includes('samcast'));
    assert.ok(segCall, 'segmento foi buscado');
    assert.equal(segCall.headers?.Range, undefined, 'nunca Range na sonda');
    assert.equal(segCall.headers, undefined, 'GET simples, sem cabeçalhos');
  });

  it('fixture tipo Band: BA 403 (IP-bound), PA passa e ganha a corrida', async () => {
    const playlists: Record<string, string> = {
      'stream=0': '#EXTM3U\nhttps://xn--host.icu/docs/ambar/seg.woff\n',
      'stream=1': '#EXTM3U\nhttps://stmv8.samcast.com.br/bandpa/seg.ts\n',
      'stream=2': '#EXTM3U\nhttps://xn--host.buzz/docs/valente/seg.woff\n',
    };
    const fetchFn = async (url: string) => {
      const key = Object.keys(playlists).find((k) => url.includes(k));
      if (key) {
        return {
          ok: true, status: 200, url,
          text: async () => playlists[key],
          arrayBuffer: async () => new ArrayBuffer(0),
        };
      }
      if (url.includes('samcast')) {
        return {
          ok: true, status: 200, url,
          text: async () => '',
          arrayBuffer: async () => new ArrayBuffer(1024),
        };
      }
      return {
        ok: false, status: 403, url,
        text: async () => '',
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    };
    const urls = [0, 1, 2].map(
      (i) => `https://app.example/api/embed-resolve?slug=bandba&stream=${i}`
    );
    const outcome = await raceResolvedVariants(
      urls,
      (url) => probeResolvedVariant(url, fetchFn as never),
      { budgetMs: 2000, graceMs: 50, tickMs: 5 }
    );
    assert.equal(outcome.winnerIndex, 1, 'Band PA prova e toca');
    assert.deepEqual(
      orderSourcesAfterRace(['BA', 'PA', 'PB'], ['IFRAME'], outcome),
      ['PA', 'IFRAME', 'BA', 'PB']
    );
  });

  it('token __play velho é descartado — nunca renderiza __play morto', () => {
    const url = 'https://v1.rdembed.online/__play/globoba?pt=a&pc=b&ib=c';
    const issued = 1_000_000;
    assert.equal(validEmbedPlayUrl(url, issued, issued + 60_000), url);
    assert.equal(
      validEmbedPlayUrl(url, issued, issued + EMBED_PLAY_URL_MAX_AGE_MS + 1),
      null,
      'velho demais → iframe exterior, não 404'
    );
    assert.equal(validEmbedPlayUrl(null, issued, issued), null);
  });
});
