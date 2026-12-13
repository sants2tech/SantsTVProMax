// ---------------------------------------------------------------------------
// SantsTV Pro Max — player estilo TiviMate (ecrã inteiro, HUD com auto-ocultação)
// REESCRITO (2026-12-08): o player anterior era um cartão centrado
// (max-w-5xl) sem lista de canais, sem zapping e sem guia dentro do
// player. Este segue o HUD das capturas do export (r1-tivimate-overlay,
// r1-live-fullscreen, r3-player-hud): vídeo em ecrã inteiro, barra
// superior só com informação (AO VIVO + canal + relógio, sem botões),
// cartão de info "CH n · NO AR AGORA" com progresso do programa, e
// barra de controlo em pílula só com ícones padronizados (Grade EPG,
// play/pausa, subir/descer de canal, Favoritas, Fontes, Faixa de áudio,
// Legenda, Mini Player como último ícone).
// Regras (skill iptv_streaming_site_build) mantidas:
//  - watchdog armado em TODAS as aberturas, incluindo retoma automática
//    e em cada zapping; pausa que nunca arrancou conta como parado; o
//    watchdog arma-se no início de loadSource, antes de video.play(),
//    para um play() pendurado nunca deixar o player sem watchdog;
//  - erro fatal (hls.js, erro nativo do <video> ou resolução falhada):
//    tenta-se a próxima rota da mesma fonte após ~3 s — em modo
//    Automática, uma fonte https direta que falha (ou fica pendurada
//    sem imagem ~8 s) repete-se pelo servidor (/api/proxy com
//    segmentos forçados, contorno de redes que bloqueiam o host) —
//    depois troca-se para a próxima fonte quando existe; sem mais
//    fontes, o cartão de erro só aparece após ~8 s desde a primeira
//    tentativa — nunca instantâneo, nunca silêncio de 25 s;
//  - após ~25 s sem imagem/som, o watchdog tenta a próxima fonte;
//  - sem mais fontes, mostra erro com botão de repetição; fechar o
//    player desarma o erro;
//  - fontes http tocam dentro da página via /api/proxy; sem ecrã de
//    DNS nem de "página separada".
// Atalhos (captura de teclado, antes da navegação espacial global):
//  - Cima/Baixo: mudar de canal (ao vivo) · Esquerda/Direita: mover o foco
//    entre os botões do HUD (ao vivo) / recuar-avançar 10 s (VOD)
//  - Enter: abrir a grade única (ao vivo) / play-pausa (VOD)
//  - 0-9 + Enter: saltar para o número do canal · G: grade única (canais+EPG)
//  - F: ecrã inteiro · Voltar/Esc: gerido pelo App (um só dono): fecha a
//    grade ou um popover, depois o player. A barra superior NÃO tem
//    botões: fechar o player é só pelo botão Voltar (o App fecha o
//    player quando não há overlay aberto; em fullscreen real o navegador
//    consome o primeiro Esc, é preciso um segundo Voltar).
//    O player NÃO tem controlo de volume: o vídeo toca sempre no volume
//    normal (volume = 1 ao carregar cada fonte).
//  - Faixas de áudio e legendas: lidas do HLS (hls.js) ou, sem HLS, das
//    listas nativas do vídeo; nunca se inventam faixas — sem faixas, o
//    botão fica desativado.
// ---------------------------------------------------------------------------

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { hlsConfigForDevice, isLegacyTv, loadHls, type HlsClass } from '../utils/legacyTv';
import {
  AlertTriangle,
  AudioLines,
  Captions,
  ChevronDown,
  ChevronUp,
  Heart,
  Layers,
  LayoutGrid,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Tv,
  X,
} from 'lucide-react';
import type { Category, EPGProgram, EPGResult, MediaItem, MediaKind, StreamSource } from '../types/media';
import { elapsedProgramPercent, formatEPGTime, getCurrentAndNextEPG, programTitleText } from '../utils/epg';
import { itemId, itemImg, itemName } from '../utils/catalog';
import {
  extractProxiedUrl,
  forceProxyUrl,
  isBlockedPlaceholderUrl,
  proxySourceUrl,
} from '../utils/streamProxy';
import {
  EARLY_PROXY_SWITCH_MS,
  forgetProxyPreference,
  getConnectionMode,
  noteProxyBypassWorked,
  shouldPreferProxyForUrl,
  sourceAttemptSequence,
  type SourceRoute,
} from '../utils/connectionRoute';
import { makeNestedPathLoader } from '../utils/hlsLoader';
import {
  audioTrackLanguageName,
  createAudioProbe,
  waitForAudibleAudio,
  type AudioProbe,
} from '../utils/audioSilence';
import {
  classifyAudioTrack,
  hasPortugueseTrack,
  pickPreferredAudioTrack,
  pickSilentFallbackTrack,
  rememberedAudioLanguage,
  rememberAudioLanguage,
} from '../utils/audioTrackPreference';
import { isPlaybackRunning, startVideoPlayback } from '../utils/videoAutoplay';
import { serverKeyForSource } from '../utils/servers';
import { MediaImage } from './MediaImage';
import { LiveTVGuide } from './LiveTVGuide';
import { useAutoHideCloseButton } from '../hooks/useAutoHideCloseButton';

export const STALL_TIMEOUT_MS = 25000;
const HUD_HIDE_MS = 4000;
// Erro ao carregar: antes de declarar uma fonte morta, tenta-se a mesma
// fonte mais uma vez após um pequeno atraso, e o cartão de erro só
// aparece depois de um período mínimo desde a primeira tentativa da
// fonte — um canal que arranca devagar (20-30 s de ecrã preto em testes
// ao vivo) nunca pode ser declarado morto ao fim de 1 s por uma falha
// transitória. O cartão não é instantâneo nem volta ao silêncio de 25 s.
const RETRY_DELAY_MS = 3000;
const MIN_CARD_DELAY_MS = 8000;
const EMBED_RESOLVE_TIMEOUT_MS = 10000;

/** Overlays do player: a grade única (canais + EPG juntos) e os popovers
 *  de fontes, faixa de áudio e legenda. Não há lista de canais separada
 *  nem faixa de linha do tempo: a Grade EPG (LiveTVGuide) já mostra
 *  canais e programação juntos. */
export type PlayerOverlay = 'none' | 'guide' | 'sources' | 'audio' | 'subtitles';

/** Uma faixa de áudio ou de legenda, tal como o stream a anuncia. */
export interface PlayerTrack {
  id: number;
  name: string;
  /** Código de língua anunciado pelo stream (por/eng/…), quando existe. */
  lang?: string;
}

/** Lista nativa de faixas de áudio do vídeo (a API existe em tempo de
 *  execução, mas não está nos tipos DOM desta versão do TS). */
interface NativeAudioTrackList {
  readonly length: number;
  [index: number]: { enabled: boolean; label: string; language: string } | undefined;
}

export interface PlayerModalProps {
  item: MediaItem;
  view: MediaKind;
  sources: StreamSource[];
  epg?: EPGResult | null;
  /** Episódio selecionado (séries): o player toca a sua primeira fonte. */
  episodeSources?: StreamSource[];
  /** O título tinha fontes, mas todas caíram no filtro de servidores. */
  blockedByServerFilter?: boolean;
  /** O App já tentou o fallback Stremio por título e não encontrou nada. */
  stremioFallbackTried?: boolean;
  /** Lista visível de canais (para zapping e para a grade única). */
  channels?: MediaItem[];
  categories?: Category[];
  epgMap?: Record<string, EPGProgram[]>;
  favoriteIds?: string[];
  onClose: (opts?: { muted: boolean }) => void;
  onToggleFavorite?: (item: MediaItem, view: MediaKind) => void;
  /** Mudar de canal sem desmontar o player (App: playItem). */
  onZapChannel?: (channel: MediaItem) => void;
  /** Minimizar: fecha o ecrã inteiro e mantém o canal no MiniLivePlayer. */
  onMinimize?: (item: MediaItem, opts?: { muted: boolean }) => void;
  /** O App é o único dono do botão Voltar: avisa-o quando a grade abre/fecha. */
  onOverlayChange?: (open: boolean) => void;
  /** Pedido do App para fechar a grade (botão Voltar com a grade aberta). */
  closeOverlayRequest?: number;
  onProgress?: (seconds: number, duration: number) => void;
  /**
   * Pausa: guardar JÁ o retomar exato (sem esperar o flush periódico) —
   * pausar e fechar o app não pode perder o segundo onde parou.
   */
  onPauseProgress?: (seconds: number, duration: number) => void;
  /** Fonte em uso mudou (arranque/troca/fallback): para a marcar como última usada. */
  onSourceChange?: (url: string) => void;
  onEnded?: () => void;
  /** Retomar no segundo exato (séries): o vídeo salta para aqui ao carregar. */
  startAt?: number;
  /**
   * Próximo episódio (séries): o episódio acabou e o seguinte começa em
   * `secondsLeft` segundos, salvo cancelamento. Null = sem contagem.
   */
  nextUp?: {
    label: string;
    secondsLeft: number;
    onPlayNow: () => void;
    onCancel: () => void;
  } | null;
  /**
   * Fim da série: o episódio acabado era o último. Null = ainda há
   * episódios. O cartão oferece ver do início ou fechar.
   */
  seriesEnded?: { onReplayFromStart: () => void } | null;
  /**
   * Áudio silencioso: o vídeo anda mas nenhuma faixa de áudio produz
   * som (ex.: faixa predefinida AC-3, que o navegador não descodifica).
   * O App tenta os fallbacks por título (NixPlay/Stremio) sem as fontes
   * que falharam e devolve true se reabriu o player com outras fontes;
   * false quando não há nada — aí a fonte falha como as outras.
   */
  onSilentAudio?: (item: MediaItem, view: MediaKind, failedUrls: string[]) => Promise<boolean>;
}

