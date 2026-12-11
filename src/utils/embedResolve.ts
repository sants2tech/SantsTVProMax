// ---------------------------------------------------------------------------
// SantsTV Pro Max 1.3.0 — resolução do embed ReiDosEmbeds para HLS direto.
//
// Os canais só-embed (192 depois dos 8 diretos novos) tocavam num iframe
// rdembed: o play do embed exigia um toque lá dentro e o primeiro toque
// podia abrir o popup de anúncio do fornecedor (asiafilm.org). A cadeia
// verificada em 2026-12-11 (afazenda/appletv2/bandba/espn, mesmo padrão):
//   1. GET v1.rdembed.online/<slug>  -> iframe /__play/<slug>?pt=&pc=&ib=
//      (a página exterior tem o anti-sandbox e a camada de clique do
//      anúncio — nunca é mostrada ao utilizador)
//   2. GET /__play/<slug>            -> iframe penterosa.lat/?<token>
//   3. GET penterosa.lat/?<token>    -> HTML do player com
//      `var sources = [{label, type, ref, src:""}]` (as variantes/Fonte)
//   4. POST penterosa.lat<ref>       -> { src: "<url do stream>" }
// O servidor (/api/embed-resolve) corre a cadeia a cada abertura — os
// tokens duram ~10 min, por isso o src NUNCA é guardado/cacheado. Com o
// src, o canal toca no player do Pro Max (hls.js) com autoplay, sem
// popup e sem VAST. Se qualquer passo falhar, o cliente cai para o
// iframe embed atual (fallback obrigatório: o fornecedor pode rodar
// domínios/anti-bot e partir a cadeia a qualquer momento).
//
// Este ficheiro tem a lógica pura (parsing + mapeamento) testável; a
// função serverless api/embed-resolve.ts é autocontida (a Vercel não
// importa de ../src sem extensão — ERR_MODULE_NOT_FOUND verificado em
// api/proxy.ts) e repete o parsing dos passos 1–3. Manter os dois em
// sincronia.
// ---------------------------------------------------------------------------

import type { StreamSource } from '../types/media';

export interface EmbedPlayerSource {
  label: string;
  type?: string;
  ref: string;
}

export interface ResolvedEmbedSource {
  /** Posição da variante no player (para o modo stream). */
  index?: number;
  label: string;
  type?: string;
  src: string;
}

/** Slug rdembed de uma URL de embed; null se não for rdembed. */
export function rdembedSlug(url: string | null | undefined): string | null {
  const m = String(url || '')
    .trim()
    .match(/^https:\/\/v1\.rdembed\.online\/([a-z0-9][a-z0-9_-]*)\/?$/i);
  return m ? m[1].toLowerCase() : null;
}

/** Slug válido para /api/embed-resolve (sem path traversal nem espaços). */
export function isValidEmbedSlug(slug: string | null | undefined): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(String(slug || '').trim());
}

/** Primeiro src de iframe de uma página da cadeia (passos 1 e 2). */
export function extractIframeSrc(html: string): string | null {
  const m = String(html || '').match(/<iframe[^>]+src="([^"]+)"/i);
  if (!m) return null;
  return m[1].replace(/&amp;/g, '&');
}

/** `var sources = [...]` do HTML do player penterosa (passo 3). */
export function parseEmbedPlayerSources(html: string): EmbedPlayerSource[] {
  const m = String(html || '').match(/var sources = (\[.*?\]);/s);
  if (!m) return [];
  try {
    const parsed = JSON.parse(m[1]) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is EmbedPlayerSource =>
          Boolean(s) &&
          typeof (s as EmbedPlayerSource).ref === 'string' &&
          (s as EmbedPlayerSource).ref.startsWith('/')
      )
      .map((s) => ({
        label: typeof s.label === 'string' && s.label ? s.label : 'Fonte',
        type: typeof s.type === 'string' ? s.type : undefined,
        ref: s.ref,
      }));
  } catch {
    return [];
  }
}

