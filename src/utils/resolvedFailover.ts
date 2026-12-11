// ---------------------------------------------------------------------------
// SantsTV Pro Max 1.3.1 — failover rápido das fontes resolvidas do embed.
//
// Teste no aparelho (2026-12-11 08:50–08:55): a Band BA ficou ~90 s em
// "A ligar…" na fonte 1 antes de avançar, e a A Fazenda ficou ~2–3 min
// presa na fonte 1 de 9 sem avançar. Causas no caminho antigo:
//  - o watchdog geral é de 25 s e, a cada erro fatal, a MESMA fonte era
//    repetida uma vez (loadSource repõe openedAtRef) — só o ciclo
//    watchdog+repetição já soma ~50 s por variante;
//  - os retries internos do hls.js por omissão (manifest/frag com
//    maxRetry alto e timeouts de 10 s) adiam o erro fatal muito além
//    do watchdog, e um play() silenciado que resolve / timeupdate de
//    um stream preto marca a fonte como "arrancada", desarmando o
//    ramo "nunca arrancou" do watchdog.
// Correção: fonte resolvida tem um prazo DURO de 12 s desde o início
// do carregamento para mostrar progresso real (currentTime a avançar
// além de 0,5 s). Sem progresso: avança JÁ para a próxima variante —
// sem repetição da mesma fonte, sem proxy — até esgotar as resolvidas
// e cair no iframe embed (com o aviso existente). O hls.js das fontes
// resolvidas usa retries curtos para o erro fatal também chegar cedo.
// ---------------------------------------------------------------------------

import type { StreamSource } from '../types/media';
import { embedResolveSlugFor } from './embedResolve';

/** Prazo duro de uma fonte resolvida até ao primeiro progresso real. */
export const RESOLVED_SOURCE_BUDGET_MS = 12000;

/** Retries curtos do hls.js para fontes resolvidas (erro fatal cedo). */
export const RESOLVED_HLS_CONFIG = {
  manifestLoadingTimeOut: 6000,
  manifestLoadingMaxRetry: 1,
  manifestLoadingRetryDelay: 500,
  levelLoadingTimeOut: 6000,
  levelLoadingMaxRetry: 1,
  levelLoadingRetryDelay: 500,
  fragLoadingTimeOut: 8000,
  fragLoadingMaxRetry: 2,
  fragLoadingRetryDelay: 500,
} as const;

export function isResolvedEmbedSource(source: StreamSource | undefined | null): boolean {
  return Boolean(source?.resolvedEmbed);
}

export type ResolvedAdvanceAction = 'wait' | 'next' | 'exhausted';

export interface ResolvedAdvanceDecision {
  action: ResolvedAdvanceAction;
  /** Índice seguinte quando action === 'next'. */
  nextIndex: number | null;
}

/**
 * Decisão do prazo duro: com progresso real, ou dentro do orçamento,
 * espera; sem progresso e orçamento esgotado, avança para a próxima
 * fonte (variante resolvida seguinte ou, no fim delas, o iframe
 * embed); sem mais fontes, esgotado (cartão de erro).
 */
export function resolvedAdvanceDecision(input: {
  index: number;
  total: number;
  elapsedMs: number;
  hasRealProgress: boolean;
  budgetMs?: number;
}): ResolvedAdvanceDecision {
  const budget = input.budgetMs ?? RESOLVED_SOURCE_BUDGET_MS;
  if (input.hasRealProgress || input.elapsedMs < budget) {
    return { action: 'wait', nextIndex: null };
  }
  if (input.index + 1 < input.total) {
    return { action: 'next', nextIndex: input.index + 1 };
  }
  return { action: 'exhausted', nextIndex: null };
}

/** Texto honesto enquanto o failover percorre as variantes. */
export function tryingSourceStatus(index: number, total: number): string {
  return `A tentar fonte ${index + 1} de ${total}…`;
}

