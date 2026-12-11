import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  audioRecentlyUnlocked,
  resetAudioUnlockForTests,
  unlockAudioOnTap,
  type AudioContextLike,
  type PrimeVideoLike,
} from './audioUnlock';

function fakeEnv(events: string[]) {
  const ctx: AudioContextLike = {
    state: 'suspended',
    sampleRate: 44100,
    destination: {},
    resume: async () => {
      events.push('ctx.resume');
      ctx.state = 'running';
    },
    createBuffer: () => ({}),
    createBufferSource: () => ({
      buffer: null,
      connect: () => events.push('src.connect'),
      start: () => events.push('src.start'),
    }),
  };
  const prime: PrimeVideoLike = {
    muted: true,
    playsInline: false,
    preload: '',
    src: '',
    play: async () => {
      events.push(`prime.play muted=${prime.muted}`);
    },
    pause: () => events.push('prime.pause'),
    removeAttribute: () => undefined,
    load: () => undefined,
  };
  return {
    createAudioContext: () => {
      events.push('ctx.create');
      return ctx;
    },
    createPrimeVideo: () => prime,
  };
}

describe('desbloqueio de áudio no toque (1.3.1)', () => {
  it('corre sincronamente no handler do toque, antes de qualquer await', () => {
    resetAudioUnlockForTests();
    const events: string[] = [];
    // Sem await nenhum: quando unlockAudioOnTap devolve, o contexto já
    // foi criado/retomado e o prime já foi pedido — é essa sincronia
    // dentro do gesto que autoriza o som do play() posterior.
    const ok = unlockAudioOnTap(fakeEnv(events));
    assert.equal(ok, true);
    assert.deepEqual(events.slice(0, 4), [
      'ctx.create',
      'ctx.resume',
      'src.connect',
      'src.start',
    ]);
    assert.ok(events.some((e) => e === 'prime.play muted=false'));
    assert.equal(audioRecentlyUnlocked(), true);
  });

  it('reutiliza o mesmo AudioContext nos toques seguintes', () => {
    resetAudioUnlockForTests();
    const events: string[] = [];
    const env = fakeEnv(events);
    unlockAudioOnTap(env);
    unlockAudioOnTap(env);
    assert.equal(events.filter((e) => e === 'ctx.create').length, 1);
  });

  it('sem Web Audio nem vídeo de prime não lança e devolve false', () => {
    resetAudioUnlockForTests();
    const ok = unlockAudioOnTap({
      createAudioContext: () => null,
      createPrimeVideo: () => null,
    });
    assert.equal(ok, false);
    assert.equal(audioRecentlyUnlocked(), false);
  });
});
