// ---------------------------------------------------------------------------
// SantsTV Pro Max 1.4.0 — lista Saimo (a mesma do SantsCine), ao vivo
//
// Substitui a lista antiga (Rei dos Embeds, snapshot local removido).
// Tudo é buscado a cada abertura, sem snapshot guardado no app:
//  - Canais: catalogo.txt + canais.txt da mesma base, deduplicados por
//    nome normalizado com as fontes mescladas (fontes mortas terminadas
//    em error.txt já são descartadas pelo parser de blocos). Os dois
//    ficheiros são quase idênticos; mesclar em vez de escolher um dá
//    mais fontes de fallback por canal sem duplicar o card — por isso
//    "Canais (reserva)" NÃO é um interruptor separado aqui: é a mesma
//    lista, e desligar metade dela só tiraria fallback.
//  - Rádios: radios.txt (Nome|stream|logo), categoria própria "Rádios"
//    dentro de Ao vivo, com vista dedicada no menu.
//  - Restritos (18+): restritos.txt, fonte separada DESLIGADA por
//    padrão — desligada, nem é baixada e a aba Adultos nem existe no
//    menu. Ligada, os itens entram na categoria "Restritos (18+)" e
//    vivem só na aba Adultos (ver utils/adultos.ts): nunca vazam para
//    Início, Ao vivo, busca global nem guia EPG.
//  - Filmes e Séries: base VOD (indice/categorias/shards/fichas),
//    carregada pelo fetchSantsTVVod existente.
// Cada sub-fonte liga/desliga em Configurações › Fonte da lista.
// ---------------------------------------------------------------------------

import type {
  CatalogMap,
  Category,
  EPGProgram,
  MediaItem,
  SaimoSourcesConfig,
  StreamSource,
} from '../types/media';
import {
  DEFAULT_SANTSTV_CHANNELS_URL,
  DEFAULT_SANTSTV_VOD_URL,
  normalizeSantsTVBaseUrl,
  parseSantsTVChannelsTxt,
  rankSantsTVSources,
  slugifyName,
} from './santstvParser';
import { normalizeChannelName } from './epg';

export const SAIMO_CHANNEL_FILES = ['catalogo.txt', 'canais.txt'] as const;
export const SAIMO_RADIOS_FILE = 'radios.txt';
export const SAIMO_RESTRITOS_FILE = 'restritos.txt';
export const RADIOS_CATEGORY_ID = 'radios';
export const RADIOS_CATEGORY_NAME = 'Rádios';
export const RESTRITOS_CATEGORY_ID = 'restritos-18';
export const RESTRITOS_CATEGORY_NAME = 'Restritos (18+)';

/** Interruptores com padrão aplicado (Restritos desligado). */
export function resolveSaimoSources(
  cfg: Partial<SaimoSourcesConfig> | null | undefined
): SaimoSourcesConfig {
  return {
    canais: cfg?.canais !== false,
    radios: cfg?.radios !== false,
    restritos: cfg?.restritos === true,
    vod: cfg?.vod !== false,
  };
}

/**
 * URLs de texto que serão buscadas para os interruptores dados.
 * Restritos desligado não aparece — nem é baixado.
 */
export function planSaimoTextFetches(
  sources: SaimoSourcesConfig,
  channelsBase: string = DEFAULT_SANTSTV_CHANNELS_URL
): string[] {
  const base = normalizeSantsTVBaseUrl(channelsBase, DEFAULT_SANTSTV_CHANNELS_URL);
  const urls: string[] = [];
  if (sources.canais) {
    for (const file of SAIMO_CHANNEL_FILES) urls.push(`${base}${file}`);
  }
  if (sources.radios) urls.push(`${base}${SAIMO_RADIOS_FILE}`);
  if (sources.restritos) urls.push(`${base}${SAIMO_RESTRITOS_FILE}`);
  return urls;
}

function relabelSources(sources: StreamSource[]): StreamSource[] {
  const ranked = rankSantsTVSources(sources);
  ranked.forEach((s, i) => {
    s.label = s.quality ? `Fonte ${i + 1} · ${s.quality}` : `Fonte ${i + 1}`;
  });
  return ranked;
}

/**
 * Mescla listas de canais parseadas (catalogo + canais): um card por
 * nome normalizado, fontes de todas as cópias juntas (sem URL repetida,
 * https sem referer primeiro), logo/categoria da primeira cópia que os
 * tiver. Categorias unidas por id.
 */
