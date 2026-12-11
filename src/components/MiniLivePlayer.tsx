// ---------------------------------------------------------------------------
// SantsTV Pro Max — mini player ao vivo (ancorado, sem tapar o guia)
// RECONSTRUÍDO (2026-12-08): este ficheiro veio com 0 bytes no export.
// Toca o canal selecionado no guia em miniatura; fontes http passam
// pelo proxy (resolveItemSources). Sem watchdog completo aqui: se o fluxo
// não arrancar em ~25 s mostra "sem sinal" com botão para abrir o player.
// ---------------------------------------------------------------------------

import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Maximize2, Volume2, VolumeX, X } from 'lucide-react';
import type { MediaItem } from '../types/media';
import { itemName } from '../utils/catalog';
import { extractProxiedUrl, proxyStreamUrl } from '../utils/streamProxy';
import {
  resolvedEmbedToStreamSources,
  type ResolvedEmbedSource,
} from '../utils/embedResolve';
import {
  EMBED_FALLBACK_SANDBOX,
  EMBED_PLAY_LOAD_TIMEOUT_MS,
  RESOLVED_HLS_CONFIG,
  RESOLVED_SOURCE_BUDGET_MS,
  hasVisibleFrame,
  miniPlaybackPlan,
  orderSourcesAfterRace,
  raceResolvedVariants,
  validEmbedPlayUrl,
} from '../utils/resolvedFailover';
import type { StreamSource } from '../types/media';

export interface MiniLivePlayerProps {
  channel: MediaItem;
  /** URL já resolvida (primeira fonte). Se omitida, usa stream_url/embed. */
  playUrl?: string;
  /**
   * Som herdado do player inteiro (1.3.2): se o utilizador já tinha som
   * em tela cheia, o mini não força silenciado + "Ativar som". Sem
   * herança (seleção no guia), começa silenciado (autoplay).
   */
  initialMuted?: boolean;
  onExpand: () => void;
  onClose: () => void;
}

