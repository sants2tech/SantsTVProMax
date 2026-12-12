// SantsTV Pro Max — imagens pela própria origem (TV legacy Tizen 5.5)
//
// Na TV do Cleisson (Chromium ~M63, internet roteada do celular) os
// logos/capas de hosts de terceiros (weserv, TMDB, imgur, CDNs dos
// canais) não apareciam, embora todos os URLs respondam 200 daqui —
// classe de falha do ambiente: trust store TLS antigo, mixed-content
// de logos http, ou hosts inalcançáveis na rede dele. A nossa origem
// responde de certeza (o app carrega), por isso na TV legacy TODAS as
// imagens passam por aqui primeiro:
//
//   /api/img?url=<original>&w=480&q=80&bg=eef2fa&we=1
//
// O servidor busca a variante redimensionada do weserv (bytes
// pequenos no roteamento) e, se o weserv falhar (ex.: i.imgur.com
// devolve 404 no weserv), busca o original direto. Resposta com cache
// longo (CDN + navegador): repetições não voltam a gastar o
// roteamento. Falha limpa = 404, para o fallback de capa gerada do
// MediaImage continuar a funcionar.
//
// Autocontido de propósito (não importar de ../src — ver api/proxy.ts).
// Validação: só http/https públicos (sem IPs privados/localhost), sem
// credenciais no URL, parâmetros numéricos limitados, teto de tamanho
// e content-type de imagem obrigatório.

const PRIVATE_HOST_REGEX =
  /^(localhost|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|169\.254\.\d+\.\d+|::1|\[::1\]|.*\.local)$/i;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10000;

function isAllowedTarget(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (PRIVATE_HOST_REGEX.test(parsed.hostname.toLowerCase())) return null;
    return parsed;
  } catch {
    return null;
  }
}

function clampInt(value: unknown, min: number, max: number): number | null {
  const n = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

interface ImgOptions {
  width: number | null;
  quality: number | null;
  background: string | null;
  withoutEnlargement: boolean;
}

function weservUrlFor(target: URL, options: ImgOptions): string {
  const noScheme = target.toString().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  let url = `https://images.weserv.nl/?url=${encodeURIComponent(noScheme)}`;
  if (options.width) url += `&w=${options.width}`;
  url += '&output=jpg';
  if (options.quality) url += `&q=${options.quality}`;
  if (options.withoutEnlargement) url += '&we';
  if (options.background) url += `&bg=${options.background}`;
  return url;
}

async function fetchImage(url: string): Promise<{ body: Buffer; contentType: string } | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const upstream = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'image/*,*/*;q=0.8' },
    });
    if (!upstream.ok) return null;
    // Redirecionamentos não podem cair num destino privado.
    if (upstream.url && !isAllowedTarget(upstream.url)) return null;
    const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim();
    if (!/^image\//i.test(contentType)) return null;
    const declared = Number(upstream.headers.get('content-length') || 0);
    if (declared > MAX_IMAGE_BYTES) return null;
    const body = Buffer.from(await upstream.arrayBuffer());
    if (!body.length || body.length > MAX_IMAGE_BYTES) return null;
    return { body, contentType };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req: any, res: any): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  const target = isAllowedTarget(String(req.query?.url || '').trim());
  if (!target) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(400).json({ error: 'URL inválida ou não permitida.' });
    return;
  }
  const bgRaw = String(req.query?.bg || '').trim().toLowerCase();
  const options: ImgOptions = {
    width: clampInt(req.query?.w, 16, 1600),
    quality: clampInt(req.query?.q, 30, 95),
    background: /^[0-9a-f]{6}$/.test(bgRaw) ? bgRaw : null,
    withoutEnlargement: String(req.query?.we || '') === '1',
  };

  // 1) Variante weserv redimensionada, buscada pelo servidor (bytes
  //    pequenos, formato previsível). 2) Original direto (imgur e
  //    hosts que o weserv recusa). Sem largura pedida, direto primeiro.
  const attempts = options.width
    ? [weservUrlFor(target, options), target.toString()]
    : [target.toString(), weservUrlFor(target, { ...options, width: 720 })];
  for (const attempt of attempts) {
    const image = await fetchImage(attempt);
    if (!image) continue;
    res.setHeader('Content-Type', image.contentType);
    res.setHeader('Content-Length', String(image.body.length));
    // Cache longo: a mesma imagem não volta a gastar o roteamento do
    // celular nem a CPU da TV em cada abertura.
    res.setHeader(
      'Cache-Control',
      'public, max-age=604800, s-maxage=2592000, stale-while-revalidate=604800, immutable'
    );
    res.status(200).send(image.body);
    return;
  }
  // Falha limpa: o cliente passa à próxima rota / capa gerada.
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
  res.status(404).json({ error: 'Imagem não disponível.' });
}
