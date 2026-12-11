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
  RESOLVED_HLS_CONFIG,
  RESOLVED_SOURCE_BUDGET_MS,
  miniPlaybackPlan,
} from '../utils/resolvedFailover';
import type { StreamSource } from '../types/media';

export interface MiniLivePlayerProps {
  channel: MediaItem;
  /** URL já resolvida (primeira fonte). Se omitida, usa stream_url/embed. */
  playUrl?: string;
  onExpand: () => void;
  onClose: () => void;
}

export const MiniLivePlayer: React.FC<MiniLivePlayerProps> = ({
  channel,
  playUrl,
  onExpand,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [noSignal, setNoSignal] = useState(false);
  const [isMuted, setIsMuted] = useState(true);

  // 1.3.1 — canal só-embed: o mini player resolve o embed outra vez
  // (tokens frescos) e toca a variante resolvida no próprio <video>,
  // como o player inteiro. Antes recebia a URL crua do iframe e
  // voltava a pedir toque no play do embed ao fechar o ecrã inteiro
  // (teste no aparelho 2026-12-11). O iframe só entra se a resolução
  // falhar ou se todas as variantes resolvidas falharem.
  const plan = miniPlaybackPlan(channel.santstv_sources);
  const resolveSlug = plan.kind === 'resolved' ? plan.slug : null;
  const [resolvedSources, setResolvedSources] = useState<StreamSource[]>([]);
  const [resolvedIndex, setResolvedIndex] = useState(0);
  const [resolveFailed, setResolveFailed] = useState(false);
  const [resolving, setResolving] = useState(Boolean(resolveSlug));

  useEffect(() => {
    setResolvedSources([]);
    setResolvedIndex(0);
    setResolveFailed(false);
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
        const data = (await res.json()) as { sources?: ResolvedEmbedSource[] };
        const resolved = resolvedEmbedToStreamSources(data.sources, resolveSlug);
        if (cancelled) return;
        if (!resolved.length) throw new Error('sem fontes resolvidas');
        setResolvedSources(resolved);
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
  }, [resolveSlug]);

  const resolvedSource = resolvedSources[resolvedIndex];
  const url = resolveSlug
    ? resolvedSource?.url || (resolveFailed ? playUrl || channel.embed_players?.[0] || '' : '')
    : playUrl ||
      channel.stream_url ||
      (channel.embed_players && channel.embed_players[0]) ||
      '';
  const isIframeChannel = resolveSlug
    ? resolveFailed && !resolvedSource
    : (channel.santstv_sources?.[0]?.kind ?? '') === 'iframe';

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
    // Fonte resolvida sem imagem em 12 s: próxima variante (mesmo
    // orçamento do player inteiro); esgotadas, cai no iframe embed.
    const stallTimer = window.setTimeout(
      () => {
        if (cancelled) return;
        if (resolvedSource && resolvedIndex + 1 < resolvedSources.length) {
          setResolvedIndex(resolvedIndex + 1);
        } else if (resolvedSource) {
          setResolveFailed(true);
          setResolvedSources([]);
        } else {
          setNoSignal(true);
        }
      },
      resolvedSource ? RESOLVED_SOURCE_BUDGET_MS : 25000
    );
    const onPlaying = () => {
      window.clearTimeout(stallTimer);
      setNoSignal(false);
    };
    video.addEventListener('playing', onPlaying);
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
      void video.play().catch(() => undefined);
    } catch {
      setNoSignal(true);
    }
    return () => {
      cancelled = true;
      window.clearTimeout(stallTimer);
      video.removeEventListener('playing', onPlaying);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, resolvedIndex]);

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
            src={url}
            title={itemName(channel)}
            className="w-full h-full border-0"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="no-referrer"
            onClick={onExpand}
          />
          // SEM sandbox: a sandbox faz o rdembed redirecionar o iframe
          // para o diretório "Rei dos Embeds" em vez do canal
          // (detectSandbox no HTML do embed → /sanbox.php).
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