export function mergeChannelLists(
  lists: Array<{ items: MediaItem[]; categories: Category[] }>
): { items: MediaItem[]; categories: Category[] } {
  const byKey = new Map<string, MediaItem>();
  const categories: Category[] = [];
  const catIds = new Set<string>();
  for (const list of lists) {
    for (const cat of list.categories) {
      const id = String(cat.category_id);
      if (!catIds.has(id)) {
        catIds.add(id);
        categories.push(cat);
      }
    }
    for (const item of list.items) {
      const key = normalizeChannelName(item.name || item.title || '');
      if (!key) continue;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          ...item,
          santstv_sources: [...(item.santstv_sources || [])],
        });
        continue;
      }
      const seenUrls = new Set((existing.santstv_sources || []).map((s) => s.url));
      for (const source of item.santstv_sources || []) {
        if (!seenUrls.has(source.url)) {
          seenUrls.add(source.url);
          existing.santstv_sources = [...(existing.santstv_sources || []), source];
        }
      }
      if (!existing.stream_icon && item.stream_icon) {
        existing.stream_icon = item.stream_icon;
      }
    }
  }
  const items = [...byKey.values()];
  for (const item of items) {
    item.santstv_sources = relabelSources(item.santstv_sources || []);
    item.stream_url = item.santstv_sources[0]?.url || item.stream_url;
    item.embed_players = item.santstv_sources.map((s) => s.url);
  }
  return { items, categories };
}

/** radios.txt: linhas `Nome|stream|logo` (logo opcional). */
export function parseRadiosTxt(text: string): MediaItem[] {
  const items: MediaItem[] = [];
  const seen = new Set<string>();
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('|').map((p) => p.trim());
    const name = parts[0] || '';
    const url = parts[1] || '';
    const logo = parts[2] || '';
    if (!name || !/^https?:\/\//i.test(url)) continue;
    const key = normalizeChannelName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const slug = slugifyName(name) || key;
    items.push({
      id: `saimo-radio:${slug}`,
      stream_id: `saimo-radio:${slug}`,
      name,
      stream_icon: logo,
      stream_type: 'live',
      stream_url: url,
      category_id: RADIOS_CATEGORY_ID,
      category_ids: [RADIOS_CATEGORY_ID],
      category_name: RADIOS_CATEGORY_NAME,
      santstv_sources: [{ url, kind: 'video', label: 'Fonte 1' }],
      _view: 'canais',
    });
  }
  return items;
}

/**
 * restritos.txt usa o mesmo formato de blocos dos canais; os itens são
 * reetiquetados para a categoria adulta única "Restritos (18+)", para a
 * aba Adultos os separar dos canais públicos (utils/adultos.ts).
 */
export function parseRestritosTxt(text: string): MediaItem[] {
  const { items } = parseSantsTVChannelsTxt(text);
  return items.map((item) => ({
    ...item,
    id: `saimo-restrito:${slugifyName(item.name || '')}`,
    stream_id: `saimo-restrito:${slugifyName(item.name || '')}`,
    category_id: RESTRITOS_CATEGORY_ID,
    category_ids: [RESTRITOS_CATEGORY_ID],
    category_name: RESTRITOS_CATEGORY_NAME,
  }));
}

export interface SaimoVodData {
  movies: MediaItem[];
  series: MediaItem[];
  categories: Category[];
  errors: string[];
}

export interface SaimoLoadDeps {
  fetchText: (url: string) => Promise<string>;
  fetchVod: (vodUrl: string) => Promise<SaimoVodData>;
  fetchEpg?: (channelsUrl: string) => Promise<Record<string, EPGProgram[]>>;
  /**
   * 'primary': fase 1 busca só o catalogo.txt (canais.txt é reserva e
   * chega em segundo plano via loadSaimoReserveChannels — hoje os dois
   * ficheiros são byte a byte idênticos, buscar os dois no arranque é
   * o dobro dos bytes e do parse pelos mesmos canais). Se o primário
   * falhar/vier vazio, a reserva é buscada já. Default 'both'.
   */
  channelMode?: 'both' | 'primary';
}

export interface SaimoLoadResult {
  catalogs: CatalogMap;
  epgMap: Record<string, EPGProgram[]>;
  errors: string[];
  counts: { canais: number; radios: number; restritos: number; filmes: number; series: number };
}

/**
 * Carrega a lista Saimo conforme os interruptores. Cada sub-fonte falha
 * sozinha (erro registado, resto continua); sub-fonte desligada não é
 * buscada e a secção correspondente fica vazia com aviso claro.
 */
