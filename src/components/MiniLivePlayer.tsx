// ---------------------------------------------------------------------------
// SantsTV Pro Max — mini player ao vivo (ancorado, sem tapar o guia)
// Toca o canal selecionado no guia em miniatura, com as fontes do
// canal em ordem e a mesma sequência de rotas do player completo
// (connectionRoute): direto que falha/pendura repete pelo servidor
// (contorno de rede) antes de avançar para a próxima fonte; esgotadas,
// mostra "sem sinal" com botão para abrir o player completo. Fontes
// http/protegidas já chegam pelo proxy (resolveItemSources no App).
// ---------------------------------------------------------------------------

import React, { useEffect, useRef, useState } from 'react';
import { hlsConfigForDevice, isLegacyTv, loadHls, type HlsClass } from '../utils/legacyTv';
import { Maximize2, Volume2, VolumeX, X } from 'lucide-react';
import type { MediaItem, StreamSource } from '../types/media';
import { itemName } from '../utils/catalog';
import { extractProxiedUrl, forceProxyUrl, proxySourceUrl } from '../utils/streamProxy';
import {
  EARLY_PROXY_SWITCH_MS,
  forgetProxyPreference,
  getConnectionMode,
  noteProxyBypassWorked,
  shouldPreferProxyForUrl,
  sourceAttemptSequence,
} from '../utils/connectionRoute';
import { useAutoHideCloseButton } from '../hooks/useAutoHideCloseButton';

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
  const hlsRef = useRef<InstanceType<HlsClass> | null>(null);
  const [noSignal, setNoSignal] = useState(false);
  const [isMuted, setIsMuted] = useState(initialMuted);
  const [sourceIndex, setSourceIndex] = useState(0);
  // Botão Fechar igual ao player completo: visível ao abrir/em
  // qualquer interação, esconde-se após 3 s (focado, fica visível).
  const closeButton = useAutoHideCloseButton({ resetKey: channel });
  // Passo atual na sequência de rotas da fonte (direto → contorno).
  const [routeStep, setRouteStep] = useState(0);
  useEffect(() => {
    setIsMuted(initialMuted);
    setSourceIndex(0);
    setRouteStep(0);
  }, [initialMuted, channel]);

  const sourceList: StreamSource[] = (
    sources?.length
      ? sources
      : [{ url: playUrl || channel.stream_url || '', kind: 'video' as const }]
  ).filter((s) => String(s.url || '').trim());
  const source = sourceList[sourceIndex];
  const sequence = source
    ? sourceAttemptSequence(source, getConnectionMode(), shouldPreferProxyForUrl(source.url))
    : [];
  const route = sequence[Math.min(routeStep, Math.max(sequence.length - 1, 0))] || 'direct';
  const url = source?.url || '';

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url) {
      setNoSignal(true);
      return;
    }
    setNoSignal(false);
    // Rota da tentativa: contorno pelo servidor com segmentos
    // forçados, proxy obrigatório (http/protegida) ou direto.
    const finalUrl =
      route === 'bypass'
        ? forceProxyUrl(url, { referer: source?.referer, userAgent: source?.userAgent })
        : proxySourceUrl(source);
    let cancelled = false;
    let playing = false;
    const advance = (fromTimer = false) => {
      // Temporizadores só avançam antes de arrancar; erro fatal a meio
      // da reprodução avança sempre, como antes.
      if (cancelled || (fromTimer && playing)) return;
      if (routeStep + 1 < sequence.length) setRouteStep(routeStep + 1);
      else if (sourceIndex + 1 < sourceList.length) {
        setSourceIndex(sourceIndex + 1);
        setRouteStep(0);
      } else setNoSignal(true);
    };
    const stallTimer = window.setTimeout(() => advance(true), MINI_STALL_MS);
    // Pendurado sem imagem: próxima rota sem esperar o stall inteiro.
    const earlyTimer =
      routeStep + 1 < sequence.length
        ? window.setTimeout(() => {
            if (video.readyState >= 3 || video.currentTime > 0.5) return;
            advance(true);
          }, isLegacyTv ? 15000 : EARLY_PROXY_SWITCH_MS)
        : null;
    const onPlaying = () => {
      playing = true;
      window.clearTimeout(stallTimer);
      if (earlyTimer !== null) window.clearTimeout(earlyTimer);
      setNoSignal(false);
      // Memória da sessão, igual ao player completo.
      if (route === 'bypass' && routeStep > 0 && !isLegacyTv) noteProxyBypassWorked(url);
      else if (route === 'direct' && routeStep > 0) forgetProxyPreference(url);
    };
    const onError = () => advance();
    video.addEventListener('playing', onPlaying);
    video.addEventListener('error', onError);
    // hls.js pode vir de um bundle separado na versão legacy da TV
    // (loadHls), pré-carregado em tempo livre antes do primeiro play.
    void (async () => {
      try {
        // A URL do proxy pode terminar em `&ref=`/`&ua=` (fonte protegida):
        // testar o `.m3u8` na URL original, não na do proxy.
        const underlying = extractProxiedUrl(finalUrl) || finalUrl;
        const Hls = /\.m3u8(\?|$)/i.test(underlying)
          ? await loadHls().catch(() => null)
          : null;
        if (cancelled) return;
        if (Hls && Hls.isSupported()) {
          const hls = new Hls(hlsConfigForDevice(15));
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
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(stallTimer);
      if (earlyTimer !== null) window.clearTimeout(earlyTimer);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('error', onError);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, sourceIndex, routeStep]);

  return (
    <div
      className="fixed bottom-20 md:bottom-6 right-3 sm:right-5 z-40 w-[280px] sm:w-[320px] bg-[#11182A] border border-white/10 rounded-2xl overflow-hidden shadow-[0_16px_40px_rgba(0,0,0,0.6)]"
      onMouseMove={() => closeButton.show()}
      onClick={() => closeButton.show()}
      onTouchStart={() => closeButton.show()}
      onKeyDown={() => closeButton.show()}
      onFocusCapture={() => closeButton.show()}
    >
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
          <button
            type="button"
            onClick={onClose}
            onFocus={closeButton.onFocus}
            onBlur={closeButton.onBlur}
            tabIndex={closeButton.visible ? 0 : -1}
            aria-hidden={!closeButton.visible}
            aria-label="Fechar mini player"
            className={`p-1.5 rounded-lg bg-[#17213B] hover:bg-white/10 text-white cursor-pointer transition-[opacity,visibility] duration-300 ${
              closeButton.visible
                ? 'opacity-100 visible pointer-events-auto'
                : 'opacity-0 invisible pointer-events-none'
            }`}
          >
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
