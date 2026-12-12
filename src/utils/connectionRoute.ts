// ---------------------------------------------------------------------------
// SantsTV Pro Max — contorno de redes que bloqueiam os hosts de conteúdo
//
// Algumas redes (ISP/operadora, Wi-Fi de escola/trabalho, filtro DNS)
// bloqueiam os hosts dos canais/filmes/séries e das listas: o direto
// falha (DNS, 403 de página de bloqueio) ou fica pendurado sem
// responder. O contorno é o proxy do próprio app (/api/proxy): o
// servidor resolve o DNS e busca o conteúdo, e a rede do espectador só
// fala com o domínio do app. Se a rede bloquear o próprio domínio do
// app, nada dentro da página resolve — isso é dito em Configurações.
//
// Modos (Configurações › Conexão):
//  - 'auto' (padrão): direto primeiro (mais rápido, sem gastar o
//    servidor); se o direto falhar ou ficar pendurado, repete pelo
//    servidor. Quem já funcionava direto continua direto.
//  - 'server': listas e reprodução sempre pelo servidor — para redes
//    que já se sabe que bloqueiam. Começa um pouco mais devagar e
//    filmes inteiros passam pelo servidor (mais pesado).
//  - 'direct': nunca pelo servidor, exceto o que já exigia proxy
//    (fontes http e https protegidas com referer/agente).
//
// Memória da sessão: quando o direto falha e o servidor funciona para
// um host, esse host passa a ir primeiro pelo servidor até fechar o
// app — cada canal/filme seguinte não paga outra vez a falha. Na
// abertura seguinte volta a tentar direto primeiro (a rede pode ter
// mudado). Se um host memorizado voltar a funcionar direto, esquece-se.
// ---------------------------------------------------------------------------

import {
  buildProxyUrl,
  extractProxiedUrl,
  isHttpsUrl,
  needsProxyForSource,
} from './streamProxy';

export type ConnectionMode = 'auto' | 'server' | 'direct';

export const CONNECTION_MODE_STORAGE_KEY = 'santstv-connection-mode-v1';

/**
 * Tempo sem qualquer resposta (cabeçalhos) para considerar o direto
 * pendurado numa busca de lista e passar ao servidor. Redes que
 * bloqueiam costumam pendurar a ligação em vez de recusar; sem este
 * limite, a primeira carga esperava o timeout inteiro (12-20 s).
 * Cabeçalhos a chegar dentro do limite = ligação viva; o corpo pode
 * demorar o timeout normal (fichas.txt tem 3,3 MB).
 */
export const FETCH_CONNECT_TIMEOUT_MS = 5000;

/**
 * Tempo sem arrancar (sem imagem) para trocar uma fonte direta
 * pendurada pela mesma fonte pelo servidor, sem esperar o watchdog
 * inteiro (25 s). Um arranque genuinamente lento que já recebeu dados
 * (readyState/duração) não é trocado — só o silêncio total.
 */
export const EARLY_PROXY_SWITCH_MS = 8000;

export function normalizeConnectionMode(raw: unknown): ConnectionMode {
  const value = String(raw || '')
    .trim()
    .toLowerCase();
  if (value === 'server' || value === 'direct' || value === 'auto') return value;
  return 'auto';
}

function readStoredMode(): ConnectionMode {
  try {
    return normalizeConnectionMode(globalThis.localStorage?.getItem(CONNECTION_MODE_STORAGE_KEY));
  } catch {
    return 'auto';
  }
}

let currentMode: ConnectionMode = readStoredMode();

/** Hosts (hostname) em que o direto falhou e o servidor funcionou nesta sessão. */
const proxyPreferredHosts = new Set<string>();

export function getConnectionMode(): ConnectionMode {
  return currentMode;
}

/** Muda o modo e guarda-o no dispositivo (sobrevive a fechar o app). */
export function setConnectionMode(mode: ConnectionMode): void {
  currentMode = normalizeConnectionMode(mode);
  try {
    globalThis.localStorage?.setItem(CONNECTION_MODE_STORAGE_KEY, currentMode);
  } catch {
    // Sem storage (modo privado etc.): o modo vale para a sessão.
  }
}

