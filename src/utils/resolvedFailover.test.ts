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

describe('mini player com fonte resolvida (1.3.1)', () => {
  it('canal só-embed: plano é resolver, não o iframe que pede play', () => {
    const sources: StreamSource[] = [
      {
        url: 'https://v1.rdembed.online/afazenda',
        kind: 'iframe',
        resolveSlug: 'afazenda',
        label: 'A Fazenda',
      },
    ];
    assert.deepEqual(miniPlaybackPlan(sources), { kind: 'resolved', slug: 'afazenda' });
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