/**
 * Fontes resolvidas → fontes normais do player (kind 'video', HLS).
 * LEGADO (1.3.0–1.3.3): tocava o modo stream do resolvedor porque o
 * src está ligado ao IP de quem fez o POST. Mantido para compatibilidade
 * de testes/API; o cliente 1.3.4 usa resolveEmbedInBrowser (POST no
 * navegador do utilizador — ver abaixo).
 */
export function resolvedEmbedToStreamSources(
  resolved: ResolvedEmbedSource[] | null | undefined,
  slug: string
): StreamSource[] {
  if (!Array.isArray(resolved) || !isValidEmbedSlug(slug)) return [];
  return resolved
    .map((s, index) => ({ s, index }))
    .filter(({ s }) => s && typeof s.src === 'string' && /^https:\/\//i.test(s.src))
    .map(({ s, index }) => ({
      url: `/api/embed-resolve?slug=${encodeURIComponent(slug)}&stream=${typeof s.index === 'number' ? s.index : index}`,
      label: s.label || 'Fonte',
      kind: 'video' as const,
      isHls: true,
      resolvedEmbed: true,
    }));
}

/**
 * 1.3.5 — REVERTIDO: nenhum canal tenta resolver. As camadas de
 * resolução (1.3.0–1.3.4) partiram canais que tocavam no embed
 * simples (A Fazenda/ESPN lentos, pretos, 404 ou congelados nos
 * retestes no aparelho de 2026-12-11). Canal só-embed mostra o
 * iframe exterior imediatamente, como na 1.1.0; canal com link
 * direto toca a fonte direta primeiro. Devolver sempre null desliga
 * o resolvedor no PlayerModal e no mini player (miniPlaybackPlan)
 * sem apagar a API nem o resto deste módulo.
 */
export function embedResolveSlugFor(_sources: StreamSource[]): string | null {
  return null;
}


// --- 1.3.4: resolução híbrida — POST final no navegador do utilizador ---
// Reteste no aparelho 2026-12-11 (1.3.3): Band BA presa >50 s, A Fazenda
// preta, Globo AL/ESPN 404 no player externo, Globo BA congelada. Causa
// estrutural: o src/segmentos estão ligados ao IP de quem faz o POST do
// ref. No embed real, o player penterosa corre no navegador do
// utilizador, faz o POST do IP dele e busca os segmentos do mesmo IP —
// por isso A Fazenda/Globo tocam no embed e 403 quando a Vercel resolve.
// CORS medido por curl 2026-12-11: página exterior rdembed e /__play NÃO
// devolvem Access-Control-Allow-Origin (o navegador não os pode ler), e
// penterosa.lat devolve 403 a partir da VM (Cloudflare/datacenter), por
// isso o POST cross-origin não se prova da VM. Rota híbrida: o servidor
// corre os passos 1–3 e devolve só os refs; o NAVEGADOR faz o POST final
// a penterosa.lat<ref> exatamente como o player deles (POST simples, sem
// corpo, credentials:'omit', Accept: application/json — lido do HTML do
// player via egress Vercel). Se o CORS bloquear a leitura, a promessa
// rejeita em segundos e o cliente cai JÁ para o iframe exterior (que
// toca no aparelho com um toque no play) — nunca minutos de preto/404.
// O token __play é de uso único (1.º GET 200, 2.º 404, curl 2026-12-11)
// e o fallback __play sandboxed deu 404 no aparelho (Globo AL/ESPN), por
// isso o fallback 1.3.4 é só o iframe exterior, sem sandbox.

export interface EmbedRefSource {
  index: number;
  label: string;
  type?: string;
  ref: string;
}

export const EMBED_REFS_TIMEOUT_MS = 6000;
export const EMBED_POST_TIMEOUT_MS = 4000;
/** Pior caso até imagem ou fallback: refs (6 s) + POST (4 s) + prazo da 1.ª fonte (12 s). */
export const EMBED_HYBRID_WORST_CASE_MS =
  EMBED_REFS_TIMEOUT_MS + EMBED_POST_TIMEOUT_MS + 12000;

type BrowserFetch = (
  url: string,
  init?: {
    method?: string;
    credentials?: string;
    cache?: string;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  }
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

async function fetchJsonWithTimeout(
  fetchFn: BrowserFetch,
  url: string,
  timeoutMs: number,
  init: Parameters<BrowserFetch>[1] = {}
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { ...init, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** POST do ref a partir do navegador — idêntico ao player penterosa. */
export async function postEmbedRefFromBrowser(
  ref: string,
  fetchFn: BrowserFetch = fetch as unknown as BrowserFetch,
  timeoutMs: number = EMBED_POST_TIMEOUT_MS
): Promise<string | null> {
  if (!ref.startsWith('/') || ref.startsWith('//')) return null;
  try {
    const data = (await fetchJsonWithTimeout(
      fetchFn,
      `https://penterosa.lat${ref}`,
      timeoutMs,
      {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      }
    )) as { src?: unknown };
    return typeof data?.src === 'string' && /^https:\/\//i.test(data.src)
      ? data.src
      : null;
  } catch {
    return null;
  }
}

/**
 * Resolve um canal só-embed no navegador: refs do servidor (passos 1–3),
 * POST de cada variante em paralelo a partir do IP do utilizador.
 * Ordem: variante própria primeiro (se o POST dela resultar), depois as
 * outras pela ordem de conclusão. [] = cair para o iframe exterior já.
 */
export async function resolveEmbedInBrowser(
  slug: string,
  fetchFn: BrowserFetch = fetch as unknown as BrowserFetch
): Promise<StreamSource[]> {
  if (!isValidEmbedSlug(slug)) return [];
  let refs: EmbedRefSource[];
  try {
    const data = (await fetchJsonWithTimeout(
      fetchFn,
      `/api/embed-resolve?slug=${encodeURIComponent(slug)}&refs=1`,
      EMBED_REFS_TIMEOUT_MS
    )) as { sources?: EmbedRefSource[] };
    refs = (data.sources || []).filter(
      (s) => s && typeof s.ref === 'string' && s.ref.startsWith('/')
    );
  } catch {
    return [];
  }
  if (!refs.length) return [];
  const settled = await Promise.all(
    refs.map(async (r, order) => ({
      r,
      order,
      src: await postEmbedRefFromBrowser(r.ref, fetchFn),
    }))
  );
  const ok = settled.filter((x) => x.src);
  ok.sort((a, b) => {
    const ownA = a.r.index === 0 ? 0 : 1;
    const ownB = b.r.index === 0 ? 0 : 1;
    return ownA - ownB || a.order - b.order;
  });
  return ok.map(({ r, src }) => ({
    url: src as string,
    label: r.label || 'Fonte',
    kind: 'video' as const,
    isHls: true,
    resolvedEmbed: true,
  }));
}

// Single-flight: efeito duplo (StrictMode/remount) e mini+fullscreen não
// podem consumir tokens duas vezes nem duplicar a resolução. A promessa
// partilha-se por slug durante uma janela curta; depois resolve fresco.
const inflight = new Map<string, { at: number; promise: Promise<StreamSource[]> }>();
export const EMBED_SINGLE_FLIGHT_TTL_MS = 20000;

export function resolveEmbedSingleFlight(
  slug: string,
  resolver: (slug: string) => Promise<StreamSource[]> = resolveEmbedInBrowser,
  nowMs: number = Date.now()
): Promise<StreamSource[]> {
  const hit = inflight.get(slug);
  if (hit && nowMs - hit.at < EMBED_SINGLE_FLIGHT_TTL_MS) return hit.promise;
  const promise = resolver(slug).catch(() => [] as StreamSource[]);
  inflight.set(slug, { at: nowMs, promise });
  return promise;
}
