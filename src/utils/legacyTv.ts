// ---------------------------------------------------------------------------
// Versão legacy para TV Samsung Tizen 5.5 (Chromium ~M63), servida isolada
// em santstv-pro-max-tv.vercel.app pelo build `npm run build:legacy`.
//
// `isLegacyTv` só é true nesse build: o esbuild define
// __SANTS_LEGACY_TV__=true; no site principal (Vite) e nos testes (tsx) o
// identificador não existe e o typeof devolve 'undefined' → false. Todas as
// adaptações de desempenho da TV passam por esta flag, para o comportamento
// do site principal ficar intacto.
// ---------------------------------------------------------------------------

import type HlsStatic from 'hls.js';

declare const __SANTS_LEGACY_TV__: boolean | undefined;
declare const __SANTS_LEGACY_HLS_PARTS__: string[] | undefined;

export const isLegacyTv =
  typeof __SANTS_LEGACY_TV__ !== 'undefined' && __SANTS_LEGACY_TV__ === true;

export type HlsClass = typeof HlsStatic;

/**
 * Configuração do hls.js. Fora da TV legacy é exatamente a de sempre
 * (só maxBufferLength). Na TV (CPU fraca, internet roteada do celular,
 * painel HD) os padrões do hls.js são otimistas demais: arrancava em
 * qualidade alta para a ligação, enchia buffer de 60 MB e cada
 * segmento pendurado esperava 20 s × 6 tentativas — "transmissão
 * muito lenta"/a travar. Aqui: estimativa inicial baixa (arranca em
 * qualidade baixa e sobe se a rede aguentar), teto pela tamanho do
 * player, buffer menor, mais margem ao vivo e timeouts que recuperam
 * em vez de ficar pendurados.
 */
export function hlsConfigForDevice(maxBufferLength: number) {
  if (!isLegacyTv) return { maxBufferLength };
  return {
    maxBufferLength: Math.min(maxBufferLength, 20),
    maxMaxBufferLength: 45,
    maxBufferSize: 24 * 1000 * 1000,
    capLevelToPlayerSize: true,
    abrEwmaDefaultEstimate: 350000,
    abrBandWidthFactor: 0.85,
    abrBandWidthUpFactor: 0.6,
    liveSyncDurationCount: 4,
    liveMaxLatencyDurationCount: 12,
    fragLoadingTimeOut: 15000,
    fragLoadingMaxRetry: 4,
    fragLoadingRetryDelay: 1000,
    manifestLoadingTimeOut: 12000,
    manifestLoadingMaxRetry: 3,
    levelLoadingTimeOut: 12000,
    levelLoadingMaxRetry: 3,
  };
}

let hlsPromise: Promise<HlsClass> | null = null;

/**
 * hls.js (~594 KB) fora do bundle inicial em todo o lado:
 * - TV legacy: a biblioteca real vem num bundle separado, partido em
 *   ficheiros de texto ≤92,5 KB (limite do conector de deploy), buscado
 *   só no primeiro play — ou em segundo plano via preloadHls(). O
 *   import dinâmico abaixo resolve para um stub no esbuild legacy
 *   (alias) e nunca é executado nesse caminho.
 * - Site principal: import dinâmico — o Vite põe o hls.js num chunk
 *   próprio, fora do arranque; preloadHls() em tempo livre (ou o
 *   primeiro toque/foco num canal) traz esse chunk antes do play, para
 *   o play continuar instantâneo.
 */
export function loadHls(): Promise<HlsClass> {
  if (!hlsPromise) {
    hlsPromise = (
      isLegacyTv
        ? loadLegacyHlsParts()
        : import('hls.js').then((mod) => mod.default as HlsClass)
    ).catch((err) => {
      // Falha de rede no primeiro play não pode envenenar os próximos:
      // limpa a promessa para a tentativa seguinte voltar a buscar.
      hlsPromise = null;
      throw err;
    });
  }
  return hlsPromise;
}

/** Pré-carrega o hls.js em segundo plano (nunca bloqueia). */
export function preloadHls(): void {
  void loadHls().catch(() => undefined);
}

async function loadLegacyHlsParts(): Promise<HlsClass> {
  const parts =
    typeof __SANTS_LEGACY_HLS_PARTS__ !== 'undefined' ? __SANTS_LEGACY_HLS_PARTS__ : undefined;
  if (!parts || !parts.length) {
    throw new Error('hls.js legacy: partes não definidas no build');
  }
  const chunks = await Promise.all(
    parts.map(async (url) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`hls.js legacy: falha ao carregar ${url}`);
      return response.text();
    })
  );
  const code = chunks.join('');
  const win = window as unknown as { Hls?: HlsClass };
  if (!win.Hls) {
    try {
      const blob = new Blob([code], { type: 'text/javascript' });
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = URL.createObjectURL(blob);
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('hls.js legacy: erro no script'));
        document.body.appendChild(script);
      });
    } catch {
      // Blob URL bloqueado no navegador da TV: eval global como reserva.
      (0, eval)(code);
    }
  }
  if (!win.Hls) throw new Error('hls.js legacy: window.Hls não definido após carregar');
  return win.Hls;
}
