import React, { useId } from 'react';

// SantsTV Pro Max — logo próprio, distinto do SantsTV+:
// triângulo de play em gradiente azul -> violeta com rebordo dourado
// (PRO MAX em ouro #F5B301), selo "PRO MAX" em pílula dourada ao lado
// do nome. Paleta Dark Neon mantida (#080B16 / #286BFF / #16D9C0 / #8B5CFF).

interface SantsLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  showText?: boolean;
  className?: string;
}

export const SantsLogo: React.FC<SantsLogoProps> = ({
  size = 'md',
  showTagline = false,
  showText = true,
  className = '',
}) => {
  const rawId = useId();
  const gradId = `promax-neon-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const goldId = `promax-gold-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const innerGradId = `promax-inner-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-8 h-8',
    lg: 'w-11 h-11',
  };

  const textSizes = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-2xl',
  };

  const badgeSizes = {
    sm: 'text-[7px] px-1 py-px',
    md: 'text-[8px] px-1.5 py-px',
    lg: 'text-[10px] px-2 py-0.5',
  };

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        viewBox="0 0 40 40"
        className={`${iconSizes[size]} shrink-0 drop-shadow-[0_0_12px_rgba(40,107,255,0.45)]`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#286BFF" />
            <stop offset="55%" stopColor="#5D64FF" />
            <stop offset="100%" stopColor="#8B5CFF" />
          </linearGradient>
          <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F5B301" />
            <stop offset="100%" stopColor="#FFD34D" />
          </linearGradient>
          <linearGradient id={innerGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#16D9C0" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#8B5CFF" stopOpacity="0.35" />
          </linearGradient>
        </defs>
        {/* Rebordo dourado do triângulo (marca PRO MAX) */}
        <path
          d="M10.5 6.8C8.9 5.8 7 6.95 7 8.8V31.2C7 33.05 8.9 34.2 10.5 33.2L31.8 22C33.4 21.1 33.4 18.9 31.8 18L10.5 6.8Z"
          fill="none"
          stroke={`url(#${goldId})`}
          strokeWidth="2.4"
        />
        {/* Triângulo de play */}
        <path
          d="M10.5 6.8C8.9 5.8 7 6.95 7 8.8V31.2C7 33.05 8.9 34.2 10.5 33.2L31.8 22C33.4 21.1 33.4 18.9 31.8 18L10.5 6.8Z"
          fill={`url(#${gradId})`}
        />
        {/* Faceta neon interior */}
        <path d="M11 11.2V28.8L26.5 20L11 11.2Z" fill={`url(#${innerGradId})`} />
        {/* Glifo de play branco */}
        <path d="M13.5 14.2V25.8L23.5 20L13.5 14.2Z" fill="#F4F7FF" />
        {/* Ponto dourado PRO MAX no vértice */}
        <circle cx="31" cy="20" r="2.2" fill={`url(#${goldId})`} />
      </svg>

      {showText && (
        <div className="flex flex-col leading-none">
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span
              className={`font-display font-extrabold tracking-tight text-[#F4F7FF] whitespace-nowrap ${textSizes[size]}`}
            >
              Sants<span className="text-[#286BFF]">TV</span>
            </span>
            <span
              className={`font-display font-extrabold tracking-wider rounded-full bg-[#F5B301] text-[#080B16] ${badgeSizes[size]}`}
            >
              PRO MAX
            </span>
          </span>
          {showTagline && (
            <span className="text-[9px] font-semibold tracking-[0.22em] uppercase text-[#8E9BB8] mt-1 whitespace-nowrap">
              Canais · Filmes · Séries · Rádios
            </span>
          )}
        </div>
      )}
    </div>
  );
};