// --- Mini player -------------------------------------------------------------
// Ao fechar o ecrã inteiro, o mini player recebia a primeira fonte crua
// do canal — para um canal só-embed isso é o iframe rdembed, que volta a
// pedir toque no play (teste 2026-12-11). O plano do mini player para
// esses canais é resolver o embed outra vez (tokens frescos) e tocar a
// variante resolvida no próprio <video>; o iframe só entra se a
// resolução falhar. Canais com link direto continuam no vídeo direto.

export type MiniPlaybackPlan =
  | { kind: 'resolved'; slug: string }
  | { kind: 'video'; url: string }
  | { kind: 'iframe'; url: string }
  | { kind: 'none' };

export function miniPlaybackPlan(sources: StreamSource[] | undefined | null): MiniPlaybackPlan {
  const list = sources || [];
  const slug = embedResolveSlugFor(list);
  if (slug) return { kind: 'resolved', slug };
  const first = list[0];
  if (!first?.url) return { kind: 'none' };
  return first.kind === 'iframe'
    ? { kind: 'iframe', url: first.url }
    : { kind: 'video', url: first.url };
}

// --- 1.3.2: corrida de sondas + fotograma visível + fallback limpo --------
// Reteste no aparelho (2026-12-11 09:00–09:03, 1.3.1): a Band BA saiu da
// BA e só mostrou imagem ~65 s depois (Band PA, sequencial 12 s/variante);
// a A Fazenda percorreu as fontes e ficou PRESA na fonte 7 >90 s, preta,
// sem nunca cair no embed. Causa do travamento: o onTimeUpdate marcava
// "progresso real" e LIMPAVA o prazo duro só com currentTime > 0,5 — um
// stream preto que avança (slate/áudio) desarma o deadline para sempre e
// satisfaz o watchdog. Correções:
//  1. Progresso real = fotograma VISÍVEL não-preto amostrado do <video>
//     (canvas; MSE não contamina; se o canvas estiver contaminado ou não
//     houver como amostrar, aceita-se o avanço — não se inventa falha).
//     timeupdate/play() silenciado NUNCA limpam o prazo duro.
//  2. Corrida: sondar TODAS as variantes em paralelo (playlist via
//     resolvedor + primeiro segmento direto do navegador, Range curto) e
//     tocar a primeira que provar segmento acessível, com uma janela de
//     graça para a variante própria do canal (Band BA fica BA se a BA
//     provar dentro da graça). Evidência curl 2026-12-11: os hosts de
//     segmento da A Fazenda (CDN punycode .buzz/.icu) devolvem 403 fora
//     do IP do resolvedor em TODAS as variantes — a sonda no navegador
//     deteta isso em segundos e cai no fallback limpo, em vez de
//     percorrer 8×12 s; Band PA/PE estão em hosts abertos (206).
//  3. Fallback limpo: iframe direto ao __play do rdembed (sem a página
//     exterior da camada de clique do anúncio), com
//     sandbox="allow-scripts allow-same-origin" e SEM allow-popups — o
//     anti-sandbox do rdembed está na página exterior (nunca mostrada) e
//     o detectSandbox do penterosa olha para o frameElement imediato
//     (o iframe dentro do __play, sem atributo sandbox). Não provado sem
//     navegador: se o __play não carregar em 8 s, volta ao iframe
//     exterior sem sandbox de sempre. Este fallback continua a precisar
//     de um toque no play dentro do embed — não é autoplay.

export const RACE_BUDGET_MS = 12000;
export const OWN_VARIANT_GRACE_MS = 3000;
export const PROBE_PLAYLIST_TIMEOUT_MS = 8000;
export const PROBE_SEGMENT_TIMEOUT_MS = 5000;
/** Variantes provadas que o avanço automático tenta no player. */
export const MAX_AUTO_RESOLVED_ATTEMPTS = 3;
export const EMBED_PLAY_LOAD_TIMEOUT_MS = 8000;
export const EMBED_FALLBACK_SANDBOX = 'allow-scripts allow-same-origin';

