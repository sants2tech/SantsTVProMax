import type {
  KodiAddonConfig,
  ListSourcesConfig,
  MediaItem,
  RecentChannel,
  SaimoSourcesConfig,
  StremioAddonConfig,
} from '../types/media';

export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed == null ? fallback : (parsed as T);
    } catch {
      return fallback;
    }
  },
  set<T>(key: string, value: T): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota errors
    }
  },
  remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  },
};

export const STORAGE_KEYS = {
  FAVORITES: 'kamufla-favoritos',
  FAVORITE_ITEMS: 'kamufla-fav-items',
  HISTORY: 'kamufla-history',
  LAST_LIVE_CHANNEL: 'kamufla-last-live-channel',
  RECENT_LIVE_CHANNELS: 'kamufla-recent-live-channels',
  PARENTAL_PREFS: 'ktv-parental-category-prefs-v2',
  BLOCKED_ITEMS: 'ktv-parental-blocked-items',
  PARENTAL_PASSWORD: 'ktv-parental-password',
  AUTO_OPEN_LAST_CHANNEL: 'ktv-auto-open-last-channel',
  LIST_SOURCES: 'santstv-list-sources-v1',
  STREMIO_ADDONS: 'santstv-stremio-addons-v1',
  KODI_ADDONS: 'santstv-kodi-addons-v1',
  /** Retomar de séries: mapa id-da-série -> {temporada, episódio, segundo}. */
  SERIES_RESUME: 'santstv-series-resume-v1',
  /** Retomar de filmes: mapa id-do-filme -> {segundo exato, duração, fonte}. */
  MOVIE_RESUME: 'santstv-movie-resume-v1',
} as const;

export function scopedKey(uid: string | null | undefined, key: string): string {
  return uid ? `${key}::${uid}` : key;
}

export function loadFavorites(uid?: string | null): { ids: string[]; items: MediaItem[] } {
  const ids = store.get<string[]>(scopedKey(uid, STORAGE_KEYS.FAVORITES), []);
  const items = store.get<MediaItem[]>(scopedKey(uid, STORAGE_KEYS.FAVORITE_ITEMS), []);
  return {
    ids: Array.isArray(ids) ? ids : [],
    items: Array.isArray(items) ? items : [],
  };
}

export function loadHistory(uid?: string | null): MediaItem[] {
  const list = store.get<MediaItem[]>(scopedKey(uid, STORAGE_KEYS.HISTORY), []);
  return Array.isArray(list) ? list : [];
}

export function loadRecentLiveChannels(uid?: string | null): RecentChannel[] {
  const list = store.get<RecentChannel[]>(scopedKey(uid, STORAGE_KEYS.RECENT_LIVE_CHANNELS), []);
  return Array.isArray(list) ? list : [];
}

/** Sub-fontes Saimo por padrão: tudo ligado, Restritos (18+) desligado. */
export const DEFAULT_SAIMO_SOURCES: SaimoSourcesConfig = {
  canais: true,
  radios: true,
  restritos: false,
  vod: true,
};

/** Normaliza os interruptores guardados; campo ausente volta ao padrão. */
export function normalizeSaimoSources(raw: unknown): SaimoSourcesConfig {
  const cfg = (raw && typeof raw === 'object' ? raw : {}) as Partial<SaimoSourcesConfig>;
  return {
    canais: typeof cfg.canais === 'boolean' ? cfg.canais : DEFAULT_SAIMO_SOURCES.canais,
    radios: typeof cfg.radios === 'boolean' ? cfg.radios : DEFAULT_SAIMO_SOURCES.radios,
    restritos:
      typeof cfg.restritos === 'boolean' ? cfg.restritos : DEFAULT_SAIMO_SOURCES.restritos,
    vod: typeof cfg.vod === 'boolean' ? cfg.vod : DEFAULT_SAIMO_SOURCES.vod,
  };
}

export function loadListSources(uid?: string | null): ListSourcesConfig {
  const cfg = store.get<Partial<ListSourcesConfig> | null>(
    scopedKey(uid, STORAGE_KEYS.LIST_SOURCES),
    null
  );
  const xtream = cfg?.xtream;
  // Pro Max 1.4.0: a lista padrão é a Saimo (a mesma do SantsCine),
  // buscada ao vivo. Migração: quem tinha a fonte antiga ('futemax',
  // Rei dos Embeds) guardada cai na Saimo ligada — nunca app vazio.
  return {
    channelsUrl: cfg?.channelsUrl?.trim() || '',
    vodUrl: cfg?.vodUrl?.trim() || '',
    sourceKind: normalizeListSourceKind(cfg?.sourceKind),
    saimoSources: normalizeSaimoSources(cfg?.saimoSources),
    xtream:
      xtream && typeof xtream === 'object'
        ? {
            host: String(xtream.host || '').trim(),
            username: String(xtream.username || '').trim(),
            password: String(xtream.password || ''),
          }
        : undefined,
    m3uUrl: cfg?.m3uUrl?.trim() || undefined,
  };
}

/**
 * Valida a fonte da lista. 'futemax' (lista antiga removida na 1.4.0)
 * e qualquer valor desconhecido voltam para 'saimo', a lista padrão.
 */
export function normalizeListSourceKind(raw: unknown): import('../types/media').ListSourceKind {
  const value = String(raw || '')
    .trim()
    .toLowerCase();
  if (
    value === 'saimo' ||
    value === 'stremio' ||
    value === 'kodi' ||
    value === 'xtream' ||
    value === 'm3u'
  ) {
    return value;
  }
  return 'saimo';
}

export function saveListSources(uid: string | null | undefined, cfg: ListSourcesConfig): void {
  store.set(scopedKey(uid, STORAGE_KEYS.LIST_SOURCES), cfg);
}

export function loadStremioAddons(uid?: string | null): StremioAddonConfig[] {
  const list = store.get<StremioAddonConfig[]>(scopedKey(uid, STORAGE_KEYS.STREMIO_ADDONS), []);
  return Array.isArray(list) ? list : [];
}

export function saveStremioAddons(uid: string | null | undefined, list: StremioAddonConfig[]): void {
  store.set(scopedKey(uid, STORAGE_KEYS.STREMIO_ADDONS), list);
}

export function loadKodiAddons(uid?: string | null): KodiAddonConfig[] {
  const list = store.get<KodiAddonConfig[]>(scopedKey(uid, STORAGE_KEYS.KODI_ADDONS), []);
  return Array.isArray(list) ? list : [];
}

export function saveKodiAddons(uid: string | null | undefined, list: KodiAddonConfig[]): void {
  store.set(scopedKey(uid, STORAGE_KEYS.KODI_ADDONS), list);
}