export const MiniLivePlayer: React.FC<MiniLivePlayerProps> = ({
  channel,
  playUrl,
  initialMuted = true,
  onExpand,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [noSignal, setNoSignal] = useState(false);
  const [isMuted, setIsMuted] = useState(initialMuted);
  useEffect(() => {
    setIsMuted(initialMuted);
  }, [initialMuted, channel]);

  // 1.3.1 — canal só-embed: o mini player resolve o embed outra vez
  // (tokens frescos) e toca a variante resolvida no próprio <video>,
  // como o player inteiro. Antes recebia a URL crua do iframe e
  // voltava a pedir toque no play do embed ao fechar o ecrã inteiro
  // (teste no aparelho 2026-12-11). O iframe só entra se a resolução
  // falhar ou se todas as variantes resolvidas falharem.
  const plan = miniPlaybackPlan(channel.santstv_sources);
  const resolveSlug = plan.kind === 'resolved' ? plan.slug : null;
  // 1.3.2 — mesma corrida do player inteiro: sondar as variantes em
  // paralelo e tocar a primeira provada; nenhuma provada → fallback
  // embed limpo (__play com sandbox sem popups) sem percorrer variantes
  // mortas. `orderedSources` já traz provadas → iframe → restantes.
  const [orderedSources, setOrderedSources] = useState<StreamSource[]>([]);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [resolveFailed, setResolveFailed] = useState(false);
  const [resolving, setResolving] = useState(Boolean(resolveSlug));
  const [embedPlayUrl, setEmbedPlayUrl] = useState<string | null>(null);
  const [iframePlayMode, setIframePlayMode] = useState<'outer' | 'play'>('outer');
  const iframeLoadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setOrderedSources([]);
    setSourceIndex(0);
    setResolveFailed(false);
    setEmbedPlayUrl(null);
    setIframePlayMode('outer');
    setResolving(Boolean(resolveSlug));
    if (!resolveSlug) return;
    let cancelled = false;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    void (async () => {
      try {
        const res = await fetch(`/api/embed-resolve?slug=${encodeURIComponent(resolveSlug)}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as {
          sources?: ResolvedEmbedSource[];
          playUrl?: string | null;
          playUrlIssuedAt?: number;
        };
        if (cancelled) return;
        // Token fresco e não usado (uso único — ver resolvedFailover).
        setEmbedPlayUrl(validEmbedPlayUrl(data.playUrl, data.playUrlIssuedAt));
        const resolved = resolvedEmbedToStreamSources(data.sources, resolveSlug);
        if (!resolved.length) throw new Error('sem fontes resolvidas');
        const outcome = await raceResolvedVariants(resolved.map((r) => r.url));
        if (cancelled) return;
        const iframeSource: StreamSource = {
          url: playUrl || channel.embed_players?.[0] || `https://v1.rdembed.online/${resolveSlug}`,
          kind: 'iframe',
          label: 'Player do canal',
        };
        setOrderedSources(orderSourcesAfterRace(resolved, [iframeSource], outcome));
        setSourceIndex(0);
      } catch {
        if (!cancelled) setResolveFailed(true);
      } finally {
        window.clearTimeout(timeout);
        if (!cancelled) setResolving(false);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolveSlug]);

  const currentSource = resolveSlug ? orderedSources[sourceIndex] : undefined;
  const resolvedSource =
    currentSource && currentSource.kind === 'video' ? currentSource : undefined;
  const url = resolveSlug
    ? currentSource?.url ||
      (resolveFailed ? playUrl || channel.embed_players?.[0] || '' : '')
    : playUrl ||
      channel.stream_url ||
      (channel.embed_players && channel.embed_players[0]) ||
      '';
  const isIframeChannel = resolveSlug
    ? Boolean(currentSource && currentSource.kind === 'iframe') ||
      (resolveFailed && !currentSource)
    : (channel.santstv_sources?.[0]?.kind ?? '') === 'iframe';

  // Queda para o iframe: __play com sandbox sem popups se houver URL
  // fresca; se não carregar em 8 s, iframe exterior sem sandbox.
  useEffect(() => {
    if (!isIframeChannel || !resolveSlug) return;
    if (embedPlayUrl) {
      setIframePlayMode('play');
      iframeLoadTimerRef.current = window.setTimeout(() => {
        iframeLoadTimerRef.current = null;
        setIframePlayMode('outer');
      }, EMBED_PLAY_LOAD_TIMEOUT_MS);
    } else {
      setIframePlayMode('outer');
    }
    return () => {
      if (iframeLoadTimerRef.current !== null) {
        window.clearTimeout(iframeLoadTimerRef.current);
        iframeLoadTimerRef.current = null;
      }
    };
  }, [isIframeChannel, resolveSlug, embedPlayUrl, sourceIndex]);

  useEffect(() => {
    if (isIframeChannel) return;
    const video = videoRef.current;
    if (!video || !url) {
      setNoSignal(true);
      return;
    }
    setNoSignal(false);
    const finalUrl = proxyStreamUrl(url);
    let cancelled = false;
    // 1.3.2 — prazo duro independente: fonte resolvida sem fotograma
    // VISÍVEL em 12 s avança (provadas → iframe), mesmo que o stream
    // preto esteja a "tocar" (o evento playing limpava o temporizador
    // e o mini ficava preto/mudo >60 s no reteste da Band). Só um
    // fotograma não-preto amostrado desarma o prazo.
    let visible = false;
    let lastSample = 0;
    const onTimeUpdate = () => {
      if (visible || !resolvedSource) return;
      const now = Date.now();
      if (now - lastSample < 500) return;
      lastSample = now;
      if (video.currentTime > 0.5 && hasVisibleFrame(video)) {
        visible = true;
        window.clearTimeout(stallTimer);
        setNoSignal(false);
      }
    };
    const stallTimer = window.setTimeout(
      () => {
        if (cancelled || visible) return;
        if (resolvedSource && sourceIndex + 1 < orderedSources.length) {
          setSourceIndex(sourceIndex + 1);
        } else {
          setNoSignal(true);
        }
      },
      resolvedSource ? RESOLVED_SOURCE_BUDGET_MS : 25000
    );
    const onPlaying = () => {
      // playing NÃO desarma o prazo de fonte resolvida (stream preto
      // também dispara playing); só fontes diretas o usam.
      if (!resolvedSource) {
        window.clearTimeout(stallTimer);
        setNoSignal(false);
      }
    };
    video.addEventListener('playing', onPlaying);
    video.addEventListener('timeupdate', onTimeUpdate);
    try {
      // A URL do proxy pode terminar em `&ref=`/`&ua=` (fonte protegida):
      // testar o `.m3u8` na URL original, não na do proxy.
      const underlying = extractProxiedUrl(finalUrl) || finalUrl;
      if (
        (resolvedSource?.isHls || /\.m3u8(\?|$)/i.test(underlying)) &&
        Hls.isSupported()
      ) {
        const hls = new Hls({
          maxBufferLength: 15,
          ...(resolvedSource ? RESOLVED_HLS_CONFIG : {}),
        });
        hlsRef.current = hls;
        hls.loadSource(finalUrl);
        hls.attachMedia(video);
      } else {
        video.src = finalUrl;
      }
      // Som herdado: tentar com som; se o navegador bloquear, cai
      // para silenciado (ícone "Ativar som") em vez de não tocar.
      video.muted = isMuted;
      void video.play().catch(() => {
        if (!video.muted) {
          video.muted = true;
          setIsMuted(true);
          void video.play().catch(() => undefined);
        }
      });
    } catch {
      setNoSignal(true);
    }
    return () => {
      cancelled = true;
      window.clearTimeout(stallTimer);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('timeupdate', onTimeUpdate);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, sourceIndex]);

  return (
    <div className="fixed bottom-20 md:bottom-6 right-3 sm:right-5 z-40 w-[280px] sm:w-[320px] bg-[#11182A] border border-white/10 rounded-2xl overflow-hidden shadow-[0_16px_40px_rgba(0,0,0,0.6)]">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div className="min-w-0">
          <div className="text-[13px] font-bold text-white truncate flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#FF3B30] animate-pulse shrink-0" />
            {itemName(channel)}
          </div>
          <div className="text-[11px] text-[#8E9BB8] truncate">Ao vivo · mini player</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button type="button" onClick={() => setIsMuted((m) => !m)} aria-label={isMuted ? 'Ativar som' : 'Silenciar'} className="p-1.5 rounded-lg bg-[#17213B] hover:bg-white/10 text-white cursor-pointer">
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button type="button" onClick={onExpand} aria-label="Abrir player completo" className="p-1.5 rounded-lg bg-[#17213B] hover:bg-[#286BFF] text-white cursor-pointer">
            <Maximize2 className="w-4 h-4" />
          </button>
          <button type="button" onClick={onClose} aria-label="Fechar mini player" className="p-1.5 rounded-lg bg-[#17213B] hover:bg-white/10 text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div className="relative bg-black aspect-video">
        {isIframeChannel ? (
          <iframe
            key={iframePlayMode}
            src={iframePlayMode === 'play' && embedPlayUrl ? embedPlayUrl : url}
            title={itemName(channel)}
            className="w-full h-full border-0"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="no-referrer"
            onClick={onExpand}
            onLoad={() => {
              if (iframeLoadTimerRef.current !== null) {
                window.clearTimeout(iframeLoadTimerRef.current);
                iframeLoadTimerRef.current = null;
              }
            }}
            // Sandbox SÓ no __play da queda automática, sem
            // allow-popups. O iframe exterior continua SEM sandbox: o
            // rdembed deteta sandbox e redireciona para o diretório
            // "Rei dos Embeds" (detectSandbox → /sanbox.php).
            {...(iframePlayMode === 'play'
              ? { sandbox: EMBED_FALLBACK_SANDBOX }
              : {})}
          />
        ) : (
          <video
            ref={videoRef}
            className="w-full h-full"
            playsInline
            autoPlay
            muted={isMuted}
            onClick={onExpand}
          />
        )}
        {resolving && !isIframeChannel && (
          <div className="absolute inset-0 bg-black/70 text-white text-xs font-semibold flex items-center justify-center px-4">
            A ligar…
          </div>
        )}
        {noSignal && !resolving && (
          <button
            type="button"
            onClick={onExpand}
            className="absolute inset-0 bg-black/70 text-white text-xs font-semibold px-4 cursor-pointer"
          >
            Sem sinal desta fonte — toque para abrir o player e tentar outra fonte.
          </button>
        )}
      </div>
    </div>
  );
};