/**
 * Pior caso até ao fallback embed (ms), desde o toque: resolução +
 * corrida + tentativas no player. Limitado por construção — nunca um
 * ecrã preto indefinido.
 */
export function worstCaseToEmbedFallbackMs(resolveTimeoutMs: number): number {
  return (
    resolveTimeoutMs +
    RACE_BUDGET_MS +
    MAX_AUTO_RESOLVED_ATTEMPTS * RESOLVED_SOURCE_BUDGET_MS
  );
}

/** Pixels (RGBA) todos ~pretos? Limiar baixo: um logo/letreiro passa. */
export function isBlackFramePixels(data: ArrayLike<number>, threshold = 12): boolean {
  if (!data || data.length < 4) return true;
  for (let i = 0; i + 2 < data.length; i += 4) {
    if (data[i] > threshold || data[i + 1] > threshold || data[i + 2] > threshold) {
      return false;
    }
  }
  return true;
}

interface VideoFrameLike {
  videoWidth: number;
  videoHeight: number;
  readyState: number;
}

/**
 * O <video> mostra um fotograma não-preto AGORA?
 * - sem dimensões/readyState: false (ainda não há imagem);
 * - canvas contaminado (cross-origin sem CORS) ou sem canvas: true
 *   (não dá para provar preto — não se declara falha inventada).
 */
export function hasVisibleFrame(
  video: VideoFrameLike | null | undefined,
  makeCanvas?: () => {
    width: number;
    height: number;
    getContext(kind: '2d'): {
      drawImage(source: unknown, x: number, y: number, w: number, h: number): void;
      getImageData(x: number, y: number, w: number, h: number): { data: ArrayLike<number> };
    } | null;
  } | null
): boolean {
  if (!video || video.videoWidth <= 0 || video.videoHeight <= 0 || video.readyState < 2) {
    return false;
  }
  try {
    const canvas = makeCanvas
      ? makeCanvas()
      : typeof document !== 'undefined'
        ? document.createElement('canvas')
        : null;
    if (!canvas) return true;
    canvas.width = 32;
    canvas.height = 18;
    const ctx = canvas.getContext('2d');
    if (!ctx) return true;
    ctx.drawImage(video as unknown as CanvasImageSource, 0, 0, 32, 18);
    const pixels = ctx.getImageData(0, 0, 32, 18).data;
    return !isBlackFramePixels(pixels);
  } catch {
    return true;
  }
}

