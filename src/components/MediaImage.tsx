import React, { useEffect, useState } from 'react';
import { Film } from 'lucide-react';
import { buildWeservUrl, upgradeImageUrlToHttps } from '../utils/imageProxy';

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

  useEffect(() => {
    setStage(0);
    setFailed(false);
  }, [src]);

  const directUrl = src ? upgradeImageUrlToHttps(src) : '';
  const currentUrl = stage === 0 ? directUrl : buildWeservUrl(directUrl);
  const handleError = () => {
    if (stage === 0) setStage(1);
    else setFailed(true);
  };

  const label = alt.trim() || (kind === 'canais' ? 'Canal' : kind === 'series' ? 'Série' : 'Filme');
  const hue = hashHue(label);
  const emblem = kind === 'canais' ? resolveChannelEmblem(label) : null;
  const showReal = Boolean(src) && !failed;
  const containerSizing = /(^|\s)(h-|max-h-|aspect-)/.test(className) ? className : `w-full h-full ${className}`;

  return (
    <div className={`relative overflow-hidden ${containerSizing}`} aria-hidden={!showReal}>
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
          <div className="absolute inset-0 bg-gradient-to-br from-[#F4F7FF] to-[#D7DEEE] flex items-center justify-center p-3">
            <img
              src={currentUrl}
              alt={alt}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="max-w-full max-h-full object-contain drop-shadow-[0_1px_2px_rgba(8,11,22,0.55)]"
              onError={handleError}
            />
          </div>
        ) : (
          <img
            src={currentUrl}
            alt={alt}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
            onError={handleError}
          />
        ))}
    </div>
  );
};
