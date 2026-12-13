import React, { useEffect, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import {
  buildSameOriginImageUrl,
  buildWeservUrl,
  mediaImageContainerClassName,
  upgradeImageUrlToHttps,
} from '../utils/imageProxy';
import { isLegacyTv } from '../utils/legacyTv';

interface MediaImageProps {
  src?: string;
  alt: string;
  kind?: 'canais' | 'filmes' | 'series';
  className?: string;
  fallbackClassName?: string;
}

interface ChannelEmblemSpec {
  abbr: string;
  bg: string;
  ring: string;
  accent: string;
}

function resolveChannelEmblem(rawName: string): ChannelEmblemSpec {
  const n = rawName.toLowerCase();
  if (n.includes('globo')) {
    return {
      abbr: 'G',
      bg: 'from-[#1648C8] via-[#286BFF] to-[#16D9C0]',
      ring: 'border-[#4D88FF]/60',
      accent: 'text-white',
    };
  }
  if (n.includes('sbt')) {
    return {
      abbr: 'SBT',
      bg: 'from-[#1B3FA0] via-[#286BFF] to-[#8B5CFF]',
      ring: 'border-[#16D9C0]/50',
      accent: 'text-white',
    };
  }
  if (n.includes('record')) {
    return {
      abbr: 'REC',
      bg: 'from-[#1B2B52] via-[#2A4A8A] to-[#16D9C0]',
      ring: 'border-[#3B82F6]/50',
      accent: 'text-[#F4F7FF]',
    };
  }
  if (n.includes('band')) {
    return {
      abbr: 'BAND',
      bg: 'from-[#0D5C63] via-[#16D9C0] to-[#286BFF]',
      ring: 'border-[#16D9C0]/55',
      accent: 'text-white',
    };
  }
  if (n.includes('sportv')) {
    return {
      abbr: 'SPO',
      bg: 'from-[#0E4B68] via-[#286BFF] to-[#16D9C0]',
      ring: 'border-[#16D9C0]/60',
      accent: 'text-white',
    };
  }
  if (n.includes('espn')) {
    return {
      abbr: 'ESPN',
      bg: 'from-[#991B1B] via-[#DC2626] to-[#286BFF]',
      ring: 'border-red-400/50',
      accent: 'text-white',
    };
  }
  if (n.includes('combate') || n.includes('ufc')) {
    return {
      abbr: 'UFC',
      bg: 'from-[#3B1764] via-[#8B5CFF] to-[#286BFF]',
      ring: 'border-[#8B5CFF]/60',
      accent: 'text-white',
    };
  }
  if (n.includes('premiere')) {
    return {
      abbr: 'PRE',
      bg: 'from-[#065F46] via-[#10B981] to-[#16D9C0]',
      ring: 'border-[#16D9C0]/55',
      accent: 'text-white',
    };
  }
  if (n.includes('telecine')) {
    return {
      abbr: 'TC',
      bg: 'from-[#581C87] via-[#8B5CFF] to-[#286BFF]',
      ring: 'border-[#8B5CFF]/55',
      accent: 'text-white',
    };
  }
  if (n.includes('hbo')) {
    return {
      abbr: 'HBO',
      bg: 'from-[#18223A] via-[#263459] to-[#11182A]',
      ring: 'border-white/30',
      accent: 'text-white',
    };
  }
  if (n.includes('cnn')) {
    return {
      abbr: 'CNN',
      bg: 'from-[#7F1D1D] via-[#B91C1C] to-[#1E293B]',
      ring: 'border-red-400/45',
      accent: 'text-white',
    };
  }
  if (n.includes('discovery')) {
    return {
      abbr: 'DSC',
      bg: 'from-[#0F3D5E] via-[#0EA5E9] to-[#16D9C0]',
      ring: 'border-sky-400/50',
      accent: 'text-white',
    };
  }
  if (n.includes('cartoon')) {
    return {
      abbr: 'CN',
      bg: 'from-[#1E293B] via-[#286BFF] to-[#8B5CFF]',
      ring: 'border-white/35',
      accent: 'text-white',
    };
  }
  if (n.includes('gloob')) {
    return {
      abbr: 'GLB',
      bg: 'from-[#4338CA] via-[#8B5CFF] to-[#16D9C0]',
      ring: 'border-[#8B5CFF]/50',
      accent: 'text-white',
    };
  }

  const words = rawName
    .replace(/\b(hd|fhd|4k|sd|tv)\b/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const abbr =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : (words[0] || rawName || 'TV').slice(0, 3).toUpperCase();

  return {
    abbr,
    bg: 'from-[#17213B] via-[#286BFF]/80 to-[#11182A]',
    ring: 'border-[#286BFF]/45',
    accent: 'text-[#F4F7FF]',
  };
}

function hashHue(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) - hash + text.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

/**
 * Capa 100% visual (1.4.0, como no SantsCine): capa gerada (gradiente
 * determinístico + título + tipo) como BASE de todo card, imagem real
 * por cima. Canal/rádio: logo sobre placa clara (logo escuro não some
 * no fundo escuro; logo branco ganha contorno). Retry: original
 * (http→https) → weserv → só a gerada. Nunca card vazio nem <img>
 * quebrado.
 */
export const MediaImage: React.FC<MediaImageProps> = ({
  src,
  alt,
  kind = 'filmes',
  className = 'w-full h-full object-cover',
  fallbackClassName = 'w-7 h-7 text-[#687082]',
}) => {
  const [stage, setStage] = useState(0);
  const [failed, setFailed] = useState(false);
  // TV legacy: a imagem real só aparece depois de carregar (a capa
  // gerada fica visível entretanto — a placa clara do logo cobria-a
  // logo no arranque e, com o logo pendurado na rede roteada, o card
  // ficava uma caixa clara vazia: "logos não carregaram").
  const [loaded, setLoaded] = useState(false);
  // TV legacy: loading="lazy" não existe no Chromium 63 (só M76+) —
  // sem esta porta, TODAS as imagens (rails fora do ecrã, abas
  // keep-alive ocultas, grelhas de 48) baixavam ao mesmo tempo pelo
  // roteamento do celular e competiam com a transmissão. Só se pede
  // a imagem quando o card está perto do ecrã.
  const [nearViewport, setNearViewport] = useState(!isLegacyTv);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setStage(0);
    setFailed(false);
    setLoaded(false);
  }, [src]);

  useEffect(() => {
    if (!isLegacyTv || nearViewport) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNearViewport(true);
      return;
    }
    // Rede de segurança: dentro do iframe com zoom da casca Tizen, o
    // IntersectionObserver pode nunca disparar para cards visíveis —
    // e aí a imagem nem sequer é pedida ("sem capas e logos"). Se o
    // retângulo do card está na zona visível (ou perto), revela já,
    // sem esperar pelo observer. Cards em abas ocultas (display:none)
    // têm retângulo 0×0 e continuam sem pedir imagem.
    const revealIfVisible = () => {
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 0;
      if (
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > -400 &&
        rect.top < vh + 400
      ) {
        setNearViewport(true);
        return true;
      }
      return false;
    };
    if (revealIfVisible()) return;
    const safety1 = window.setTimeout(revealIfVisible, 1500);
    const safety2 = window.setTimeout(revealIfVisible, 4000);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px' }
    );
    observer.observe(el);
    return () => {
      window.clearTimeout(safety1);
      window.clearTimeout(safety2);
      observer.disconnect();
    };
  }, [nearViewport]);

  const directUrl = src ? upgradeImageUrlToHttps(src) : '';
  // TV legacy: a imagem vem PRIMEIRO pela nossa origem (/api/img,
  // que busca a variante weserv redimensionada no servidor e serve
  // com cache longo). Na TV do Cleisson os hosts de terceiros
  // (weserv/TMDB/imgur/CDNs dos canais) não entregavam logos/capas
  // — TLS antigo do M63/mixed-content/rede — embora respondam 200
  // daqui; a nossa origem responde de certeza (o app carrega).
  // Tamanhos: logo 480px sem ampliação (&we) em jpg achatado sobre
  // a placa clara (fontes grandes descem nítidas, fontes pequenas
  // ficam nativas, bytes pequenos no roteamento); poster 360px
  // jpg q75 (originais TVMaze ~400 KB viram dezenas de KB).
  // Reservas, por ordem: weserv direto e original direto — só se a
  // nossa origem falhar. Fora da TV legacy, como sempre: original
  // → weserv. (Site principal: weserv dimensionado → original, abaixo.)
  const legacyOptions =
    kind === 'canais'
      ? {
          width: 480,
          output: 'jpg',
          quality: 80,
          withoutEnlargement: true,
          background: 'eef2fa',
        }
      : { width: 360, output: 'jpg', quality: 75 };
  // Site principal: variante dimensionada primeiro (poster 360px,
  // logo 480px sem ampliação, webp q75 — mantém transparência dos
  // logos) em vez do original, que pode ter MBs (capas TVMaze ~400 KB,
  // logos de CDN enormes). Se o weserv falhar nesse host, cai para o
  // original — mesma cobertura de antes, muito menos bytes.
  const mainOptions =
    kind === 'canais'
      ? { width: 480, output: 'webp', quality: 80, withoutEnlargement: true }
      : { width: 360, output: 'webp', quality: 75 };
  const routeUrls = !isLegacyTv
    ? [buildWeservUrl(directUrl, mainOptions), directUrl]
    : [
        buildSameOriginImageUrl(directUrl, legacyOptions),
        buildWeservUrl(directUrl, legacyOptions),
        directUrl,
      ];
  const currentUrl = routeUrls[Math.min(stage, routeUrls.length - 1)];
  const handleError = () => {
    if (stage < routeUrls.length - 1) setStage(stage + 1);
    else setFailed(true);
  };

  // TV legacy: tentativa pendurada (host que não responde na rede
  // roteada) não fica a bloquear o card para sempre — aos 7 s passa
  // à próxima rota e, esgotadas as rotas, fica a capa gerada.
  useEffect(() => {
    if (!isLegacyTv || !src || failed || loaded || !nearViewport) return;
    const timer = window.setTimeout(() => {
      if (stage < routeUrls.length - 1) setStage(stage + 1);
      else setFailed(true);
    }, 7000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, stage, failed, loaded, nearViewport]);

  const label = alt.trim() || (kind === 'canais' ? 'Canal' : kind === 'series' ? 'Série' : 'Filme');
  const hue = hashHue(label);
  const emblem = kind === 'canais' ? resolveChannelEmblem(label) : null;
  const showReal = Boolean(src) && !failed && nearViewport;
  const containerSizing = mediaImageContainerClassName(className);
  // Fora da TV legacy mantém-se o comportamento de sempre (imagem
  // visível assim que o browser a pinta); na TV só depois do onLoad.
  const realVisible = !isLegacyTv || loaded;

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden ${containerSizing}`}
      aria-hidden={!showReal}
    >
      {/* Capa gerada (base obrigatória) */}
      <div
        className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center select-none"
        style={{
          background: `linear-gradient(150deg, hsl(${hue},62%,30%), hsl(${(hue + 55) % 360},58%,16%) 60%, #080B16)`,
        }}
      >
        {emblem ? (
          <span
            className={`font-display font-extrabold tracking-tight leading-none ${emblem.accent} ${
              emblem.abbr.length >= 4 ? 'text-sm' : 'text-lg'
            }`}
          >
            {emblem.abbr}
          </span>
        ) : (
          <Film className={fallbackClassName} aria-hidden="true" />
        )}
        <span className="font-display text-[11px] sm:text-xs font-bold text-[#F4F7FF] leading-snug line-clamp-3 mt-1.5 drop-shadow">
          {label}
        </span>
        <span className="text-[9px] font-bold tracking-widest uppercase text-white/60 mt-1">
          {kind === 'canais' ? 'Ao vivo' : kind === 'series' ? 'Série' : 'Filme'}
        </span>
      </div>
      {showReal &&
        (kind === 'canais' ? (
          <div
            className={`sants-logo-plate absolute inset-0 flex items-center justify-center p-1.5 ${
              isLegacyTv ? 'bg-[#EEF2FA]' : 'bg-gradient-to-br from-[#F4F7FF] to-[#D7DEEE]'
            }`}
            style={realVisible ? undefined : { opacity: 0 }}
          >
            <img
              src={currentUrl}
              alt={alt}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="max-w-full max-h-full object-contain drop-shadow-[0_1px_2px_rgba(8,11,22,0.55)]"
              onLoad={(event) => {
                // TV legacy: muitos logos do catálogo são minúsculos
                // (90×60). Esticados para encher o card ficavam
                // horríveis (upscale >3×). Teto de exibição a 1,2× o
                // tamanho natural em px de layout (~1,5× no painel à
                // escala 1,25×): logo bem visível, só ligeiramente
                // suave.
                if (isLegacyTv) {
                  const img = event.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    img.style.maxWidth = `${Math.round(img.naturalWidth * 1.2)}px`;
                    img.style.maxHeight = `${Math.round(img.naturalHeight * 1.2)}px`;
                  }
                }
                setLoaded(true);
              }}
              onError={handleError}
            />
          </div>
        ) : (
          <img
            src={currentUrl}
            alt={alt}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
            style={realVisible ? undefined : { opacity: 0 }}
            onLoad={() => setLoaded(true)}
            onError={handleError}
          />
        ))}
    </div>
  );
};