/** Primeira linha de segmento/variante de uma playlist HLS, absolutizada. */
export function firstPlaylistEntry(playlistText: string, baseUrl: string): string | null {
  for (const raw of String(playlistText || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    try {
      return new URL(line, baseUrl).toString();
    } catch {
      // Base relativa (playlist da mesma origem): resolver contra a
      // página atual. No navegador res.url já vem absoluto.
      try {
        const origin = (globalThis as { location?: { href: string } }).location?.href;
        return origin ? new URL(line, new URL(baseUrl, origin)).toString() : null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

export interface ProbeResult {
  index: number;
  ok: boolean;
  /** ms desde o início da corrida até esta sonda concluir. */
  elapsedMs: number;
}

type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> }
) => Promise<{
  ok: boolean;
  status: number;
  url?: string;
  body?: {
    getReader(): {
      read(): Promise<{ done: boolean; value?: { byteLength: number } }>;
      cancel(): Promise<void>;
    };
  } | null;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

async function fetchWithTimeout(
  fetchFn: FetchLike,
  url: string,
  timeoutMs: number,
  headers?: Record<string, string>
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { signal: controller.signal, headers });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sonda uma variante: playlist (via resolvedor, mesma origem) tem de
 * responder #EXTM3U e o PRIMEIRO segmento tem de ser buscável DIRETAMENTE
 * pelo navegador, EXATAMENTE como o hls.js o busca: GET simples, SEM
 * cabeçalho Range. A 1.3.2 usava Range: bytes=0-65535 — isso torna o
 * pedido não-simples e dispara preflight CORS; o host aberto da Band PA
 * (stmv8.samcast.com.br, segmento 206 ACAO=*) responde ao preflight com
 * Access-Control-Allow-Headers SEM "range", o navegador bloqueia a
 * sonda e a Band perdeu a variante que tocava em 1.3.1 (verificado por
 * curl 2026-12-11). Sem Range não há preflight; lê-se só o primeiro
 * pedaço do corpo e cancela-se, para não gastar banda. Playlist
 * master desce um nível.
 */
export async function probeResolvedVariant(
  url: string,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
  timeouts: { playlistMs?: number; segmentMs?: number } = {}
): Promise<boolean> {
  const playlistMs = timeouts.playlistMs ?? PROBE_PLAYLIST_TIMEOUT_MS;
  const segmentMs = timeouts.segmentMs ?? PROBE_SEGMENT_TIMEOUT_MS;
  try {
    let playlistUrl = url;
    for (let depth = 0; depth < 2; depth++) {
      const res = await fetchWithTimeout(fetchFn, playlistUrl, playlistMs);
      if (!res.ok) return false;
      const text = await res.text();
      if (!text.includes('#EXTM3U')) return false;
      const entry = firstPlaylistEntry(text, res.url || playlistUrl);
      if (!entry) return false;
      if (/\.m3u8(\?|$)/i.test(entry) && depth === 0) {
        playlistUrl = entry;
        continue;
      }
      // GET simples, sem Range (ver acima: Range = preflight = sonda
      // bloqueada em hosts que o hls.js toca sem problema).
      const seg = await fetchWithTimeout(fetchFn, entry, segmentMs);
      if (!seg.ok && seg.status !== 206) return false;
      const reader = seg.body?.getReader?.();
      if (reader) {
        try {
          const first = await reader.read();
          return Boolean(first.value && first.value.byteLength > 0);
        } finally {
          void reader.cancel().catch(() => undefined);
        }
      }
      const body = await seg.arrayBuffer();
      return body.byteLength > 0;
    }
    return false;
  } catch {
    return false;
  }
}

export interface RaceOutcome {
  /** Índice (na lista resolvida) da variante vencedora, ou null. */
  winnerIndex: number | null;
  /**
   * Ordem para o player: vencedora, outras provadas (até
   * MAX_AUTO_RESOLVED_ATTEMPTS no avanço automático), depois o resto
   * na ordem original (só via troca manual, depois do iframe).
   */
  provenOrder: number[];
  results: ProbeResult[];
}

/**
 * Decisão pura da corrida num instante: a variante própria (índice 0)
 * ganha assim que provar; outra variante só ganha se a própria já
 * falhou ou se a janela de graça desde a primeira prova expirou.
 */
export function raceDecision(input: {
  results: ProbeResult[];
  total: number;
  elapsedMs: number;
  budgetMs?: number;
  graceMs?: number;
}): { done: boolean; winnerIndex: number | null } {
  const budget = input.budgetMs ?? RACE_BUDGET_MS;
  const grace = input.graceMs ?? OWN_VARIANT_GRACE_MS;
  const own = input.results.find((r) => r.index === 0);
  if (own?.ok) return { done: true, winnerIndex: 0 };
  const successes = input.results
    .filter((r) => r.ok)
    .sort((a, b) => a.elapsedMs - b.elapsedMs);
  const allDone = input.results.length >= input.total;
  if (successes.length) {
    const first = successes[0];
    if (own && !own.ok) return { done: true, winnerIndex: first.index };
    if (input.elapsedMs - first.elapsedMs >= grace) {
      return { done: true, winnerIndex: first.index };
    }
    if (allDone || input.elapsedMs >= budget) {
      return { done: true, winnerIndex: first.index };
    }
    return { done: false, winnerIndex: null };
  }
  if (allDone || input.elapsedMs >= budget) return { done: true, winnerIndex: null };
  return { done: false, winnerIndex: null };
}

/**
 * Corre as sondas em paralelo e decide dentro do orçamento. As sondas
 * que ficarem pendentes são abandonadas (os timeouts internos tratam
 * delas); nunca espera além de budgetMs (+ um tick).
 */
export async function raceResolvedVariants(
  urls: string[],
  probeFn: (url: string, index: number) => Promise<boolean> = (url) =>
    probeResolvedVariant(url),
  options: { budgetMs?: number; graceMs?: number; tickMs?: number } = {}
): Promise<RaceOutcome> {
  const budget = options.budgetMs ?? RACE_BUDGET_MS;
  const tick = options.tickMs ?? 100;
  const startedAt = Date.now();
  const results: ProbeResult[] = [];
  if (!urls.length) return { winnerIndex: null, provenOrder: [], results };
  urls.forEach((url, index) => {
    void probeFn(url, index)
      .then((ok) => {
        results.push({ index, ok, elapsedMs: Date.now() - startedAt });
      })
      .catch(() => {
        results.push({ index, ok: false, elapsedMs: Date.now() - startedAt });
      });
  });
  let winnerIndex: number | null = null;
  for (;;) {
    const elapsedMs = Date.now() - startedAt;
    const decision = raceDecision({
      results,
      total: urls.length,
      elapsedMs,
      budgetMs: budget,
      graceMs: options.graceMs,
    });
    if (decision.done) {
      winnerIndex = decision.winnerIndex;
      break;
    }
    await new Promise((r) => setTimeout(r, tick));
  }
  const successes = results
    .filter((r) => r.ok)
    .sort((a, b) => a.elapsedMs - b.elapsedMs)
    .map((r) => r.index);
  const provenOrder: number[] = [];
  if (winnerIndex !== null) provenOrder.push(winnerIndex);
  for (const i of successes) if (!provenOrder.includes(i)) provenOrder.push(i);
  return { winnerIndex, provenOrder, results: [...results] };
}

/**
 * Reordena as fontes resolvidas depois da corrida: provadas primeiro
 * (máx. MAX_AUTO_RESOLVED_ATTEMPTS no caminho automático), depois o
 * iframe embed, depois as restantes (troca manual). Sem nenhuma
 * provada, o iframe vem primeiro — fallback imediato, sem percorrer
 * variantes mortas no player.
 */
export function orderSourcesAfterRace<T>(
  resolved: T[],
  iframeSources: T[],
  outcome: RaceOutcome
): T[] {
  const proven = outcome.provenOrder.slice(0, MAX_AUTO_RESOLVED_ATTEMPTS);
  const provenSet = new Set(proven);
  const rest = resolved.filter((_, i) => !provenSet.has(i));
  return [
    ...proven.map((i) => resolved[i]),
    ...iframeSources,
    ...rest,
  ];
}

/** Idade máxima do token __play do fallback (uso único, ~10 min). */
export const EMBED_PLAY_URL_MAX_AGE_MS = 240000;

/**
 * URL __play válida para o fallback limpo (só rdembed, só /__play/).
 * Com issuedAtMs, um token velho demais é descartado (null) e o
 * cliente usa o iframe exterior — nunca um __play morto/404. O token
 * tem de ser FRESCO e não usado: o resolvedor devolve um novo no fim
 * da cadeia (o que ele próprio consumiu daria 404 — regressão 1.3.2).
 */
export function validEmbedPlayUrl(
  url: string | null | undefined,
  issuedAtMs?: number | null,
  nowMs: number = Date.now()
): string | null {
  const raw = String(url || '').trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== 'v1.rdembed.online') return null;
    if (!parsed.pathname.startsWith('/__play/')) return null;
    if (
      typeof issuedAtMs === 'number' &&
      issuedAtMs > 0 &&
      nowMs - issuedAtMs > EMBED_PLAY_URL_MAX_AGE_MS
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
