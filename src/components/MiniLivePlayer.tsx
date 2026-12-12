// ---------------------------------------------------------------------------
// SantsTV Pro Max — mini player ao vivo (ancorado, sem tapar o guia)
// Toca o canal selecionado no guia em miniatura, com as fontes diretas
// do canal em ordem: se uma não arranca em ~15 s (ou dá erro), avança
// para a próxima; esgotadas, mostra "sem sinal" com botão para abrir o
// player completo. Fontes http/protegidas já chegam pelo proxy
// (resolveItemSources no App).
// ---------------------------------------------------------------------------

import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Maximize2, Volume2, VolumeX, X } from 'lucide-react';
import type { MediaItem, StreamSource } from '../types/media';
import { itemName } from '../utils/catalog';
import { extractProxiedUrl, proxyStreamUrl } from '../utils/streamProxy';

export interface MiniLivePlayerProps {
  channel: MediaItem;
  /** Fontes diretas do canal, já ordenadas e com proxy aplicado. */
  sources?: StreamSource[];
  /** URL única (compatibilidade). Se omitida, usa stream_url. */
  playUrl?: string;
  /**
   * Som herdado do player inteiro: se o utilizador já tinha som em tela
   * cheia, o mini não força silenciado + "Ativar som". Sem herança
   * (seleção no guia), começa silenciado (autoplay).
   */
  initialMuted?: boolean;
  onExpand: () => void;
  onClose: () => void;
}

const MINI_STALL_MS = 15000;

export const MiniLivePlayer: React.FC<MiniLivePlayerProps> = ({
  channel,
  sources,
  playUrl,
  initialMuted = true,
  onExpand,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [noSignal, setNoSignal] = useState(false);
  const [isMuted, setIsMuted] = useState(initialMuted);
  const [sourceIndex, setSourceIndex] = useState(0);
  useEffect(() => {
    setIsMuted(initialMuted);
    setSourceIndex(0);
  }, [initialMuted, channel]);

  const urls = (sources?.length ? sources.map((s) => s.url) : [playUrl || channel.stream_url || ''])
    .map((u) => String(u || '').trim())
    .filter(Boolean);
  const url = urls[sourceIndex] || '';

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url) {
      setNoSignal(true);
      return;
    }
    setNoSignal(false);
    const finalUrl = proxyStreamUrl(url);
    let cancelled = false;
    const advance = () => {
      if (cancelled) return;
      if (sourceIndex + 1 < urls.length) setSourceIndex(sourceIndex + 1);
      else setNoSignal(true);
    };
    const stallTimer = window.setTimeout(advance, MINI_STALL_MS);
    const onPlaying = () => {
      window.clearTimeout(stallTimer);
      setNoSignal(false);
    };
    const onError = () => advance();
    video.addEventListener('playing', onPlaying);
    video.addEventListener('error', onError);
    try {
      // A URL do proxy pode terminar em `&ref=`/`&ua=` (fonte protegida):
      // testar o `.m3u8` na URL original, não na do proxy.
      const underlying = extractProxiedUrl(finalUrl) || finalUrl;
      if (/\.m3u8(\?|$)/i.test(underlying) && Hls.isSupported()) {
        const hls = new Hls({ maxBufferLength: 15 });
        hlsRef.current = hls;
        hls.loadSource(finalUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (data.fatal && hlsRef.current === hls) advance();
        });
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
      advance();
    }
    return () => {
      cancelled = true;
      window.clearTimeout(stallTimer);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('error', onError);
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
        <video
          ref={videoRef}
          className="w-full h-full"
          playsInline
          autoPlay
          muted={isMuted}
          onClick={onExpand}
        />
        {noSignal && (
          <button
            type="button"
            onClick={onExpand}
            className="absolute inset-0 bg-black/70 text-white text-xs font-semibold px-4 cursor-pointer"
          >
            Sem sinal no mini player. Toque para abrir o player completo.
          </button>
        )}
      </div>
    </div>
  );
};
