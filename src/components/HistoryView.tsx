import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Info,
  ListVideo,
  Play,
  RotateCcw,
  Server,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import type {
  MediaItem,
  MediaKind,
  RecentChannel,
  SantsTVEpisode,
  StreamSource,
} from '../types/media';
import { itemId, itemImg, itemName } from '../utils/catalog';
import { useEnrichedItems } from '../utils/posterCache';
import {
  continueSourceLabel,
  episodeStartAt,
  episodeWatchState,
  historyProgressPercent,
  historyProgressSeconds,
  movieResumeStartAt,
  type MovieResume,
} from '../utils/continueWatching';
import { episodeLabel, formatResumeTime, type SeriesResume } from '../utils/seriesResume';
import { isBlockedPlaceholderUrl } from '../utils/streamProxy';
import { serverKeyForSource } from '../utils/servers';
import { MediaImage } from './MediaImage';

/** Fontes resolvidas de um título/episódio em andamento. */
export interface ContinueSourcesResult {
  sources: StreamSource[];
  /** Havia fontes, mas o filtro de servidores do utilizador bloqueou-as todas. */
  blockedByServerFilter: boolean;
}

export interface ContinuePlayOptions {
  fromStart?: boolean;
  startAt?: number;
  sourceUrl?: string;
}

interface HistoryViewProps {
  historyItems: MediaItem[];
  recentChannels: RecentChannel[];
  allChannels: MediaItem[];
  onOpenItem: (item: MediaItem, view: MediaKind) => void;
  onPlayChannel: (ch: MediaItem) => void;
  onRemoveHistory: (id: string) => void;
  onClearHistory: () => void;
  /** Continuar exatamente onde parou (filme, série ou episódio/fonte escolhidos). */
  onContinuePlay: (
    item: MediaItem,
    view: MediaKind,
    episode?: SantsTVEpisode,
    options?: ContinuePlayOptions
  ) => void;
  /** Carregar as fontes de um filme ou de um episódio (preguiçoso, ao expandir). */
  loadSources: (
    item: MediaItem,
    view: MediaKind,
    episode?: SantsTVEpisode
  ) => Promise<ContinueSourcesResult>;
  /** Carregar os episódios de uma série em andamento (preguiçoso, ao expandir). */
  loadEpisodes: (item: MediaItem) => Promise<{
    eps: Record<string, SantsTVEpisode[]>;
    sourceLabel: string | null;
    noEpsHint: string | null;
  }>;
  seriesResumeFor: (item: MediaItem) => SeriesResume | null;
  movieResumeFor: (item: MediaItem) => MovieResume | null;
  /** Pedido do App para fechar o painel aberto (botão Voltar). */
  closePanelRequest?: number;
  /** Avisar o App se há painel de fontes/episódios aberto (hierarquia do Voltar). */
  onPanelOpenChange?: (open: boolean) => void;
  /** Aba keep-alive visível? Oculta não enriquece posters nem re-renderiza. */
  active?: boolean;
}

interface SourcesState {
  loading: boolean;
  sources: StreamSource[];
  blockedByServerFilter: boolean;
  error: boolean;
}

interface EpisodesState {
  loading: boolean;
  eps: Record<string, SantsTVEpisode[]> | null;
  sourceLabel: string | null;
  noEpsHint: string | null;
}

