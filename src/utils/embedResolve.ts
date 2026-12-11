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
 * A URL tocada NÃO é o src: o src está ligado ao IP de quem fez o POST
 * (verificado ao vivo em 2026-12-11 — playlist do src a partir de
 * outro IP devolve 403). Toca-se o modo stream do resolvedor
 * (/api/embed-resolve?slug=&stream=<índice>), que re-resolve e busca
 * a playlist na mesma invocação (segmentos idem, via &seg=).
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
 * Um canal só-embed deve tentar resolver antes de mostrar o iframe:
 * a primeira fonte é o iframe rdembed (com slug) e não há nenhuma
 * fonte de vídeo antes dela (canais com link direto mantêm o
 * comportamento atual — direto primeiro, embed como fallback).
 */
export function embedResolveSlugFor(sources: StreamSource[]): string | null {
  const first = sources[0];
  if (!first || first.kind !== 'iframe') return null;
  return first.resolveSlug && isValidEmbedSlug(first.resolveSlug)
    ? first.resolveSlug
    : rdembedSlug(first.url);
}
