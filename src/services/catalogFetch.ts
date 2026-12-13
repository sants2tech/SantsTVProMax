// ---------------------------------------------------------------------------
// SantsTV Pro Max — fetch leve de catálogos (arranque)
//
// Separado do streamingApi para o bundle inicial não arrastar parsers
// de VOD/EPG/addons só para buscar os canais da fase 1: aqui vive só o
// texto com contorno de rede (connectionRoute) e o balde de cache.
// O streamingApi reexporta estas funções para os importadores antigos.
// ---------------------------------------------------------------------------

import { fetchTextWithBypass } from '../utils/connectionRoute';

export const FETCH_TIMEOUT_MS = 12000;

/**
 * Balde de cache de 5 min nos endereços do catálogo (igual a `arquivo()`
 * do Saimo: `?v=<balde de 5 min>`): sem ele, o navegador/CDN pode servir
 * um `catalogo.txt`/`indice.txt` antigo e os tokens do catálogo — que
 * rodam ao longo do dia — chegam já expirados ao player.
 */
export function cacheBusted(url: string): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${Math.floor(Date.now() / 300000)}`;
}

/** Texto de catálogo com balde de cache de 5 min (ver cacheBusted). */
export async function fetchCatalogText(url: string): Promise<string> {
  return fetchText(cacheBusted(url), 20000);
}

/**
 * Texto de uma lista/catálogo/EPG com contorno de rede: em modo
 * Automática, direto primeiro e, se a rede bloquear/pendurar o host,
 * uma vez pelo /api/proxy do próprio app (ver connectionRoute.ts).
 * É por aqui que passam catalogo/canais/radios/restritos, indice,
 * categorias, shards, fichas, episódios, EPG, listas m3u/Kodi e JSON
 * de addons — nenhuma lista fica vazia só porque a rede bloqueia o
 * host dela, desde que o domínio do app responda.
 */
export async function fetchText(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<string> {
  return fetchTextWithBypass(url, { timeoutMs });
}

export async function fetchJson(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<unknown> {
  const text = await fetchText(url, timeoutMs);
  return JSON.parse(text);
}