export const HistoryView: React.FC<HistoryViewProps> = React.memo(function HistoryView({
  historyItems,
  recentChannels,
  allChannels,
  onOpenItem,
  onPlayChannel,
  onRemoveHistory,
  onClearHistory,
  onContinuePlay,
  loadSources,
  loadEpisodes,
  seriesResumeFor,
  movieResumeFor,
  closePanelRequest = 0,
  onPanelOpenChange,
  active = true,
}) {
  const totalCount = historyItems.length + recentChannels.length;
  // Posters dos filmes/séries do histórico (só estes, via /api/poster).
  const enrichedHistory = useEnrichedItems(historyItems, 'filmes', active);

  // Painel de fontes/episódios: um item expandido de cada vez. As fontes
  // e episódios carregam só ao expandir (preguiçoso — a lista inteira
  // não dispara pedidos de uma vez, importante no roteamento da TV).
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [sourcesByKey, setSourcesByKey] = useState<Record<string, SourcesState>>({});
  const [episodesByKey, setEpisodesByKey] = useState<Record<string, EpisodesState>>({});
  const [seasonByKey, setSeasonByKey] = useState<Record<string, string>>({});
  const [selectedEpisodeByKey, setSelectedEpisodeByKey] = useState<
    Record<string, SantsTVEpisode>
  >({});
  const loadTokenRef = useRef(0);

  useEffect(() => {
    onPanelOpenChange?.(expandedKey !== null);
  }, [expandedKey, onPanelOpenChange]);

  // Voltar com painel aberto fecha só o painel (o App pede; a aba fica).
  const lastCloseRequestRef = useRef(closePanelRequest);
  useEffect(() => {
    if (closePanelRequest === lastCloseRequestRef.current) return;
    lastCloseRequestRef.current = closePanelRequest;
    setExpandedKey(null);
  }, [closePanelRequest]);

  const fetchSources = useCallback(
    async (key: string, item: MediaItem, view: MediaKind, episode?: SantsTVEpisode) => {
      setSourcesByKey((prev) => ({
        ...prev,
        [key]: { loading: true, sources: prev[key]?.sources || [], blockedByServerFilter: false, error: false },
      }));
      try {
        const result = await loadSources(item, view, episode);
        setSourcesByKey((prev) => ({
          ...prev,
          [key]: {
            loading: false,
            sources: result.sources,
            blockedByServerFilter: result.blockedByServerFilter,
            error: false,
          },
        }));
      } catch {
        setSourcesByKey((prev) => ({
          ...prev,
          [key]: { loading: false, sources: [], blockedByServerFilter: false, error: true },
        }));
      }
    },
    [loadSources]
  );

  const toggleExpanded = useCallback(
    async (key: string, item: MediaItem, view: MediaKind) => {
      if (expandedKey === key) {
        setExpandedKey(null);
        return;
      }
      setExpandedKey(key);
      const token = ++loadTokenRef.current;
      if (view === 'series') {
        // Episódios primeiro; as fontes são as do episódio onde parou
        // (ou do primeiro, se nunca houve retomar guardado).
        let eps = episodesByKey[key]?.eps || null;
        if (!eps) {
          setEpisodesByKey((prev) => ({
            ...prev,
            [key]: { loading: true, eps: null, sourceLabel: null, noEpsHint: null },
          }));
          try {
            const result = await loadEpisodes(item);
            eps = result.eps;
            setEpisodesByKey((prev) => ({
              ...prev,
              [key]: {
                loading: false,
                eps: result.eps,
                sourceLabel: result.sourceLabel,
                noEpsHint: result.noEpsHint,
              },
            }));
          } catch {
            setEpisodesByKey((prev) => ({
              ...prev,
              [key]: { loading: false, eps: {}, sourceLabel: null, noEpsHint: null },
            }));
            eps = {};
          }
        }
        if (loadTokenRef.current !== token) return;
        const resume = seriesResumeFor(item);
        const seasons = Object.keys(eps || {}).sort((a, b) => Number(a) - Number(b));
        const currentSeason =
          resume && seasons.includes(String(resume.season))
            ? String(resume.season)
            : seasons.find((s) => Number(s) >= 1) || seasons[0];
        if (currentSeason) {
          setSeasonByKey((prev) => ({ ...prev, [key]: prev[key] || currentSeason }));
        }
        const seasonEpisodes = currentSeason ? (eps || {})[currentSeason] || [] : [];
        const currentEpisode =
          seasonEpisodes.find(
            (ep) =>
              resume &&
              String(ep.season) === String(resume.season) &&
              String(ep.episode) === String(resume.episode)
          ) || seasonEpisodes[0];
        if (currentEpisode) {
          setSelectedEpisodeByKey((prev) => ({ ...prev, [key]: prev[key] || currentEpisode }));
          const episode = selectedEpisodeByKey[key] || currentEpisode;
          void fetchSources(`${key}:${episode.season}-${episode.episode}`, item, view, episode);
        }
      } else {
        void fetchSources(key, item, view);
      }
    },
    [expandedKey, episodesByKey, selectedEpisodeByKey, loadEpisodes, seriesResumeFor, fetchSources]
  );

  const selectEpisode = useCallback(
    (key: string, item: MediaItem, episode: SantsTVEpisode) => {
      setSelectedEpisodeByKey((prev) => ({ ...prev, [key]: episode }));
      void fetchSources(`${key}:${episode.season}-${episode.episode}`, item, 'series', episode);
    },
    [fetchSources]
  );

  const renderSources = (
    item: MediaItem,
    view: MediaKind,
    sourcesKey: string,
    episode: SantsTVEpisode | undefined,
    startAt: number,
    lastSourceUrl: string | undefined
  ) => {
    const state = sourcesByKey[sourcesKey];
    if (!state || state.loading) {
      return <p className="text-sm text-[#8E9BB8]">A carregar fontes…</p>;
    }
    if (state.error) {
      return (
        <div className="space-y-2">
          <p className="text-sm text-[#8E9BB8]">Não foi possível carregar as fontes agora.</p>
          <button
            type="button"
            onClick={() => void fetchSources(sourcesKey, item, view, episode)}
            className="px-3.5 py-2 rounded-xl bg-[#17213B] hover:bg-[#286BFF] text-white text-xs font-semibold cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      );
    }
    if (!state.sources.length) {
      return (
        <p className="text-sm text-[#8E9BB8]">
          {state.blockedByServerFilter
            ? 'As fontes deste título estão bloqueadas pelo filtro de servidores em Configurações › Servidores.'
            : 'Nenhuma fonte disponível para este título na lista atual.'}
        </p>
      );
    }
    return (
      <ul className="space-y-2" aria-label="Fontes disponíveis">
        {state.sources.map((source, idx) => {
          const blocked = isBlockedPlaceholderUrl(source.url);
          const isLastUsed = !!lastSourceUrl && source.url === lastSourceUrl;
          const serverName = source.kind === 'embed' ? null : serverKeyForSource(source);
          return (
            <li key={`${source.url}-${idx}`}>
              <button
                type="button"
                disabled={blocked}
                onClick={() =>
                  onContinuePlay(item, view, episode, { startAt, sourceUrl: source.url })
                }
                className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#17213B] hover:bg-[#286BFF]/25 disabled:opacity-50 disabled:cursor-not-allowed text-left cursor-pointer"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Server className="w-4 h-4 text-[#16D9C0] shrink-0" />
                    <span className="truncate">{continueSourceLabel(source, idx)}</span>
                    {isLastUsed && (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#286BFF] text-white text-[11px] font-bold">
                        <Check className="w-3 h-3" /> Última usada
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-[#8E9BB8] truncate mt-0.5">
                    {blocked
                      ? 'Fonte indisponível (bloqueada pelo provedor)'
                      : [
                          serverName ? `Servidor: ${serverName}` : '',
                          startAt > 0
                            ? `Continua em ${formatResumeTime(startAt)}`
                            : 'Começa do início',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                  </span>
                </span>
                <Play className="w-4 h-4 text-white shrink-0" />
              </button>
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <section
      className="h-full flex flex-col overflow-hidden bg-[#080B16]"
      aria-label="Histórico de Reprodução"
    >
      <div className="shrink-0 px-4 sm:px-6 lg:px-8 pt-5 pb-3 border-b border-white/[0.06] flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F7FF] tracking-tight">
            Histórico
          </h1>
          <p className="text-xs text-[#8E9BB8] mt-0.5 tabular-nums">
            {totalCount} {totalCount === 1 ? 'item recente' : 'itens recentes'}
          </p>
        </div>

        {totalCount > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="px-3.5 py-2 rounded-xl bg-[#11182A] hover:bg-[#17213B] border border-white/[0.08] text-xs font-semibold text-[#C8D2EA] hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5 text-[#286BFF]" />
            <span>Limpar histórico</span>
          </button>
        )}
      </div>

      <div className="sants-page flex-1 min-h-0 overflow-y-auto sants-scroll px-4 sm:px-6 lg:px-8 py-5 space-y-7">
        {totalCount === 0 ? (
          <div className="py-16 px-4 text-center rounded-2xl bg-[#11182A] border border-white/[0.07] text-[#8E9BB8] text-sm">
            Seu histórico está vazio. Os canais, filmes e séries reproduzidos aparecerão aqui para acesso rápido.
          </div>
        ) : (
          <>
            {recentChannels.length > 0 && (
              <div>
                <h2 className="font-display text-base font-bold text-[#F4F7FF] mb-3 flex items-center gap-2">
                  <Tv className="w-4 h-4 text-[#16D9C0]" />
                  <span>Canais assistidos recentemente</span>
                </h2>
                <div className="sants-history-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {recentChannels.map((rc) => {
                    const matched = allChannels.find((c) => itemId(c) === rc.id);
                    const dateLabel = rc.at
                      ? new Intl.DateTimeFormat('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        }).format(new Date(rc.at))
                      : '';
                    return (
                      <button
                        key={rc.id}
                        type="button"
                        onClick={() => {
                          if (matched) onPlayChannel(matched);
                        }}
                        disabled={!matched}
                        className="rounded-xl p-3 bg-[#11182A] border border-white/[0.08] hover:border-[#286BFF] disabled:opacity-50 flex items-center gap-3 text-left transition-colors cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-lg bg-[#080B16] border border-white/[0.08] flex items-center justify-center p-1 shrink-0">
                          <MediaImage
                            src={matched ? itemImg(matched) : ''}
                            alt=""
                            kind="canais"
                            className="w-full h-full object-contain"
                            fallbackClassName="w-4 h-4 text-[#286BFF]"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[#F4F7FF] truncate">{rc.name}</div>
                          <div className="text-[11px] text-[#8E9BB8] tabular-nums">
                            {dateLabel ? `Sintonizado às ${dateLabel}` : 'Ao vivo'}
                          </div>
                        </div>
                        <Play className="w-4 h-4 text-[#286BFF] fill-current shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {historyItems.length > 0 && (
              <div>
                <h2 className="font-display text-base font-bold text-[#F4F7FF] mb-3 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#286BFF]" />
                  <span>Filmes e séries em andamento</span>
                </h2>
                <div className="space-y-4">
                  {enrichedHistory.map((item) => {
                    const id = itemId(item);
                    const name = itemName(item);
                    const view = item._view || 'filmes';
                    const key = `${view}:${id}`;
                    const expanded = expandedKey === key;
                    const pct = historyProgressPercent(item);
                    const stoppedAt = historyProgressSeconds(item);
                    const seriesResume = view === 'series' ? seriesResumeFor(item) : null;
                    const movieResume = view === 'filmes' ? movieResumeFor(item) : null;
                    const movieStartAt = movieResumeStartAt(movieResume);
                    const continueLabel =
                      view === 'series' && seriesResume
                        ? `Continuar · ${episodeLabel({ season: seriesResume.season, episode: seriesResume.episode })} · ${formatResumeTime(seriesResume.time)}`
                        : view === 'filmes' && movieStartAt > 0
                          ? `Continuar · ${formatResumeTime(movieStartAt)}`
                          : 'Reproduzir';
                    const episodesState = episodesByKey[key];
                    const seasons = episodesState?.eps
                      ? Object.keys(episodesState.eps).sort((a, b) => Number(a) - Number(b))
                      : [];
                    const activeSeason = seasonByKey[key] || seasons[0];
                    const seasonEpisodes =
                      activeSeason && episodesState?.eps
                        ? episodesState.eps[activeSeason] || []
                        : [];
                    const selectedEpisode = selectedEpisodeByKey[key];
                    const lastSourceUrl = item._lastSourceUrl || movieResume?.sourceUrl;

                    return (
                      <article
                        key={key}
                        className="relative rounded-2xl overflow-hidden bg-[#11182A] border border-white/[0.08]"
                      >
                        <div className="flex flex-col sm:flex-row">
                          <button
                            type="button"
                            onClick={() => onContinuePlay(item, view)}
                            className="relative sm:w-64 shrink-0 aspect-video sm:aspect-auto sm:min-h-[144px] bg-[#17213B] overflow-hidden cursor-pointer group"
                            aria-label={`${continueLabel} — ${name}`}
                          >
                            <MediaImage
                              src={itemImg(item)}
                              alt={name}
                              kind={view}
                              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              fallbackClassName="w-8 h-8 text-[#8E9BB8]"
                            />
                            <span className="absolute inset-0 bg-black/25 flex items-center justify-center">
                              <span className="w-11 h-11 rounded-full bg-[#286BFF] text-white flex items-center justify-center shadow-lg">
                                <Play className="w-5 h-5 fill-current ml-0.5" />
                              </span>
                            </span>
                            <span className="absolute bottom-0 left-0 right-0 h-1 bg-white/15">
                              <span
                                className="block h-full bg-gradient-to-r from-[#286BFF] to-[#16D9C0]"
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            </span>
                          </button>

                          <div className="flex-1 min-w-0 p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h3 className="text-base font-bold text-[#F4F7FF] truncate">
                                  {name}
                                </h3>
                                <p className="text-xs text-[#8E9BB8] mt-0.5 tabular-nums">
                                  {[
                                    view === 'series' ? 'Série' : 'Filme',
                                    seriesResume
                                      ? `${episodeLabel({ season: seriesResume.season, episode: seriesResume.episode })} · parou em ${formatResumeTime(seriesResume.time)}`
                                      : stoppedAt > 0
                                        ? `Parou em ${formatResumeTime(stoppedAt)}`
                                        : '',
                                    pct > 0 ? `${pct}% assistido` : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => onRemoveHistory(id)}
                                aria-label={`Remover ${name} do histórico`}
                                className="w-8 h-8 rounded-full bg-[#080B16]/85 hover:bg-[#286BFF] text-white flex items-center justify-center shrink-0 cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>

                            <div className="flex flex-wrap gap-2 mt-3">
                              <button
                                type="button"
                                onClick={() => onContinuePlay(item, view)}
                                className="px-4 py-2.5 rounded-xl bg-[#286BFF] hover:bg-[#3B7BFF] text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
                              >
                                <Play className="w-4 h-4 fill-current" /> {continueLabel}
                              </button>
                              <button
                                type="button"
                                aria-expanded={expanded}
                                onClick={() => void toggleExpanded(key, item, view)}
                                className="px-4 py-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                {view === 'series' ? (
                                  <ListVideo className="w-4 h-4" />
                                ) : (
                                  <Server className="w-4 h-4" />
                                )}
                                {view === 'series' ? 'Episódios e fontes' : 'Fontes'}
                                <ChevronDown
                                  className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onContinuePlay(item, view, undefined, { fromStart: true })
                                }
                                className="px-4 py-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                <RotateCcw className="w-4 h-4" /> Do início
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenItem(item, view)}
                                className="px-4 py-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                <Info className="w-4 h-4" /> Detalhes
                              </button>
                            </div>
                          </div>
                        </div>

                        {expanded && view === 'filmes' && (
                          <div className="border-t border-white/[0.07] p-4">
                            <h4 className="font-display text-sm font-bold text-white mb-3">
                              Fontes do filme
                            </h4>
                            {renderSources(item, view, key, undefined, movieStartAt, lastSourceUrl)}
                          </div>
                        )}

                        {expanded && view === 'series' && (
                          <div className="border-t border-white/[0.07] p-4 space-y-4">
                            <div>
                              <h4 className="font-display text-sm font-bold text-white mb-2">
                                Episódios
                              </h4>
                              {episodesState?.loading && (
                                <p className="text-sm text-[#8E9BB8]">A carregar episódios…</p>
                              )}
                              {episodesState &&
                                !episodesState.loading &&
                                seasons.length === 0 && (
                                  <p className="text-sm text-[#8E9BB8]">
                                    Nenhum episódio encontrado para esta série.
                                    {episodesState.noEpsHint
                                      ? ` ${episodesState.noEpsHint}`
                                      : ''}
                                  </p>
                                )}
                              {episodesState?.sourceLabel && seasons.length > 0 && (
                                <p className="text-xs text-[#8E9BB8] mb-2">
                                  {episodesState.sourceLabel}
                                </p>
                              )}
                              {seasons.length > 1 && (
                                <div className="flex gap-2 mb-3 overflow-x-auto no-scrollbar">
                                  {seasons.map((s) => (
                                    <button
                                      key={s}
                                      type="button"
                                      onClick={() =>
                                        setSeasonByKey((prev) => ({ ...prev, [key]: s }))
                                      }
                                      className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${s === activeSeason ? 'bg-[#286BFF] text-white' : 'bg-[#17213B] text-[#8E9BB8] hover:text-white'}`}
                                    >
                                      Temporada {s}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {seasonEpisodes.length > 0 && (
                                <ul className="space-y-2" aria-label="Episódios">
                                  {seasonEpisodes.map((ep) => {
                                    const state = episodeWatchState(ep, seriesResume);
                                    const isSelected =
                                      selectedEpisode?.season === ep.season &&
                                      selectedEpisode?.episode === ep.episode;
                                    const startAt = episodeStartAt(ep, seriesResume);
                                    return (
                                      <li
                                        key={`${ep.season}-${ep.episode}`}
                                        className={`flex items-stretch gap-2 rounded-xl border ${
                                          isSelected
                                            ? 'border-[#286BFF] bg-[#286BFF]/10'
                                            : 'border-transparent'
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          aria-pressed={isSelected}
                                          onClick={() => selectEpisode(key, item, ep)}
                                          className="flex-1 flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#17213B] hover:bg-[#286BFF]/25 text-left cursor-pointer"
                                        >
                                          <span className="text-sm font-semibold text-white">
                                            Episódio {ep.episode}
                                            <span className="block text-xs font-normal text-[#8E9BB8]">
                                              {[
                                                state === 'watched'
                                                  ? 'Assistido'
                                                  : state === 'current'
                                                    ? seriesResume && seriesResume.time >= 5
                                                      ? `Parou em ${formatResumeTime(seriesResume.time)}`
                                                      : 'Próximo a assistir'
                                                    : 'Por assistir',
                                                ep.sources?.length
                                                  ? `${ep.sources.length} fonte(s)`
                                                  : '',
                                              ]
                                                .filter(Boolean)
                                                .join(' · ')}
                                            </span>
                                          </span>
                                          {state === 'watched' && (
                                            <Check className="w-4 h-4 text-[#16D9C0] shrink-0" />
                                          )}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onContinuePlay(item, view, ep, { startAt })
                                          }
                                          aria-label={`Reproduzir ${episodeLabel(ep)}${startAt > 0 ? ` a partir de ${formatResumeTime(startAt)}` : ''}`}
                                          className="px-4 rounded-xl bg-[#286BFF] hover:bg-[#3B7BFF] text-white flex items-center gap-2 text-sm font-bold cursor-pointer"
                                        >
                                          <Play className="w-4 h-4 fill-current" />
                                          <span className="hidden sm:inline">
                                            {startAt > 0 ? 'Continuar' : 'Assistir'}
                                          </span>
                                        </button>
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                            </div>

                            {selectedEpisode && (
                              <div>
                                <h4 className="font-display text-sm font-bold text-white mb-3">
                                  Fontes · {episodeLabel(selectedEpisode)}
                                </h4>
                                {renderSources(
                                  item,
                                  view,
                                  `${key}:${selectedEpisode.season}-${selectedEpisode.episode}`,
                                  selectedEpisode,
                                  episodeStartAt(selectedEpisode, seriesResume),
                                  lastSourceUrl
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
});