function hostOf(url: string | null | undefined): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  const target = extractProxiedUrl(raw) || raw;
  try {
    return new URL(target).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/** O direto falhou e o servidor funcionou para este host: memorizar. */
export function noteProxyBypassWorked(url: string | null | undefined): void {
  const host = hostOf(url);
  if (host) proxyPreferredHosts.add(host);
}

/** O direto voltou a funcionar para um host memorizado: esquecer. */
export function forgetProxyPreference(url: string | null | undefined): void {
  const host = hostOf(url);
  if (host) proxyPreferredHosts.delete(host);
}

export function shouldPreferProxyForUrl(url: string | null | undefined): boolean {
  const host = hostOf(url);
  return Boolean(host && proxyPreferredHosts.has(host));
}

/** Só para testes: limpa modo e memória da sessão. */
export function resetConnectionRouteForTests(mode: ConnectionMode = 'auto'): void {
  currentMode = mode;
  proxyPreferredHosts.clear();
}

// ---------------------------------------------------------------------------
// Planos de rota
// ---------------------------------------------------------------------------

/** Rota de uma busca de lista/catálogo. */
export type FetchRoute = 'direct' | 'proxy';

/**
 * Ordem de rotas para buscar um URL de lista/catálogo/EPG/addon:
 *  - URL relativa ou do próprio site: direto (já é o servidor do app);
 *  - http: proxy em qualquer modo (fetch http numa página https é
 *    bloqueado pelo navegador — caso que já exigia proxy);
 *  - modo 'server': só proxy; modo 'direct': só direto;
 *  - 'auto': direto → proxy, ou proxy → direto se o host está
 *    memorizado como bloqueado nesta sessão.
 */
export function fetchRoutePlan(
  url: string,
  mode: ConnectionMode = currentMode,
  preferProxy: boolean = shouldPreferProxyForUrl(url)
): FetchRoute[] {
  const raw = String(url || '').trim();
  if (!raw) return ['direct'];
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return ['direct']; // relativa: próprio site
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ['direct'];
  try {
    const origin = globalThis.location?.origin;
    if (origin && parsed.origin === origin) return ['direct'];
  } catch {
    // sem location (testes): segue o plano normal
  }
  if (parsed.protocol === 'http:') return ['proxy'];
  if (mode === 'server') return ['proxy'];
  if (mode === 'direct') return ['direct'];
  return preferProxy ? ['proxy', 'direct'] : ['direct', 'proxy'];
}

/**
 * Rota de uma tentativa de reprodução:
 *  - 'direct': fonte https simples pedida direto ao CDN;
 *  - 'proxy': proxy obrigatório de sempre (http ou https protegida);
 *  - 'bypass': contorno pelo servidor com segmentos forçados (`via=1`).
 */
export type SourceRoute = 'direct' | 'proxy' | 'bypass';

export interface RoutableSource {
  url?: string | null;
  referer?: string;
  userAgent?: string;
  kind?: string;
}

/**
 * Verdadeiro quando uma fonte pode ser contornada pelo servidor:
 * https simples (canais HLS e mp4 de filmes/séries — o mp4 também,
 * o proxy transmite com Range). Fontes http/protegidas já vão pelo
 * proxy; o contorno delas é forçar os segmentos (ver sourceRoutePlan).
 */
export function canBypassViaProxy(source: RoutableSource | null | undefined): boolean {
  if (!source) return false;
  return isHttpsUrl(source.url) && !needsProxyForSource(source);
}

/**
 * Ordem de rotas a tentar para uma fonte, antes de passar à próxima:
 *  - http/protegida: proxy normal → contorno com segmentos forçados
 *    (a rede pode bloquear os segmentos https de uma playlist http);
 *  - https simples em 'auto': direto → contorno (ou contorno → direto
 *    se o host está memorizado como bloqueado);
 *  - https simples em 'server': só contorno;
 *  - https simples em 'direct': só direto.
 * Embeds seguem a mesma regra pela URL da página de embed; a URL HLS
 * resolvida herda a rota.
 */
export function sourceRoutePlan(
  source: RoutableSource | null | undefined,
  mode: ConnectionMode = currentMode,
  preferProxy: boolean = shouldPreferProxyForUrl(source?.url)
): SourceRoute[] {
  if (!source || !String(source.url || '').trim()) return ['direct'];
  if (needsProxyForSource(source)) return ['proxy', 'bypass'];
  if (!isHttpsUrl(source.url)) return ['direct'];
  if (mode === 'server') return ['bypass'];
  if (mode === 'direct') return ['direct'];
  return preferProxy ? ['bypass', 'direct'] : ['direct', 'bypass'];
}

/**
 * Sequência completa de tentativas de uma fonte: o plano de rotas, com
 * uma repetição da única rota quando o plano tem só uma (falha
 * transitória não declara a fonte morta à primeira — comportamento
 * de sempre do player).
 */
export function sourceAttemptSequence(
  source: RoutableSource | null | undefined,
  mode: ConnectionMode = currentMode,
  preferProxy: boolean = shouldPreferProxyForUrl(source?.url)
): SourceRoute[] {
  const plan = sourceRoutePlan(source, mode, preferProxy);
  return plan.length === 1 ? [plan[0], plan[0]] : plan;
}

// ---------------------------------------------------------------------------
// Busca de texto com contorno
// ---------------------------------------------------------------------------

export interface BypassFetchOptions {
  /** Timeout total de cada tentativa (cabeçalhos + corpo). */
  timeoutMs?: number;
  /** Sem cabeçalhos neste tempo = ligação pendurada, passa à próxima rota. */
  connectTimeoutMs?: number;
  mode?: ConnectionMode;
  fetchImpl?: typeof fetch;
}

async function fetchTextOnce(
  targetUrl: string,
  originalUrl: string,
  timeoutMs: number,
  connectTimeoutMs: number | null,
  fetchImpl: typeof fetch
): Promise<string> {
  const controller = new AbortController();
  const overall = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  let connect: ReturnType<typeof setTimeout> | null = null;
  if (connectTimeoutMs !== null && connectTimeoutMs < timeoutMs) {
    connect = globalThis.setTimeout(() => controller.abort(), connectTimeoutMs);
  }
  try {
    const res = await fetchImpl(targetUrl, { signal: controller.signal });
    // Cabeçalhos chegaram: a ligação está viva, o corpo tem o timeout
    // total (listas grandes em rede lenta não são cortadas a meio).
    if (connect !== null) {
      globalThis.clearTimeout(connect);
      connect = null;
    }
    // Só o host na mensagem: URLs de Xtream/m3u trazem credenciais na
    // query e o erro aparece na interface — nunca as expor.
    if (!res.ok) throw new Error(`HTTP ${res.status} em ${hostOf(originalUrl) || 'servidor'}`);
    return await res.text();
  } finally {
    globalThis.clearTimeout(overall);
    if (connect !== null) globalThis.clearTimeout(connect);
  }
}

/**
 * Busca texto (lista, catálogo, EPG, JSON de addon) seguindo o plano
 * de rotas do modo de conexão: em 'auto', direto primeiro e, se falhar
 * ou pendurar sem cabeçalhos, uma vez pelo /api/proxy — e o host fica
 * memorizado para as próximas buscas irem primeiro pelo servidor.
 * Se todas as rotas falharem, sobe o erro do direto (o erro real).
 */
export async function fetchTextWithBypass(
  url: string,
  options: BypassFetchOptions = {}
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? 12000;
  const connectTimeoutMs = options.connectTimeoutMs ?? FETCH_CONNECT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const plan = fetchRoutePlan(url, options.mode ?? currentMode);
  let firstError: unknown = null;
  let directError: unknown = null;
  for (let i = 0; i < plan.length; i++) {
    const route = plan[i];
    const target = route === 'proxy' ? buildProxyUrl(url) : url;
    // O limite de ligação só se aplica quando há outra rota para onde
    // cair; numa rota única, o timeout total manda como sempre.
    const connectLimit = plan.length > 1 ? connectTimeoutMs : null;
    try {
      const text = await fetchTextOnce(target, url, timeoutMs, connectLimit, fetchImpl);
      if (route === 'proxy' && plan[0] === 'direct') {
        // Direto falhou/pendurou e o servidor respondeu: memorizar.
        noteProxyBypassWorked(url);
      }
      if (route === 'direct' && plan[0] === 'proxy' && plan.length > 1) {
        // Host memorizado voltou a responder direto: esquecer.
        forgetProxyPreference(url);
      }
      return text;
    } catch (err) {
      if (firstError === null) firstError = err;
      if (route === 'direct') directError = err;
    }
  }
  // O erro do direto é o erro real do host (403 do WAF, DNS, etc.);
  // o do servidor é só "não respondeu através do proxy".
  const toThrow = directError ?? firstError;
  throw toThrow instanceof Error ? toThrow : new Error(`Falha ao buscar ${url}`);
}
