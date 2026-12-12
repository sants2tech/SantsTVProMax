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

/**
 * URL do proxy weserv para uma imagem. O weserv espera o URL sem esquema
 * (ex.: images.weserv.nl/?url=exemplo.com/logo.png).
 */
export function buildWeservUrl(raw: string): string {
  const noScheme = String(raw || '')
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  return `https://images.weserv.nl/?url=${encodeURIComponent(noScheme)}`;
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