export const PlayerModal: React.FC<PlayerModalProps> = ({
  item,
  view,
  sources,
  epg,
  episodeSources,
  blockedByServerFilter,
  stremioFallbackTried,
  channels,
  categories,
  epgMap,
  favoriteIds,
  onClose,
  onToggleFavorite,
  onZapChannel,
  onMinimize,
  onOverlayChange,
  closeOverlayRequest,
  onProgress,
  onPauseProgress,
  onSourceChange,
  onEnded,
  startAt,
  nextUp,
  seriesEnded,
  onSilentAudio,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<InstanceType<HlsClass> | null>(null);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isStalled, setIsStalled] = useState(false);
  const [resolvingEmbed, setResolvingEmbed] = useState(false);
  const [status, setStatus] = useState('A ligar…');
  // Arranque com som bloqueado pelo autoplay do navegador: o vídeo está
  // a tocar silenciado (o utilizador ativa o som com um toque) e o
  // watchdog NÃO pode declarar a fonte parada por causa disso.
  const [mutedAutoplay, setMutedAutoplay] = useState(false);
  // Nem silenciado arrancou: o player espera por um toque do utilizador
  // ("Toque para reproduzir") e o watchdog NÃO dispara entretanto.
  const [needsGesture, setNeedsGesture] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Faixas de áudio e legendas do stream atual (lidas do HLS ou das
  // listas nativas do vídeo; -1 = nenhuma selecionada / legendas off).
  const [audioTracks, setAudioTracks] = useState<PlayerTrack[]>([]);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(-1);
  const [subtitleTracks, setSubtitleTracks] = useState<PlayerTrack[]>([]);
  const [selectedSubtitleTrack, setSelectedSubtitleTrack] = useState(-1);

  // HUD / overlays
  const [controlsVisible, setControlsVisible] = useState(true);
  const [overlay, setOverlay] = useState<PlayerOverlay>('none');
  // Botão Fechar: aparece ao abrir/em qualquer interação e esconde-se
  // após 3 s sem interação (temporizador próprio, separado do HUD de
  // 4 s). Com grade/popover/diálogo aberto ou o próprio botão focado,
  // fica visível para o controlo remoto não perder o lugar.
  const closeButton = useAutoHideCloseButton({
    blocked:
      overlay !== 'none' ||
      needsGesture ||
      isStalled ||
      Boolean(nextUp) ||
      Boolean(seriesEnded),
    resetKey: item,
  });
  const [numberBuffer, setNumberBuffer] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Estado do watchdog — refs para não reiniciar o temporizador a cada render.
  const openedAtRef = useRef<number>(Date.now());
  const startedRef = useRef(false);
  const lastAdvanceRef = useRef<number>(Date.now());
  const lastTimeRef = useRef(0);
  const stallTimerRef = useRef<number | null>(null);
  // 1.3.1 — prazo duro das fontes resolvidas (12 s sem progresso real
  // → próxima variante). Temporizador próprio, independente do
  // watchdog geral: este é adiado pela repetição da mesma fonte e
  // pelos retries internos do hls.js (Band BA ~90 s, A Fazenda presa
  // na fonte 1 no teste de 2026-12-11).
  const realProgressRef = useRef(false);
  const loadSourceRef = useRef<
    ((index: number, step?: number, listOverride?: StreamSource[]) => Promise<void>) | null
  >(null);
  // Troca antecipada de rota: fonte pendurada sem imagem (rede que
  // bloqueia costuma pendurar, não recusar) passa à próxima rota sem
  // esperar o watchdog inteiro — ver EARLY_PROXY_SWITCH_MS.
  const earlyRouteTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const numberTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const cardTimerRef = useRef<number | null>(null);
  // Tentativa da fonte atual: índice, nº da tentativa, sequência de
  // rotas a tentar (connectionRoute: direto → contorno pelo servidor,
  // conforme o modo de Conexão) e o passo atual nela;
  // firstAttemptAtRef marca a primeira tentativa da fonte (período
  // mínimo até ao cartão de erro); failureHandledRef evita que a
  // mesma falha conte duas vezes (ex.: erro do hls.js + erro nativo
  // do <video> para a mesma fonte). `bypassAfterFailure` marca que o
  // contorno pelo servidor veio depois de o direto falhar/pendurar —
  // se arrancar, o host fica memorizado para a sessão.
  const attemptRef = useRef<{
    index: number;
    attempt: number;
    step: number;
    sequence: SourceRoute[];
    route: SourceRoute;
    bypassAfterFailure: boolean;
  }>({ index: -1, attempt: 0, step: 0, sequence: [], route: 'direct', bypassAfterFailure: false });
  const firstAttemptAtRef = useRef(0);
  const failureHandledRef = useRef({ index: -1, attempt: -1 });
  // Deteção de áudio silencioso (faixa AC-3 sem som): sonda Web Audio
  // ligada ao elemento (uma só por player) e guarda de "uma vez por
  // fonte" para a verificação não se repetir a cada render.
  const audioProbeRef = useRef<AudioProbe | null>(null);
  const silenceCheckedRef = useRef(false);
  const audioNoticeTimerRef = useRef<number | null>(null);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  // Refs para a verificação assíncrona de silêncio não ler estado velho.
  const sourceIndexRef = useRef(0);
  const audioTracksRef = useRef<PlayerTrack[]>([]);
  const selectedAudioTrackRef = useRef(-1);
  const effectiveSourcesRef = useRef<StreamSource[]>([]);
  const itemRef = useRef(item);
  itemRef.current = item;
  const onSilentAudioRef = useRef(onSilentAudio);
  onSilentAudioRef.current = onSilentAudio;
  useEffect(() => {
    sourceIndexRef.current = sourceIndex;
  }, [sourceIndex]);
  useEffect(() => {
    audioTracksRef.current = audioTracks;
  }, [audioTracks]);
  useEffect(() => {
    selectedAudioTrackRef.current = selectedAudioTrack;
  }, [selectedAudioTrack]);
  // A sonda Web Audio morre com o player (não com a fonte: fica ligada
  // ao elemento e reutiliza-se em todas as fontes).
  useEffect(
    () => () => {
      audioProbeRef.current?.dispose();
      audioProbeRef.current = null;
      if (audioNoticeTimerRef.current !== null) {
        window.clearTimeout(audioNoticeTimerRef.current);
        audioNoticeTimerRef.current = null;
      }
    },
    []
  );
  // Encaminhador: handleSourceFailure é definido depois de loadSource
  // (depende dele), mas loadSource já precisa de o chamar nos handlers
  // de erro — o ref é preenchido logo a seguir a loadSource.
  const handleSourceFailureRef = useRef<(index: number) => void>(() => undefined);
  const progressRef = useRef(onProgress);
  progressRef.current = onProgress;
  const pauseProgressRef = useRef(onPauseProgress);
  pauseProgressRef.current = onPauseProgress;
  const sourceChangeRef = useRef(onSourceChange);
  sourceChangeRef.current = onSourceChange;
  // Retomar exato: segundo alvo ainda por aplicar nesta fonte, e se o
  // utilizador já procurou manualmente (aí o retomar não o atropela).
  // Na troca de fonte/fallback, a posição atual passa a ser o alvo —
  // continuar exatamente onde estava, não voltar ao início.
  const resumeTargetRef = useRef(startAt ?? 0);
  const resumeAppliedRef = useRef(false);
  const userSeekedRef = useRef(false);
  useEffect(() => {
    resumeTargetRef.current = startAt ?? 0;
    resumeAppliedRef.current = false;
    userSeekedRef.current = false;
  }, [startAt]);

  const isLive = view === 'canais';
  const rawSources = episodeSources?.length ? episodeSources : sources;
  // Fontes que já apontam para o placeholder de bloqueio nunca chegam
  // a ser tentadas: não há vídeo nenhum nelas, só o clip de bloqueio.
  const effectiveSources = useMemo(
    () => rawSources.filter((s) => !isBlockedPlaceholderUrl(s.url)),
    [rawSources]
  );
  const allBlocked = rawSources.length > 0 && effectiveSources.length === 0;
  const currentSource = effectiveSources[sourceIndex] || effectiveSources[0];
  useEffect(() => {
    effectiveSourcesRef.current = effectiveSources;
  }, [effectiveSources]);
  // Avisar o App da fonte em uso (última usada no continuar assistindo).
  const currentSourceUrl = currentSource?.url;
  useEffect(() => {
    if (currentSourceUrl) sourceChangeRef.current?.(currentSourceUrl);
  }, [currentSourceUrl]);
  const title = itemName(item);
  const { current: currentProgram, next: nextProgram } = getCurrentAndNextEPG(epg);
  const currentPct = elapsedProgramPercent(currentProgram, nowMs);
  const isFavorite = favoriteIds ? favoriteIds.includes(itemId(item)) : false;

  const channelIndex = useMemo(() => {
    if (!channels?.length) return -1;
    return channels.findIndex((c) => itemId(c) === itemId(item));
  }, [channels, item]);
  const channelNumber = channelIndex >= 0 ? channelIndex + 1 : null;

  // --- HUD: mostrar controlos e esconder após inatividade -------------------
  const overlayRef = useRef<PlayerOverlay>('none');
  overlayRef.current = overlay;
  const pausedRef = useRef(true);
  pausedRef.current = !isPlaying;
  const stalledRef = useRef(false);
  stalledRef.current = isStalled;
  const needsGestureRef = useRef(false);
  needsGestureRef.current = needsGesture;
  const hudHiddenRef = useRef(false);
  hudHiddenRef.current = !controlsVisible;

  const showControls = useCallback((ms: number = HUD_HIDE_MS) => {
    setControlsVisible(true);
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (overlayRef.current !== 'none' || pausedRef.current || stalledRef.current) {
        // Não esconder com overlay aberto, em pausa ou com erro: rearmar.
        showControls(ms);
        return;
      }
      setControlsVisible(false);
    }, ms);
  }, []);

  useEffect(() => {
    showControls();
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, [showControls]);

  // Relógio + progresso do programa (a cada 20 s).
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 20000);
    return () => window.clearInterval(t);
  }, []);

  // --- Watchdog --------------------------------------------------------------
  // Reprodução demonstradamente a andar limpa TODO o estado de erro:
  // cartão, temporizadores de repetição/cartão/troca de rota. Sem
  // isto, uma falha transitória agendava o cartão "não iniciou a
  // reprodução" e ele aparecia mesmo com o vídeo já a tocar (relato
  // da TV Tizen 5.5: mensagem de erro com a reprodução a rodar — o
  // arranque só era marcado no timeupdate e nada limpava o erro).
  // Correção universal, não só na TV.
  const markPlaybackRunning = useCallback((force = false, requireAdvance = false) => {
    const video = videoRef.current;
    if (!video) return false;
    // Depois de arrancado exige-se tempo a avançar: um fotograma
    // congelado com buffer pronto (readyState alto) continua a ser
    // paragem real e o watchdog tem de a apanhar.
    const running = requireAdvance
      ? !video.paused &&
        !video.ended &&
        video.readyState >= 2 &&
        video.currentTime > lastTimeRef.current + 0.05
      : isPlaybackRunning(video, lastTimeRef.current);
    if (!force && !running) return false;
    startedRef.current = true;
    lastTimeRef.current = Math.max(lastTimeRef.current, video.currentTime);
    lastAdvanceRef.current = Date.now();
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (cardTimerRef.current !== null) {
      window.clearTimeout(cardTimerRef.current);
      cardTimerRef.current = null;
    }
    if (earlyRouteTimerRef.current !== null) {
      window.clearTimeout(earlyRouteTimerRef.current);
      earlyRouteTimerRef.current = null;
    }
    setIsStalled(false);
    setStatus('');
    return true;
  }, []);

  const armWatchdog = useCallback(
    (budgetMs: number = STALL_TIMEOUT_MS) => {
      if (stallTimerRef.current !== null) window.clearInterval(stallTimerRef.current);
      stallTimerRef.current = window.setInterval(() => {
        const video = videoRef.current;
        if (!video) return;
        // Reverificação antes de qualquer decisão: se o tempo está a
        // avançar (amostra do próprio watchdog — o timeupdate pode
        // ser raro/ausente em alguns navegadores de TV), está a tocar:
        // limpa o erro e nunca dispara por cima da reprodução.
        if (markPlaybackRunning(false, startedRef.current)) return;
        const now = Date.now();
        const neverStarted = !startedRef.current;
        // Parado que nunca arrancou (inclui pausa em 00:00) conta como parado.
        const stalled =
          (neverStarted && now - openedAtRef.current >= budgetMs) ||
          (!neverStarted &&
            !video.paused &&
            !video.ended &&
            video.currentTime <= lastTimeRef.current &&
            now - lastAdvanceRef.current >= budgetMs);
        if (stalled) {
          setIsStalled(true);
          setStatus('Sem sinal desta fonte.');
          if (stallTimerRef.current !== null) {
            window.clearInterval(stallTimerRef.current);
            stallTimerRef.current = null;
          }
        }
      }, 1000);
    },
    [markPlaybackRunning]
  );

  const disarmWatchdog = useCallback(() => {
    if (stallTimerRef.current !== null) {
      window.clearInterval(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  // Limpa os temporizadores da repetição / do cartão de erro.
  const clearFailureTimers = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (cardTimerRef.current !== null) {
      window.clearTimeout(cardTimerRef.current);
      cardTimerRef.current = null;
    }
    if (earlyRouteTimerRef.current !== null) {
      window.clearTimeout(earlyRouteTimerRef.current);
      earlyRouteTimerRef.current = null;
    }
  }, []);

  // --- Faixas de áudio e legendas (reais, do stream) -----------------------
  // Lê as faixas do HLS quando há hls.js, senão das listas nativas do
  // vídeo. Nunca inventa faixas: sem faixas no stream, as listas ficam
  // vazias e os botões ficam desativados.
  const refreshTracks = useCallback(() => {
    const hls = hlsRef.current;
    if (hls) {
      const audio = hls.audioTracks.map((t, i) => ({
        id: i,
        name: t.name || t.lang || `Áudio ${i + 1}`,
        lang: t.lang || undefined,
      }));
      setAudioTracks(audio);
      audioTracksRef.current = audio;
      // Português primeiro (ou a língua escolhida manualmente): a faixa
      // predefinida do manifesto pode ser a inglesa — corrigir já, antes
      // de qualquer automação, para o inglês nunca tocar primeiro.
      const preferred = pickPreferredAudioTrack(
        audio,
        audio.length ? hls.audioTrack : -1,
        rememberedAudioLanguage(itemId(itemRef.current)).language
      );
      if (preferred >= 0 && preferred !== hls.audioTrack) {
        selectAudioTrackRef.current(preferred);
      } else {
        setSelectedAudioTrack(audio.length ? hls.audioTrack : -1);
      }
      const subs = hls.subtitleTracks.map((t, i) => ({
        id: i,
        name: t.name || t.lang || `Legenda ${i + 1}`,
      }));
      setSubtitleTracks(subs);
      setSelectedSubtitleTrack(subs.length ? hls.subtitleTrack : -1);
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    // audioTracks não está nos tipos DOM desta versão do TS: aceder por
    // cast (existe em tempo de execução nos browsers com a API).
    const aList = (video as unknown as { audioTracks?: NativeAudioTrackList }).audioTracks;
    if (aList && aList.length) {
      const audio: PlayerTrack[] = [];
      let sel = -1;
      for (let i = 0; i < aList.length; i++) {
        const t = aList[i];
        audio.push({
          id: i,
          name: (t && (t.label || t.language)) || `Áudio ${i + 1}`,
          lang: t?.language || undefined,
        });
        if (t?.enabled) sel = i;
      }
      setAudioTracks(audio);
      audioTracksRef.current = audio;
      const preferred = pickPreferredAudioTrack(
        audio,
        sel,
        rememberedAudioLanguage(itemId(itemRef.current)).language
      );
      if (preferred >= 0 && preferred !== sel) {
        selectAudioTrackRef.current(preferred);
      } else {
        setSelectedAudioTrack(sel);
      }
    } else {
      setAudioTracks([]);
      setSelectedAudioTrack(-1);
    }
    const tList = video.textTracks;
    if (tList && tList.length) {
      const subs = Array.from(tList).map((t, i) => ({
        id: i,
        name: t.label || t.language || `Legenda ${i + 1}`,
      }));
      setSubtitleTracks(subs);
      setSelectedSubtitleTrack(subs.findIndex((_, i) => tList[i]?.mode === 'showing'));
    } else {
      setSubtitleTracks([]);
      setSelectedSubtitleTrack(-1);
    }
  }, []);

  const selectAudioTrack = useCallback((index: number, manual = false) => {
    const hls = hlsRef.current;
    if (hls) {
      hls.audioTrack = index;
    } else {
      const list = (videoRef.current as unknown as { audioTracks?: NativeAudioTrackList } | null)?.audioTracks;
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (t) t.enabled = i === index;
      }
    }
    setSelectedAudioTrack(index);
    selectedAudioTrackRef.current = index;
    if (manual) {
      // Escolha do utilizador: lembrada por título e como preferência
      // geral de língua; a automação nunca a anula.
      const track = audioTracksRef.current.find((t) => t.id === index);
      if (track) rememberAudioLanguage(itemId(itemRef.current), classifyAudioTrack(track));
    }
  }, []);
  const selectAudioTrackRef = useRef(selectAudioTrack);
  selectAudioTrackRef.current = selectAudioTrack;

  const selectSubtitleTrack = useCallback((index: number) => {
    const hls = hlsRef.current;
    if (hls) {
      // -1 desliga a legenda no hls.js.
      hls.subtitleTrack = index;
      hls.subtitleDisplay = index >= 0;
      setSelectedSubtitleTrack(index);
      return;
    }
    const list = videoRef.current?.textTracks;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t) t.mode = i === index ? 'showing' : 'disabled';
    }
    setSelectedSubtitleTrack(index);
  }, []);

  /**
   * Áudio silencioso (faixa AC-3 que o navegador não descodifica):
   * corre uma vez por fonte, depois de o vídeo arrancar, e só age com
   * silêncio sustentado e confirmado (duas janelas). Havendo faixa em
   * português, a automação nunca troca para inglês nem abandona a
   * fonte — no máximo tenta outra faixa em português/desconhecida e,
   * persistindo o silêncio, avisa para o utilizador trocar no botão
   * de áudio (relato: "trocando de áudio para inglês sozinho"). Sem
   * português, tenta as outras faixas e, sem nenhuma com som, pede ao
   * App os fallbacks por título e, sem eles, a fonte falha como as
   * outras. Escolha manual neste título desliga a automação.
   */
  const checkAudioSilence = useCallback(
    async (index: number): Promise<void> => {
      if (silenceCheckedRef.current) return;
      silenceCheckedRef.current = true;
      const video = videoRef.current;
      if (!video) return;
      // Escolha manual neste título manda: a automação não mexe no áudio.
      if (rememberedAudioLanguage(itemId(itemRef.current)).perTitle) return;
      // Deixar o arranque assentar (o som pode demorar a chegar).
      await new Promise((r) => setTimeout(r, 4000));
      if (index !== sourceIndexRef.current || !videoRef.current) return;
      // Som desligado de propósito (autoplay silenciado à espera de um
      // toque): esperar até 10 s pelo toque que o liga; sem toque, não
      // há medição — o utilizador está a ver silenciado por opção.
      for (let waited = 0; waited < 10000; waited += 500) {
        if (index !== sourceIndexRef.current) return;
        if (!video.muted && video.volume > 0 && !video.paused) break;
        if (waited >= 9500) return;
        await new Promise((r) => setTimeout(r, 500));
      }
      if (video.paused || video.ended) return;
      refreshTracks();
      const tracks = audioTracksRef.current;
      if (!tracks.length) return;
      let probe = audioProbeRef.current;
      if (!probe) {
        probe = createAudioProbe(video);
        audioProbeRef.current = probe;
      }
      if (!probe) return;
      // Sonda sem contexto a correr lê zero sem provar nada: não medir.
      if (!(await probe.ensureRunning())) return;
      // Silêncio só conta com prova sustentada: duas janelas de 6 s
      // separadas por 4 s. Uma cena quieta/introdução silenciosa (ou uma
      // sonda momentaneamente sem sinal) já não abandona a dublagem.
      const measureSustainedSilence = async (): Promise<boolean> => {
        const first = await waitForAudibleAudio(probe, { windowMs: 6000 });
        if (first !== 'silent') return false;
        await new Promise((r) => setTimeout(r, 4000));
        if (index !== sourceIndexRef.current) return false;
        const second = await waitForAudibleAudio(probe, { windowMs: 6000 });
        return second === 'silent';
      };
      const tried = new Set<number>([selectedAudioTrackRef.current]);
      let silent = await measureSustainedSilence();
      while (silent) {
        if (index !== sourceIndexRef.current) return;
        const next = pickSilentFallbackTrack(tracks, selectedAudioTrackRef.current, tried);
        if (next === null) break;
        tried.add(next);
        selectAudioTrack(next);
        const lang = audioTrackLanguageName(tracks.find((t) => t.id === next)?.name || '');
        setAudioNotice(
          `A tocar o áudio em ${lang} — a faixa anterior usa um formato que este navegador não reproduz.`
        );
        if (audioNoticeTimerRef.current !== null) window.clearTimeout(audioNoticeTimerRef.current);
        audioNoticeTimerRef.current = window.setTimeout(() => setAudioNotice(null), 8000);
        await new Promise((r) => setTimeout(r, 1500));
        if (index !== sourceIndexRef.current) return;
        silent = await measureSustainedSilence();
      }
      if (silent) {
        if (hasPortugueseTrack(tracks)) {
          // Havendo português, a automação não troca para inglês nem
          // abandona a fonte (o fallback podia cair numa fonte só em
          // inglês): avisa e deixa a troca para o botão de áudio.
          setAudioNotice(
            'A faixa em português está sem som neste navegador. Toque no botão de áudio para trocar de faixa.'
          );
          if (audioNoticeTimerRef.current !== null) window.clearTimeout(audioNoticeTimerRef.current);
          audioNoticeTimerRef.current = window.setTimeout(() => setAudioNotice(null), 10000);
          return;
        }
        setAudioNotice(null);
        const failedUrl = effectiveSourcesRef.current[index]?.url;
        const replaced = await onSilentAudioRef.current?.(
          itemRef.current,
          view,
          failedUrl ? [failedUrl] : []
        );
        if (!replaced) handleSourceFailureRef.current(index);
      }
    },
    [refreshTracks, selectAudioTrack, view]
  );

  const loadSource = useCallback(
    async (index: number, step = 0, listOverride?: StreamSource[]) => {
      const video = videoRef.current;
      // listOverride: lista acabada de resolver (1.3.0) ainda não
      // refletida no estado quando a abertura chama loadSource(0).
      const source = (listOverride ?? effectiveSources)[index];
      if (!video || !source) return;
      disarmWatchdog();
      clearFailureTimers();
      // Sequência de rotas desta fonte (connectionRoute): em modo
      // Automática, direto → contorno pelo servidor; host memorizado
      // como bloqueado inverte a ordem; Via servidor só contorno;
      // Direta só direto (http/protegidas mantêm o proxy obrigatório
      // e ganham o contorno com segmentos forçados como 2ª rota).
      // Passo 0 (abertura, zapping, troca manual, repetição manual)
      // recalcula a sequência com o modo/memória atuais.
      if (step === 0 || attemptRef.current.index !== index || !attemptRef.current.sequence.length) {
        const sequence = sourceAttemptSequence(
          source,
          getConnectionMode(),
          shouldPreferProxyForUrl(source.url)
        );
        attemptRef.current = {
          index,
          attempt: 0,
          step: 0,
          sequence,
          route: sequence[0],
          bypassAfterFailure: false,
        };
        firstAttemptAtRef.current = Date.now();
      }
      const sequence = attemptRef.current.sequence;
      const clampedStep = Math.min(Math.max(step, 0), sequence.length - 1);
      const route = sequence[clampedStep];
      attemptRef.current.step = clampedStep;
      attemptRef.current.route = route;
      if (route === 'bypass' && clampedStep > 0) {
        attemptRef.current.bypassAfterFailure = true;
      }
      attemptRef.current.attempt += 1;
      setIsStalled(false);
      setMutedAutoplay(false);
      setNeedsGesture(false);
      // Nova fonte, nova verificação de silêncio (uma vez por fonte).
      silenceCheckedRef.current = false;
      setAudioNotice(null);
      if (audioNoticeTimerRef.current !== null) {
        window.clearTimeout(audioNoticeTimerRef.current);
        audioNoticeTimerRef.current = null;
      }
      setStatus(
        route === 'bypass' && clampedStep > 0
          ? 'A tentar pelo servidor…'
          : index > 0
            ? `A tentar fonte ${index + 1} de ${(listOverride ?? effectiveSources).length}…`
            : 'A ligar…'
      );
      // Continuidade do retomar exato (VOD): trocar de fonte/rota a meio
      // (fallback, troca manual, repetição) continua no segundo onde
      // estava — a posição atual passa a ser o alvo da nova fonte. Ao
      // vivo não se procura: entra-se no direto.
      if (!isLive && video.currentTime > 2 && !userSeekedRef.current) {
        resumeTargetRef.current = Math.max(resumeTargetRef.current, video.currentTime);
        resumeAppliedRef.current = false;
      } else if (!isLive && video.currentTime > 2 && userSeekedRef.current) {
        resumeTargetRef.current = video.currentTime;
        resumeAppliedRef.current = false;
        userSeekedRef.current = false;
      }
      realProgressRef.current = false;
      startedRef.current = false;
      openedAtRef.current = Date.now();
      lastAdvanceRef.current = Date.now();
      lastTimeRef.current = 0;
      setCurrentTime(0);
      setDuration(0);
      // Nova fonte, novas faixas: limpar as da fonte anterior.
      setAudioTracks([]);
      setSelectedAudioTrack(-1);
      setSubtitleTracks([]);
      setSelectedSubtitleTrack(-1);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      // O watchdog arma-se JÁ aqui, antes de video.play(): um play()
      // que fica pendurado (stream lento) não pode deixar o player sem
      // watchdog — era assim que o VOD ficava preso em "A ligar…".
      // Sem imagem em STALL_TIMEOUT_MS, avança para a próxima fonte.
      armWatchdog(STALL_TIMEOUT_MS);

      let playUrl = source.url;
      if (source.kind === 'embed') {
        // Página de embed: resolve para HLS direto no servidor.
        setResolvingEmbed(true);
        const embedController = new AbortController();
        const embedTimeout = window.setTimeout(
          () => embedController.abort(),
          EMBED_RESOLVE_TIMEOUT_MS
        );
        try {
          const res = await fetch(`/api/embedtv/resolve?url=${encodeURIComponent(source.url)}`, {
            signal: embedController.signal,
          });
          const data = (await res.json()) as { hlsUrl?: string | null };
          if (data.hlsUrl) playUrl = data.hlsUrl;
          else throw new Error('sem HLS');
        } catch {
          // Falha na resolução (inclui timeout): trata-se como falha da
          // fonte — repete uma vez, depois próxima fonte ou cartão.
          handleSourceFailureRef.current(index);
          return;
        } finally {
          window.clearTimeout(embedTimeout);
          setResolvingEmbed(false);
        }
      }
      // Rota da tentativa:
      //  - 'bypass': contorno pelo servidor com segmentos forçados
      //    (via=1) — playlist, segmentos, chaves e variantes vêm todos
      //    do /api/proxy, que resolve o DNS no servidor e segue os
      //    redirecionamentos; é o que salva canais/filmes/séries
      //    quando a rede bloqueia o host da fonte. forceProxyUrl
      //    aceita fontes já pré-proxiadas sem embrulhar o proxy.
      //  - 'proxy': proxy obrigatório de sempre (http ou https
      //    protegida com referer/agente — o navegador não envia
      //    Referer próprio ao CDN). proxySourceUrl é idempotente:
      //    fontes que já chegam como URL do proxy (resolveItemSources
      //    no App) passam como estão.
      //  - 'direct': https simples direto ao CDN (proxySourceUrl
      //    devolve-a como está). Para embeds, a URL resolvida herda
      //    os cabeçalhos da fonte em qualquer rota.
      playUrl =
        route === 'bypass'
          ? forceProxyUrl(playUrl, { referer: source.referer, userAgent: source.userAgent })
          : proxySourceUrl(
              source.kind === 'embed'
                ? { url: playUrl, referer: source.referer, userAgent: source.userAgent }
                : source
            );

      // Troca antecipada de rota: se esta tentativa ficar pendurada
      // sem imagem (rede que bloqueia costuma pendurar a ligação, não
      // recusá-la), passa-se à próxima rota ao fim de
      // EARLY_PROXY_SWITCH_MS em vez de esperar o watchdog inteiro.
      // Dados já a chegar (tempo a andar ou buffer pronto) ou espera
      // por gesto do utilizador não são silêncio de rede: não troca.
      if (clampedStep + 1 < sequence.length) {
        earlyRouteTimerRef.current = window.setTimeout(() => {
          earlyRouteTimerRef.current = null;
          const v = videoRef.current;
          if (!v || startedRef.current || needsGestureRef.current) return;
          if (markPlaybackRunning()) return;
          if (attemptRef.current.index !== index || attemptRef.current.step !== clampedStep) return;
          if (v.currentTime > 0.5 || v.readyState >= 3) return;
          const nextRoute = sequence[clampedStep + 1];
          setStatus(nextRoute === 'bypass' ? 'A tentar pelo servidor…' : 'A tentar novamente…');
          void loadSourceRef.current?.(index, clampedStep + 1, listOverride);
        }, isLegacyTv ? 15000 : EARLY_PROXY_SWITCH_MS);
      }

      // Sem controlo de volume no player: o vídeo toca sempre no volume
      // normal (o volume padrão do navegador já é 1; forçamos aqui para o
      // caso de o elemento ter ficado silenciado noutro contexto).
      video.volume = 1;
      video.muted = false;

      // A URL do proxy pode terminar em `&ref=`/`&ua=` (fonte protegida):
      // testar o `.m3u8` na URL original, não na do proxy.
      const hlsCandidate = extractProxiedUrl(playUrl) || playUrl;
      const isHls =
        source.isHls === true ||
        /\.m3u8(\?|$)/i.test(hlsCandidate) ||
        /\.m3u8(\?|$)/i.test(source.url);
      // Sem preflight: o proxy já rejeita fontes bloqueadas com 502
      // (o <video> dispara onError e a lógica de repetição/próxima fonte
      // trata disso), e um preflight antes de video.src atrasava o
      // arranque até 8 s com o relógio do watchdog já a correr — era
      // esse atraso que empurrava arranques lentos para o cartão de erro.
      try {
        // hls.js fora do bundle inicial (chunk próprio no site, bundle
        // separado na TV legacy), pré-carregado em tempo livre; aqui só
        // se espera por ele se ainda não tiver chegado. Se falhar, cai
        // para o src nativo e a lógica
        // de falha trata como antes.
        const Hls = isHls ? await loadHls().catch(() => null) : null;
        if (isHls && Hls && Hls.isSupported()) {
          // Direto: carregador com a correção da pasta dos segmentos
          // (igual ao Saimo): playlists de proxy de terceiros guardam os
          // segmentos na pasta do parâmetro `url=`. Pelo proxy usa-se o
          // carregador padrão — o proxy já reescreve os segmentos.
          const hls = new Hls({
            ...hlsConfigForDevice(30),
            ...(route === 'direct' ? { loader: makeNestedPathLoader(playUrl, Hls) } : {}),
          });
          hlsRef.current = hls;
          hls.loadSource(playUrl);
          hls.attachMedia(video);
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (!data.fatal) return;
            // Erro de uma instância já destruída (zapping/troca anterior).
            if (hlsRef.current !== hls) return;
            // Erro fatal: repetir a mesma fonte uma vez, depois trocar
            // para a próxima ou mostrar o cartão (nunca instantâneo) —
            // ver handleSourceFailure.
            handleSourceFailureRef.current(index);
          });
          // As faixas de áudio/legenda chegam com o manifesto (e podem
          // chegar depois do arranque): atualizar a lista sempre que mudar.
          hls.on(Hls.Events.MANIFEST_PARSED, refreshTracks);
          hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, refreshTracks);
          hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, refreshTracks);
          hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, refreshTracks);
          hls.on(Hls.Events.SUBTITLE_TRACK_SWITCH, refreshTracks);
        } else {
          video.src = playUrl;
        }
        // Arranque com a política de autoplay do navegador (ver
        // src/utils/videoAutoplay.ts): play() com som pode ser rejeitado
        // sem gesto do utilizador — isso NÃO é fonte morta. O arranque
        // silenciado deixa a imagem andar (o watchdog fica satisfeito) e
        // o som ativa-se com um toque; se nem silenciado arrancar, o
        // player espera pelo gesto e o watchdog é desarmado entretanto,
        // em vez de declarar a fonte parada e mostrar o cartão de erro.
        const playback = await startVideoPlayback(video);
        if (playback.started && playback.muted) {
          setMutedAutoplay(true);
          setStatus('');
        } else if (!playback.started && playback.needsGesture) {
          setNeedsGesture(true);
          disarmWatchdog();
          setStatus('Toque para reproduzir.');
        }
        if (playback.started) {
          // Vídeo a andar: verificar se alguma faixa de áudio produz
          // som — uma faixa AC-3 sem som não dispara erro nenhum
          // sozinha, e o vídeo ficava mudo para sempre.
          void checkAudioSilence(index);
        }
        // play() rejeitado por outro motivo (rede/decodificação): o
        // onError do <video> / watchdog tratam como antes.
      } catch {
        // Falha na preparação (ex.: construtor do hls.js): trata-se como
        // falha da fonte, com repetição e cartão como nos outros erros.
        handleSourceFailureRef.current(index);
      }
    },
    [
      armWatchdog,
      checkAudioSilence,
      clearFailureTimers,
      disarmWatchdog,
      effectiveSources,
      isLive,
      markPlaybackRunning,
      refreshTracks,
    ]
  );

  useEffect(() => {
    loadSourceRef.current = loadSource;
  }, [loadSource]);

  // --- Falha de uma fonte: próxima rota, próxima fonte ou erro ----------
  // Um erro fatal (hls.js, erro nativo do <video> ou resolução de embed
  // falhada) nunca mostra o cartão de imediato:
  //  1) tenta-se a próxima rota da MESMA fonte após ~3 s (em modo
  //     Automática: direto falhou → contorno pelo servidor, com
  //     segmentos forçados; rota única repete-se uma vez, como sempre);
  //  2) esgotadas as rotas, troca-se já para a próxima fonte, se houver
  //     (mesmo caminho do watchdog: setIsStalled avança a fonte);
  //  3) sem mais fontes, o cartão só aparece após o período mínimo desde
  //     a primeira tentativa da fonte (~8 s no total para uma fonte única
  //     mesmo morta — não 0 s, nem o silêncio antigo de 25 s).
  // O estado (texto) fica sempre visível: nunca há ecrã preto silencioso.
  const handleSourceFailure = useCallback(
    (index: number) => {
      // A tocar de verdade, uma falha (fatal do hls.js, erro nativo)
      // não agenda repetição nem cartão: limpa o erro e segue. Se
      // depois congelar, o watchdog apanha a paragem real.
      if (markPlaybackRunning(false, startedRef.current)) return;
      // Falha de uma tentativa que já não é a atual (ex.: resolução de
      // embed da fonte anterior a falhar depois de o utilizador mudar de
      // canal): ignora-se, para não recarregar a fonte errada.
      if (index !== sourceIndex) return;
      const attempt = attemptRef.current;
      // A mesma falha não conta duas vezes (hls.js + <video> no mesmo
      // arranque): só a primeira chama decide o que fazer.
      if (
        failureHandledRef.current.index === index &&
        failureHandledRef.current.attempt === attempt.attempt &&
        attempt.index === index
      ) {
        return;
      }
      failureHandledRef.current = { index, attempt: attempt.attempt };
      // A falha já decidiu o próximo passo: a troca antecipada desta
      // tentativa não pode disparar por cima da repetição agendada.
      if (earlyRouteTimerRef.current !== null) {
        window.clearTimeout(earlyRouteTimerRef.current);
        earlyRouteTimerRef.current = null;
      }
      const nextStep = attempt.index === index ? attempt.step + 1 : 1;
      const nextRoute =
        attempt.index === index ? attempt.sequence[nextStep] : undefined;
      if (nextRoute) {
        setStatus(nextRoute === 'bypass' ? 'A tentar pelo servidor…' : 'A tentar novamente…');
        if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          // Reverifica no disparo: se entretanto arrancou, não
          // recarrega a rota por cima da reprodução.
          if (markPlaybackRunning(false, startedRef.current)) return;
          void loadSource(index, nextStep);
        }, RETRY_DELAY_MS);
        return;
      }
      if (index + 1 < effectiveSources.length) {
        setStatus('Sem sinal desta fonte.');
        setIsStalled(true);
        return;
      }
      const elapsed = Date.now() - firstAttemptAtRef.current;
      const remaining = MIN_CARD_DELAY_MS - elapsed;
      const showCard = () => {
        cardTimerRef.current = null;
        // Reverifica no disparo: cartão só se continuar sem tocar.
        if (markPlaybackRunning(false, startedRef.current)) return;
        setIsStalled(true);
        setStatus('Erro ao carregar o fluxo.');
      };
      if (remaining > 0) {
        setStatus('A tentar novamente…');
        if (cardTimerRef.current !== null) window.clearTimeout(cardTimerRef.current);
        cardTimerRef.current = window.setTimeout(showCard, remaining);
      } else {
        showCard();
      }
    },
    [effectiveSources, loadSource, markPlaybackRunning, sourceIndex]
  );

  useEffect(() => {
    handleSourceFailureRef.current = handleSourceFailure;
  }, [handleSourceFailure]);

  // Arma o watchdog em todas as aberturas e em cada zapping (o efeito corre
  // quando o item muda; o player NÃO é desmontado). Sem nenhuma fonte,
  // mostra logo o cartão de erro em vez de ficar preto.
  useEffect(() => {
    if (!effectiveSources.length) {
      setIsStalled(true);
      setStatus(
        blockedByServerFilter
          ? 'Nenhum servidor ativo para este título. Ative um servidor em Configurações › Servidores.'
          : allBlocked
            ? 'As fontes deste título estão bloqueadas pelo fornecedor.'
            : 'Nenhuma fonte disponível para este conteúdo.'
      );
      return;
    }
    setSourceIndex(0);
    setOverlay('none');
    showControls(6000);
    void loadSource(0);
    return () => {
      disarmWatchdog();
      clearFailureTimers();
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, view]);

  // Quando o watchdog dispara: tenta-se primeiro a próxima rota da
  // mesma fonte (ex.: direto parado → contorno pelo servidor); só com
  // as rotas esgotadas se troca para a próxima fonte.
  useEffect(() => {
    if (!isStalled) return;
    // Última reverificação antes de trocar de rota/fonte: se está a
    // tocar, o estado de erro estava velho — limpa e não mexe.
    if (markPlaybackRunning(false, startedRef.current)) return;
    const attempt = attemptRef.current;
    if (attempt.index === sourceIndex && attempt.step + 1 < attempt.sequence.length) {
      setIsStalled(false);
      void loadSource(sourceIndex, attempt.step + 1);
      return;
    }
    if (sourceIndex + 1 < effectiveSources.length) {
      const next = sourceIndex + 1;
      setSourceIndex(next);
      void loadSource(next);
    }
  }, [effectiveSources, isStalled, loadSource, markPlaybackRunning, sourceIndex]);

  // --- Ações do player -------------------------------------------------------
  const retry = useCallback(() => {
    clearFailureTimers();
    setMutedAutoplay(false);
    setNeedsGesture(false);
    // Repetição manual: sequência de rotas recalculada do zero
    // (modo/memória atuais) no passo 0 do loadSource.
    attemptRef.current = {
      index: -1,
      attempt: 0,
      step: 0,
      sequence: [],
      route: 'direct',
      bypassAfterFailure: false,
    };
    setIsStalled(false);
    void loadSource(sourceIndex);
  }, [clearFailureTimers, loadSource, sourceIndex]);

  const switchSource = useCallback(
    (index: number) => {
      if (index < 0 || index >= effectiveSources.length) return;
      setSourceIndex(index);
      setOverlay('none');
      void loadSource(index);
    },
    [effectiveSources.length, loadSource]
  );

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    // Arranque silenciado por causa do autoplay: o primeiro toque ativa
    // o som (em vez de pausar o vídeo que já está a tocar).
    if (mutedAutoplay) {
      video.muted = false;
      setMutedAutoplay(false);
      if (video.paused) void video.play().catch(() => undefined);
      showControls();
      return;
    }
    if (video.paused) void video.play().catch(() => undefined);
    else video.pause();
    showControls();
  }, [showControls, mutedAutoplay]);

  // Arranque silenciado (igual ao MoviePlayer do Saimo): assim que o
  // utilizador clicar, tocar ou apertar qualquer tecla — em qualquer
  // lugar, não só no vídeo — o som volta. O ouvinte é de uma só vez e
  // é limpo quando o estado muda ou o player fecha.
  useEffect(() => {
    if (!mutedAutoplay) return;
    const unmute = () => {
      const video = videoRef.current;
      if (video) video.muted = false;
      setMutedAutoplay(false);
    };
    window.addEventListener('click', unmute, { once: true, capture: true });
    window.addEventListener('keydown', unmute, { once: true, capture: true });
    window.addEventListener('touchstart', unmute, { once: true, capture: true });
    return () => {
      window.removeEventListener('click', unmute, true);
      window.removeEventListener('keydown', unmute, true);
      window.removeEventListener('touchstart', unmute, true);
    };
  }, [mutedAutoplay]);

  // Toque no overlay "Toque para reproduzir": é um gesto do utilizador,
  // por isso o play() com som já é permitido — e o watchdog volta a
  // armar, porque o vídeo passa a ter de andar.
  const playFromGesture = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    setNeedsGesture(false);
    setMutedAutoplay(false);
    video.muted = false;
    armWatchdog();
    try {
      await video.play();
    } catch {
      // Ainda bloqueado (WebView restritiva): arrancar silenciado para
      // a imagem andar, ou voltar a pedir o gesto.
      const playback = await startVideoPlayback(video);
      if (playback.started && playback.muted) setMutedAutoplay(true);
      else if (!playback.started) setNeedsGesture(true);
    }
  }, [armWatchdog]);

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      userSeekedRef.current = true;
      video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + deltaSeconds));
      showControls();
    },
    [showControls]
  );

  const toggleFullscreen = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void container.requestFullscreen?.().catch(() => undefined);
    showControls();
  }, [showControls]);

  // O player abre em ecrã inteiro real: pede fullscreen ao abrir (só na
  // primeira montagem, não em cada zapping). Se o navegador bloquear o
  // pedido (a abertura não veio de um gesto do utilizador, p. ex. retoma
  // automática), o pedido falha em silêncio e o layout fixo inset-0
  // continua a ocupar o ecrã todo; o botão de ecrã inteiro fica disponível.
  const requestedFullscreenRef = useRef(false);
  useEffect(() => {
    if (requestedFullscreenRef.current) return;
    requestedFullscreenRef.current = true;
    const container = containerRef.current;
    if (container && !document.fullscreenElement) {
      void container.requestFullscreen?.().catch(() => undefined);
    }
    return () => {
      if (document.fullscreenElement === container) {
        void document.exitFullscreen().catch(() => undefined);
      }
    };
    // Só na montagem: sair do player (fechar/minimizar) sai do fullscreen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A grade abre/fecha: avisar o App (dono único do botão Voltar) e, ao
  // abrir, pôr o foco no botão de fechar da grade para o controlo remoto.
  useEffect(() => {
    onOverlayChange?.(overlay !== 'none');
    if (overlay === 'guide') {
      window.setTimeout(() => {
        document.getElementById('player-guide-close')?.focus({ preventScroll: true });
      }, 0);
    }
  }, [overlay, onOverlayChange]);

  // Pedido do App (botão Voltar com a grade aberta): fechar a grade.
  const lastCloseRequestRef = useRef(0);
  useEffect(() => {
    if (!closeOverlayRequest || closeOverlayRequest === lastCloseRequestRef.current) return;
    lastCloseRequestRef.current = closeOverlayRequest;
    setOverlay('none');
  }, [closeOverlayRequest]);

  const zap = useCallback(
    (delta: number) => {
      if (!isLive || !channels?.length || channelIndex < 0 || !onZapChannel) return;
      const next = (channelIndex + delta + channels.length) % channels.length;
      const ch = channels[next];
      if (!ch || itemId(ch) === itemId(item)) return;
      setOverlay('none');
      onZapChannel(ch);
    },
    [isLive, channels, channelIndex, onZapChannel, item]
  );

  const zapToNumber = useCallback(
    (n: number) => {
      if (!isLive || !channels?.length || !onZapChannel) return;
      if (n < 1 || n > channels.length) return;
      const ch = channels[n - 1];
      if (!ch || itemId(ch) === itemId(item)) return;
      setOverlay('none');
      onZapChannel(ch);
    },
    [isLive, channels, onZapChannel, item]
  );

  // --- Teclado (fase de captura: corre antes da navegação espacial global) ---
  const numberBufferRef = useRef('');
  numberBufferRef.current = numberBuffer;
  const overlayRefForKeys = overlayRef;
  const zapRef = useRef(zap);
  zapRef.current = zap;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      // Voltar/Esc: NÃO é tratado aqui — o App é o único dono do botão
      // Voltar (fecha a grade, depois o player). Se este handler o
      // tratasse também, o fecho disparava duas vezes.
      if (inField) return;

      // Qualquer tecla/controlo remoto é interação: o botão Fechar
      // reaparece e o prazo de 3 s recomeça.
      closeButton.show();

      const key = e.key;
      const isArrow = key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight';

      if (isArrow) {
        // Com um overlay aberto (grade ou fontes), as setas NÃO são do
        // player: deixam passar para a navegação espacial global, que move
        // o foco entre os botões do overlay. Sem overlay, Cima/Baixo fazem
        // zapping (ao vivo); Esquerda/Direita movem o foco do HUD — se o
        // HUD estiver escondido, a primeira seta só o mostra.
        if (overlayRefForKeys.current !== 'none') return;
        showControls();
        if (isLive && (key === 'ArrowUp' || key === 'ArrowDown')) {
          e.preventDefault();
          e.stopPropagation();
          zapRef.current(key === 'ArrowUp' ? 1 : -1);
          return;
        }
        if (!isLive && (key === 'ArrowLeft' || key === 'ArrowRight')) {
          e.preventDefault();
          e.stopPropagation();
          seekBy(key === 'ArrowLeft' ? -10 : 10);
          return;
        }
        // Esquerda/Direita ao vivo e Cima/Baixo em VOD: foco espacial.
        // Com o HUD escondido, a seta só o revelou (acima); sem travar a
        // navegação global, o foco iria para um botão invisível — por isso,
        // nesse caso, consumimos a tecla sem navegar.
        if (hudHiddenRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }

      if (/^[0-9]$/.test(key) && isLive) {
        e.preventDefault();
        e.stopPropagation();
        showControls();
        const buf = (numberBufferRef.current + key).slice(-3);
        setNumberBuffer(buf);
        if (numberTimerRef.current !== null) window.clearTimeout(numberTimerRef.current);
        numberTimerRef.current = window.setTimeout(() => setNumberBuffer(''), 1800);
        return;
      }

      if (key === 'Enter') {
        if (numberBufferRef.current) {
          e.preventDefault();
          e.stopPropagation();
          const n = parseInt(numberBufferRef.current, 10);
          setNumberBuffer('');
          if (Number.isFinite(n)) zapToNumber(n);
          return;
        }
        // Com overlay aberto, o Enter é do botão focado (clique nativo) ou
        // da navegação global: não o intercetar aqui.
        if (overlayRefForKeys.current !== 'none') return;
        if (tag === 'BUTTON') return; // clique nativo do botão focado
        e.preventDefault();
        e.stopPropagation();
        if (isLive) setOverlay('guide');
        else togglePlay();
        return;
      }

      if (key === ' ' || key.toLowerCase() === 'k') {
        if (tag === 'BUTTON') return;
        e.preventDefault();
        e.stopPropagation();
        showControls();
        togglePlay();
        return;
      }
      if (key === 'g' || key === 'G') {
        if (!isLive) return;
        e.preventDefault();
        e.stopPropagation();
        showControls();
        setOverlay((o) => (o === 'guide' ? 'none' : 'guide'));
        return;
      }
      if (key === 'f' || key === 'F') {
        e.preventDefault();
        e.stopPropagation();
        toggleFullscreen();
        return;
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [
    closeButton.show,
    isLive,
    onClose,
    seekBy,
    showControls,
    toggleFullscreen,
    togglePlay,
    zapToNumber,
  ]);

  useEffect(
    () => () => {
      if (numberTimerRef.current !== null) window.clearTimeout(numberTimerRef.current);
    },
    []
  );

  // Retomar no segundo exato (filmes e séries): aplica-se quando a
  // duração já é conhecida (metadados, canplay ou primeiro timeupdate)
  // e repete-se até o vídeo aceitar a procura — mesmo que a reprodução
  // já tenha arrancado do início entretanto (antes, currentTime > 1
  // cancelava o retomar para sempre). Não se mexe no tempo se o
  // utilizador já procurou manualmente, nem se o alvo cai nos últimos
  // 10 s (aí começa do início — senão acabava logo).
  const applyStartAt = useCallback(() => {
    const video = videoRef.current;
    const target = resumeTargetRef.current;
    if (!video || resumeAppliedRef.current || userSeekedRef.current) return;
    if (!target || target <= 0) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    if (target >= video.duration - 10) {
      resumeAppliedRef.current = true;
      return;
    }
    if (Math.abs(video.currentTime - target) <= 1.5) {
      resumeAppliedRef.current = true;
      return;
    }
    try {
      video.currentTime = Math.min(target, video.duration - 1);
      // Só marca aplicado quando a procura pegou; se o stream a
      // ignorou (currentTime continua longe), o próximo timeupdate
      // volta a tentar.
      if (Math.abs(video.currentTime - target) <= 2) {
        resumeAppliedRef.current = true;
      }
    } catch {
      // Alguns streams não deixam procurar antes de carregar: o próximo
      // timeupdate volta a tentar.
    }
  }, []);

  const onTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    applyStartAt();
    setCurrentTime(video.currentTime);
    setDuration(video.duration || 0);
    if (video.currentTime > 0.5) {
      if (!startedRef.current) {
        startedRef.current = true;
        setStatus('');
        // Memória da sessão (connectionRoute): contorno pelo servidor
        // que arrancou depois de o direto falhar/pendurar memoriza o
        // host — os próximos canais/filmes desse host vão primeiro
        // pelo servidor. Direto que voltou a funcionar esquece-o.
        const attempt = attemptRef.current;
        const sourceUrl = effectiveSourcesRef.current[attempt.index]?.url;
        if (attempt.route === 'bypass' && attempt.bypassAfterFailure) {
          // Na TV legacy não se memoriza: um arranque lento pelo
          // roteamento não é bloqueio, e forçar o salto pelo servidor
          // em todos os canais seguintes tornava tudo mais lento. O
          // contorno continua disponível como reserva em cada fonte.
          if (!isLegacyTv) noteProxyBypassWorked(sourceUrl);
        } else if (attempt.route === 'direct' && attempt.step > 0) {
          forgetProxyPreference(sourceUrl);
        }
      }
      // Tempo a andar limpa qualquer erro agendado/mostrado antes
      // (depois do bloco de arranque acima, que lê startedRef).
      markPlaybackRunning();
      if (video.currentTime > lastTimeRef.current) {
        lastTimeRef.current = video.currentTime;
        lastAdvanceRef.current = Date.now();
      }
    }
    if (progressRef.current && video.duration) {
      progressRef.current(video.currentTime, video.duration);
    }
  };

  const fmt = (s: number) => {
    if (!Number.isFinite(s) || s < 0) return '00:00';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = Math.floor(s % 60);
    return (h > 0 ? `${h}:` : '') + `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  const clock = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    new Date(nowMs)
  );
  const sourceLabel = currentSource?.quality
    ? `Fonte ${sourceIndex + 1} · ${currentSource.quality}`
    : currentSource?.label || `Fonte ${sourceIndex + 1}`;
  const hudHidden = !controlsVisible;
  const seekPct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

  const seekToRatio = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const video = videoRef.current;
    if (video && Number.isFinite(video.duration)) {
      userSeekedRef.current = true;
      video.currentTime = ratio * video.duration;
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-black overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label={isLive ? `A reproduzir ao vivo: ${title}` : `A reproduzir: ${title}`}
      onMouseMove={() => {
        showControls();
        closeButton.show();
      }}
      onClick={() => {
        showControls();
        closeButton.show();
      }}
      onTouchStart={() => {
        showControls();
        closeButton.show();
      }}
      onFocusCapture={() => closeButton.show()}
    >
      <video
        ref={videoRef}
        className="absolute inset-0 w-full h-full object-contain bg-black"
        controls={false}
        playsInline
        autoPlay
        onPlay={() => setIsPlaying(true)}
        onPlaying={() => {
          // 'playing' = reprodução demonstradamente a andar: limpa
          // já cartão/temporizadores de erro de tentativas anteriores.
          setIsPlaying(true);
          markPlaybackRunning(true);
        }}
        onCanPlay={() => {
          applyStartAt();
          if (videoRef.current && !videoRef.current.paused) markPlaybackRunning();
        }}
        onPause={() => {
          setIsPlaying(false);
          // Pausar guarda já o segundo exato (continuar assistindo).
          const video = videoRef.current;
          if (video && video.duration) {
            pauseProgressRef.current?.(video.currentTime, video.duration);
          }
        }}
        onLoadedMetadata={() => {
          refreshTracks();
          applyStartAt();
        }}
        onTimeUpdate={onTimeUpdate}
        onEnded={() => onEnded?.()}
        onError={() => {
          // Erro nativo do <video> (mp4 sem hls.js: 502/404/DNS do proxy
          // ou da fonte). Sem isto, o VOD falhado ficava preso em
          // "A ligar…" para sempre — o watchdog só arrancava depois de
          // video.play() e nada ouvia o erro. Só conta antes de arrancar;
          // a meio da reprodução o watchdog trata da paragem.
          if (startedRef.current) return;
          handleSourceFailureRef.current(sourceIndex);
        }}
        onClick={(e) => {
          e.stopPropagation();
          togglePlay();
        }}
      />

      {/* Botão "Fechar player": visível ao abrir e em qualquer
          interação, esconde-se após 3 s sem interação (o HUD continua
          com os seus 4 s). Escondido não recebe clique nem foco; com
          o botão focado ou um menu/diálogo aberto, fica visível. */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose({ muted: mutedAutoplay || Boolean(videoRef.current?.muted) });
        }}
        onFocus={closeButton.onFocus}
        onBlur={closeButton.onBlur}
        tabIndex={closeButton.visible ? 0 : -1}
        aria-hidden={!closeButton.visible}
        aria-label="Fechar player"
        className={`absolute top-4 left-4 z-30 flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#0B1220]/85 backdrop-blur border border-white/15 text-white text-xs sm:text-sm font-bold cursor-pointer hover:bg-[#FF3B30] transition-[opacity,visibility] duration-300 ${
          closeButton.visible
            ? 'opacity-100 visible pointer-events-auto'
            : 'opacity-0 invisible pointer-events-none'
        }`}
      >
        <X className="w-4 h-4" />
        <span>Fechar</span>
      </button>

      {/* Indicador de arranque / resolução de embed */}
      {!startedRef.current && !isStalled && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
          <div className="text-sm text-white/80 bg-black/50 px-4 py-2 rounded-full">
            {resolvingEmbed ? 'A resolver a fonte…' : status}
          </div>
        </div>
      )}

      {/* Autoplay com som bloqueado: espera por um toque do utilizador.
          O watchdog está desarmado aqui — isto NÃO é uma fonte morta. */}
      {needsGesture && !isStalled && (
        <button
          type="button"
          onClick={playFromGesture}
          className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/60 text-white cursor-pointer"
          aria-label="Toque para reproduzir"
        >
          <Play className="w-16 h-16" />
          <span className="font-display font-bold text-lg">Toque para reproduzir</span>
          <span className="text-sm text-white/70 px-6 text-center">
            O navegador bloqueou a reprodução automática com som.
          </span>
        </button>
      )}

      {/* Faixa de áudio trocada porque a anterior não produzia som
          (ex.: AC-3 que o navegador não descodifica). Não bloqueia toques. */}
      {audioNotice && !isStalled && (
        <div className="absolute bottom-24 inset-x-0 z-20 flex justify-center pointer-events-none">
          <div className="text-sm text-white/90 bg-black/60 px-4 py-2 rounded-full">{audioNotice}</div>
        </div>
      )}

      {/* A tocar silenciado por causa do autoplay: um toque no vídeo
          (ou no botão de play) ativa o som. Não bloqueia toques. */}
      {mutedAutoplay && !isStalled && (
        <div className="absolute bottom-24 inset-x-0 z-20 flex justify-center pointer-events-none">
          <div className="text-sm text-white/90 bg-black/60 px-4 py-2 rounded-full">
            Som desligado — toque no vídeo para ativar o som
          </div>
        </div>
      )}

      {/* Próximo episódio (séries): contagem decrescente com cancelar.
          O vídeo já acabou (último fotograma); nada fica preso — o
          utilizador pode ver já, cancelar, ou deixar a contagem acabar. */}
      {nextUp && !seriesEnded && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 px-6">
          <div className="w-full max-w-md rounded-2xl bg-[#11182A] border border-white/10 p-6 text-center space-y-3">
            <p className="text-xs font-bold tracking-widest text-[#16D9C0]">A SEGUIR</p>
            <p className="font-display text-xl font-extrabold text-white">{nextUp.label}</p>
            <p className="text-sm text-[#8E9BB8]">
              Próximo episódio em {nextUp.secondsLeft} segundo{nextUp.secondsLeft === 1 ? '' : 's'}
            </p>
            <div className="flex gap-2 justify-center pt-1">
              <button
                type="button"
                onClick={nextUp.onPlayNow}
                className="px-5 py-2.5 rounded-xl bg-[#286BFF] hover:bg-[#3B7BFF] text-white text-sm font-bold cursor-pointer"
              >
                Reproduzir agora
              </button>
              <button
                type="button"
                onClick={nextUp.onCancel}
                className="px-5 py-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fim da série: o episódio acabado era o último. Não há loop nem
          erro — ver do início ou fechar. */}
      {seriesEnded && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 px-6">
          <div className="w-full max-w-md rounded-2xl bg-[#11182A] border border-white/10 p-6 text-center space-y-3">
            <p className="text-xs font-bold tracking-widest text-[#16D9C0]">FIM DA SÉRIE</p>
            <p className="font-display text-xl font-extrabold text-white">
              Você assistiu ao último episódio.
            </p>
            <div className="flex gap-2 justify-center pt-1">
              <button
                type="button"
                onClick={seriesEnded.onReplayFromStart}
                className="px-5 py-2.5 rounded-xl bg-[#286BFF] hover:bg-[#3B7BFF] text-white text-sm font-bold cursor-pointer"
              >
                Assistir do início
              </button>
              <button
                type="button"
                onClick={() => onClose({ muted: mutedAutoplay || Boolean(videoRef.current?.muted) })}
                className="px-5 py-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white text-sm font-semibold cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Número do canal digitado (OSD TiviMate) */}
      {numberBuffer && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
          <div className="bg-black/70 border border-white/20 rounded-2xl px-6 py-3 text-center">
            <div className="text-xs font-semibold tracking-widest text-[#16D9C0]">CANAL</div>
            <div className="font-display text-4xl font-extrabold text-white tabular-nums">{numberBuffer}</div>
          </div>
        </div>
      )}

      {/* Barra superior — com padding à esquerda para o título não ficar
          por baixo do botão "Fechar player" (z-30, auto-oculta em 3 s). */}
      <div
        className={`absolute top-0 inset-x-0 z-20 bg-gradient-to-b from-black/85 via-black/50 to-transparent pl-28 pr-4 sm:pl-32 sm:pr-6 pt-4 pb-10 transition-opacity duration-300 ${
          hudHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {isLive && (
                <span className="inline-flex items-center gap-1.5 bg-[#286BFF] text-white text-[11px] font-extrabold tracking-wide px-2.5 py-1 rounded-md">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  AO VIVO
                </span>
              )}
              <h2 className="font-display text-lg sm:text-2xl font-extrabold text-white truncate">
                {channelNumber ? `CH ${channelNumber} · ${title}` : title}
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-white/70 truncate mt-0.5">
              {isLive
                ? `${currentProgram ? programTitleText(currentProgram) : 'SantsTV'} · ${sourceLabel}`
                : `${currentSource?.label || 'SantsTV Pro Max'}${duration ? ` · ${fmt(currentTime)} / ${fmt(duration)}` : ''}`}
            </p>
          </div>
          {/* Barra superior só com informação — sem botões: fechar o
              player é pelo botão Voltar (o App é o único dono), e o
              fullscreen é automático ao abrir (tecla F alterna). */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:block text-sm font-semibold text-white/80 tabular-nums px-2">{clock}</span>
          </div>
        </div>
      </div>

      {/* Cartão de info "NO AR AGORA" */}
      <div
        className={`absolute left-4 sm:left-6 bottom-24 sm:bottom-28 z-20 transition-opacity duration-300 ${
          hudHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="bg-[#0B1220]/90 backdrop-blur border border-white/10 rounded-2xl px-4 py-3 w-[300px] sm:w-[340px] shadow-[0_16px_40px_rgba(0,0,0,0.6)]">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-xl bg-[#17213B] overflow-hidden shrink-0 flex items-center justify-center">
              {itemImg(item) ? (
                <MediaImage src={itemImg(item)} alt={title} kind="canais" className="w-full h-full object-cover" />
              ) : (
                <Tv className="w-5 h-5 text-[#8E9BB8]" />
              )}
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold tracking-widest text-[#16D9C0]">
                {isLive ? `CH ${channelNumber ?? '—'} · NO AR AGORA` : 'A REPRODUZIR'}
              </div>
              <div className="font-display font-bold text-white truncate">{title}</div>
              <div className="text-xs text-[#8E9BB8] truncate">
                {isLive
                  ? currentProgram
                    ? programTitleText(currentProgram)
                    : 'Transmissão contínua'
                  : title}
              </div>
            </div>
          </div>
          {isLive && currentProgram && currentPct !== null && (
            <div className="mt-3">
              <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-[#286BFF] to-[#16D9C0]" style={{ width: `${currentPct}%` }} />
              </div>
              <div className="flex justify-between text-[11px] text-[#8E9BB8] mt-1 tabular-nums">
                <span>
                  {formatEPGTime(currentProgram.start)} – {formatEPGTime(currentProgram.stop)}
                </span>
                <span>{currentPct}%</span>
              </div>
            </div>
          )}
          {!isLive && duration > 0 && (
            <div className="mt-3">
              <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-[#286BFF] to-[#16D9C0]" style={{ width: `${seekPct}%` }} />
              </div>
              <div className="flex justify-between text-[11px] text-[#8E9BB8] mt-1 tabular-nums">
                <span>{fmt(currentTime)}</span>
                <span>{fmt(duration)}</span>
              </div>
            </div>
          )}
          {isLive && (
            <div className="text-[11px] text-[#8E9BB8] mt-2 truncate">
              {nextProgram
                ? `A seguir: ${programTitleText(nextProgram)} · ${formatEPGTime(nextProgram.start)}`
                : 'Transmissão contínua'}
            </div>
          )}
        </div>
      </div>

      {/* Barra de progresso (VOD) */}
      {!isLive && duration > 0 && (
        <div
          className={`absolute bottom-[76px] inset-x-4 sm:inset-x-6 z-20 transition-opacity duration-300 ${
            hudHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div
            className="h-2 rounded-full bg-white/20 cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              seekToRatio(e);
            }}
            role="slider"
            aria-label="Progresso"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(seekPct)}
          >
            <div className="h-full rounded-full bg-[#286BFF]" style={{ width: `${seekPct}%` }} />
          </div>
        </div>
      )}

      {/* Guia EPG completa dentro do player (o vídeo continua por baixo) */}
      {overlay === 'guide' && isLive && (
        <div className="absolute inset-0 z-30 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="w-full max-w-5xl max-h-[82%] bg-[#080B16] border border-white/10 rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-white/[0.08]">
              <h3 className="font-display text-base font-extrabold text-white">Grade de canais · EPG</h3>
              <button
                type="button"
                id="player-guide-close"
                onClick={() => setOverlay('none')}
                aria-label="Fechar guia"
                className="p-2 rounded-lg bg-[#17213B] text-white hover:bg-[#FF3B30] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div id="player-guide-panel" className="overflow-y-auto sants-scroll px-4 sm:px-5 py-4">
              <LiveTVGuide
                channels={channels || []}
                categories={categories || []}
                epgMap={epgMap || {}}
                selectedChannelId={itemId(item)}
                onPlayChannel={(ch) => {
                  setOverlay('none');
                  if (itemId(ch) !== itemId(item)) onZapChannel?.(ch);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Seletor de fontes */}
      {overlay === 'sources' && (
        <div className="absolute bottom-24 right-4 sm:right-6 z-30 w-[260px] bg-[#0B1220]/95 backdrop-blur border border-white/10 rounded-2xl p-2 shadow-[0_16px_40px_rgba(0,0,0,0.6)]">
          <div className="text-xs font-extrabold tracking-widest text-[#16D9C0] px-2 pt-1 pb-2">FONTES</div>
          {effectiveSources.map((s, idx) => {
            const serverName = s.kind === 'embed' ? null : serverKeyForSource(s);
            return (
              <button
                key={`${s.url}-${idx}`}
                type="button"
                onClick={() => switchSource(idx)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-sm cursor-pointer ${
                  idx === sourceIndex ? 'bg-[#286BFF] text-white font-bold' : 'text-white/85 hover:bg-white/[0.06]'
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{s.label || `Fonte ${idx + 1}`}</span>
                  {serverName && (
                    <span className="block truncate text-[11px] font-normal opacity-60">
                      Servidor: {serverName}
                    </span>
                  )}
                </span>
                <span className="text-xs opacity-70 shrink-0">
                  {s.quality || (s.kind === 'embed' ? 'Embed' : 'Vídeo')}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Seletor de faixa de áudio (só faixas reais do stream) */}
      {overlay === 'audio' && (
        <div className="absolute bottom-24 right-4 sm:right-6 z-30 w-[260px] bg-[#0B1220]/95 backdrop-blur border border-white/10 rounded-2xl p-2 shadow-[0_16px_40px_rgba(0,0,0,0.6)]">
          <div className="text-xs font-extrabold tracking-widest text-[#16D9C0] px-2 pt-1 pb-2">FAIXA DE ÁUDIO</div>
          {audioTracks.length <= 1 ? (
            <p className="px-3 py-2.5 text-sm text-white/70">Apenas uma faixa de áudio disponível.</p>
          ) : (
            audioTracks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectAudioTrack(t.id, true)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-sm cursor-pointer ${
                  t.id === selectedAudioTrack ? 'bg-[#286BFF] text-white font-bold' : 'text-white/85 hover:bg-white/[0.06]'
                }`}
              >
                <span className="truncate">{t.name}</span>
                {t.id === selectedAudioTrack && <span className="text-xs shrink-0">✓</span>}
              </button>
            ))
          )}
        </div>
      )}

      {/* Seletor de legenda (só faixas reais do stream) */}
      {overlay === 'subtitles' && (
        <div className="absolute bottom-24 right-4 sm:right-6 z-30 w-[260px] bg-[#0B1220]/95 backdrop-blur border border-white/10 rounded-2xl p-2 shadow-[0_16px_40px_rgba(0,0,0,0.6)]">
          <div className="text-xs font-extrabold tracking-widest text-[#16D9C0] px-2 pt-1 pb-2">LEGENDA</div>
          {subtitleTracks.length === 0 ? (
            <p className="px-3 py-2.5 text-sm text-white/70">Sem legendas disponíveis.</p>
          ) : (
            <>
              <button
                type="button"
                onClick={() => selectSubtitleTrack(-1)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-sm cursor-pointer ${
                  selectedSubtitleTrack < 0 ? 'bg-[#286BFF] text-white font-bold' : 'text-white/85 hover:bg-white/[0.06]'
                }`}
              >
                <span className="truncate">Desativada</span>
                {selectedSubtitleTrack < 0 && <span className="text-xs shrink-0">✓</span>}
              </button>
              {subtitleTracks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectSubtitleTrack(t.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-sm cursor-pointer ${
                    t.id === selectedSubtitleTrack ? 'bg-[#286BFF] text-white font-bold' : 'text-white/85 hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="truncate">{t.name}</span>
                  {t.id === selectedSubtitleTrack && <span className="text-xs shrink-0">✓</span>}
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {/* Erro: canal não iniciou (todas as fontes tentadas) */}
      {isStalled && sourceIndex + 1 >= effectiveSources.length && (
        <div className="absolute inset-0 z-40 bg-black/80 flex flex-col items-center justify-center gap-3 p-6 text-center">
          <AlertTriangle className="w-10 h-10 text-[#16D9C0]" />
          <div className="font-display font-bold text-white text-lg">
            {isLive ? 'Este canal não iniciou a transmissão' : 'Este título não iniciou a reprodução'}
          </div>
          <p className="text-sm text-[#8E9BB8] max-w-md">
            {allBlocked ? (
              <>
                {title} — todas as fontes deste título foram bloqueadas pelo fornecedor dos vídeos.
                {stremioFallbackTried
                  ? ' Os addons Stremio ativos também não têm este título.'
                  : ' Adicione um addon Stremio em Configurações › Fonte da lista para tentar por aí.'}
              </>
            ) : blockedByServerFilter ? (
              <>
                {title} — todas as fontes deste título estão em servidores desligados. Ative um
                servidor em Configurações › Servidores para voltar a tocar.
              </>
            ) : (
              <>
                {title} — a fonte não entregou imagem nem som.
                {effectiveSources.length <= 1
                  ? ' Este conteúdo só tem 1 fonte cadastrada; não há outra para tentar automaticamente.'
                  : ' Todas as fontes foram tentadas.'}
              </>
            )}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={retry}
              className="px-4 py-2.5 rounded-xl bg-[#286BFF] hover:bg-[#3B7BFF] text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" /> Tentar novamente
            </button>
            <button
              type="button"
              onClick={() => onClose({ muted: mutedAutoplay || Boolean(videoRef.current?.muted) })}
              className="px-4 py-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white text-sm font-semibold cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
      {isStalled && sourceIndex + 1 < effectiveSources.length && (
        <div className="absolute inset-x-0 top-20 z-30 flex items-center justify-center pointer-events-none">
          <div className="text-sm text-white/80 bg-black/50 px-4 py-2 rounded-full">
            Fonte sem sinal — a tentar a próxima fonte…
          </div>
        </div>
      )}

      {/* Barra de controlo (pílula, estilo TiviMate) */}
      <div
        className={`absolute bottom-4 inset-x-4 sm:inset-x-6 z-20 transition-opacity duration-300 ${
          hudHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="bg-[#0B1220]/90 backdrop-blur border border-white/10 rounded-2xl px-2 py-2 flex items-center gap-1 sm:gap-2">
          {isLive && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOverlay((o) => (o === 'guide' ? 'none' : 'guide'));
                showControls();
              }}
              className="min-w-11 min-h-11 px-3 rounded-xl bg-[#286BFF] hover:bg-[#3B7BFF] text-white text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <LayoutGrid className="w-5 h-5" />
              <span className="hidden md:inline">Grade EPG</span>
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              togglePlay();
            }}
            aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
            className="min-w-11 min-h-11 p-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white cursor-pointer"
          >
            {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
          </button>
          {isLive ? (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  zap(1);
                }}
                aria-label="Canal seguinte"
                disabled={channelIndex < 0}
                className="min-w-11 min-h-11 p-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronUp className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  zap(-1);
                }}
                aria-label="Canal anterior"
                disabled={channelIndex < 0}
                className="min-w-11 min-h-11 p-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  seekBy(-10);
                }}
                aria-label="Recuar 10 segundos"
                className="min-w-11 min-h-11 p-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white cursor-pointer"
              >
                <SkipBack className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  seekBy(10);
                }}
                aria-label="Avançar 10 segundos"
                className="min-w-11 min-h-11 p-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white cursor-pointer"
              >
                <SkipForward className="w-5 h-5" />
              </button>
            </>
          )}
          <span className="hidden lg:block text-xs text-[#8E9BB8] tabular-nums px-1">
            {isLive ? (isPlaying ? 'AO VIVO' : 'Em pausa') : `${fmt(currentTime)} / ${fmt(duration)}`}
          </span>
          <div className="flex-1" />
          {/* Botões de ícone padronizados (44 px, mesmo fundo/hover): */}
          {onToggleFavorite && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(item, view);
              }}
              aria-label={isFavorite ? 'Remover da Minha lista' : 'Guardar na Minha lista'}
              className="min-w-11 min-h-11 p-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white cursor-pointer"
            >
              <Heart className={`w-5 h-5 ${isFavorite ? 'fill-[#FF3B30] text-[#FF3B30]' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOverlay((o) => (o === 'sources' ? 'none' : 'sources'));
              showControls();
            }}
            disabled={effectiveSources.length <= 1}
            aria-label={
              effectiveSources.length > 1
                ? `Troca de fonte (Fonte ${sourceIndex + 1} de ${effectiveSources.length})`
                : 'Troca de fonte (só 1 fonte disponível)'
            }
            className={`min-w-11 min-h-11 p-2.5 rounded-xl text-white cursor-pointer ${
              overlay === 'sources' ? 'bg-[#286BFF]' : 'bg-[#17213B] hover:bg-white/10'
            } disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <Layers className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              refreshTracks();
              setOverlay((o) => (o === 'audio' ? 'none' : 'audio'));
              showControls();
            }}
            disabled={audioTracks.length <= 1}
            aria-label={
              audioTracks.length > 1
                ? 'Faixa de áudio'
                : 'Faixa de áudio (apenas uma faixa disponível)'
            }
            className={`min-w-11 min-h-11 p-2.5 rounded-xl text-white cursor-pointer ${
              overlay === 'audio' ? 'bg-[#286BFF]' : 'bg-[#17213B] hover:bg-white/10'
            } disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <AudioLines className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              refreshTracks();
              setOverlay((o) => (o === 'subtitles' ? 'none' : 'subtitles'));
              showControls();
            }}
            disabled={subtitleTracks.length === 0}
            aria-label={
              subtitleTracks.length > 0
                ? 'Legenda'
                : 'Legenda (sem legendas disponíveis)'
            }
            className={`min-w-11 min-h-11 p-2.5 rounded-xl cursor-pointer ${
              overlay === 'subtitles' || selectedSubtitleTrack >= 0
                ? 'bg-[#286BFF] text-white'
                : 'bg-[#17213B] hover:bg-white/10 text-white'
            } disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <Captions className="w-5 h-5" />
          </button>
          {isLive && onMinimize && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMinimize(item, { muted: mutedAutoplay || Boolean(videoRef.current?.muted) });
              }}
              aria-label="Mini Player"
              className="min-w-11 min-h-11 p-2.5 rounded-xl bg-[#17213B] hover:bg-white/10 text-white cursor-pointer"
            >
              <PictureInPicture2 className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
