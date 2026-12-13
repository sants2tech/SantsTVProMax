// ---------------------------------------------------------------------------
// SantsTV Pro Max — shell principal
// RECONSTRUÍDO (2026-12-08): este ficheiro veio com 0 bytes no export do
// AI Studio. Foi reconstruído a partir das props exatas dos componentes
// intactos (HeaderNav, HeroCarousel, ContentRail, MediaGrid, SearchView,
// SportsView, HistoryView, ProfileView, SettingsView, AddonsView,
// AuthGate, AuthBridgeView) e dos serviços intactos (firestoreUser,
// storage, addonManager, catalog, epg, iptvFallback).
// Dados: só catálogo real (lista Saimo ao vivo + addons do utilizador); zero
// addons pré-instalados; nada de títulos/posters fictícios do PDF de design.
// ---------------------------------------------------------------------------

import React, {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { User } from 'firebase/auth';
import type {
  CatalogMap,
  Category,
  EPGProgram,
  EPGResult,
  KodiAddonConfig,
  ListSourcesConfig,
  MediaItem,
  MediaKind,
  NavView,
  RecentChannel,
  SantsTVEpisode,
  StremioAddonConfig,
  StreamSource,
} from './types/media';
import { HeaderNav, MobileBottomNav } from './components/HeaderNav';
import { HeroCarousel } from './components/HeroCarousel';
import { ContentRail } from './components/ContentRail';
import { MediaGrid } from './components/MediaGrid';
// Vistas pesadas fora do bundle inicial (code splitting): só o Início
// (HeaderNav/HeroCarousel/ContentRail/MediaGrid) arranca já. As outras
// abas, o player, o detalhe e o login vêm em chunks próprios,
// pré-carregados em tempo livre depois da primeira pintura (ver
// preloadLazyChunks) — a primeira troca de aba/toque num canal não
// espera pela rede, e o arranque não paga o parse de tudo. No build
// legacy (esbuild IIFE, arquivo único) o import dinâmico é embutido
// com inicialização preguiçosa: mesmo comportamento, sem chunks que a
// TV não carregue.
const loadSearchView = () =>
  import('./components/SearchView').then((m) => ({ default: m.SearchView }));
const loadFutebolView = () =>
  import('./components/FutebolView').then((m) => ({ default: m.FutebolView }));
const loadHistoryView = () =>
  import('./components/HistoryView').then((m) => ({ default: m.HistoryView }));
const loadProfileView = () =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }));
const loadSettingsView = () =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }));
const loadAddonsView = () =>
  import('./components/AddonsView').then((m) => ({ default: m.AddonsView }));
const loadAuthGate = () =>
  import('./components/AuthGate').then((m) => ({ default: m.AuthGate }));
const loadAuthBridgeView = () =>
  import('./components/AuthBridgeView').then((m) => ({ default: m.AuthBridgeView }));
const loadPlayerModal = () =>
  import('./components/PlayerModal').then((m) => ({ default: m.PlayerModal }));
const loadDetailModal = () =>
  import('./components/DetailModal').then((m) => ({ default: m.DetailModal }));
const loadLiveTVGuide = () =>
  import('./components/LiveTVGuide').then((m) => ({ default: m.LiveTVGuide }));
const SearchView = React.lazy(loadSearchView);
const FutebolView = React.lazy(loadFutebolView);
const HistoryView = React.lazy(loadHistoryView);
const ProfileView = React.lazy(loadProfileView);
const SettingsView = React.lazy(loadSettingsView);
const AddonsView = React.lazy(loadAddonsView);
const AuthGate = React.lazy(loadAuthGate);
const AuthBridgeView = React.lazy(loadAuthBridgeView);
const PlayerModal = React.lazy(loadPlayerModal);
const DetailModal = React.lazy(loadDetailModal);
const LiveTVGuide = React.lazy(loadLiveTVGuide);
const viewFallback = <p className="text-sm text-[#8E9BB8] px-4 py-5">A carregar…</p>;
const overlayFallback = <div className="fixed inset-0 z-50 bg-black" aria-hidden="true" />;
import { unlockAudioOnTap } from './utils/audioUnlock';
import { focusInitialContent, useTVKeyboardNavigation } from './hooks/useTVKeyboardNavigation';
import { useWakeLock } from './hooks/useWakeLock';
import type { UserSyncedProfile } from './services/firestoreUser';

// Firebase (auth + firestore) fora do bundle inicial: carrega em
// paralelo logo depois da primeira pintura, sem bloquear catálogos
// nem navegação. As escritas passam por loadFirestoreUser() — se o
// utilizador ainda não foi resolvido (uid null) nem são tentadas,
// exatamente como antes.
const loadFirestoreUser = () => import('./services/firestoreUser');
const loadFirebaseAuth = async () => {
  const [{ auth }, authModule] = await Promise.all([
    import('./firebase'),
    import('firebase/auth'),
  ]);
  return { auth, ...authModule };
};
import {
  STORAGE_KEYS,
  loadFavorites,
  loadHistory,
  loadListSources,
  loadRecentLiveChannels,
  loadStremioAddons,
  loadKodiAddons,
  normalizeListSourceKind,
  saveKodiAddons,
  saveListSources,
  saveStremioAddons,
  scopedKey,
  store,
} from './services/storage';
import { fetchCatalogText, fetchText } from './services/catalogFetch';
import { resolveItemSources } from './utils/itemSources';
// streamingApi (parsers VOD/EPG/addons, resolução de fontes, fichas)
// fora do bundle inicial: só é preciso para VOD/addons/play/detalhe e
// chega em chunk próprio pré-carregado em tempo livre (tier 1) e no
// primeiro toque/foco — o play não espera por ele em ligação normal.
const loadStreamingApi = () => import('./services/streamingApi');
// Xtream só quando essa fonte está ativa (chunk próprio).
const loadXtreamApi = () => import('./services/xtreamApi');
import { isBlockedPlaceholderUrl } from './utils/streamProxy';
import {
  dailyHighlights,
  isExplicitItemBlocked,
  itemBlockKey,
  itemId,
  itemName,
  relatedMediaItems,
  visibleItems,
} from './utils/catalog';
import {
  LANCAMENTOS_CATEGORY_ID,
  isLancamentosCategoryId,
  tmdbGenreCategoryId,
  tmdbGenreIdFromCategoryId,
  useTmdbBrowse,
  useTmdbGenres,
  type TmdbGenre,
} from './utils/tmdbCatalog';
import { normalizeChannelName } from './utils/epg';
import { isBackKey, isEditableElement } from './utils/spatialNav';
import {
  exitTizenApp,
  isDuplicateTizenBack,
  isTizenHWKeyBackEvent,
  isTizenTV,
} from './utils/tizenBack';
import {
  DOUBLE_BACK_IDLE,
  DOUBLE_BACK_WINDOW_MS,
  cancelDoubleBack,
  pressBackForExit,
  type DoubleBackState,
} from './utils/doubleBackExit';
import type { AuthBridgeQueryState } from './utils/authBridge';
import {
  addonServerKey,
  deriveAddonServers,
  deriveServers,
  filterSourcesByServers,
  loadDisabledServers,
  saveDisabledServers,
  type ServerInfo,
} from './utils/servers';
import {
  loadSaimoCatalogs,
  loadSaimoReserveChannels,
  mergeReserveIntoChannelItems,
  resolveSaimoSources,
  RADIOS_CATEGORY_ID,
  RESTRITOS_CATEGORY_ID,
  RESTRITOS_CATEGORY_NAME,
} from './utils/saimoList';
import {
  isAdultosTabVisible,
  isRestritoId,
  isRestritoItem,
  restritoItems,
  withoutRestritos,
} from './utils/adultos';
import { isLegacyTv, preloadHls } from './utils/legacyTv';
import {
  getConnectionMode,
  setConnectionMode,
  type ConnectionMode,
} from './utils/connectionRoute';
import {
  clearSeriesResume,
  episodeLabel,
  findEpisode,
  firstEpisode,
  isResumeFinished,
  loadSeriesResume,
  localResumeStorage,
  nextEpisode,
  saveSeriesResume,
  type SeriesResume,
} from './utils/seriesResume';
import {
  enableFichasPosters,
  enableLegacyFichasPosters,
  registerFichasPosterResolver,
} from './utils/posterCache';
import {
  catalogCacheKey,
  readCatalogCache,
  writeCatalogCache,
} from './utils/catalogCache';
import {
  clearMovieResume,
  isMovieResumeFinished,
  loadMovieResume,
  movieResumeStartAt,
  orderSourcesPreferredFirst,
  saveMovieResume,
  type MovieResume,
} from './utils/continueWatching';
import { isViewHidden, markViewVisited, shouldRenderView } from './utils/keepAlive';
import { scheduleIdle } from './utils/idle';

function emptyCatalogs(): CatalogMap {
  return {
    canais: { categories: [], items: [], loaded: false, error: null },
    filmes: { categories: [], items: [], loaded: false, error: null },
    series: { categories: [], items: [], loaded: false, error: null },
    kids: { categories: [], items: [], loaded: false, error: null },
  };
}

const EMPTY_CATALOGS: CatalogMap = {
  canais: { categories: [], items: [], loaded: false, error: null },
  filmes: { categories: [], items: [], loaded: false, error: null },
  series: { categories: [], items: [], loaded: false, error: null },
  kids: { categories: [], items: [], loaded: false, error: null },
};

/** Categorias vazias estáveis: um `[]` novo a cada render furava o memo das grelhas. */
const EMPTY_CATEGORIES: Category[] = [];

/** onSelectCategory estável para grelhas sem faixa de categorias. */
const noopSelectCategory = (): void => undefined;

/**
 * Faixa de categorias Filmes/Séries: Lançamentos (primeira), géneros TMDB
 * em pt-BR, e depois as etiquetas locais do categorias.txt (Kids, Anime,
 * Dorama, Novela…) que não duplicam um género TMDB. As categorias
 * "Letra X" saem da faixa — o catálogo completo continua em "Todos" e na
 * pesquisa. Por aba (keep-alive): cada grelha tem as suas.
 */
function buildVodCategories(
  sectionCategories: Category[] | undefined,
  tmdbGenres: TmdbGenre[]
): Category[] {
  const norm = (s: string): string =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const tmdbNames = new Set(tmdbGenres.map((g) => norm(g.name)));
  const localKept = (sectionCategories || []).filter((cat) => {
    const name = String(cat.category_name || '').trim();
    if (/^letra\s/i.test(name)) return false;
    return !tmdbNames.has(norm(name));
  });
  return [
    { category_id: LANCAMENTOS_CATEGORY_ID, category_name: 'Lançamentos', parent_id: 0 },
    ...tmdbGenres.map((g) => ({
      category_id: tmdbGenreCategoryId(g.id),
      category_name: g.name,
      parent_id: 0,
    })),
    ...localKept,
  ];
}

/** Seleção TMDB (Lançamentos ou género) vs etiqueta local/Todos. */
function isTmdbCategorySelection(categoryId: string | null): boolean {
  return isLancamentosCategoryId(categoryId) || tmdbGenreIdFromCategoryId(categoryId) > 0;
}

/** Itens locais da grelha conforme a etiqueta escolhida (Todos = tudo). */
function filterVodItems(base: MediaItem[], categoryId: string | null): MediaItem[] {
  if (!categoryId) return base;
  return base.filter(
    (item) =>
      (item.category_ids || []).includes(categoryId) ||
      String(item.category_id) === String(categoryId)
  );
}

function vodSubtitleFor(
  kind: 'filmes' | 'series',
  categoryId: string | null,
  tmdbGenres: TmdbGenre[]
): string {
  if (isLancamentosCategoryId(categoryId))
    return 'Lançamentos · últimos 8 meses, do mais recente ao mais antigo';
  const genreId = tmdbGenreIdFromCategoryId(categoryId);
  if (genreId > 0) {
    const genre = tmdbGenres.find((g) => g.id === genreId);
    if (genre)
      return kind === 'series'
        ? `Séries de ${genre.name} · da lista`
        : `Filmes de ${genre.name} · da lista`;
  }
  return kind === 'series' ? 'Séries da lista e addons' : 'Catálogo da lista e addons';
}

/** Põe a mesma mensagem de erro nas secções vazias (nunca por cima de conteúdo carregado). */
function withSectionErrors(catalogs: CatalogMap, message: string): CatalogMap {
  return {
    canais: { ...catalogs.canais, error: catalogs.canais.items.length ? catalogs.canais.error : message },
    filmes: { ...catalogs.filmes, error: catalogs.filmes.items.length ? catalogs.filmes.error : message },
    series: { ...catalogs.series, error: catalogs.series.items.length ? catalogs.series.error : message },
    kids: catalogs.kids,
  };
}

interface PlayingState {
  item: MediaItem;
  view: MediaKind;
  sources: StreamSource[];
  episodeSources?: StreamSource[];
  /** O título tinha fontes, mas todas caíram no filtro de servidores. */
  blockedByServerFilter?: boolean;
  /** O fallback Stremio por título foi tentado e não encontrou nada. */
  stremioFallbackTried?: boolean;
  /** Episódio a tocar (séries) — para o retomar e o próximo episódio. */
  episode?: SantsTVEpisode;
  /** Retomar no segundo exato (séries). */
  startAt?: number;
}

interface DetailState {
  item: MediaItem;
  view: MediaKind;
}

const HAD_SESSION_KEY = 'santstv-had-session-v1';

/**
 * Há sinal de sessão Firebase anterior neste aparelho? Sem sinal, o
 * Firebase (auth+firestore, ~460 KB) nem é baixado no arranque — só
 * entra por intenção (Perfil/login) ou bridge. Com sinal, carrega em
 * tempo livre como antes e a sessão restaura sozinha.
 */
async function hasPriorSessionHint(): Promise<boolean> {
  try {
    if (window.localStorage.getItem(HAD_SESSION_KEY) === '1') return true;
    if (window.localStorage.getItem('kamuflatv_auth_bridge_pending')) return true;
    if (window.sessionStorage.getItem('kamuflatv_auth_bridge_pending')) return true;
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i) || '';
      if (key.startsWith('firebase:authUser:')) return true;
    }
    if (new URLSearchParams(window.location.search).get('authBridge') === '1') return true;
  } catch {
    // storage inacessível: segue para a verificação IndexedDB
  }
  try {
    const idb = indexedDB as IDBFactory & {
      databases?: () => Promise<Array<{ name?: string }>>;
    };
    if (idb.databases) {
      const dbs = await idb.databases();
      if (dbs.some((db) => db.name === 'firebaseLocalStorageDb')) return true;
    }
  } catch {
    // sem databases(): fica a pista do localStorage
  }
  return false;
}

/** Porta de dados: resolve por intenção ou por temporizador idle longo. */
interface DataGate {
  promise: Promise<void>;
  resolve: () => void;
  done: boolean;
}

function makeDataGate(): DataGate {
  let resolveFn: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    resolveFn = resolve;
  });
  const gate: DataGate = {
    promise,
    done: false,
    resolve: () => {
      if (gate.done) return;
      gate.done = true;
      resolveFn();
    },
  };
  return gate;
}

