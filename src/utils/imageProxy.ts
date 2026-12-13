// ---------------------------------------------------------------------------
// SantsTV Pro Max — ajudantes de URL de imagem (logos/capas)
// - upgradeImageUrlToHttps: evita mixed-content (http:// numa página https).
// - buildWeservUrl: reencaminha uma imagem pelo proxy images.weserv.nl —
//   usado pelo MediaImage como segunda tentativa quando o host original
//   bloqueia hotlinking ou falha; só depois disso se mostra o fallback.
// ---------------------------------------------------------------------------

/** http:// -> https:// (restantes URLs passam tal como estão). */
export function upgradeImageUrlToHttps(raw: string): string {
  const url = String(raw || '').trim();
  if (/^http:\/\//i.test(url)) return `https://${url.slice('http://'.length)}`;
  return url;
}

export interface WeservOptions {
  /** Largura máxima em px (o weserv redimensiona mantendo a proporção). */
  width?: number;
  /** Formato de saída (ex.: 'jpg' para posters fotográficos). */
  output?: string;
  /** Qualidade 1-100 para formatos com perda. */
  quality?: number;
  /** Sem ampliação: imagens menores que `width` ficam no tamanho nativo. */
  withoutEnlargement?: boolean;
  /**
   * Fundo (hex sem #, ex.: 'eef2fa') para achatar transparência em
   * formatos sem alfa (jpg). TV legacy: logos em jpg sobre a placa
   * clara pesam muito menos que em png (amostra jaetv 46 KB -> 15 KB).
   */
  background?: string;
}

/**
 * URL do proxy weserv para uma imagem. O weserv espera o URL sem esquema
 * (ex.: images.weserv.nl/?url=exemplo.com/logo.png). Sem opções o URL é
 * exatamente o de sempre; com opções pede-se uma versão redimensionada
 * (TV legacy: posters originais de centenas de KB viram ~16 KB).
 */
export function buildWeservUrl(raw: string, options?: WeservOptions): string {
  const noScheme = String(raw || '')
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  let url = `https://images.weserv.nl/?url=${encodeURIComponent(noScheme)}`;
  if (options?.width) url += `&w=${options.width}`;
  if (options?.output) url += `&output=${options.output}`;
  if (options?.quality) url += `&q=${options.quality}`;
  if (options?.withoutEnlargement) url += '&we';
  if (options?.background) url += `&bg=${encodeURIComponent(options.background)}`;
  return url;
}

/**
 * URL da imagem pela PRÓPRIA origem (/api/img) — TV legacy Tizen 5.5.
 * Na TV do Cleisson os hosts de terceiros (weserv/TMDB/imgur/CDNs)
 * não entregavam logos/capas (TLS antigo/mixed-content/rede), embora
 * respondam 200 daqui; a nossa origem responde de certeza. O servidor
 * busca a variante weserv redimensionada (ou o original) e serve com
 * cache longo. URLs já da própria origem/data: passam intactos.
 */
export function buildSameOriginImageUrl(raw: string, options?: WeservOptions): string {
  const url = String(raw || '').trim();
  if (!url || url.startsWith('/') || /^data:/i.test(url)) return url;
  let out = `/api/img?url=${encodeURIComponent(upgradeImageUrlToHttps(url))}`;
  if (options?.width) out += `&w=${options.width}`;
  if (options?.quality) out += `&q=${options.quality}`;
  if (options?.withoutEnlargement) out += '&we=1';
  if (options?.background) out += `&bg=${encodeURIComponent(options.background)}`;
  return out;
}

/**
 * Classes de tamanho do contentor do MediaImage.
 *
 * As camadas visuais (capa gerada e placa do logo) são absolutas, por
 * isso não dão tamanho ao contentor. Classes como `max-h-14` e
 * `max-w-[75%]` apenas limitam uma caixa que continua com largura e
 * altura automáticas — ou seja, 0×0. Foi o que fez os logos dos rails
 * de canais e rádios da página inicial desaparecerem, mesmo com a URL
 * da imagem correta. Sem largura/altura explícitas (ou aspect-ratio),
 * o contentor ocupa o espaço do pai e os máximos continuam a limitar.
 */
export function mediaImageContainerClassName(className: string): string {
  const tokens = String(className || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => token.split(':').pop() || token);
  const hasWidth = tokens.some((token) => token.startsWith('w-'));
  const hasHeight = tokens.some((token) => token.startsWith('h-'));
  const hasAspect = tokens.some((token) => token.startsWith('aspect-'));
  const sizing = [
    ...(hasWidth ? [] : ['w-full']),
    ...(hasHeight || hasAspect ? [] : ['h-full']),
  ];
  return [...sizing, className].filter(Boolean).join(' ');
}
