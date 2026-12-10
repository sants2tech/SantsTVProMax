// ---------------------------------------------------------------------------
// SantsTV Pro Max — lista de canais Rei dos Embeds (lista local, sem rede externa)
// Fonte: public/reidosembeds-channels.json, gerado de
// reidosembeds-lista-completa.csv (327 entradas, snapshot de 2026-12-10
// de https://reidosembeds.lat/ — API https://reidosembeds.lat/api/channels).
// O catálogo do site é dinâmico e mudou durante a extração; trate a lista
// como o retrato de 2026-12-10. É a ÚNICA lista padrão do Pro Max: a lista
// Saimo (canais-saimo / filmes-saimo) NÃO é carregada por omissão.
//
// Reprodução: cada entrada é um embed ReiDosEmbeds (https://v1.rdembed.online/<slug>).
// Não há URL direta de stream (.m3u8) — o embed é uma página que só toca
// dentro de um <iframe> (o /api/embedtv/resolve só aceita embedtv.cc e a
// página do rdembed é uma cadeia de iframes até outro host, sem .m3u8
// extraível). Por isso as fontes saem com kind 'iframe' e o PlayerModal
// mostra o embed num iframe. A "Fonte" (fonte_no_player) é o nome a
// selecionar DENTRO do player do embed — não é uma URL separada.
// ---------------------------------------------------------------------------

import type { Category, MediaItem, StreamSource } from '../types/media';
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
  const primary: StreamSource = {
    url: entry.embed_opcao1,
    label: entry.fonte_no_player && entry.fonte_no_player !== '(unica)' ? entry.fonte_no_player : entry.canal,
    kind: 'iframe',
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
    santstv_sources: [primary, ...fallbacks],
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
