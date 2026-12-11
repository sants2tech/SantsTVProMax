// ---------------------------------------------------------------------------
// SantsTV Pro Max — lista de canais Rei dos Embeds (lista local, sem rede externa)
// Fonte: public/reidosembeds-channels.json, gerado de
// reidosembeds-lista-completa.csv (327 entradas, snapshot de 2026-12-10
// de https://reidosembeds.lat/ — API https://reidosembeds.lat/api/channels).
// O catálogo do site é dinâmico e mudou durante a extração; trate a lista
// como o retrato de 2026-12-10. É a ÚNICA lista padrão do Pro Max: a lista
// Saimo (canais-saimo / filmes-saimo) NÃO é carregada por omissão.
//
// Reprodução (1.3.0, dois níveis + resolvedor — ver README):
//  - 135 canais têm link direto Lixe HLS (https://live.lixe.net/hls/g3/.../index.m3u8,
//    254 endereços; 127/246 verificados em 2026-12-10 + 8 canais novos
//    verificados em 2026-12-11): essas fontes saem PRIMEIRO, com kind
//    'video' — o PlayerModal toca-as com hls.js e o toque no canal é um
//    gesto do utilizador, por isso o play() com som já é permitido (com
//    fallback silenciado + toque para ativar o som, ver
//    src/utils/videoAutoplay.ts). O embed fica como fallback, kind 'iframe'.
//  - Os outros 192 canais só existem dentro do embed ReiDosEmbeds: a
//    fonte é o embed, kind 'iframe', COM resolveSlug — ao abrir, o
//    PlayerModal chama /api/embed-resolve?slug= (cadeia rdembed →
//    __play → penterosa → POST ref → src; ver src/utils/embedResolve.ts)
//    e toca o HLS resolvido no próprio player, com autoplay e sem o
//    popup do embed; as variantes ("Fonte") viram fontes normais do
//    seletor. Se a resolução ou a reprodução falhar, cai para o iframe
//    embed como antes (fallback obrigatório).
// ---------------------------------------------------------------------------

import type { Category, MediaItem, StreamSource } from '../types/media';
import { rdembedSlug } from './embedResolve';
import { slugifyName } from './santstvParser';

export interface FutemaxChannelEntry {
  canal: string;
  categoria: string;
  pagina_reidosembeds: string;
  embed_opcao1: string;
  fonte_no_player: string;
  tipo: string;
  status_opcao1: string;
  observacao?: string;
  outros_embeds?: string[];
  /** Primeiro link direto Lixe (.m3u8) do canal, ou null (192 canais não têm). */
  direct_url?: string | null;
  /** Todos os links diretos Lixe do canal (0 a 5), na ordem do CSV de extração. */
  links_diretos?: string[];
}

/** Rótulo legível de um link direto Lixe: "SporTV UHD TV" → "Direto · SporTV UHD". */
export function directLinkLabel(url: string, fallback: string): string {
  try {
    const match = decodeURIComponent(url).match(/\/hls\/g3\/([^/]+)\/index\.m3u8/i);
    const name = match?.[1]?.replace(/\s+TV\s*$/i, '').trim();
    if (name) return `Direto · ${name}`;
  } catch {
    // Cai para o rótulo genérico abaixo.
  }
  return `Direto · ${fallback}`;
}

export interface FutemaxCatalogFile {
  source: string;
  verified: string;
  count: number;
  channels: FutemaxChannelEntry[];
}

export const FUTEMAX_CHANNELS_URL = '/reidosembeds-channels.json';

/** Sem EPG: a lista Rei dos Embeds não traz nenhuma fonte de guia. */
export const FUTEMAX_HAS_EPG = false;

export function futemaxEntryToMediaItem(entry: FutemaxChannelEntry): MediaItem {
  const slug = slugifyName(entry.canal) || 'futemax';
  // Nível 1 — links diretos Lixe (.m3u8) primeiro: são eles que permitem
  // o autoplay verdadeiro (o PlayerModal chama video.play() com som no
  // gesto do toque; ver startVideoPlayback). Cada endereço é uma fonte
  // "Direto · <qualidade>" (UHD/4K/HD+/HD, na ordem da extração).
  const directSources: StreamSource[] = (entry.links_diretos || [])
    .filter((u) => u && u.startsWith('https://live.lixe.net/'))
    .map((u) => ({
      url: u,
      label: directLinkLabel(u, entry.canal),
      kind: 'video' as const,
    }));
  // Nível 2 — o embed ReiDosEmbeds é o fallback (e a única fonte dos
  // 192 canais sem link direto): toca num <iframe> no PlayerModal.
  // Sem link direto, leva resolveSlug (1.3.0): ao abrir, o player
  // resolve o embed para HLS via /api/embed-resolve e toca no próprio
  // player; o iframe fica só como fallback se a resolução falhar.
  // Com link direto, o embed é só fallback — sem resolução.
  const primary: StreamSource = {
    url: entry.embed_opcao1,
    label: entry.fonte_no_player && entry.fonte_no_player !== '(unica)' ? entry.fonte_no_player : entry.canal,
    kind: 'iframe',
    ...(directSources.length === 0
      ? { resolveSlug: rdembedSlug(entry.embed_opcao1) || undefined }
      : {}),
  };
  const fallbacks: StreamSource[] = (entry.outros_embeds || [])
    .filter((u) => u && u !== entry.embed_opcao1)
    .map((u) => ({
      url: u,
      label: `Alternativo · ${u.replace(/^https:\/\/v1\.rdembed\.online\//, '')}`,
      kind: 'iframe' as const,
    }));
  return {
    id: `futemax-${slug}`,
    stream_id: `futemax-${slug}`,
    name: entry.canal,
    title: entry.canal,
    category_id: slugifyName(entry.categoria),
    category_ids: [slugifyName(entry.categoria)],
    category_name: entry.categoria,
    stream_type: 'live',
    _view: 'canais',
    _srcType: 'tv',
    santstv_sources: [...directSources, primary, ...fallbacks],
    embed_players: [entry.embed_opcao1, ...(entry.outros_embeds || [])],
    _futemaxStatus: entry.status_opcao1 || undefined,
    _futemaxFonte: entry.fonte_no_player || undefined,
    _futemaxPagina: entry.pagina_reidosembeds || undefined,
  };
}

export function futemaxCatalogToSection(file: FutemaxCatalogFile): {
  categories: Category[];
  items: MediaItem[];
} {
  const entries = Array.isArray(file?.channels) ? file.channels : [];
  const categories: Category[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const id = slugifyName(entry.categoria);
    if (id && !seen.has(id)) {
      seen.add(id);
      categories.push({ category_id: id, category_name: entry.categoria, parent_id: 0 });
    }
  }
  return { categories, items: entries.map(futemaxEntryToMediaItem) };
}

export async function loadFutemaxCatalog(): Promise<{
  categories: Category[];
  items: MediaItem[];
}> {
  const res = await fetch(FUTEMAX_CHANNELS_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Lista Rei dos Embeds indisponível (HTTP ${res.status}).`);
  const file = (await res.json()) as FutemaxCatalogFile;
  const section = futemaxCatalogToSection(file);
  if (!section.items.length) throw new Error('Lista Rei dos Embeds vazia.');
  return section;
}