export async function loadSaimoCatalogs(
  sourcesInput: Partial<SaimoSourcesConfig> | null | undefined,
  channelsUrl: string,
  vodUrl: string,
  deps: SaimoLoadDeps
): Promise<SaimoLoadResult> {
  const sources = resolveSaimoSources(sourcesInput);
  const channelsBase = normalizeSantsTVBaseUrl(channelsUrl, DEFAULT_SANTSTV_CHANNELS_URL);
  const vodBase = normalizeSantsTVBaseUrl(vodUrl, DEFAULT_SANTSTV_VOD_URL);
  const errors: string[] = [];

  const fetchOptional = async (url: string): Promise<string | null> => {
    try {
      return await deps.fetchText(url);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
      return null;
    }
  };

  const loadChannelTexts = async (): Promise<Array<string | null>> => {
    if (!sources.canais) return [];
    if (deps.channelMode === 'primary') {
      const primary = await fetchOptional(`${channelsBase}${SAIMO_CHANNEL_FILES[0]}`);
      if (primary && primary.trim()) return [primary];
      // Primário falhou/vazio: a reserva passa a ser a fonte já.
      return [await fetchOptional(`${channelsBase}${SAIMO_CHANNEL_FILES[1]}`)];
    }
    return Promise.all(SAIMO_CHANNEL_FILES.map((f) => fetchOptional(`${channelsBase}${f}`)));
  };

  const [channelTexts, radiosText, restritosText, vod, epgMap] = await Promise.all([
    loadChannelTexts(),
    sources.radios ? fetchOptional(`${channelsBase}${SAIMO_RADIOS_FILE}`) : Promise.resolve(null),
    sources.restritos
      ? fetchOptional(`${channelsBase}${SAIMO_RESTRITOS_FILE}`)
      : Promise.resolve(null),
    sources.vod
      ? deps.fetchVod(vodBase).catch((err) => {
          errors.push(err instanceof Error ? err.message : String(err));
          return { movies: [], series: [], categories: [], errors: [] } as SaimoVodData;
        })
      : Promise.resolve(null),
    sources.canais && deps.fetchEpg
      ? deps.fetchEpg(channelsBase).catch(() => ({} as Record<string, EPGProgram[]>))
      : Promise.resolve({} as Record<string, EPGProgram[]>),
  ]);

  // Textos idênticos (catalogo == canais) parseiam uma vez só.
  const uniqueTexts = [...new Set(channelTexts.filter((t): t is string => Boolean(t)))];
  const parsedLists = uniqueTexts.map((t) => parseSantsTVChannelsTxt(t));
  const merged = mergeChannelLists(parsedLists);
  const radios = radiosText ? parseRadiosTxt(radiosText) : [];
  const restritos = restritosText ? parseRestritosTxt(restritosText) : [];

  const channelCategories = [...merged.categories];
  if (radios.length) {
    channelCategories.push({
      category_id: RADIOS_CATEGORY_ID,
      category_name: RADIOS_CATEGORY_NAME,
      parent_id: 0,
    });
  }
  if (restritos.length) {
    channelCategories.push({
      category_id: RESTRITOS_CATEGORY_ID,
      category_name: RESTRITOS_CATEGORY_NAME,
      parent_id: 0,
    });
  }

  const vodOffNote = 'Filmes e Séries desligados em Configurações › Fonte da lista.';
  const catalogs: CatalogMap = {
    canais: {
      categories: channelCategories,
      items: [...merged.items, ...radios, ...restritos],
      loaded: true,
      error:
        merged.items.length || radios.length || restritos.length
          ? null
          : 'Nenhum canal carregado da lista. Verifique a ligação e tente atualizar.',
    },
    filmes: {
      categories: vod?.categories || [],
      items: vod?.movies || [],
      loaded: true,
      error: !sources.vod
        ? vodOffNote
        : vod?.movies.length
          ? null
          : 'Nenhum filme carregado da lista.',
    },
    series: {
      categories: vod?.categories || [],
      items: vod?.series || [],
      loaded: true,
      error: !sources.vod
        ? vodOffNote
        : vod?.series.length
          ? null
          : 'Nenhuma série carregada da lista.',
    },
    kids: { categories: [], items: [], loaded: true, error: null },
  };
  if (vod?.errors.length) errors.push(...vod.errors);

  return {
    catalogs,
    epgMap,
    errors,
    counts: {
      canais: merged.items.length,
      radios: radios.length,
      restritos: restritos.length,
      filmes: vod?.movies.length || 0,
      series: vod?.series.length || 0,
    },
  };
}

/**
 * Reserva de canais (canais.txt) para segundo plano: fontes de fallback
 * extra e canais que só existam na reserva, sem pagar o download+parse
 * duplicado no arranque. Null quando falha/vem vazio.
 */
export async function loadSaimoReserveChannels(
  channelsUrl: string,
  fetchText: (url: string) => Promise<string>
): Promise<{ items: MediaItem[]; categories: Category[] } | null> {
  const base = normalizeSantsTVBaseUrl(channelsUrl, DEFAULT_SANTSTV_CHANNELS_URL);
  try {
    const text = await fetchText(`${base}${SAIMO_CHANNEL_FILES[1]}`);
    if (!text || !text.trim()) return null;
    return parseSantsTVChannelsTxt(text);
  } catch {
    return null;
  }
}

/**
 * Mescla a reserva nos itens de canais já no ecrã: canais Saimo ganham
 * as fontes da reserva (sem URL repetida) e canais só-da-reserva
 * entram; rádios, restritos e itens de addon ficam onde estavam.
 */
export function mergeReserveIntoChannelItems(
  items: MediaItem[],
  reserve: { items: MediaItem[]; categories: Category[] }
): MediaItem[] {
  const isSaimoChannel = (item: MediaItem): boolean =>
    !item.addon_id &&
    String(item.category_id) !== RADIOS_CATEGORY_ID &&
    String(item.category_id) !== RESTRITOS_CATEGORY_ID;
  const saimoChannels = items.filter(isSaimoChannel);
  const others = items.filter((item) => !isSaimoChannel(item));
  const merged = mergeChannelLists([
    { items: saimoChannels, categories: [] },
    reserve,
  ]);
  return [...merged.items, ...others];
}