export default function App(): React.ReactElement {
  useTVKeyboardNavigation();
  // Ecrã ligado em qualquer página do app (não só no player); no-op
  // silencioso nos navegadores sem a Wake Lock API.
  useWakeLock();

  const [view, setView] = useState<NavView>('inicio');
  // Transição instantânea de abas (keep-alive): abas de conteúdo visitadas
  // ficam montadas e só ocultas — voltar a uma aba não remonta cards nem
  // re-decodifica imagens. A posição de scroll de cada aba guarda-se à
  // parte e repõe-se na troca (o contentor de scroll é um só, o <main>).
  const [visitedViews, setVisitedViews] = useState<ReadonlySet<NavView>>(
    () => new Set<NavView>(['inicio'])
  );
  const mainRef = useRef<HTMLElement>(null);
  const scrollPositionsRef = useRef<Partial<Record<NavView, number>>>({});
  const viewRef = useRef<NavView>('inicio');
  viewRef.current = view;
  const [settingsFocus, setSettingsFocus] = useState<'general' | 'parental' | undefined>(undefined);
  const [catalogs, setCatalogs] = useState<CatalogMap>(EMPTY_CATALOGS);
  const [epgMap, setEpgMap] = useState<Record<string, EPGProgram[]>>({});
  const [events, setEvents] = useState<MediaItem[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [loadingCatalogs, setLoadingCatalogs] = useState(true);
  // Geração da carga de catálogos: na TV legacy o VOD/EPG chegam em
  // segundo plano depois dos canais; uma recarga nova invalida as fases
  // antigas para não sobrescreverem o estado com dados velhos.
  const catalogLoadTokenRef = useRef(0);
  // Portas de dados pesados (site principal): VOD+addons, EPG e fichas
  // não competem com os primeiros segundos — entram por intenção
  // (aba/detalhe/guia) ou em idle longo, o que chegar primeiro. Na TV
  // legacy mantém-se o espaçamento próprio (3 s / 8 s).
  const vodGateRef = useRef<DataGate>(makeDataGate());
  const epgGateRef = useRef<DataGate>(makeDataGate());
  // Tela de carregamento (~5 s): tudo baixa durante o splash para o
  // site ficar instantâneo depois. Mínimo 5 s desde a navegação;
  // entra quando o essencial (canais) está pronto; teto de segurança
  // 12 s no site / 15 s na TV legacy para nunca prender o utilizador
  // (o resto continua em segundo plano).
  const [splashDone, setSplashDone] = useState(false);
  const [chunksReady, setChunksReady] = useState(0);
  const [chunksTotal, setChunksTotal] = useState(0);
  const authStartedRef = useRef(false);
  const startAuthRef = useRef<() => void>(() => undefined);

  const [user, setUser] = useState<User | null>(null);
  const [pendingUser, setPendingUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [localMode, setLocalMode] = useState(false);
  // Bridge de auth só quando há sinal dele (URL ou pendente guardado):
  // o módulo authBridge sai do arranque normal. O estado inicial já
  // nasce ativo nesses casos para não piscar a home antes da vista.
  const [bridgeQuery, setBridgeQuery] = useState<AuthBridgeQueryState>(() => {
    try {
      const active =
        new URLSearchParams(window.location.search).get('authBridge') === '1' ||
        Boolean(window.localStorage.getItem('kamuflatv_auth_bridge_pending')) ||
        Boolean(window.sessionStorage.getItem('kamuflatv_auth_bridge_pending'));
      return { active, provider: null, state: '', returnTo: '' };
    } catch {
      return { active: false, provider: null, state: '', returnTo: '' };
    }
  });
  useEffect(() => {
    if (!bridgeQuery.active) return;
    let cancelled = false;
    void import('./utils/authBridge')
      .then((m) => {
        if (cancelled) return;
        const resolved = m.resolveInitialBridgeQuery(window.location.search);
        setBridgeQuery(resolved);
        if (resolved.active) startAuthRef.current();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Só no arranque: bridgeQuery.active inicial é o sinal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [listSources, setListSources] = useState<ListSourcesConfig>(() => loadListSources(null));
  // Modo de conexão (Configurações › Conexão): contorno de redes que
  // bloqueiam os hosts de conteúdo. O estado vive no connectionRoute
  // (listas e player leem-no na hora de buscar/tocar); aqui guarda-se
  // para a interface e para recarregar os catálogos ao mudar.
  const [connectionMode, setConnectionModeState] = useState<ConnectionMode>(() =>
    getConnectionMode()
  );
  const changeConnectionMode = useCallback((mode: ConnectionMode) => {
    setConnectionMode(mode);
    void loadStreamingApi().then((m) => m.clearCatalogFetchCaches()).catch(() => undefined);
    setConnectionModeState(mode);
  }, []);
  const [stremioAddons, setStremioAddons] = useState<StremioAddonConfig[]>(() => loadStremioAddons(null));
  const [kodiAddons, setKodiAddons] = useState<KodiAddonConfig[]>(() => loadKodiAddons(null));

  // --- Escolha de servidores (Configurações › Servidores) -------------------
  // Guarda-se só o conjunto dos DESLIGADOS: sem nada guardado tudo está
  // ligado, e um servidor novo de um catálogo futuro fica ligado por omissão.
  const [disabledServers, setDisabledServers] = useState<Set<string>>(() => loadDisabledServers());
  const servers: ServerInfo[] = useMemo(() => {
    const items = [...catalogs.canais.items, ...catalogs.filmes.items, ...catalogs.series.items];
    const hostServers = deriveServers(items);
    // Addons como servidores: os itens Stremio não trazem URL de stream
    // (resolvem-se por título na hora de tocar), por isso o addon em si
    // é a linha do servidor; os canais Kodi trazem URLs reais e os seus
    // hosts já aparecem em hostServers, mas a linha do addon é o
    // interruptor do addon inteiro. Só entram os addons da fonte ativa.
    const kind = normalizeListSourceKind(listSources.sourceKind);
    const addonKinds: Array<'stremio' | 'kodi'> =
      kind === 'stremio' ? ['stremio'] : kind === 'kodi' ? ['kodi'] : kind === 'saimo' ? ['stremio', 'kodi'] : [];
    const addonServers = deriveAddonServers(items, [
      ...(addonKinds.includes('stremio')
        ? stremioAddons
            .filter((a) => a.enabled)
            .map((a) => ({ kind: 'stremio' as const, id: a.id, name: a.name, url: a.baseUrl }))
        : []),
      ...(addonKinds.includes('kodi')
        ? kodiAddons
            .filter((a) => a.enabled && a.embeddedPlaylist)
            .map((a) => ({ kind: 'kodi' as const, id: a.id, name: a.name, url: a.playlistUrl || a.sourceUrl }))
        : []),
    ]);
    return [...hostServers, ...addonServers];
  }, [catalogs, listSources, stremioAddons, kodiAddons]);
  useEffect(() => {
    saveDisabledServers(disabledServers);
  }, [disabledServers]);
  const toggleServer = useCallback((key: string) => {
    setDisabledServers((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const enableAllServers = useCallback(() => setDisabledServers(new Set()), []);
  const disableAllServers = useCallback(
    () => setDisabledServers(new Set(servers.map((s) => s.key))),
    [servers]
  );
  const enableOnlyServer = useCallback(
    (key: string) => setDisabledServers(new Set(servers.map((s) => s.key).filter((k) => k !== key))),
    [servers]
  );

  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadFavorites(null).ids);
  const [favoriteItems, setFavoriteItems] = useState<MediaItem[]>(() => loadFavorites(null).items);
  const [historyItems, setHistoryItems] = useState<MediaItem[]>(() => loadHistory(null));
  const [recentChannels, setRecentChannels] = useState<RecentChannel[]>(() => loadRecentLiveChannels(null));
  const [blockedItems, setBlockedItems] = useState<Set<string>>(new Set());
  const [categoryPrefs, setCategoryPrefs] = useState<Record<string, boolean>>({});
  const [parentalPassword, setParentalPassword] = useState('0000');
  const [autoOpenLastChannel, setAutoOpenLastChannel] = useState(false);
  const [lastLiveChannel, setLastLiveChannel] = useState<{ id: string; name: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  // Categoria escolhida POR ABA (Filmes/Séries): com keep-alive, voltar à
  // aba encontra o filtro como ficou — antes cada troca repunha "Todos" e
  // a grelha TMDB voltava a buscar páginas.
  const [filmesCategoryId, setFilmesCategoryId] = useState<string | null>(null);
  const [seriesCategoryId, setSeriesCategoryId] = useState<string | null>(null);
  const [playing, setPlaying] = useState<PlayingState | null>(null);
  const playingRef = useRef<PlayingState | null>(null);
  playingRef.current = playing;
  // Próximo episódio automático (séries): contagem decrescente depois
  // de um episódio acabar; fim da série quando era o último episódio.
  const [nextUp, setNextUp] = useState<{ episode: SantsTVEpisode; secondsLeft: number } | null>(
    null
  );
  const [seriesEnded, setSeriesEnded] = useState(false);
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [detailEpisodes, setDetailEpisodes] = useState<Record<string, SantsTVEpisode[]> | null>(null);
  // A carregar os episódios do detalhe (o detalhe abre a série e a
  // lista carrega sozinha — sem botão "Carregar episódios").
  const [detailEpisodesLoading, setDetailEpisodesLoading] = useState(false);
  const detailEpisodesLoadTokenRef = useRef(0);
  // De onde vieram os episódios do detalhe (ex.: via addon Stremio) e a
  // explicação quando a série não tem episódios em lado nenhum.
  const [detailEpisodesSource, setDetailEpisodesSource] = useState<string | null>(null);
  const [detailNoEpisodesHint, setDetailNoEpisodesHint] = useState<string | null>(null);
  const [guideChannel, setGuideChannel] = useState<MediaItem | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  // Botão Voltar (um só dono, aqui no App) e confirmação de fecho do app.
  const [playerOverlayOpen, setPlayerOverlayOpen] = useState(false);
  const [closeOverlayRequest, setCloseOverlayRequest] = useState(0);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [closeBlocked, setCloseBlocked] = useState(false);
  // Duplo Voltar na home: primeiro arma + aviso, segundo confirma.
  const [exitHintOpen, setExitHintOpen] = useState(false);
  const doubleBackRef = useRef<DoubleBackState>(DOUBLE_BACK_IDLE);
  const exitHintTimerRef = useRef<number | null>(null);

  const uidRef = useRef<string | null>(null);
  const historyItemsRef = useRef<MediaItem[]>(loadHistory(null));
  const recentChannelsRef = useRef<RecentChannel[]>(loadRecentLiveChannels(null));
  const catalogsRef = useRef(catalogs);
  catalogsRef.current = catalogs;
  const autoOpenedRef = useRef(false);
  const progressFlushRef = useRef<number | null>(null);

  const userLabel = user?.displayName || user?.email || 'Visitante';
  const userEmail = user?.email || '';
  const userProvider = user?.providerData?.[0]?.providerId || (localMode ? 'local' : 'email');

  // --- Auth: sessão Firebase + sincronização Firestore -----------------------
  // O Firebase só é baixado com pista de sessão anterior (idle, como
  // antes) ou por intenção (Perfil, modal de login, bridge). Visitante
  // sem sessão não paga ~460 KB de auth+firestore no arranque.
  useEffect(() => {
    let cancelled = false;
    let unsub: (() => void) | undefined;
    let unsubData: (() => void) | undefined;
    let cancelIdle: (() => void) | undefined;
    const startAuth = () => {
      if (authStartedRef.current || cancelled) return;
      authStartedRef.current = true;
      void (async () => {
      let authModule: Awaited<ReturnType<typeof loadFirebaseAuth>>;
      let firestoreUser: Awaited<ReturnType<typeof loadFirestoreUser>>;
      try {
        [authModule, firestoreUser] = await Promise.all([
          loadFirebaseAuth(),
          loadFirestoreUser(),
        ]);
      } catch {
        return;
      }
      if (cancelled) return;
      const { auth, onAuthStateChanged } = authModule;
      unsub = onAuthStateChanged(auth, (nextUser) => {
      try {
        if (nextUser) window.localStorage.setItem(HAD_SESSION_KEY, '1');
        else window.localStorage.removeItem(HAD_SESSION_KEY);
      } catch {
        // pista de sessão é só otimização
      }
      setUser(nextUser);
      uidRef.current = nextUser?.uid || null;
      setPendingUser(nextUser && !nextUser.emailVerified ? nextUser : null);
      if (nextUser) {
        setListSources(loadListSources(nextUser.uid));
        setStremioAddons(loadStremioAddons(nextUser.uid));
        setKodiAddons(loadKodiAddons(nextUser.uid));
        const fav = loadFavorites(nextUser.uid);
        setFavoriteIds(fav.ids);
        setFavoriteItems(fav.items);
        setHistoryItems(loadHistory(nextUser.uid));
        setRecentChannels(loadRecentLiveChannels(nextUser.uid));
        void firestoreUser.ensureUserProfile(nextUser).catch(() => undefined);
        unsubData?.();
        unsubData = firestoreUser.subscribeUserData(nextUser.uid, {
          onProfile: (profile: UserSyncedProfile) => {
            setParentalPassword(profile.parentalPassword || '0000');
            setAutoOpenLastChannel(profile.autoOpenLastChannel);
            setLastLiveChannel(profile.lastLiveChannel);
          },
          onHistory: (items) => {
            historyItemsRef.current = items;
            setHistoryItems(items);
          },
          onFavorites: (ids, items) => {
            setFavoriteIds(ids);
            setFavoriteItems(items);
          },
          onBlockedItems: (keys) => setBlockedItems(keys),
          onCategoryPrefs: (prefs) => setCategoryPrefs(prefs),
          onRecentChannels: (channels) => {
            recentChannelsRef.current = channels;
            setRecentChannels(channels);
          },
          onError: () => undefined,
        });
      } else {
        unsubData?.();
        unsubData = undefined;
      }
      });
      })();
    };
    startAuthRef.current = startAuth;
    // TV legacy: comportamento de sempre (auth em idle) — o Chromium
    // antigo pode não expor as pistas de sessão e a retoma do último
    // canal depende do perfil sincronizado.
    if (isLegacyTv) {
      cancelIdle = scheduleIdle(startAuth, 3000);
    } else {
      void hasPriorSessionHint().then((hint) => {
        if (hint && !cancelled) cancelIdle = scheduleIdle(startAuth, 3000);
      });
    }
    return () => {
      cancelled = true;
      cancelIdle?.();
      unsubData?.();
      unsub?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Catálogos -------------------------------------------------------------
  // Fonte da lista ativa (Configurações › Fonte da lista): 'saimo'
  // (padrão do Pro Max 1.4.0) usa a mesma lista do SantsCine, buscada
  // ao vivo — canais, rádios, restritos (desligado) e filmes/séries,
  // cada sub-fonte ligável/desligável; os addons do utilizador
  // misturam-se por cima. Qualquer outra fonte SUBSTITUI a lista
  // Saimo — o conteúdo vem SÓ dessa fonte.
  const reloadCatalogs = useCallback(async () => {
    const loadToken = ++catalogLoadTokenRef.current;
    setLoadingCatalogs(true);
    const sleep = (ms: number) =>
      new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    try {
      const kind = normalizeListSourceKind(listSources.sourceKind);

      // --- Xtream Codes ------------------------------------------------------
      if (kind === 'xtream') {
        const cfg = listSources.xtream;
        const { fetchXtreamCatalogs, isXtreamConfigured } = await loadXtreamApi();
        if (!isXtreamConfigured(cfg)) {
          const msg =
            'Xtream Codes sem configuração. Informe o servidor, o usuário e a senha em Configurações › Fonte da lista.';
          setCatalogs(withSectionErrors(emptyCatalogs(), msg));
          setEpgMap({});
          setEvents([]);
          setCatalogError(msg);
          return;
        }
        const xt = await fetchXtreamCatalogs(cfg);
        setCatalogs({
          canais: {
            categories: xt.channelCategories,
            items: xt.channels,
            loaded: true,
            error: xt.channels.length ? null : 'Nenhum canal ao vivo encontrado no Xtream.',
          },
          filmes: {
            categories: xt.movieCategories,
            items: xt.movies,
            loaded: true,
            error: xt.movies.length ? null : 'Nenhum filme encontrado no Xtream.',
          },
          series: {
            categories: xt.seriesCategories,
            items: xt.series,
            loaded: true,
            error: xt.series.length ? null : 'Nenhuma série encontrada no Xtream.',
          },
          kids: { categories: [], items: [], loaded: true, error: null },
        });
        // EPG do Xtream (xmltv.php) ainda não está ligado ao guia.
        setEpgMap({});
        setEvents([]);
        setCatalogError(xt.errors.length ? xt.errors[0] : null);
        return;
      }

      // --- Lista m3u ---------------------------------------------------------
      if (kind === 'm3u') {
        const url = (listSources.m3uUrl || '').trim();
        if (!url) {
          const msg =
            'Lista m3u sem URL. Informe a URL da lista em Configurações › Fonte da lista.';
          setCatalogs(withSectionErrors(emptyCatalogs(), msg));
          setEpgMap({});
          setEvents([]);
          setCatalogError(msg);
          return;
        }
        const text = await fetchText(url, 15000);
        const { parseM3uList } = await import('./utils/m3uParser');
        const parsed = parseM3uList(text);
        const m3uNote = 'A lista m3u só traz canais ao vivo (sem filmes, séries nem guia).';
        setCatalogs({
          canais: {
            categories: parsed.categories,
            items: parsed.channels,
            loaded: true,
            error: parsed.channels.length ? null : 'A lista m3u não trouxe nenhum canal.',
          },
          filmes: { categories: [], items: [], loaded: true, error: m3uNote },
          series: { categories: [], items: [], loaded: true, error: m3uNote },
          kids: { categories: [], items: [], loaded: true, error: null },
        });
        setEpgMap({});
        setEvents([]);
        setCatalogError(parsed.channels.length ? null : 'A lista m3u não trouxe nenhum canal.');
        return;
      }

      // --- Lista Saimo (padrão) / Addons Stremio / Addons Kodi --------------
      // Com a fonte ativa em 'stremio' ou 'kodi', a lista Saimo nem é
      // carregada: o conteúdo vem só dos addons escolhidos.
      let loaded: {
        catalogs: CatalogMap;
        epgMap: Record<string, EPGProgram[]>;
        events: MediaItem[];
        errors: string[];
      } = { catalogs: emptyCatalogs(), epgMap: {}, events: [], errors: [] };
      // Carga progressiva em todo o lado (site e TV legacy): a fase 1
      // traz só canais/rádios/restritos (centenas de KB) e a interface
      // fica utilizável de imediato — arranque e retoma do último canal
      // não esperam pelo VOD (shards de vários MB), pelo EPG
      // (epg.json ~4 MB) nem pelos addons. Essas fases chegam em
      // segundo plano e mesclam-se no estado sem derrubar o que já
      // está no ecrã. Na TV legacy as fases são espaçadas (3 s / 8 s)
      // para não saturarem a CPU fraca nem a internet roteada; no site
      // arrancam em tempo livre logo a seguir à primeira pintura.
      const userSources = resolveSaimoSources(listSources.saimoSources);
      const useStremio = kind === 'saimo' || kind === 'stremio';
      const useKodi = kind === 'saimo' || kind === 'kodi';

      // Addons do utilizador: catálogos Stremio + playlists Kodi (M3U),
      // todos em paralelo (antes era um await de cada vez: com vários
      // addons/catálogos, o arranque somava todos os tempos). A ordem
      // dos itens é a mesma de antes (addon a addon, catálogo a
      // catálogo) porque os resultados são achatados pela ordem das
      // tarefas, não pela ordem de chegada.
      const loadAddonCatalogs = async (): Promise<{
        movies: MediaItem[];
        series: MediaItem[];
        channels: MediaItem[];
        channelCategories: Category[];
      }> => {
        const hasAddons =
          stremioAddons.some((a) => useStremio && a.enabled) ||
          kodiAddons.some((a) => useKodi && a.enabled && a.embeddedPlaylist);
        if (!hasAddons) {
          return { movies: [], series: [], channels: [], channelCategories: [] };
        }
        const api = await loadStreamingApi();
        const tasks: Array<Promise<MediaItem[]>> = [];
        for (const addon of stremioAddons.filter((a) => useStremio && a.enabled)) {
          for (const cat of addon.catalogs) {
            // Catálogos `tv` são canais ao vivo (ex.: Fenix TV, com
            // "Fenix TV" e "Eventos Ao Vivo"): antes eram ignorados e o
            // addon devolvia zero itens.
            if (cat.type !== 'movie' && cat.type !== 'series' && cat.type !== 'tv') continue;
            tasks.push(
              (async (): Promise<MediaItem[]> => {
                try {
                  const data = (await api.fetchStremioJson(
                    `${addon.baseUrl}/catalog/${cat.type}/${cat.id}.json`,
                    8000
                  )) as { metas?: Array<Record<string, unknown>> };
                  const items: MediaItem[] = [];
                  for (const meta of data.metas || []) {
                    const item = api.mapStremioCatalogMetaToItem(addon, cat, meta);
                    if (item) items.push(item);
                  }
                  return items;
                } catch {
                  // Catálogo do addon sem resposta: ignora sem quebrar o resto.
                  return [];
                }
              })()
            );
          }
        }
        const perCatalog = await Promise.all(tasks);
        const movies: MediaItem[] = [];
        const series: MediaItem[] = [];
        const channels: MediaItem[] = [];
        const channelCategories: Category[] = [];
        for (const items of perCatalog) {
          for (const item of items) {
            if (item._view === 'filmes') movies.push(item);
            else if (item._view === 'series') series.push(item);
            else {
              channels.push(item);
              const categoryId = String(item.category_id || '');
              if (
                categoryId &&
                !channelCategories.some((c) => String(c.category_id) === categoryId)
              ) {
                channelCategories.push({
                  category_id: categoryId,
                  category_name: String(item.category_name || ''),
                  parent_id: 0,
                });
              }
            }
          }
        }
        const kodiEnabled = kodiAddons.filter(
          (a) => useKodi && a.enabled && a.embeddedPlaylist
        );
        const parseM3UPlaylist = kodiEnabled.length
          ? (await import('./utils/addonManager')).parseM3UPlaylist
          : null;
        for (const addon of kodiEnabled) {
          try {
            if (!parseM3UPlaylist) break;
            const parsed = parseM3UPlaylist(addon.embeddedPlaylist || '', addon.name, addon.id);
            channels.push(...parsed.channels);
            movies.push(...parsed.movies);
          } catch {
            // Playlist inválida: ignora.
          }
        }
        return { movies, series, channels, channelCategories };
      };

      if (kind !== 'saimo') {
        // Fonte só de addons: é o conteúdo inteiro, espera-se por ele
        // (agora em paralelo) como antes.
        const addon = await loadAddonCatalogs();
        let merged = loaded.catalogs;
        if (addon.movies.length || addon.series.length || addon.channels.length) {
          merged = {
            ...merged,
            canais: {
              ...merged.canais,
              categories: [...merged.canais.categories, ...addon.channelCategories],
              items: [...merged.canais.items, ...addon.channels],
            },
            filmes: { ...merged.filmes, items: [...merged.filmes.items, ...addon.movies] },
            series: { ...merged.series, items: [...merged.series.items, ...addon.series] },
          };
        }
        const totalItems =
          merged.canais.items.length + merged.filmes.items.length + merged.series.items.length;
        if (kind === 'stremio' && !stremioAddons.some((a) => a.enabled)) {
          const msg =
            'Nenhum addon Stremio ativo. Ative um addon em Configurações › Fonte da lista › Addons Stremio.';
          merged = withSectionErrors(merged, msg);
          setCatalogError(msg);
        } else if (kind === 'kodi' && !kodiAddons.some((a) => a.enabled && a.embeddedPlaylist)) {
          const msg =
            'Nenhum addon Kodi com lista. Adicione um addon Kodi com playlist em Configurações › Fonte da lista › Addons Kodi.';
          merged = withSectionErrors(merged, msg);
          setCatalogError(msg);
        } else if (totalItems === 0) {
          const msg =
            'Os addons ativos não devolveram conteúdo. Verifique os addons em Configurações › Fonte da lista.';
          merged = withSectionErrors(merged, msg);
          setCatalogError(msg);
        } else {
          setCatalogError(null);
        }
        setCatalogs(merged);
        setEpgMap({});
        setEvents([]);
        return;
      }

      // --- Fase 1 (Saimo): canais/rádios/restritos já -------------------
      // Reabrir instantâneo (só site principal): pinta já a fase 1 do
      // cache do aparelho (sem restritos, ver catalogCache) e busca a
      // lista fresca logo a seguir — stale-while-revalidate. O cache
      // nunca bloqueia: 250 ms no máximo à espera dele.
      const cacheKey = !isLegacyTv
        ? catalogCacheKey({
            channelsUrl: listSources.channelsUrl,
            canais: userSources.canais,
            radios: userSources.radios,
          })
        : null;
      let paintedFromCache = false;
      if (cacheKey) {
        const cached = await Promise.race([
          readCatalogCache(cacheKey),
          sleep(250).then(() => null),
        ]);
        if (cached && catalogLoadTokenRef.current === loadToken) {
          paintedFromCache = true;
          setCatalogs({
            ...emptyCatalogs(),
            canais: {
              categories: cached.categories,
              items: cached.items,
              loaded: true,
              error: null,
            },
            filmes: { categories: [], items: [], loaded: false, error: null },
            series: { categories: [], items: [], loaded: false, error: null },
          });
          setLoadingCatalogs(false);
        }
      }
      try {
        const saimo = await loadSaimoCatalogs(
          { ...listSources.saimoSources, vod: false },
          listSources.channelsUrl,
          listSources.vodUrl,
          {
            fetchText: fetchCatalogText,
            fetchVod: (vodUrl: string) =>
              loadStreamingApi().then((m) => m.fetchSantsTVVod(vodUrl)),
            // Só o catalogo.txt no arranque; canais.txt (reserva, hoje
            // idêntico byte a byte) mescla em segundo plano.
            channelMode: 'primary',
          }
        );
        loaded = {
          catalogs: saimo.catalogs,
          epgMap: {},
          events: [],
          errors: saimo.errors,
        };
        if (cacheKey && saimo.counts.canais + saimo.counts.radios > 0) {
          void writeCatalogCache(cacheKey, saimo.catalogs);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Falha ao carregar a lista.';
        if (!paintedFromCache) {
          setCatalogs(withSectionErrors(emptyCatalogs(), msg));
          setEpgMap({});
          setEvents([]);
        }
        // Com cache pintado, o conteúdo fica e o erro avisa por cima.
        setCatalogError(msg);
        return;
      }
      let merged = loaded.catalogs;
      if (userSources.vod) {
        // VOD ainda a caminho (fase 2 em segundo plano): grelhas em
        // estado de carga, sem a nota de "desligado" que a fase 1 gerou
        // ao carregar com vod:false.
        merged = {
          ...merged,
          filmes: { ...merged.filmes, loaded: false, error: null },
          series: { ...merged.series, loaded: false, error: null },
        };
      }
      setCatalogs(merged);
      setEpgMap({});
      setEvents([]);
      setCatalogError(loaded.errors.length ? loaded.errors[0] : null);
      // Interface utilizável já: não esperar pelas fases seguintes
      // (o finally também desliga, mas a retoma automática e o guia
      // dependem deste estado).
      setLoadingCatalogs(false);

      // --- Fases em segundo plano: reserva, VOD + addons, EPG, fichas --
      // Site principal: nada pesado compete com os primeiros segundos.
      // VOD+addons entram por intenção (Filmes/Séries/Busca/…) ou aos
      // 4 s em tempo livre; EPG (~891 KB) por intenção (Ao vivo/guia/
      // player) ou aos 15 s — o "agora/a seguir" da home chega sempre;
      // fichas (~1,5 MB) por intenção ou aos 20 s. TV legacy mantém o
      // espaçamento de sempre (3 s / fichas / +8 s EPG).
      void (async () => {
        const waitGate = (gate: DataGate, ms: number) =>
          Promise.race([
            gate.promise,
            sleep(ms).then(
              () =>
                new Promise<void>((resolve) => {
                  scheduleIdle(resolve, 2000);
                })
            ),
          ]);

        // Reserva de canais (canais.txt): fontes extra mescladas sem
        // pagar o ficheiro duplicado no arranque.
        if (userSources.canais) {
          void (async () => {
            await sleep(isLegacyTv ? 3000 : 1500);
            if (catalogLoadTokenRef.current !== loadToken) return;
            const reserve = await loadSaimoReserveChannels(
              listSources.channelsUrl,
              fetchCatalogText
            );
            if (!reserve || catalogLoadTokenRef.current !== loadToken) return;
            setCatalogs((prev) => ({
              ...prev,
              canais: {
                ...prev.canais,
                categories: [
                  ...prev.canais.categories,
                  ...reserve.categories.filter(
                    (cat) =>
                      !prev.canais.categories.some(
                        (c) => String(c.category_id) === String(cat.category_id)
                      )
                  ),
                ],
                items: mergeReserveIntoChannelItems(prev.canais.items, reserve),
              },
            }));
          })();
        }

        const epgPromise =
          !isLegacyTv && userSources.canais
            ? (async () => {
                await waitGate(epgGateRef.current, 15000);
                if (catalogLoadTokenRef.current !== loadToken) return;
                const api = await loadStreamingApi();
                const epg = await api.fetchSantsTVEpg(listSources.channelsUrl);
                if (catalogLoadTokenRef.current !== loadToken) return;
                if (Object.keys(epg).length) setEpgMap(epg);
              })().catch(() => undefined)
            : null;

        if (!isLegacyTv && userSources.vod) {
          void sleep(20000).then(() => {
            if (catalogLoadTokenRef.current === loadToken) enableFichasPosters();
          });
        }

        if (isLegacyTv) {
          // TV legacy: 3 s para os logos dos canais carregarem e a home
          // ficar navegável antes de arrancar shards de vários MB pela
          // internet roteada (era "muito lento e sem capas e logos").
          await sleep(3000);
        } else {
          await waitGate(vodGateRef.current, 4000);
        }
        if (catalogLoadTokenRef.current !== loadToken) return;

        const [vodOnly, addon] = await Promise.all([
          userSources.vod
            ? loadSaimoCatalogs(
                { canais: false, radios: false, restritos: false, vod: true },
                listSources.channelsUrl,
                listSources.vodUrl,
                {
                  fetchText: fetchCatalogText,
                  fetchVod: (vodUrl: string) =>
                    loadStreamingApi().then((m) => m.fetchSantsTVVod(vodUrl)),
                }
              ).catch(() => null)
            : Promise.resolve(null),
          loadAddonCatalogs(),
        ]);
        if (catalogLoadTokenRef.current !== loadToken) return;
        setCatalogs((prev) => ({
          ...prev,
          canais: {
            ...prev.canais,
            categories: [
              ...prev.canais.categories,
              ...addon.channelCategories.filter(
                (cat) =>
                  !prev.canais.categories.some(
                    (c) => String(c.category_id) === String(cat.category_id)
                  )
              ),
            ],
            items: [...prev.canais.items, ...addon.channels],
          },
          filmes: {
            categories: vodOnly ? vodOnly.catalogs.filmes.categories : prev.filmes.categories,
            // VOD da lista primeiro, addons depois — como na carga completa.
            items: [...(vodOnly ? vodOnly.catalogs.filmes.items : []), ...addon.movies],
            loaded: true,
            error: userSources.vod
              ? vodOnly
                ? vodOnly.catalogs.filmes.error
                : 'Falha ao carregar filmes da lista.'
              : prev.filmes.error,
          },
          series: {
            categories: vodOnly ? vodOnly.catalogs.series.categories : prev.series.categories,
            items: [...(vodOnly ? vodOnly.catalogs.series.items : []), ...addon.series],
            loaded: true,
            error: userSources.vod
              ? vodOnly
                ? vodOnly.catalogs.series.error
                : 'Falha ao carregar séries da lista.'
              : prev.series.error,
          },
        }));
        if (vodOnly && vodOnly.errors.length && !loaded.errors.length) {
          setCatalogError(vodOnly.errors[0]);
        }

        if (isLegacyTv) {
          // Capas do fichas.txt logo depois do VOD e ANTES do EPG:
          // sem ele (e sem chave TMDB neste domínio) os filmes ficavam
          // quase todos sem capa, e esperar pelo EPG (3,99 MB) + 8 s
          // deixava os cartões sem capa durante demasiado tempo
          // ("os logos e capas devem aparecer").
          if (userSources.vod && catalogLoadTokenRef.current === loadToken) {
            await sleep(0);
            enableLegacyFichasPosters();
          }
          await sleep(8000);
          if (catalogLoadTokenRef.current !== loadToken) return;
          if (userSources.canais) {
            try {
              const api = await loadStreamingApi();
            const epg = await api.fetchSantsTVEpg(listSources.channelsUrl);
              if (catalogLoadTokenRef.current !== loadToken) return;
              if (Object.keys(epg).length) setEpgMap(epg);
            } catch {
              // Guia sem EPG, como no caminho normal quando falha.
            }
          }
          // hls.js em segundo plano: o primeiro play não espera por ele.
          if (catalogLoadTokenRef.current === loadToken) preloadHls();
        } else if (epgPromise) {
          await epgPromise;
        }
      })();
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Falha ao carregar o catálogo.');
    } finally {
      setLoadingCatalogs(false);
    }
    // connectionMode: mudar a rota em Configurações › Conexão
    // recarrega as listas já pela nova rota.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listSources, stremioAddons, kodiAddons, connectionMode]);

  useEffect(() => {
    void reloadCatalogs();
  }, [reloadCatalogs]);

  // Pré-carga total durante a tela de carregamento (site principal):
  // chunks de todas as abas/player/guia/detalhe + streamingApi +
  // hls.js em paralelo com prioridade ao essencial, e as portas de
  // dados (VOD/EPG/fichas) abertas já — quando o splash sai, trocar
  // de aba, abrir o guia/filmes e tocar é instantâneo. Firebase só
  // com pista de sessão (auth) ou intenção; o chunk do login segue a
  // mesma regra. Poupança de dados/2G: só o essencial. Na TV legacy
  // mantém-se a ordem espaçada atrás do splash (CPU fraca/hotspot:
  // "tudo em 5 s" saturava o roteamento e os logos não apareciam).
  useEffect(() => {
    if (isLegacyTv) return;
    vodGateRef.current.resolve();
    epgGateRef.current.resolve();
    enableFichasPosters();
    const connection = (
      navigator as unknown as {
        connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
      }
    ).connection;
    const essentialOnly =
      connection?.saveData ||
      connection?.effectiveType === 'slow-2g' ||
      connection?.effectiveType === '2g';
    const essential: Array<() => Promise<unknown>> = [
      loadPlayerModal,
      loadStreamingApi,
      loadLiveTVGuide,
      loadDetailModal,
    ];
    const rest: Array<() => Promise<unknown>> = [
      loadHistoryView,
      loadFutebolView,
      loadSearchView,
      loadSettingsView,
      loadAddonsView,
      loadProfileView,
    ];
    const loaders = essentialOnly ? essential : [...essential, ...rest];
    setChunksTotal(loaders.length);
    let cancelled = false;
    preloadHls();
    for (const load of loaders) {
      void load()
        .catch(() => undefined)
        .then(() => {
          if (!cancelled) setChunksReady((n) => n + 1);
        });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Saída do splash: mínimo ~5 s desde a navegação (o splash inline
  // do index.html conta desde o primeiro paint), essencial pronto
  // (canais carregados ou erro visível), teto 12 s / 15 s legacy.
  // Bridge de auth não passa pelo splash.
  useEffect(() => {
    if (bridgeQuery.active) {
      setSplashDone(true);
      return;
    }
    const startedAt =
      (window as unknown as { __santsSplashStart?: number }).__santsSplashStart ||
      Date.now();
    const minMs = 5000;
    const capMs = isLegacyTv ? 15000 : 12000;
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const essentialReady = catalogsRef.current.canais.loaded || Boolean(catalogError);
      if ((elapsed >= minMs && essentialReady) || elapsed >= capMs) {
        window.clearInterval(timer);
        setSplashDone(true);
      }
    }, 200);
    return () => window.clearInterval(timer);
    // catalogError lido por closure a cada tick via dependência.
  }, [bridgeQuery.active, catalogError]);

  // O splash inline do index.html sai quando o React assume o visual.
  useLayoutEffect(() => {
    document.getElementById('sants-splash')?.remove();
  }, []);

  // Primeiro toque/foco em qualquer sítio: garantir player + hls.js a
  // caminho antes do clique que abre o canal (o preload em idle pode
  // ainda não ter chegado em rede lenta).
  const playerPreloadedRef = useRef(false);
  const preloadPlayerOnce = useCallback(() => {
    if (playerPreloadedRef.current) return;
    playerPreloadedRef.current = true;
    void loadPlayerModal().catch(() => undefined);
    void loadStreamingApi().catch(() => undefined);
    preloadHls();
  }, []);

  // Retoma automática do último canal (watchdog armado no PlayerModal).
  useEffect(() => {
    if (!splashDone || autoOpenedRef.current || loadingCatalogs || !autoOpenLastChannel || !lastLiveChannel) return;
    const channel = catalogs.canais.items.find((c) => itemId(c) === lastLiveChannel.id);
    if (!channel || isRestritoItem(channel)) return;
    autoOpenedRef.current = true;
    void playItem(channel, 'canais');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [splashDone, loadingCatalogs, autoOpenLastChannel, lastLiveChannel, catalogs.canais.items]);

  // Foco inicial estilo app de TV: quando o splash sai, a seleção já
  // está visível no botão principal do herói (ou primeiro cartão), sem
  // precisar apertar uma seta para "acordar" o controle. Não rouba o
  // foco se já houver algo focado, modal/player aberto, ou se o
  // utilizador já estiver a usar mouse/toque (tratado no hook).
  useEffect(() => {
    if (!splashDone || playing || detail || authModalOpen) return;
    const t = window.setTimeout(() => focusInitialContent(), 60);
    return () => window.clearTimeout(t);
  }, [splashDone, playing, detail, authModalOpen, catalogs.canais.loaded]);

  // --- EPG por canal (para os rails) ----------------------------------------
  const epgByChannelId = useMemo(() => {
    const out: Record<string, EPGResult | null> = {};
    for (const ch of catalogs.canais.items) {
      const id = itemId(ch);
      const programs = epgMap[`id:${id}`] || epgMap[normalizeChannelName(ch.name)] || [];
      if (id) out[id] = { source: 'santstv', programs };
    }
    return out;
  }, [catalogs.canais.items, epgMap]);

  const allChannels = catalogs.canais.items;
  // Aba Adultos: existe só com a fonte Restritos (18+) ligada. Os
  // restritos vivem só nela — fora do Início, Ao vivo, busca e guia,
  // mesmo com a categoria adulta desbloqueada no controle dos pais.
  const adultosEnabled = isAdultosTabVisible(listSources);
  const adultosEnabledRef = useRef(adultosEnabled);
  adultosEnabledRef.current = adultosEnabled;
  const visibleChannels = useMemo(
    () =>
      withoutRestritos(
        visibleItems(allChannels, 'canais', catalogs, categoryPrefs, blockedItems)
      ),
    [allChannels, catalogs, categoryPrefs, blockedItems]
  );
  const adultosChannels = useMemo(
    () =>
      adultosEnabled
        ? restritoItems(allChannels).filter(
            (item) => !isExplicitItemBlocked(item, 'canais', blockedItems)
          )
        : [],
    [adultosEnabled, allChannels, blockedItems]
  );
  // Categorias do guia Ao vivo sem a categoria restrita (sem chip nem
  // vazamento); a aba Adultos usa a sua categoria única no player.
  const canaisCategories = useMemo(
    () =>
      catalogs.canais.categories.filter(
        (cat) => String(cat.category_id) !== RESTRITOS_CATEGORY_ID
      ),
    [catalogs.canais.categories]
  );
  // Histórico/recentes são automáticos: restrito nunca entra no rail
  // Continuar assistindo nem nos recentes, mesmo de sessões antigas.
  const publicHistoryItems = useMemo(
    () => historyItems.filter((item) => !isRestritoItem(item) && !isRestritoId(itemId(item))),
    [historyItems]
  );
  const publicRecentChannels = useMemo(
    () => recentChannels.filter((entry) => !isRestritoId(entry.id)),
    [recentChannels]
  );
  // Favoritos são escolha do utilizador: aparecem com Restritos ligado
  // e somem da Minha lista quando a fonte é desligada.
  const visibleFavoriteItems = useMemo(
    () => (adultosEnabled ? favoriteItems : withoutRestritos(favoriteItems)),
    [adultosEnabled, favoriteItems]
  );
  const visibleMovies = useMemo(
    () => visibleItems(catalogs.filmes.items, 'filmes', catalogs, categoryPrefs, blockedItems),
    [catalogs, categoryPrefs, blockedItems]
  );
  const visibleSeries = useMemo(
    () => visibleItems(catalogs.series.items, 'series', catalogs, categoryPrefs, blockedItems),
    [catalogs, categoryPrefs, blockedItems]
  );
  // Rádios vivem na categoria própria dentro de Ao vivo (vista dedicada
  // no menu, fileira no Início, busca e favoritos como canal ao vivo).
  const visibleRadios = useMemo(
    () =>
      visibleChannels.filter(
        (item) =>
          String(item.category_id) === RADIOS_CATEGORY_ID ||
          (item.category_ids || []).includes(RADIOS_CATEGORY_ID)
      ),
    [visibleChannels]
  );

  // --- Categorias TMDB (Filmes/Séries), uma grelha por aba -----------------
  // Keep-alive: Filmes e Séries têm estado próprio (categoria, páginas TMDB
  // já buscadas) e ficam montadas depois da primeira visita — voltar à aba
  // não remonta a grelha nem repete pedidos ao TMDB.
  const { genres: movieGenres } = useTmdbGenres('movie');
  const { genres: seriesGenres } = useTmdbGenres('tv');
  const isFilmesBlocked = useCallback(
    (item: MediaItem) => isExplicitItemBlocked(item, 'filmes', blockedItems),
    [blockedItems]
  );
  const isSeriesBlocked = useCallback(
    (item: MediaItem) => isExplicitItemBlocked(item, 'series', blockedItems),
    [blockedItems]
  );
  const filmesBrowse = useTmdbBrowse('movie', filmesCategoryId, visibleMovies, isFilmesBlocked);
  const seriesBrowse = useTmdbBrowse('tv', seriesCategoryId, visibleSeries, isSeriesBlocked);

  const filmesCategories = useMemo(
    () => buildVodCategories(catalogs.filmes.categories, movieGenres),
    [catalogs.filmes.categories, movieGenres]
  );
  const seriesCategories = useMemo(
    () => buildVodCategories(catalogs.series.categories, seriesGenres),
    [catalogs.series.categories, seriesGenres]
  );

  // Itens de cada grelha conforme a categoria escolhida na sua aba:
  //  - TMDB (Lançamentos/género): só títulos locais que casaram com o TMDB;
  //  - etiqueta local: filtro por category_id/category_ids;
  //  - Todos (null): o catálogo completo visível.
  const filmesItems = useMemo(
    () => (filmesBrowse ? filmesBrowse.items : filterVodItems(visibleMovies, filmesCategoryId)),
    [filmesBrowse, visibleMovies, filmesCategoryId]
  );
  const seriesItems = useMemo(
    () => (seriesBrowse ? seriesBrowse.items : filterVodItems(visibleSeries, seriesCategoryId)),
    [seriesBrowse, visibleSeries, seriesCategoryId]
  );

  const filmesSubtitle = useMemo(
    () => vodSubtitleFor('filmes', filmesCategoryId, movieGenres),
    [filmesCategoryId, movieGenres]
  );
  const seriesSubtitle = useMemo(
    () => vodSubtitleFor('series', seriesCategoryId, seriesGenres),
    [seriesCategoryId, seriesGenres]
  );

  const highlights = useMemo(
    () => dailyHighlights(visibleMovies, visibleSeries),
    [visibleMovies, visibleSeries]
  );

  // Fatias dos trilhos do Início memoizadas: um slice novo a cada render
  // furava o memo do ContentRail e reconstruía os cards à toa.
  // TV legacy: 10 por rail em vez de 16 — menos DOM, menos imagens a
  // pedir/descodificar e menos enriquecimento no arranque (4 rails:
  // 64 → 40 cards na home).
  const railSize = isLegacyTv ? 10 : 16;
  const channelsRailItems = useMemo(
    () => visibleChannels.slice(0, railSize),
    [visibleChannels, railSize]
  );
  const moviesRailItems = useMemo(
    () => visibleMovies.slice(0, railSize),
    [visibleMovies, railSize]
  );
  const seriesRailItems = useMemo(
    () => visibleSeries.slice(0, railSize),
    [visibleSeries, railSize]
  );
  const radiosRailItems = useMemo(
    () => visibleRadios.slice(0, railSize),
    [visibleRadios, railSize]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const pool = [...visibleChannels, ...visibleMovies, ...visibleSeries];
    return pool.filter((i) => itemName(i).toLowerCase().includes(q)).slice(0, 60);
  }, [searchQuery, visibleChannels, visibleMovies, visibleSeries]);

  // --- Reprodução ------------------------------------------------------------
  // Fonte em uso no player (última usada no continuar assistindo).
  const lastSourceUrlRef = useRef<string>('');
  const recordHistory = useCallback(
    (
      item: MediaItem,
      view: MediaKind,
      progress = 0,
      duration = 0,
      exact?: { seconds?: number; season?: string; episode?: string; sourceUrl?: string }
    ) => {
      const id = itemId(item);
      const existing = historyItemsRef.current.find(
        (h) => itemId(h) === id && h._view === view
      );
      // Arrancar a reprodução regista o item com progresso 0 — isso não
      // pode apagar onde o utilizador tinha parado (continuar exato).
      const keepExisting = progress <= 0 && !!existing;
      const next: MediaItem = {
        ...item,
        _view: view,
        _progress: keepExisting ? existing._progress : progress,
        _duration: keepExisting ? existing._duration : duration,
        _progressSeconds: keepExisting
          ? existing._progressSeconds
          : exact?.seconds && exact.seconds > 0
            ? exact.seconds
            : progress > 0 && duration > 0
              ? progress * duration
              : existing?._progressSeconds,
        _season: exact?.season || existing?._season,
        _episode: exact?.episode || existing?._episode,
        _lastSourceUrl: exact?.sourceUrl || existing?._lastSourceUrl,
        _resumeUrl: item.stream_url || (item.santstv_sources?.[0]?.url ?? ''),
        _resumeTitle: itemName(item),
        _srcType: view === 'canais' ? 'tv' : view === 'series' ? 'series' : 'movie',
        _srcId: id,
      };
      const rest = historyItemsRef.current.filter((h) => itemId(h) !== id || h._view !== view);
      const list = [next, ...rest].slice(0, 40);
      historyItemsRef.current = list;
      store.set(scopedKey(uidRef.current, STORAGE_KEYS.HISTORY), list);
      setHistoryItems(list);
      const uid = uidRef.current;
      if (uid && !keepExisting) {
        void loadFirestoreUser()
          .then((m) =>
            m.upsertWatchProgress({
          uid,
          item,
          view,
          progress,
          duration,
          resumeUrl: next._resumeUrl || '',
          resumeTitle: next._resumeTitle || '',
          srcType: next._srcType,
              srcId: id,
            })
          )
          .catch(() => undefined);
      }
    },
    []
  );

  // --- Retomar de séries -----------------------------------------------------
  // Último progresso visto (para guardar o retomar exato ao fechar o
  // player — o flush de 10 s do histórico pode estar atrasado).
  const latestProgressRef = useRef<{ seconds: number; duration: number } | null>(null);
  const seriesResumeSaveAtRef = useRef(0);

  /** Guarda o retomar da série a tocar (temporada, episódio, segundo). */
  const saveSeriesResumeNow = useCallback(() => {
    const current = playingRef.current;
    const latest = latestProgressRef.current;
    if (!current || current.view !== 'series' || !current.episode || !latest) return;
    if (!latest.duration || latest.seconds <= 0) return;
    saveSeriesResume(
      localResumeStorage,
      scopedKey(uidRef.current, STORAGE_KEYS.SERIES_RESUME),
      itemId(current.item),
      {
        season: current.episode.season,
        episode: current.episode.episode,
        time: latest.seconds,
        duration: latest.duration,
        updatedAt: Date.now(),
      }
    );
  }, []);

  /** Guarda o retomar do filme a tocar (segundo exato + fonte usada). */
  const saveMovieResumeNow = useCallback(() => {
    const current = playingRef.current;
    const latest = latestProgressRef.current;
    if (!current || current.view !== 'filmes' || !latest) return;
    if (!latest.duration || latest.seconds <= 0) return;
    saveMovieResume(
      localResumeStorage,
      scopedKey(uidRef.current, STORAGE_KEYS.MOVIE_RESUME),
      itemId(current.item),
      {
        time: latest.seconds,
        duration: latest.duration,
        sourceUrl: lastSourceUrlRef.current || undefined,
        updatedAt: Date.now(),
      }
    );
  }, []);

  /** Guarda já o retomar exato do que está a tocar (filme ou série). */
  const saveResumeNow = useCallback(() => {
    saveSeriesResumeNow();
    saveMovieResumeNow();
  }, [saveSeriesResumeNow, saveMovieResumeNow]);

  /** Fechar o player: guarda o retomar exato antes de desmontar. */
  // Fechar fecha de vez (sem mini player): guarda o retomar exato e
  // nenhum vídeo continua a tocar em miniatura.
  const closePlayer = useCallback(
    (_opts?: { muted: boolean }) => {
      saveResumeNow();
      setNextUp(null);
      setSeriesEnded(false);
      setPlaying(null);
    },
    [saveResumeNow]
  );

  // Streams crus de um item de addon Stremio (/stream/{type}/{id}.json),
  // sem filtro de servidores (quem chama aplica-o e decide o
  // blockedByServerFilter). Devolve [] sem addon ativo ou sem resposta.
  const fetchStremioItemStreams = useCallback(
    async (addonItem: MediaItem): Promise<StreamSource[]> => {
      const addon = stremioAddons.find((a) => a.id === addonItem.addon_id && a.enabled);
      if (!addon) return [];
      try {
        const api = await loadStreamingApi();
        const data = (await api.fetchStremioJson(
          api.stremioStreamUrl(
            addon.baseUrl,
            api.stremioTypeForItem(addonItem),
            addonItem._srcId || itemId(addonItem)
          ),
          10000
        )) as { streams?: Array<{ url?: string; name?: string; title?: string; description?: string; behaviorHints?: { notWebReady?: boolean; proxyHeaders?: { request?: Record<string, unknown> } } }> };
        return api.resolveStremioSources(data.streams || []);
      } catch {
        return [];
      }
    },
    [stremioAddons]
  );

  /**
   * Fallback Stremio por título (+ano): o mesmo título num addon Stremio
   * ativo já carregado. Usado pelo playItem (sem fontes úteis) e pelo
   * áudio silencioso (a fonte "toca" mas sem som). `tried` diz se o
   * casamento existiu (para o cartão de erro saber que já se tentou);
   * `sources` são as fontes encontradas (vazio quando não há). Nunca
   * contorna o filtro de servidores.
   */
  const tryStremioTitleFallback = useCallback(
    async (item: MediaItem, view: MediaKind): Promise<{ tried: boolean; sources: StreamSource[] }> => {
      if (view !== 'filmes' && view !== 'series') return { tried: false, sources: [] };
      if (item.addon_id) return { tried: false, sources: [] };
      const api = await loadStreamingApi();
      const match = api.findStremioTitleMatch(
        catalogs[view].items,
        item.name || item.title || '',
        item.year
      );
      if (!match || !match.addon_id) return { tried: false, sources: [] };
      if (disabledServers.has(addonServerKey('stremio', match.addon_id))) {
        return { tried: false, sources: [] };
      }
      const rawFallback = await fetchStremioItemStreams(match);
      const sources = filterSourcesByServers(rawFallback, disabledServers);
      return { tried: true, sources };
    },
    [catalogs, disabledServers, fetchStremioItemStreams]
  );

  /**
   * Episódios de uma série, sem tocar no estado do detalhe: a mesma
   * orquestração do loadDetailEpisodes (Xtream, Stremio, Saimo + fallback
   * Stremio por título). Usado pelo playItem (Reproduzir da série sem
   * episódio escolhido) e pelo próximo episódio automático.
   */
  const fetchEpisodesFor = useCallback(
    async (item: MediaItem): Promise<{
      eps: Record<string, SantsTVEpisode[]>;
      sourceLabel: string | null;
      noEpsHint: string | null;
    }> => {
      let eps: Record<string, SantsTVEpisode[]> = {};
      let sourceLabel: string | null = null;
      let noEpsHint: string | null = null;
      if (normalizeListSourceKind(listSources.sourceKind) === 'xtream' && listSources.xtream) {
        // Episódios Xtream: get_series_info do painel.
        eps = await loadXtreamApi()
          .then((m) =>
            m.fetchXtreamSeriesEpisodes(
              listSources.xtream as NonNullable<typeof listSources.xtream>,
              String(item._srcId || item.series_id || '')
            )
          )
          .catch(() => ({}));
      } else if (item.addon_id) {
        // Série de addon Stremio: episódios via /meta do addon (a lista
        // Saimo não tem episódios, e o detalhe Stremio também não os
        // tinha — era "Nenhum episódio encontrado" para todas as séries).
        const addon = stremioAddons.find((a) => a.id === item.addon_id && a.enabled);
        if (addon) {
          const api = await loadStreamingApi();
          eps = await api.fetchStremioMetaEpisodes(
            addon.baseUrl,
            addon.id,
            String(item._srcId || '')
          ).catch(() => ({}));
          if (Object.keys(eps).length) {
            sourceLabel = `Episódios via addon Stremio · ${addon.name}`;
          }
        }
      } else {
        const api = await loadStreamingApi();
        eps = await api.fetchSantsTVSeriesEpisodesFor(item, listSources.vodUrl).catch(() => ({}));
        if (!Object.keys(eps).length) {
          // Sem episódios no ficheiro de episódios da lista Saimo:
          // tentar o mesmo título (+ano) num addon Stremio ativo já
          // carregado.
          const match = api.findStremioTitleMatch(
            catalogs.series.items,
            item.name || item.title || '',
            item.year
          );
          const addon = match
            ? stremioAddons.find((a) => a.id === match.addon_id && a.enabled)
            : undefined;
          if (match && addon) {
            eps = await api.fetchStremioMetaEpisodes(
              addon.baseUrl,
              addon.id,
              String(match._srcId || '')
            ).catch(() => ({}));
            if (Object.keys(eps).length) {
              sourceLabel = `Episódios via addon Stremio · ${addon.name}`;
            }
          }
          if (!Object.keys(eps).length) {
            noEpsHint = stremioAddons.some((a) => a.enabled)
              ? 'Esta lista não traz episódios para esta série, e os addons Stremio ativos também não têm este título.'
              : 'Esta lista não traz episódios para esta série. Adicione um addon Stremio em Configurações › Fonte da lista para ver os episódios.';
          }
        }
      }
      return { eps, sourceLabel, noEpsHint };
    },
    [listSources, stremioAddons, catalogs]
  );

  /**
   * Fontes de um título/episódio, com filtro de servidores e fallbacks
   * (NixPlay/Stremio) — a MESMA resolução do playItem, partilhada com a
   * aba de filmes/séries em andamento, que mostra as fontes antes de
   * tocar. Nunca contorna o filtro de servidores do utilizador.
   */
  const resolveSourcesFor = useCallback(
    async (
      item: MediaItem,
      view: MediaKind,
      episode?: SantsTVEpisode
    ): Promise<{
      sources: StreamSource[];
      episodeSources?: StreamSource[];
      blockedByServerFilter: boolean;
      stremioFallbackTried: boolean;
    }> => {
      let sources: StreamSource[] = [];
      let episodeSources: StreamSource[] | undefined;
      let blockedByServerFilter = false;
      let stremioFallbackTried = false;
      if (episode?.sources?.length) {
        // Episódios de séries: as fontes chegam cruas (sem passar por
        // resolveItemSources) — o filtro de servidores aplica-se aqui.
        const rawEpisodeSources = episode.sources.map((s) => ({ ...s, url: s.url }));
        episodeSources = filterSourcesByServers(rawEpisodeSources, disabledServers);
        sources = episodeSources;
        blockedByServerFilter = rawEpisodeSources.length > 0 && episodeSources.length === 0;
      } else if (episode && (episode.stremioStreamId || item.addon_id)) {
        // Episódio Stremio (via /meta do addon): os streams resolvem-se
        // agora, por episódio — /stream/series/<id>:<temp>:<ep>.json.
        const streamId =
          episode.stremioStreamId ||
          `${item._srcId || ''}:${episode.season}:${episode.episode}`;
        const addonId = episode.addonId || item.addon_id;
        const addon = addonId
          ? stremioAddons.find((a) => a.id === addonId && a.enabled)
          : undefined;
        if (!addonId) {
          sources = [];
          episodeSources = [];
        } else if (addon && !disabledServers.has(addonServerKey('stremio', addonId))) {
          try {
            const api = await loadStreamingApi();
            const data = (await api.fetchStremioJson(
              `${addon.baseUrl}/stream/series/${streamId}.json`,
              10000
            )) as { streams?: Array<{ url?: string; name?: string; title?: string; description?: string; behaviorHints?: { notWebReady?: boolean; proxyHeaders?: { request?: Record<string, unknown> } } }> };
            const rawStreams = api.resolveStremioSources(data.streams || []);
            episodeSources = filterSourcesByServers(rawStreams, disabledServers);
            sources = episodeSources;
            blockedByServerFilter = rawStreams.length > 0 && episodeSources.length === 0;
          } catch {
            sources = [];
            episodeSources = [];
          }
        } else {
          sources = [];
          episodeSources = [];
          blockedByServerFilter = !!addon;
        }
      } else if (item.addon_id) {
        // Stream Stremio: /stream/{type}/{id}.json do addon.
        const addon = stremioAddons.find((a) => a.id === item.addon_id && a.enabled);
        if (addon) {
          // Addon desligado como servidor: bloqueado sem tentar resolver.
          if (disabledServers.has(addonServerKey('stremio', item.addon_id))) {
            sources = [];
            blockedByServerFilter = true;
          } else {
            const rawStreams = await fetchStremioItemStreams(item);
            sources = filterSourcesByServers(rawStreams, disabledServers);
            blockedByServerFilter = rawStreams.length > 0 && sources.length === 0;
          }
        } else {
          // Item de playlist Kodi (tem fontes próprias) ou de addon
          // desconhecido: o filtro de servidores — incluindo o
          // interruptor do addon (`kodi:<id>`) — vive dentro de
          // resolveItemSources, no mesmo lugar que os outros itens.
          const unfiltered = resolveItemSources(item);
          sources = resolveItemSources(item, disabledServers);
          blockedByServerFilter = unfiltered.length > 0 && sources.length === 0;
        }
      } else {
        // Canais/filmes/séries do catálogo: o filtro de servidores vive
        // dentro de resolveItemSources (um só lugar; o player
        // usa a mesma função e também fica filtrado).
        const unfiltered = resolveItemSources(item);
        sources = resolveItemSources(item, disabledServers);
        blockedByServerFilter = unfiltered.length > 0 && sources.length === 0;
      }
      // Fallback NixPlay por id do TMDB (prioridade #1 do `/api/stream`
      // do Saimo): filmes que na lista só têm fontes http bloqueadas
      // podem existir no NixPlay com o mesmo id — a URL determinística é
      // sondada antes de entrar. Só depois, sem NixPlay, o fallback
      // Stremio por título. Nunca contorna o filtro de servidores.
      if (
        !episode &&
        view === 'filmes' &&
        !item.addon_id &&
        !blockedByServerFilter &&
        (sources.length === 0 || sources.every((s) => isBlockedPlaceholderUrl(s.url)))
      ) {
        const nix = await (await loadStreamingApi()).fetchNixplayMovieFallback(listSources.vodUrl, item);
        const nixFiltered = filterSourcesByServers(nix, disabledServers);
        if (nixFiltered.length) {
          sources = nixFiltered;
          episodeSources = undefined;
        }
      }
      // Fallback Stremio (só filmes/séries, sem episódio): sem fontes
      // úteis na lista atual — vazias ou só placeholders de bloqueio —
      // tentar o mesmo título (+ano) num addon Stremio ativo já
      // carregado. Nunca contorna o filtro de servidores escolhido pelo
      // utilizador: com o filtro a bloquear, não há fallback.
      if (
        !episode &&
        (view === 'filmes' || view === 'series') &&
        !item.addon_id &&
        !blockedByServerFilter &&
        (sources.length === 0 || sources.every((s) => isBlockedPlaceholderUrl(s.url)))
      ) {
        const fb = await tryStremioTitleFallback(item, view);
        if (fb.tried) stremioFallbackTried = true;
        if (fb.sources.length) {
          sources = fb.sources;
          episodeSources = undefined;
        }
      }
      return { sources, episodeSources, blockedByServerFilter, stremioFallbackTried };
    },
    [stremioAddons, disabledServers, fetchStremioItemStreams, listSources, tryStremioTitleFallback]
  );

  const playItem = useCallback(
    async (
      item: MediaItem,
      view: MediaKind,
      episode?: SantsTVEpisode,
      options?: { fromStart?: boolean; startAt?: number; sourceUrl?: string }
    ) => {
      // 1.3.1 — desbloquear o áudio JÁ, sincronamente dentro do gesto
      // do toque e antes de qualquer await: a resolução assíncrona do
      // embed fazia o play() posterior cair fora da ativação do gesto
      // e o canal arrancava silenciado. Ver utils/audioUnlock.ts.
      unlockAudioOnTap();
      // Guia dentro do player: o EPG passa a ser preciso já.
      epgGateRef.current.resolve();
      // Troca de conteúdo: guardar o retomar do anterior antes de o
      // substituir, e limpar a contagem do próximo episódio.
      saveResumeNow();
      setNextUp(null);
      setSeriesEnded(false);
      // Séries sem episódio escolhido (botão Reproduzir do detalhe,
      // "Continuar assistindo" ou próximo episódio automático): resolver
      // o episódio — S1E1 quando nunca vista, ou o retomar exato
      // (temporada, episódio e segundo) quando já foi assistida. "Do
      // início" ignora o retomar e apaga-o.
      let startAt = options?.startAt ?? 0;
      if (view === 'series' && !episode) {
        const resumeKey = scopedKey(uidRef.current, STORAGE_KEYS.SERIES_RESUME);
        const resume = options?.fromStart
          ? null
          : loadSeriesResume(localResumeStorage, resumeKey, itemId(item));
        if (options?.fromStart) {
          clearSeriesResume(localResumeStorage, resumeKey, itemId(item));
        }
        const { eps } = await fetchEpisodesFor(item);
        if (resume && !isResumeFinished(resume)) {
          episode = findEpisode(eps, resume.season, resume.episode) || firstEpisode(eps);
          if (
            episode &&
            episode.season === resume.season &&
            episode.episode === resume.episode &&
            options?.startAt === undefined
          ) {
            startAt = resume.time;
          }
        } else if (resume && isResumeFinished(resume)) {
          // Parou nos últimos segundos do episódio: o retomar é o seguinte.
          episode = nextEpisode(eps, resume.season, resume.episode) || firstEpisode(eps);
        } else {
          episode = firstEpisode(eps);
        }
        // Sem episódios em lado nenhum: o caminho normal mostra o cartão
        // de erro honesto (sem fontes para tocar).
      }
      // Filmes: continuar EXATAMENTE onde parou (segundo guardado),
      // salvo "Do início" (apaga o retomar) ou startAt explícito de
      // quem chama (aba em andamento / detalhe). Filme já acabado
      // recomeça do início.
      let preferredSourceUrl = options?.sourceUrl;
      if (view === 'filmes' && !episode) {
        const resumeKey = scopedKey(uidRef.current, STORAGE_KEYS.MOVIE_RESUME);
        if (options?.fromStart) {
          clearMovieResume(localResumeStorage, resumeKey, itemId(item));
          startAt = 0;
        } else {
          const resume = loadMovieResume(localResumeStorage, resumeKey, itemId(item));
          if (resume && isMovieResumeFinished(resume)) {
            clearMovieResume(localResumeStorage, resumeKey, itemId(item));
          } else if (options?.startAt === undefined) {
            startAt = movieResumeStartAt(resume);
          }
          if (!preferredSourceUrl) preferredSourceUrl = resume?.sourceUrl;
        }
      }
      const resolved = await resolveSourcesFor(item, view, episode);
      // Fonte escolhida na aba em andamento (ou a última usada) toca
      // primeiro; o fallback do player segue a ordem restante.
      const sources = orderSourcesPreferredFirst(resolved.sources, preferredSourceUrl);
      const episodeSources = resolved.episodeSources
        ? orderSourcesPreferredFirst(resolved.episodeSources, preferredSourceUrl)
        : undefined;
      lastSourceUrlRef.current = sources[0]?.url || '';
      latestProgressRef.current = null;
      setDetail(null);
      setGuideChannel(view === 'canais' ? item : guideChannel);
      setActiveChannelId(view === 'canais' ? itemId(item) : activeChannelId);
      setPlaying({
        item,
        view,
        sources,
        episodeSources,
        blockedByServerFilter: resolved.blockedByServerFilter,
        stremioFallbackTried: resolved.stremioFallbackTried,
        episode,
        startAt,
      });
      // Restrito não entra no histórico automático (rail Continuar
      // assistindo do Início) nem nos recentes/último canal.
      if (!isRestritoItem(item)) {
        recordHistory(item, view, 0, 0, {
          season: episode?.season,
          episode: episode?.episode,
          sourceUrl: sources[0]?.url,
        });
      }
      if (view === 'canais' && !isRestritoItem(item)) {
        const entry: RecentChannel = { id: itemId(item), name: itemName(item), at: Date.now() };
        const recentList = [entry, ...recentChannelsRef.current.filter((r) => r.id !== entry.id)].slice(0, 20);
        recentChannelsRef.current = recentList;
        store.set(scopedKey(uidRef.current, STORAGE_KEYS.RECENT_LIVE_CHANNELS), recentList);
        setRecentChannels(recentList);
        const uid = uidRef.current;
        if (uid) {
          void loadFirestoreUser().then((m) => m.upsertRecentChannelInFirestore(uid, entry)).catch(() => undefined);
          void loadFirestoreUser().then((m) => m.updateLastLiveChannelInFirestore(uid, entry.id, entry.name)).catch(() => undefined);
        }
        setLastLiveChannel({ id: entry.id, name: entry.name });
      }
    },
    [guideChannel, activeChannelId, recordHistory, fetchEpisodesFor, resolveSourcesFor, saveResumeNow]
  );

  /**
   * Áudio silencioso: o player já trocou de faixa de áudio e nenhuma
   * produziu som (ex.: faixa predefinida AC-3, que o navegador não
   * descodifica). Tentam-se os fallbacks por título sem as fontes que
   * falharam (NixPlay por TMDB nos filmes, depois Stremio) e o player
   * reabre com elas — a `key` do PlayerModal muda com as fontes e ele
   * remonta. Devolve true se reabriu, false quando não há mais nada
   * (o player falha a fonte como as outras).
   */
  const handleSilentAudio = useCallback(
    async (item: MediaItem, view: MediaKind, failedUrls: string[]): Promise<boolean> => {
      if (view !== 'filmes' && view !== 'series') return false;
      const current = playingRef.current;
      if (!current || itemId(current.item) !== itemId(item)) return false;
      const failed = new Set((failedUrls || []).map((u) => String(u)));
      let sources: StreamSource[] = [];
      if (view === 'filmes') {
        const nix = await (await loadStreamingApi()).fetchNixplayMovieFallback(listSources.vodUrl, item);
        sources = filterSourcesByServers(nix, disabledServers).filter((s) => !failed.has(s.url));
      }
      if (!sources.length) {
        const fb = await tryStremioTitleFallback(item, view);
        sources = fb.sources.filter((s) => !failed.has(s.url));
      }
      if (!sources.length) return false;
      const stillOpen = playingRef.current;
      if (!stillOpen || itemId(stillOpen.item) !== itemId(item)) return false;
      setPlaying((prev) =>
        prev
          ? { ...prev, item, view, sources, episodeSources: undefined, stremioFallbackTried: true }
          : prev
      );
      return true;
    },
    [disabledServers, listSources, tryStremioTitleFallback]
  );

  const playLastChannel = useCallback(() => {
    if (!lastLiveChannel || isRestritoId(lastLiveChannel.id)) return;
    const channel = allChannels.find((c) => itemId(c) === lastLiveChannel.id);
    if (channel && !isRestritoItem(channel)) void playItem(channel, 'canais');
  }, [lastLiveChannel, allChannels, playItem]);

  /** Grava já o progresso exato no histórico (sem esperar o flush). */
  const flushHistoryNow = useCallback(() => {
    const current = playingRef.current;
    const latest = latestProgressRef.current;
    if (!current || !latest || !latest.duration || latest.seconds <= 0) return;
    if (current.view === 'canais') return;
    recordHistory(
      current.item,
      current.view,
      latest.seconds / latest.duration,
      latest.duration,
      {
        seconds: latest.seconds,
        season: current.episode?.season,
        episode: current.episode?.episode,
        sourceUrl: lastSourceUrlRef.current || undefined,
      }
    );
  }, [recordHistory]);

  const handlePlayerProgress = useCallback(
    (seconds: number, duration: number) => {
      if (!playing) return;
      latestProgressRef.current = { seconds, duration };
      // Retomar exato (filme ou série): guarda-se no máximo de 5 em 5 s
      // (o timeupdate dispara várias vezes por segundo), ao pausar, ao
      // fechar/minimizar e ao esconder/fechar a página.
      if (playing.view !== 'canais' && duration > 0 && seconds > 0) {
        const now = Date.now();
        if (now - seriesResumeSaveAtRef.current >= 5000) {
          seriesResumeSaveAtRef.current = now;
          saveResumeNow();
        }
      }
      if (progressFlushRef.current !== null) return;
      progressFlushRef.current = window.setTimeout(() => {
        progressFlushRef.current = null;
        flushHistoryNow();
      }, 10000);
    },
    [playing, flushHistoryNow, saveResumeNow]
  );

  /** Pausa: retomar exato e histórico gravados já, sem esperar timers. */
  const handlePauseProgress = useCallback(
    (seconds: number, duration: number) => {
      latestProgressRef.current = { seconds, duration };
      saveResumeNow();
      flushHistoryNow();
    },
    [saveResumeNow, flushHistoryNow]
  );

  // Esconder a aba/app ou fechar a página a meio do filme/episódio não
  // pode perder o segundo onde parou.
  useEffect(() => {
    const flush = () => {
      saveResumeNow();
      flushHistoryNow();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, [saveResumeNow, flushHistoryNow]);

  /**
   * Fim de um episódio (séries): resolve o seguinte e começa a contagem
   * decrescente de 10 s (o utilizador pode cancelar ou ver já). Sem
   * episódio seguinte, é o fim da série: apaga-se o retomar e mostra-se
   * o cartão de fim (ver do início ou fechar). Filmes e canais não têm
   * "seguinte" — o onEnded do player só chega aqui para séries com
   * episódio.
   */
  const handlePlayerEnded = useCallback(async () => {
    const current = playingRef.current;
    if (!current) return;
    if (current.view === 'filmes') {
      // Filme acabado: o retomar apaga-se (o próximo Reproduzir começa
      // do início) e o histórico fica a 100%.
      clearMovieResume(
        localResumeStorage,
        scopedKey(uidRef.current, STORAGE_KEYS.MOVIE_RESUME),
        itemId(current.item)
      );
      const latest = latestProgressRef.current;
      if (latest?.duration) {
        recordHistory(current.item, 'filmes', 1, latest.duration, {
          seconds: latest.duration,
          sourceUrl: lastSourceUrlRef.current || undefined,
        });
      }
      return;
    }
    if (current.view !== 'series' || !current.episode) return;
    const resumeKey = scopedKey(uidRef.current, STORAGE_KEYS.SERIES_RESUME);
    const { eps } = await fetchEpisodesFor(current.item).catch(() => ({
      eps: {} as Record<string, SantsTVEpisode[]>,
    }));
    const next = nextEpisode(eps, current.episode.season, current.episode.episode);
    if (!next) {
      clearSeriesResume(localResumeStorage, resumeKey, itemId(current.item));
      setSeriesEnded(true);
      return;
    }
    // O retomar passa para o episódio seguinte (segundo 0): se o
    // utilizador fechar o app a meio da contagem, o Reproduzir volta ao
    // episódio seguinte e não ao que acabou.
    saveSeriesResume(localResumeStorage, resumeKey, itemId(current.item), {
      season: next.season,
      episode: next.episode,
      time: 0,
      duration: 0,
      updatedAt: Date.now(),
    });
    setNextUp({ episode: next, secondsLeft: 10 });
  }, [fetchEpisodesFor, recordHistory]);

  // Contagem decrescente do próximo episódio: a 0 s, toca o seguinte.
  useEffect(() => {
    if (!nextUp) return;
    if (nextUp.secondsLeft <= 0) {
      const current = playingRef.current;
      const ep = nextUp.episode;
      setNextUp(null);
      if (current) void playItem(current.item, 'series', ep);
      return;
    }
    const timer = window.setTimeout(() => {
      setNextUp((prev) => (prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : prev));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [nextUp, playItem]);

  // --- Favoritos / bloqueios / preferências ----------------------------------
  const toggleFavorite = useCallback(
    (item: MediaItem, view: MediaKind) => {
      const id = itemId(item);
      const isFav = favoriteIds.includes(id);
      const nextIds = isFav ? favoriteIds.filter((f) => f !== id) : [...favoriteIds, id];
      const nextItems = isFav
        ? favoriteItems.filter((f) => itemId(f) !== id)
        : [...favoriteItems, { ...item, _view: view }];
      setFavoriteIds(nextIds);
      setFavoriteItems(nextItems);
      const uid = uidRef.current;
      store.set(scopedKey(uid, STORAGE_KEYS.FAVORITES), nextIds);
      store.set(scopedKey(uid, STORAGE_KEYS.FAVORITE_ITEMS), nextItems);
      if (uid) void loadFirestoreUser().then((m) => m.setFavoriteInFirestore(uid, item, view, !isFav)).catch(() => undefined);
    },
    [favoriteIds, favoriteItems]
  );

  const toggleBlock = useCallback(
    (item: MediaItem, view: MediaKind) => {
      const key = itemBlockKey(view, itemId(item));
      setBlockedItems((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
      const uid = uidRef.current;
      if (uid) {
        void loadFirestoreUser().then((m) => m.setBlockedItemInFirestore(uid, key, item, view, itemId(item), !blockedItems.has(key))).catch(() => undefined);
      }
    },
    [blockedItems]
  );

  const toggleCategoryBlock = useCallback(
    (viewKind: MediaKind, category: Category) => {
      const key = `${viewKind}:${category.category_id}`;
      const next = { ...categoryPrefs, [key]: !categoryPrefs[key] };
      setCategoryPrefs(next);
      const uid = uidRef.current;
      if (uid) void loadFirestoreUser().then((m) => m.setCategoryPrefInFirestore(uid, key, next[key])).catch(() => undefined);
    },
    [categoryPrefs]
  );

  const lockAllAdult = useCallback(() => {
    const next = { ...categoryPrefs };
    (['canais', 'filmes', 'series'] as MediaKind[]).forEach((v) => {
      (catalogs[v]?.categories || []).forEach((cat) => {
        if (/adult|18\s*\+|xxx|porn|er[oó]tic/i.test(cat.category_name)) {
          next[`${v}:${cat.category_id}`] = true;
        }
      });
    });
    setCategoryPrefs(next);
  }, [catalogs, categoryPrefs]);

  const openDetail = useCallback((item: MediaItem, view: MediaKind) => {
    // Detalhe precisa de sinopse/capa do fichas e do catálogo VOD.
    enableFichasPosters();
    vodGateRef.current.resolve();
    // Uma carga de episódios anterior fica sem efeito (o token invalida-a).
    detailEpisodesLoadTokenRef.current += 1;
    setDetailEpisodesLoading(false);
    setDetailEpisodes(null);
    setDetailEpisodesSource(null);
    setDetailNoEpisodesHint(null);
    setDetail({ item, view });
  }, []);

  /**
   * 1.2.0 — toque num canal abre o player em tela cheia DIRETO, sem
   * passar pelo modal de detalhe ("Assistir ao vivo"). O detalhe continua
   * acessível pelo botão de info (i) na linha do canal no guia e pelo
   * botão Info dos destaques — nunca como passo obrigatório antes de
   * tocar. Filmes/séries (VOD de outras fontes) continuam a abrir o
   * detalhe, porque aí o utilizador escolhe episódio/versão antes de
   * tocar; canais (ao vivo) não têm nada para escolher antes.
   */
  const openItemDirect = useCallback(
    (item: MediaItem, view: MediaKind) => {
      // Toque no canal: desbloquear o áudio dentro do gesto (1.3.1).
      unlockAudioOnTap();
      const effectiveView = item._view || view;
      if (effectiveView === 'canais' || item.stream_type === 'live') {
        void playItem(item, 'canais');
        return;
      }
      openDetail(item, view);
    },
    [openDetail, playItem]
  );

  // --- Continuar assistindo (rail da Início + aba em andamento) -----------
  // Toque num título em andamento continua EXATAMENTE onde parou (filme:
  // segundo guardado; série: temporada/episódio/segundo) — sem passar
  // pelo detalhe. Canais abrem direto, como sempre.
  const continuePlay = useCallback(
    (
      item: MediaItem,
      view: MediaKind,
      episode?: SantsTVEpisode,
      options?: { fromStart?: boolean; startAt?: number; sourceUrl?: string }
    ) => {
      unlockAudioOnTap();
      const effectiveView = item._view || view;
      void playItem(item, effectiveView, episode, options);
    },
    [playItem]
  );
  const continueRailOpen = useCallback(
    (item: MediaItem, view: MediaKind) => continuePlay(item, view),
    [continuePlay]
  );
  /** Fontes de um título/episódio em andamento (carregadas ao expandir). */
  const loadContinueSources = useCallback(
    async (item: MediaItem, view: MediaKind, episode?: SantsTVEpisode) => {
      const resolved = await resolveSourcesFor(item, view, episode);
      return {
        sources: resolved.sources,
        blockedByServerFilter: resolved.blockedByServerFilter,
      };
    },
    [resolveSourcesFor]
  );
  const seriesResumeFor = useCallback(
    (item: MediaItem): SeriesResume | null =>
      loadSeriesResume(
        localResumeStorage,
        scopedKey(uidRef.current, STORAGE_KEYS.SERIES_RESUME),
        itemId(item)
      ),
    []
  );
  const movieResumeFor = useCallback(
    (item: MediaItem): MovieResume | null =>
      loadMovieResume(
        localResumeStorage,
        scopedKey(uidRef.current, STORAGE_KEYS.MOVIE_RESUME),
        itemId(item)
      ),
    []
  );
  // Painel de fontes/episódios aberto na aba em andamento: o Voltar
  // fecha só o painel antes de sair da aba (hierarquia consistente).
  const [continuePanelOpen, setContinuePanelOpen] = useState(false);
  const [closeContinuePanelRequest, setCloseContinuePanelRequest] = useState(0);

  const loadDetailEpisodes = useCallback(
    async (item: MediaItem) => {
      const token = ++detailEpisodesLoadTokenRef.current;
      setDetailEpisodesLoading(true);
      try {
        const { eps, sourceLabel, noEpsHint } = await fetchEpisodesFor(item);
        // O detalhe pode ter mudado enquanto a carga corria (o utilizador
        // abriu outra série): resultados velhos são descartados.
        if (detailEpisodesLoadTokenRef.current !== token) return;
        setDetailEpisodes(eps);
        setDetailEpisodesSource(sourceLabel);
        setDetailNoEpisodesHint(noEpsHint);
        setDetail((d) => (d ? { ...d, item: { ...d.item, episodes: eps } } : d));
      } finally {
        if (detailEpisodesLoadTokenRef.current === token) setDetailEpisodesLoading(false);
      }
    },
    [fetchEpisodesFor]
  );

  // Os episódios carregam sozinhos ao abrir o detalhe da série (igual
  // ao Saimo, que os carrega na abertura): sem botão "Carregar
  // episódios" — era o botão + os ~8 s de carga que faziam o utilizador
  // concluir que não havia episódios. O detalhe mostra "A carregar
  // episódios…" enquanto a carga corre.
  useEffect(() => {
    if (!detail || detail.view !== 'series') return;
    if (detailEpisodes !== null || detailEpisodesLoading) return;
    void loadDetailEpisodes(detail.item);
  }, [detail, detailEpisodes, detailEpisodesLoading, loadDetailEpisodes]);

  // Retomar da série aberta no detalhe (para o botão Continuar / Do
  // início): lê-se quando o detalhe abre; o retomar guarda-se enquanto
  // se vê o episódio e volta a ler-se ao reabrir o detalhe.
  const [detailSeriesResume, setDetailSeriesResume] = useState<SeriesResume | null>(null);
  const [detailMovieResume, setDetailMovieResume] = useState<MovieResume | null>(null);
  useEffect(() => {
    if (!detail || detail.view !== 'series') {
      setDetailSeriesResume(null);
    } else {
      setDetailSeriesResume(
        loadSeriesResume(
          localResumeStorage,
          scopedKey(uidRef.current, STORAGE_KEYS.SERIES_RESUME),
          itemId(detail.item)
        )
      );
    }
    if (!detail || detail.view !== 'filmes') {
      setDetailMovieResume(null);
    } else {
      setDetailMovieResume(
        loadMovieResume(
          localResumeStorage,
          scopedKey(uidRef.current, STORAGE_KEYS.MOVIE_RESUME),
          itemId(detail.item)
        )
      );
    }
  }, [detail]);

  // Resolver o id do TMDB de um título no fichas.txt (para a sinopse
  // direta por id no detalhe).
  const resolveDetailTmdbId = useCallback(
    async (item: MediaItem) => {
      enableFichasPosters();
      const api = await loadStreamingApi();
      return api.fetchTmdbIdFromFichas(
        listSources.vodUrl,
        itemName(item),
        String(item.year || '')
      );
    },
    [listSources]
  );

  // Pôsteres do fichas.txt (capas locais, sem gastar o TMDB): o
  // resolvedor usa a base VOD ativa; sem registo, o posterCache usa a
  // base padrão.
  useEffect(() => {
    registerFichasPosterResolver(async (title: string, year: string) => {
      const api = await loadStreamingApi();
      const entry = await api.fetchFichasEntry(listSources.vodUrl, title, year).catch(
        () => null
      );
      if (!entry || !entry.poster) return null;
      return { poster: entry.poster, tmdbId: Number(entry.id) || undefined };
    });
  }, [listSources.vodUrl]);

  /**
   * Intenção de navegação (hover/foco/toque no menu ou a própria troca
   * de aba): pré-carrega o chunk da vista e abre as portas de dados
   * que ela precisa, sem baixar nada pesado por defeito no arranque.
   */
  const intentView = useCallback((next: NavView) => {
    switch (next) {
      case 'canais':
      case 'adultos':
      case 'radios':
        void loadLiveTVGuide().catch(() => undefined);
        epgGateRef.current.resolve();
        vodGateRef.current.resolve();
        break;
      case 'filmes':
      case 'series':
        vodGateRef.current.resolve();
        enableFichasPosters();
        break;
      case 'search':
        void loadSearchView().catch(() => undefined);
        vodGateRef.current.resolve();
        enableFichasPosters();
        break;
      case 'historico':
        void loadHistoryView().catch(() => undefined);
        vodGateRef.current.resolve();
        startAuthRef.current();
        break;
      case 'favoritos':
        startAuthRef.current();
        break;
      case 'esportes':
        void loadFutebolView().catch(() => undefined);
        break;
      case 'configuracoes':
        void loadSettingsView().catch(() => undefined);
        startAuthRef.current();
        vodGateRef.current.resolve();
        break;
      case 'addons':
        void loadAddonsView().catch(() => undefined);
        vodGateRef.current.resolve();
        break;
      case 'perfil':
        void loadProfileView().catch(() => undefined);
        startAuthRef.current();
        break;
      default:
        break;
    }
  }, []);

  const selectView = useCallback((nextInput: NavView, focus?: 'general' | 'parental') => {
    // Adultos sem Restritos ligado não existe: qualquer pedido para lá
    // (menu antigo, foco guardado) aterra no Início, nunca numa vista morta.
    const next: NavView =
      nextInput === 'adultos' && !adultosEnabledRef.current ? 'inicio' : nextInput;
    intentView(next);
    // Guarda o scroll da aba que sai; a que entra repõe o seu (efeito
    // abaixo). Sem isto, o <main> partilhado aterrava a meio da aba nova.
    if (mainRef.current) {
      scrollPositionsRef.current[viewRef.current] = mainRef.current.scrollTop;
    }
    setVisitedViews((prev) => markViewVisited(prev, next));
    setView(next);
    if (focus) setSettingsFocus(focus);
  }, [intentView]);

  // Desligou Restritos estando na aba Adultos (ou com ela guardada):
  // volta ao Início em vez de ficar numa vista que já não existe.
  useEffect(() => {
    if (view === 'adultos' && !adultosEnabled) selectView('inicio');
    if (!adultosEnabled && guideChannel && isRestritoItem(guideChannel)) {
      setGuideChannel(null);
    }
  }, [view, adultosEnabled, selectView, guideChannel]);

  // Repõe o scroll da aba ao entrar nela, antes da pintura (sem salto
  // visível). Aba nunca visitada começa no topo.
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    main.scrollTop = scrollPositionsRef.current[view] ?? 0;
  }, [view]);

  // --- Botão Voltar: UM SÓ DONO (fase de captura, antes de qualquer outro
  // handler) ---------------------------------------------------------------
  // Ordem, sem disparar duas vezes (stopImmediatePropagation):
  //   1. modal de login aberto → o AuthGate trata as suas próprias teclas;
  //      o App não fecha nada por acidente;
  //   2. diálogo "fechar o app" aberto → Voltar cancela-o;
  //   3. player aberto com a grade única aberta → fechar só a grade
  //      (o PlayerModal recebe o pedido por closeOverlayRequest);
  //   4. player aberto sem overlay → fechar o player (sai do fullscreen);
  //   5. modal de detalhes aberto → fechá-lo;
  //   6. outra vista que não a Início → voltar à Início (não conta como
  //      primeiro Voltar do duplo);
  //   7. Início → primeiro Voltar arma + aviso "Aperte Voltar de novo
  //      para sair" (janela de 2 s); segundo dentro da janela pergunta
  //      se quer fechar o app. Outra tecla/toque cancela a armação.
  // Teclas: Escape, GoBack/BrowserBack, teclas de Voltar da TV Android
  // (keyCode 10009/461/4) e Backspace fora de campos de texto. Nota: com o
  // player em ecrã inteiro real, o navegador consome o primeiro Esc para
  // sair do fullscreen sem entregar a tecla à página — nesse caso é preciso
  // um segundo Voltar para fechar o player.
  // Na Samsung Tizen, o mesmo toque no Voltar chega duas vezes: o evento
  // `tizenhwkey` (keyName 'back') e o `keydown` keyCode 10009. O
  // `tizenhwkey` marca a hora e o `keydown` seguinte é ignorado durante a
  // janela de `isDuplicateTizenBack`, senão o Voltar corria duas vezes.
  const lastTizenBackRef = useRef(0);
  useEffect(() => {
    const cancelExitArm = () => {
      doubleBackRef.current = cancelDoubleBack();
      setExitHintOpen(false);
      if (exitHintTimerRef.current !== null) {
        window.clearTimeout(exitHintTimerRef.current);
        exitHintTimerRef.current = null;
      }
    };
    const doBack = () => {
      if (authModalOpen || pendingUser !== null) return;
      if (closeConfirmOpen) {
        setCloseConfirmOpen(false);
        setCloseBlocked(false);
        return;
      }
      if (playing) {
        if (playerOverlayOpen) {
          setCloseOverlayRequest((n) => n + 1);
          return;
        }
        // Fechar pelo Voltar guarda o retomar exato (antes desmontava
        // direto e só o flush de 5 s tinha guardado).
        closePlayer();
        return;
      }
      if (detail) {
        setDetail(null);
        return;
      }
      if (view === 'historico' && continuePanelOpen) {
        // Painel de fontes/episódios aberto: Voltar fecha só o painel.
        setCloseContinuePanelRequest((n) => n + 1);
        return;
      }
      if (view !== 'inicio') {
        // Chegar à home pelo Voltar não conta como primeiro dos dois.
        cancelExitArm();
        selectView('inicio');
        return;
      }
      // Home sem nada aberto: duplo Voltar. O primeiro só arma e mostra
      // o aviso; o segundo dentro da janela abre a confirmação.
      const result = pressBackForExit(doubleBackRef.current, Date.now());
      doubleBackRef.current = result.state;
      if (result.action === 'arm') {
        setExitHintOpen(true);
        if (exitHintTimerRef.current !== null) {
          window.clearTimeout(exitHintTimerRef.current);
        }
        exitHintTimerRef.current = window.setTimeout(() => {
          exitHintTimerRef.current = null;
          doubleBackRef.current = cancelDoubleBack();
          setExitHintOpen(false);
        }, DOUBLE_BACK_WINDOW_MS);
        return;
      }
      cancelExitArm();
      setCloseBlocked(false);
      setCloseConfirmOpen(true);
    };
    const onBackKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const inField = isEditableElement(e.target as Element | null);
      if (!isBackKey(e, inField)) {
        // Qualquer outra tecla cancela a armação do duplo Voltar.
        cancelExitArm();
        return;
      }
      // Segurar a tecla não conta como dois apertos.
      if (e.repeat) return;
      if (isDuplicateTizenBack(Date.now(), lastTizenBackRef.current)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      doBack();
    };
    const onPointerDown = () => cancelExitArm();
    const onTizenHWKey = (e: Event) => {
      if (!isTizenHWKeyBackEvent(e)) return;
      lastTizenBackRef.current = Date.now();
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
      doBack();
    };
    window.addEventListener('keydown', onBackKey, true);
    window.addEventListener('tizenhwkey', onTizenHWKey as EventListener, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onBackKey, true);
      window.removeEventListener('tizenhwkey', onTizenHWKey as EventListener, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [authModalOpen, pendingUser, closeConfirmOpen, playing, playerOverlayOpen, detail, view, selectView, closePlayer, continuePanelOpen]);

  // --- Render ----------------------------------------------------------------
  if (bridgeQuery.active) {
    return (
      <Suspense fallback={overlayFallback}><AuthBridgeView
        currentUser={user}
        requestedProvider={bridgeQuery.provider}
        bridgeState={bridgeQuery.state}
        returnTo={bridgeQuery.returnTo}
        onContinueInWebApp={() => {
          window.location.href = bridgeQuery.returnTo || window.location.origin;
        }}
      /></Suspense>
    );
  }

  // --- Callbacks estáveis para as vistas memoizadas (keep-alive) -----------
  // Sem identidade estável, o React.memo das grelhas/trilhos/guia não
  // segurava nada e cada render do App reconstruía as abas ocultas.
  const seeAllCanais = useCallback(() => selectView('canais'), [selectView]);
  const seeAllFilmes = useCallback(() => selectView('filmes'), [selectView]);
  const seeAllSeries = useCallback(() => selectView('series'), [selectView]);
  const seeAllRadios = useCallback(() => selectView('radios'), [selectView]);
  const openChannelDirect = useCallback(
    (item: MediaItem) => openItemDirect(item, 'canais'),
    [openItemDirect]
  );
  const openFilmeDetail = useCallback(
    (item: MediaItem) => openDetail(item, 'filmes'),
    [openDetail]
  );
  const openSerieDetail = useCallback(
    (item: MediaItem) => openDetail(item, 'series'),
    [openDetail]
  );
  const openChannelDetail = useCallback(
    (ch: MediaItem) => openDetail(ch, 'canais'),
    [openDetail]
  );
  const playChannel = useCallback(
    (ch: MediaItem) => void playItem(ch, 'canais'),
    [playItem]
  );
  const heroPlayNow = useCallback(
    (item: MediaItem, v: MediaKind) => void playItem(item, v),
    [playItem]
  );
  const retryCatalogs = useCallback(() => void reloadCatalogs(), [reloadCatalogs]);
  const removeHistoryItem = useCallback((id: string) => {
    const list = historyItemsRef.current.filter((h) => itemId(h) !== id);
    historyItemsRef.current = list;
    setHistoryItems(list);
    store.set(scopedKey(uidRef.current, STORAGE_KEYS.HISTORY), list);
    // Remover de "em andamento" apaga também o retomar guardado.
    clearSeriesResume(
      localResumeStorage,
      scopedKey(uidRef.current, STORAGE_KEYS.SERIES_RESUME),
      id
    );
    clearMovieResume(
      localResumeStorage,
      scopedKey(uidRef.current, STORAGE_KEYS.MOVIE_RESUME),
      id
    );
    const uid = uidRef.current;
    if (uid) void loadFirestoreUser().then((m) => m.deleteWatchProgress(uid, 'filmes', id)).catch(() => undefined);
  }, []);
  const clearHistory = useCallback(() => {
    historyItemsRef.current = [];
    recentChannelsRef.current = [];
    setHistoryItems([]);
    setRecentChannels([]);
    store.set(scopedKey(uidRef.current, STORAGE_KEYS.HISTORY), []);
    store.set(scopedKey(uidRef.current, STORAGE_KEYS.RECENT_LIVE_CHANNELS), []);
    store.remove(scopedKey(uidRef.current, STORAGE_KEYS.SERIES_RESUME));
    store.remove(scopedKey(uidRef.current, STORAGE_KEYS.MOVIE_RESUME));
  }, []);

  const showAuthGate = authModalOpen || pendingUser !== null;
  // TV legacy: keep-alive só do Início. Manter 8 abas montadas (grelhas
  // de 48 cards, guia de 60 linhas, imagens descodificadas) pesava na
  // memória/CPU fraca e tornava tudo lento; desmontar as outras abas
  // liberta esse peso e voltar a elas remonta só uma página leve
  // (imagens vêm da cache da nossa origem). O Início fica montado
  // porque é a aba de regresso constante. Fora da TV, como sempre.
  const visitedForRender: ReadonlySet<NavView> = isLegacyTv
    ? new Set<NavView>(['inicio'])
    : visitedViews;
  const detailRelated = detail
    ? relatedMediaItems(
        detail.view === 'filmes' ? visibleMovies : detail.view === 'series' ? visibleSeries : visibleChannels,
        detail.item
      )
    : [];

  // Progresso real do splash por etapas concluídas (sem inventar):
  // canais 30 + filmes/séries 35 + guia EPG 15 + módulos 20.
  const splashProgress = Math.min(
    100,
    (catalogs.canais.loaded ? 30 : 8) +
      (catalogs.filmes.loaded && catalogs.series.loaded ? 35 : 0) +
      (Object.keys(epgMap).length ? 15 : 0) +
      (chunksTotal ? Math.round((chunksReady / chunksTotal) * 20) : isLegacyTv ? 20 : 0)
  );
  const splashStage = !catalogs.canais.loaded
    ? 'A carregar canais e rádios…'
    : !catalogs.filmes.loaded || !catalogs.series.loaded
      ? 'A carregar filmes e séries…'
      : !Object.keys(epgMap).length
        ? 'A carregar o guia de programação…'
        : 'A preparar o player e as abas…';

  return (
    <div
      className="flex flex-col md:flex-row h-full w-full bg-[#080B16] text-[#F4F7FF] overflow-hidden"
      onPointerDownCapture={preloadPlayerOnce}
      onFocusCapture={preloadPlayerOnce}
    >
      {!splashDone && (
        <div
          className="fixed inset-0 z-[9999] bg-[#080B16] text-[#F4F7FF] flex flex-col items-center justify-center gap-[18px]"
          role="status"
          data-tv-splash="true"
          aria-label="A carregar o SantsTV Pro Max"
        >
          <div className="text-[34px] font-extrabold tracking-tight">
            Sants<span className="text-[#286BFF]">TV</span>
          </div>
          <div className="text-[11px] font-extrabold tracking-[0.28em] text-[#F5C542] border border-[#F5C542]/45 rounded-full px-3 py-[3px]">
            PRO MAX
          </div>
          <div className="w-[min(280px,70vw)] h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#286BFF] to-[#16D9C0] transition-[width] duration-300"
              style={{ width: `${Math.max(8, splashProgress)}%` }}
            />
          </div>
          <div className="text-[13px] text-[#8E9BB8]">{splashStage}</div>
        </div>
      )}
      <HeaderNav
        activeView={view}
        userLabel={userLabel}
        showAdultos={adultosEnabled}
        onSelectView={(v) => selectView(v)}
        onIntentView={intentView}
      />

      <main
        ref={mainRef}
        data-tv-content="true"
        data-tv-view={view}
        className="sants-main flex-1 min-w-0 min-h-0 overflow-y-auto sants-scroll pb-20 md:pb-0"
      >
        {/* Abas de conteúdo keep-alive: depois da primeira visita ficam
            montadas e só ocultas (hidden + aria-hidden) — trocar de aba é
            mostrar/ocultar, sem remontar cards nem re-decodificar imagens.
            A navegação espacial e o Tab ignoram display:none/aria-hidden. */}
        {shouldRenderView('inicio', view, visitedForRender) && (
          <div
            className={`sants-page px-4 sm:px-6 lg:px-8 py-5 space-y-7 ${isViewHidden('inicio', view) ? 'hidden' : ''}`}
            aria-hidden={isViewHidden('inicio', view)}
          >
            <HeroCarousel
              slides={highlights}
              favoriteIds={favoriteIds}
              lastChannel={
                lastLiveChannel && !isRestritoId(lastLiveChannel.id) ? lastLiveChannel : null
              }
              onOpenDetail={openDetail}
              onPlayNow={heroPlayNow}
              onToggleFavorite={toggleFavorite}
              onPlayLastChannel={playLastChannel}
              active={view === 'inicio'}
            />
            {catalogError && (
              <p className="text-xs text-[#8E9BB8] rounded-xl bg-[#11182A] border border-white/[0.08] px-4 py-3">
                Aviso: {catalogError}
              </p>
            )}
            <ContentRail
              title="Ao vivo agora"
              items={channelsRailItems}
              view="canais"
              variant="channel"
              epgByChannelId={epgByChannelId}
              onSeeAll={seeAllCanais}
              onOpenItem={openChannelDirect}
              active={view === 'inicio'}
            />
            {publicHistoryItems.length > 0 && (
              <ContentRail
                title="Continuar assistindo"
                items={publicHistoryItems}
                view="filmes"
                variant="history"
                // Toque num título em andamento continua exatamente
                // onde parou (canal abre direto; filme/série retomam no
                // segundo guardado) — o detalhe continua acessível na
                // aba Histórico.
                onOpenItem={continueRailOpen}
                onRemoveHistory={removeHistoryItem}
                active={view === 'inicio'}
              />
            )}
            {visibleMovies.length > 0 && (
              <ContentRail
                title="Filmes"
                items={moviesRailItems}
                view="filmes"
                variant="poster"
                onSeeAll={seeAllFilmes}
                onOpenItem={openFilmeDetail}
                active={view === 'inicio'}
              />
            )}
            {visibleSeries.length > 0 && (
              <ContentRail
                title="Séries"
                items={seriesRailItems}
                view="series"
                variant="poster"
                onSeeAll={seeAllSeries}
                onOpenItem={openSerieDetail}
                active={view === 'inicio'}
              />
            )}
            {visibleRadios.length > 0 && (
              <ContentRail
                title="Rádios"
                items={radiosRailItems}
                view="canais"
                variant="channel"
                epgByChannelId={epgByChannelId}
                onSeeAll={seeAllRadios}
                onOpenItem={openChannelDirect}
                active={view === 'inicio'}
              />
            )}
          </div>
        )}

        {shouldRenderView('canais', view, visitedForRender) && (
          <div
            className={`sants-page px-4 sm:px-6 lg:px-8 py-5 space-y-5 ${isViewHidden('canais', view) ? 'hidden' : ''}`}
            aria-hidden={isViewHidden('canais', view)}
          >
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">Ao vivo</h1>
            {loadingCatalogs ? (
              <p className="text-sm text-[#8E9BB8]">A carregar canais e guia…</p>
            ) : (
              <Suspense fallback={viewFallback}><LiveTVGuide
                channels={visibleChannels}
                categories={canaisCategories}
                epgMap={epgMap}
                selectedChannelId={guideChannel ? itemId(guideChannel) : null}
                onOpenDetail={openChannelDetail}
                onPlayChannel={playChannel}
                active={view === 'canais'}
              /></Suspense>
            )}
          </div>
        )}

        {shouldRenderView('radios', view, visitedForRender) && (
          <div
            className={`sants-page px-4 sm:px-6 lg:px-8 py-5 ${isViewHidden('radios', view) ? 'hidden' : ''}`}
            aria-hidden={isViewHidden('radios', view)}
          >
            <MediaGrid
              title="Rádios"
              subtitle="Estações de rádio ao vivo da lista"
              items={visibleRadios}
              categories={EMPTY_CATEGORIES}
              selectedCategoryId={null}
              defaultView="canais"
              showCategories={false}
              loaded={catalogs.canais.loaded}
              error={null}
              emptyMessage={
                loadingCatalogs
                  ? 'A carregar…'
                  : 'Nenhuma rádio por aqui. Veja se Rádios está ligado em Configurações › Fonte da lista.'
              }
              onSelectCategory={noopSelectCategory}
              onOpenItem={openItemDirect}
              onRetry={retryCatalogs}
              active={view === 'radios'}
            />
          </div>
        )}

        {/* Adultos: só existe com Restritos ligado (sem keep-alive —
            desligar a fonte desmonta a vista e os cards somem do DOM). */}
        {view === 'adultos' && adultosEnabled && (
          <div className="sants-page px-4 sm:px-6 lg:px-8 py-5">
            <MediaGrid
              title="Adultos"
              subtitle="Canais restritos (18+) da lista"
              items={adultosChannels}
              categories={EMPTY_CATEGORIES}
              selectedCategoryId={null}
              defaultView="canais"
              showCategories={false}
              loaded={catalogs.canais.loaded}
              error={null}
              emptyMessage={
                loadingCatalogs
                  ? 'A carregar…'
                  : 'Nenhum canal restrito carregado. Veja se Restritos (18+) está ligado em Configurações › Fonte da lista.'
              }
              onSelectCategory={noopSelectCategory}
              onOpenItem={openItemDirect}
              onRetry={retryCatalogs}
              active={view === 'adultos'}
            />
          </div>
        )}

        {/* Vistas de VOD: uma grelha por aba, montadas depois da 1ª visita. */}
        {shouldRenderView('filmes', view, visitedForRender) && (
          <div
            className={`sants-page px-4 sm:px-6 lg:px-8 py-5 ${isViewHidden('filmes', view) ? 'hidden' : ''}`}
            aria-hidden={isViewHidden('filmes', view)}
          >
            <MediaGrid
              title="Filmes"
              subtitle={filmesSubtitle}
              items={filmesItems}
              categories={filmesCategories}
              selectedCategoryId={filmesCategoryId}
              defaultView="filmes"
              showCategories
              loaded={
                catalogs.filmes.loaded &&
                !(filmesBrowse && filmesBrowse.loading && filmesBrowse.items.length === 0)
              }
              error={
                isTmdbCategorySelection(filmesCategoryId)
                  ? filmesBrowse?.error || null
                  : catalogs.filmes.error
              }
              emptyMessage={
                loadingCatalogs
                  ? 'A carregar…'
                  : isTmdbCategorySelection(filmesCategoryId)
                    ? 'Nenhum lançamento deste tipo no catálogo ainda. Tente outra categoria.'
                    : 'Nada por aqui ainda.'
              }
              hasMoreRemote={filmesBrowse?.hasMore}
              loadingRemote={filmesBrowse?.loading}
              onLoadMoreRemote={filmesBrowse?.loadMore}
              onSelectCategory={setFilmesCategoryId}
              onOpenItem={openDetail}
              onRetry={retryCatalogs}
              active={view === 'filmes'}
            />
          </div>
        )}

        {shouldRenderView('series', view, visitedForRender) && (
          <div
            className={`sants-page px-4 sm:px-6 lg:px-8 py-5 ${isViewHidden('series', view) ? 'hidden' : ''}`}
            aria-hidden={isViewHidden('series', view)}
          >
            <MediaGrid
              title="Séries"
              subtitle={seriesSubtitle}
              items={seriesItems}
              categories={seriesCategories}
              selectedCategoryId={seriesCategoryId}
              defaultView="series"
              showCategories
              loaded={
                catalogs.series.loaded &&
                !(seriesBrowse && seriesBrowse.loading && seriesBrowse.items.length === 0)
              }
              error={
                isTmdbCategorySelection(seriesCategoryId)
                  ? seriesBrowse?.error || null
                  : catalogs.series.error
              }
              emptyMessage={
                loadingCatalogs
                  ? 'A carregar…'
                  : isTmdbCategorySelection(seriesCategoryId)
                    ? 'Nenhum lançamento deste tipo no catálogo ainda. Tente outra categoria.'
                    : 'Nada por aqui ainda.'
              }
              hasMoreRemote={seriesBrowse?.hasMore}
              loadingRemote={seriesBrowse?.loading}
              onLoadMoreRemote={seriesBrowse?.loadMore}
              onSelectCategory={setSeriesCategoryId}
              onOpenItem={openDetail}
              onRetry={retryCatalogs}
              active={view === 'series'}
            />
          </div>
        )}

        {/* Futebol: jogos de hoje do sants-jogos-do-dia, canais vinculados à lista */}
        {shouldRenderView('esportes', view, visitedForRender) && (
          <div
            className={`sants-page px-4 sm:px-6 lg:px-8 py-5 ${isViewHidden('esportes', view) ? 'hidden' : ''}`}
            aria-hidden={isViewHidden('esportes', view)}
          >
            <Suspense fallback={viewFallback}><FutebolView channels={visibleChannels} onPlayChannel={openChannelDirect} active={view === 'esportes'} /></Suspense>
          </div>
        )}

        {shouldRenderView('favoritos', view, visitedForRender) && (
          <div
            className={`sants-page px-4 sm:px-6 lg:px-8 py-5 ${isViewHidden('favoritos', view) ? 'hidden' : ''}`}
            aria-hidden={isViewHidden('favoritos', view)}
          >
            <MediaGrid
              title="Minha lista"
              subtitle="Os seus favoritos, canais, filmes e séries"
              items={visibleFavoriteItems}
              categories={EMPTY_CATEGORIES}
              selectedCategoryId={null}
              defaultView="filmes"
              showCategories={false}
              loaded
              error={null}
              emptyMessage="Ainda não há favoritos. Toque no coração de um título para o guardar aqui."
              onSelectCategory={noopSelectCategory}
              onOpenItem={openItemDirect}
              active={view === 'favoritos'}
            />
          </div>
        )}

        {shouldRenderView('historico', view, visitedForRender) && (
          <div
            className={isViewHidden('historico', view) ? 'hidden' : undefined}
            aria-hidden={isViewHidden('historico', view)}
          >
            <Suspense fallback={viewFallback}><HistoryView
              historyItems={publicHistoryItems}
              recentChannels={publicRecentChannels}
              allChannels={visibleChannels}
              onOpenItem={openItemDirect}
              onPlayChannel={playChannel}
              onRemoveHistory={removeHistoryItem}
              onClearHistory={clearHistory}
              onContinuePlay={continuePlay}
              loadSources={loadContinueSources}
              loadEpisodes={fetchEpisodesFor}
              seriesResumeFor={seriesResumeFor}
              movieResumeFor={movieResumeFor}
              closePanelRequest={closeContinuePanelRequest}
              onPanelOpenChange={setContinuePanelOpen}
              active={view === 'historico'}
            /></Suspense>
          </div>
        )}

        {view === 'search' && (
          <div className="sants-page px-4 sm:px-6 lg:px-8 py-5">
            <Suspense fallback={viewFallback}><SearchView
              query={searchQuery}
              results={searchResults}
              favoriteIds={favoriteIds}
              onQueryChange={setSearchQuery}
              onOpenItem={(item, v) => openItemDirect(item, v)}
              onToggleFavorite={toggleFavorite}
            /></Suspense>
          </div>
        )}

        {view === 'addons' && (
          <div className="sants-page px-4 sm:px-6 lg:px-8 py-5">
            <Suspense fallback={viewFallback}><AddonsView
              listSources={listSources}
              stremioAddons={stremioAddons}
              kodiAddons={kodiAddons}
              stats={{
                channelsCount: allChannels.length,
                moviesCount: catalogs.filmes.items.length,
                seriesCount: catalogs.series.items.length,
              }}
              onSaveListSources={(cfg) => {
                setListSources(cfg);
                const uid = uidRef.current;
                saveListSources(uid, cfg);
              }}
              onAddStremioAddon={(addon) => {
                const next = [...stremioAddons, addon];
                setStremioAddons(next);
                saveStremioAddons(uidRef.current, next);
              }}
              onToggleStremioAddon={(id) => {
                const next = stremioAddons.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a));
                setStremioAddons(next);
                saveStremioAddons(uidRef.current, next);
              }}
              onRemoveStremioAddon={(id) => {
                const next = stremioAddons.filter((a) => a.id !== id);
                setStremioAddons(next);
                saveStremioAddons(uidRef.current, next);
              }}
              onAddKodiAddon={(addon) => {
                const next = [...kodiAddons, addon];
                setKodiAddons(next);
                saveKodiAddons(uidRef.current, next);
              }}
              onUpdateKodiPlaylistUrl={(id, playlistUrl) => {
                const next = kodiAddons.map((a) => (a.id === id ? { ...a, playlistUrl } : a));
                setKodiAddons(next);
                saveKodiAddons(uidRef.current, next);
              }}
              onToggleKodiAddon={(id) => {
                const next = kodiAddons.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a));
                setKodiAddons(next);
                saveKodiAddons(uidRef.current, next);
              }}
              onRemoveKodiAddon={(id) => {
                const next = kodiAddons.filter((a) => a.id !== id);
                setKodiAddons(next);
                saveKodiAddons(uidRef.current, next);
              }}
            /></Suspense>
          </div>
        )}

        {view === 'perfil' && (
          <div className="sants-page px-4 sm:px-6 lg:px-8 py-5">
            <Suspense fallback={viewFallback}><ProfileView
              userLabel={userLabel}
              userEmail={userEmail}
              isCloudConnected={!!user}
              favoritesCount={favoriteIds.length}
              historyCount={historyItems.length + recentChannels.length}
              parentalActive={Object.values(categoryPrefs).some(Boolean) || blockedItems.size > 0}
              onUpdateDisplayName={async (nextName) => {
                if (user) {
                  try {
                    const { updateProfile } = await loadFirebaseAuth();
                    await updateProfile(user, { displayName: nextName });
                  } catch {
                    // Nome local: sem sessão, não há onde guardar.
                  }
                }
              }}
              onNavigate={(v, focus) => selectView(v, focus)}
              onOpenAuthModal={() => { startAuthRef.current(); setAuthModalOpen(true); }}
              onSignOut={() => {
                void loadFirebaseAuth().then(({ auth, signOut }) => signOut(auth)).catch(() => undefined);
                setUser(null);
              }}
            /></Suspense>
          </div>
        )}

        {view === 'configuracoes' && (
          <Suspense fallback={viewFallback}><SettingsView
            catalogs={catalogs}
            categoryPrefs={categoryPrefs}
            blockedItems={blockedItems}
            parentalPassword={parentalPassword}
            autoOpenLastChannel={autoOpenLastChannel}
            userLabel={userLabel}
            userEmail={userEmail}
            userProvider={userProvider}
            isCloudConnected={!!user}
            initialFocusSection={settingsFocus}
            onOpenAuthModal={() => { startAuthRef.current(); setAuthModalOpen(true); }}
            onSignOut={() => {
              void loadFirebaseAuth().then(({ auth, signOut }) => signOut(auth)).catch(() => undefined);
              setUser(null);
            }}
            onToggleCategoryBlock={toggleCategoryBlock}
            onLockAllAdult={lockAllAdult}
            onUnblockItem={(key) => {
              setBlockedItems((prev) => {
                const next = new Set(prev);
                next.delete(key);
                return next;
              });
            }}
            onChangePassword={(newPassword) => {
              setParentalPassword(newPassword);
              store.set(scopedKey(uidRef.current, STORAGE_KEYS.PARENTAL_PASSWORD), newPassword);
              const uid = uidRef.current;
              if (uid) void loadFirestoreUser().then((m) => m.updateParentalPinInFirestore(uid, newPassword)).catch(() => undefined);
            }}
            onToggleAutoOpenLastChannel={(enabled) => {
              setAutoOpenLastChannel(enabled);
              const uid = uidRef.current;
              if (uid) void loadFirestoreUser().then((m) => m.updateAutoOpenLastChannelInFirestore(uid, enabled)).catch(() => undefined);
            }}
            onReloadAll={() => void reloadCatalogs()}
            onOpenAddons={() => selectView('addons')}
            listSources={listSources}
            stremioAddons={stremioAddons}
            kodiAddons={kodiAddons}
            onSaveListSources={(cfg) => {
              setListSources(cfg);
              saveListSources(uidRef.current, cfg);
            }}
            connectionMode={connectionMode}
            onConnectionModeChange={changeConnectionMode}
            servers={servers}
            disabledServers={disabledServers}
            onToggleServer={toggleServer}
            onEnableAllServers={enableAllServers}
            onDisableAllServers={disableAllServers}
            onEnableOnlyServer={enableOnlyServer}
          /></Suspense>
        )}
      </main>

      <MobileBottomNav
        activeView={view}
        showAdultos={adultosEnabled}
        onSelectView={(v) => selectView(v)}
        onIntentView={intentView}
      />

      {detail && (
        <Suspense fallback={overlayFallback}><DetailModal
          item={detail.item}
          view={detail.view}
          isFavorite={favoriteIds.includes(itemId(detail.item))}
          related={detailRelated}
          episodes={detailEpisodes}
          episodesLoading={detailEpisodesLoading}
          episodesSourceLabel={detailEpisodesSource}
          noEpisodesHint={detailNoEpisodesHint}
          onLoadEpisodes={detail.view === 'series' ? (item) => void loadDetailEpisodes(item) : undefined}
          onAddStremioAddon={() => {
            // Série sem episódios na lista nem nos addons: abrir a lista
            // de addons para o utilizador adicionar um Stremio (nada
            // pré-instalado, o utilizador escolhe o manifesto).
            setDetail(null);
            selectView('addons');
          }}
          onPlay={(item, v, episode, options) => void playItem(item, v, episode, options)}
          onPlayFromStart={(item, v) => void playItem(item, v, undefined, { fromStart: true })}
          seriesResume={detail.view === 'series' ? detailSeriesResume : null}
          movieResume={detail.view === 'filmes' ? detailMovieResume : null}
          resolveTmdbId={resolveDetailTmdbId}
          onOpenItem={(item, v) => openDetail(item, v)}
          onToggleFavorite={toggleFavorite}
          onToggleBlock={toggleBlock}
          onClose={() => setDetail(null)}
        /></Suspense>
      )}

      {playing && (
        <Suspense fallback={overlayFallback}><PlayerModal
          key={`${itemId(playing.item)}|${playing.episode?.season ?? ''}-${playing.episode?.episode ?? ''}|${playing.sources.length}|${playing.sources[0]?.url ?? ''}`}
          item={playing.item}
          view={playing.view}
          sources={playing.sources}
          episodeSources={playing.episodeSources}
          blockedByServerFilter={playing.blockedByServerFilter}
          stremioFallbackTried={playing.stremioFallbackTried}
          onSilentAudio={handleSilentAudio}
          epg={
            playing.view === 'canais'
              ? epgByChannelId[itemId(playing.item)] || null
              : null
          }
          channels={isRestritoItem(playing.item) ? adultosChannels : visibleChannels}
          categories={
            isRestritoItem(playing.item)
              ? [
                  {
                    category_id: RESTRITOS_CATEGORY_ID,
                    category_name: RESTRITOS_CATEGORY_NAME,
                    parent_id: 0,
                  },
                ]
              : canaisCategories
          }
          epgMap={epgMap}
          favoriteIds={favoriteIds}
          onClose={closePlayer}
          onToggleFavorite={toggleFavorite}
          onZapChannel={(ch) => void playItem(ch, 'canais')}
          onOverlayChange={setPlayerOverlayOpen}
          closeOverlayRequest={closeOverlayRequest}
          onProgress={handlePlayerProgress}
          onPauseProgress={handlePauseProgress}
          onSourceChange={(url) => {
            lastSourceUrlRef.current = url;
          }}
          onEnded={handlePlayerEnded}
          startAt={playing.startAt}
          nextUp={
            nextUp
              ? {
                  label: `${itemName(playing.item)} · ${episodeLabel(nextUp.episode)}`,
                  secondsLeft: nextUp.secondsLeft,
                  onPlayNow: () => {
                    const ep = nextUp.episode;
                    setNextUp(null);
                    void playItem(playing.item, 'series', ep);
                  },
                  onCancel: () => setNextUp(null),
                }
              : null
          }
          seriesEnded={
            seriesEnded
              ? {
                  onReplayFromStart: () => {
                    setSeriesEnded(false);
                    void playItem(playing.item, 'series', undefined, { fromStart: true });
                  },
                }
              : null
          }
        /></Suspense>
      )}

      {showAuthGate && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <Suspense fallback={null}><AuthGate
            pendingUser={pendingUser}
            allowLocalMode
            onClose={() => setAuthModalOpen(false)}
            onEnterLocalMode={() => {
              setLocalMode(true);
              setAuthModalOpen(false);
              setPendingUser(null);
            }}
            onVerificationConfirmed={(refreshedUser) => {
              setUser(refreshedUser);
              setPendingUser(null);
              setAuthModalOpen(false);
            }}
          /></Suspense>
        </div>
      )}

      {exitHintOpen && !closeConfirmOpen && (
        <div
          className="fixed bottom-24 md:bottom-10 inset-x-0 z-[55] flex justify-center pointer-events-none px-4"
          role="status"
          aria-live="polite"
        >
          <div className="bg-[#0B1220]/92 border border-white/15 text-white text-sm font-semibold px-4 py-2.5 rounded-full shadow-lg">
            Aperte Voltar de novo para sair
          </div>
        </div>
      )}

      {closeConfirmOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Fechar o app"
        >
          <div className="w-full max-w-sm bg-[#11182A] border border-white/10 rounded-2xl p-5 text-center">
            {!closeBlocked ? (
              <>
                <h2 className="font-display text-lg font-extrabold text-white">Deseja fechar o app?</h2>
                <p className="text-sm text-[#8E9BB8] mt-2">
                  {isTizenTV()
                    ? 'O app vai ser fechado na TV.'
                    : 'O app vai ser fechado. Se o navegador não fechar esta aba sozinho, feche a aba manualmente.'}
                </p>
                <div className="flex gap-2 mt-5">
                  <button
                    type="button"
                    onClick={() => {
                      // Na TV Samsung, window.close() não faz nada — é a API
                      // Tizen que fecha o app. No navegador mantém-se o
                      // comportamento anterior (window.close() + aviso).
                      if (!exitTizenApp()) {
                        window.close();
                        setCloseBlocked(true);
                      }
                    }}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-[#FF3B30] hover:bg-[#FF5A4E] text-white text-sm font-bold cursor-pointer"
                  >
                    Sim, fechar
                  </button>
                  <button
                    type="button"
                    data-tv-autofocus="true"
                    onClick={() => setCloseConfirmOpen(false)}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white text-sm font-semibold cursor-pointer"
                  >
                    Não
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className="font-display text-lg font-extrabold text-white">A fechar…</h2>
                <p className="text-sm text-[#8E9BB8] mt-2">
                  O navegador não deixou fechar esta aba automaticamente — só deixa o site fechar
                  abas que ele próprio abriu. Feche a aba manualmente quando quiser sair.
                </p>
                <button
                  type="button"
                  data-tv-autofocus="true"
                  onClick={() => {
                    setCloseConfirmOpen(false);
                    setCloseBlocked(false);
                  }}
                  className="w-full mt-5 px-4 py-2.5 rounded-xl bg-[#286BFF] hover:bg-[#3B7BFF] text-white text-sm font-bold cursor-pointer"
                >
                  Entendi
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
