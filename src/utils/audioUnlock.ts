// ---------------------------------------------------------------------------
// SantsTV Pro Max 1.3.1 — desbloqueio de áudio no toque do canal.
//
// O toque no canal é um gesto do utilizador, mas a resolução do embed
// (e qualquer await do playItem) é assíncrona: quando o play() do
// <video> finalmente corre, a ativação transitória do gesto já expirou
// e o navegador só deixa arrancar silenciado ("Ativar som" no teste de
// 2026-12-11, mesmo no SporTV direto). Correção: desbloquear o áudio
// SINCRONAMENTE dentro do handler do toque, antes de qualquer await —
// criar/retomar um AudioContext e tocar um buffer silencioso nele, e
// fazer prime de um <video> oculto sem som de origem (play() com som
// dentro do gesto). Com o contexto de áudio a correr e um elemento de
// media já autorizado pelo gesto, o play() posterior do player tem a
// melhor hipótese de arrancar COM som; se o navegador mesmo assim
// bloquear, mantém-se o fallback silenciado + "Ativar som"
// (src/utils/videoAutoplay.ts). Isto NÃO prova som — só o reteste no
// aparelho confirma.
// ---------------------------------------------------------------------------

export interface AudioContextLike {
  state: string;
  resume(): Promise<void>;
  createBuffer(channels: number, length: number, sampleRate: number): unknown;
  createBufferSource(): {
    buffer: unknown;
    connect(destination: unknown): void;
    start(): void;
  };
  destination: unknown;
  sampleRate: number;
}

export interface PrimeVideoLike {
  muted: boolean;
  playsInline: boolean;
  preload: string;
  src: string;
  play(): Promise<void>;
  pause(): void;
  removeAttribute(name: string): void;
  load(): void;
}

export interface AudioUnlockEnv {
  createAudioContext?: () => AudioContextLike | null;
  createPrimeVideo?: () => PrimeVideoLike | null;
}

// WAV silencioso mínimo (44 bytes de cabeçalho, 0 amostras úteis):
// serve só para o play() dentro do gesto autorizar media com som.
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';

let sharedContext: AudioContextLike | null = null;
let unlockedAt = 0;

function defaultAudioContext(): AudioContextLike | null {
  try {
    const Ctor =
      (globalThis as { AudioContext?: unknown; webkitAudioContext?: unknown }).AudioContext ||
      (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext;
    if (typeof Ctor !== 'function') return null;
    return new (Ctor as new () => AudioContextLike)();
  } catch {
    return null;
  }
}

function defaultPrimeVideo(): PrimeVideoLike | null {
  try {
    if (typeof document === 'undefined') return null;
    return document.createElement('video') as unknown as PrimeVideoLike;
  } catch {
    return null;
  }
}

/**
 * Desbloqueia o áudio. TEM de ser chamado sincronamente no handler do
 * toque (antes de qualquer await) — é essa sincronia que o teste de
 * regressão fixa. Nunca lança; devolve true se conseguiu retomar o
 * contexto / fazer prime do vídeo dentro do gesto.
 */
export function unlockAudioOnTap(env: AudioUnlockEnv = {}): boolean {
  let ok = false;
  try {
    if (!sharedContext) {
      sharedContext = (env.createAudioContext || defaultAudioContext)();
    }
    const ctx = sharedContext;
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
      const source = ctx.createBufferSource();
      source.buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      source.connect(ctx.destination);
      source.start();
      ok = true;
    }
  } catch {
    // Sem Web Audio: o prime do vídeo abaixo ainda pode autorizar.
  }
  try {
    const prime = (env.createPrimeVideo || defaultPrimeVideo)();
    if (prime) {
      prime.muted = false;
      prime.playsInline = true;
      prime.preload = 'auto';
      prime.src = SILENT_WAV_DATA_URI;
      const played = prime.play();
      if (played && typeof played.catch === 'function') {
        void played
          .then(() => {
            prime.pause();
            prime.removeAttribute('src');
            prime.load();
          })
          .catch(() => undefined);
      }
      ok = true;
    }
  } catch {
    // Prime falhou: fica o AudioContext (ou o fallback silenciado).
  }
  if (ok) unlockedAt = Date.now();
  return ok;
}

/** O desbloqueio correu há pouco (mesma sessão de toque)? */
export function audioRecentlyUnlocked(now: number = Date.now()): boolean {
  return unlockedAt > 0 && now - unlockedAt < 30000;
}

/** Só para testes: repõe o estado partilhado. */
export function resetAudioUnlockForTests(): void {
  sharedContext = null;
  unlockedAt = 0;
}
