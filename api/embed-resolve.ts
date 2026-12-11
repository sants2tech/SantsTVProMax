// SantsTV Pro Max — resolvedor server-side do embed ReiDosEmbeds
// (função serverless Vercel). GET /api/embed-resolve?slug=<id>
//
// Cadeia verificada em 2026-12-11 (afazenda/appletv2/bandba/espn):
//   1. GET https://v1.rdembed.online/<slug>
//      -> HTML com iframe /__play/<slug>?pt=&pc=&ib= (token ~10 min;
//         a página exterior tem anti-sandbox + camada de clique do
//         anúncio asiafilm.org — nunca chega ao utilizador)
//   2. GET /__play/<slug>?... -> HTML com iframe penterosa.lat/?<token>
//   3. GET penterosa.lat/?<token>
//      -> 403 a partir de IP de datacenter da VM (Cloudflare), 200 via
//         egress Vercel. HTML do player (~126 KB) com
//         `var sources = [{label, type:"application/x-mpegURL", ref, src:""}]`
//         (as variantes são as "Fonte") e as flags que causam o toque
//         manual + popup: __PLAY_AUTOPLAY_ENABLED=false,
//         __PLAY_VAST_ACTIVE=true, script de popup __Y.
//   4. POST penterosa.lat<ref> (Accept: application/json)
//      -> { src: "<url do stream>" } (inferido do JS do player; o POST
//         a partir da Vercel só se prova depois do deploy — se falhar,
//         responde-se erro JSON e o cliente cai para o iframe embed).
//
// Resolve-se FRESCO a cada abertura: os tokens duram ~10 min, por isso
// o src nunca é cacheado nem guardado (Cache-Control: no-store).
// Erros devolvem JSON { sources: [], error } — nunca crash — para o
// cliente cair para o iframe atual.
//
// NOTA: autocontida de propósito — NÃO importar de ../src (a Vercel
// compila api/*.ts para ESM e o import sem extensão falhava com
// ERR_MODULE_NOT_FOUND; ver api/proxy.ts). O parsing espelha
// src/utils/embedResolve.ts — manter os dois em sincronia.

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const STEP_TIMEOUT_MS = 8000;

function isValidSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(slug);
}

function extractIframeSrc(html: string): string | null {
  const m = String(html || '').match(/<iframe[^>]+src="([^"]+)"/i);
  if (!m) return null;
  return m[1].replace(/&amp;/g, '&');
}

interface PlayerSource {
  label: string;
  type?: string;
  ref: string;
}

function parsePlayerSources(html: string): PlayerSource[] {
  const m = String(html || '').match(/var sources = (\[.*?\]);/s);
  if (!m) return [];
  try {
    const parsed = JSON.parse(m[1]) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is PlayerSource =>
          Boolean(s) &&
          typeof (s as PlayerSource).ref === 'string' &&
          (s as PlayerSource).ref.startsWith('/')
      )
      .map((s) => ({
        label: typeof s.label === 'string' && s.label ? s.label : 'Fonte',
        type: typeof s.type === 'string' ? s.type : undefined,
        ref: s.ref,
      }));
  } catch {
    return [];
  }
}

async function fetchText(url: string, referer?: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), STEP_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9',
        ...(referer ? { Referer: referer } : {}),
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} em ${new URL(url).hostname}`);
    return await res.text();
  } finally {
    clearTimeout(timeout);
  }
}

async function postRef(ref: string, playerUrl: string): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), STEP_TIMEOUT_MS);
  try {
    const res = await fetch(new URL(ref, 'https://penterosa.lat'), {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        Referer: playerUrl,
        Origin: 'https://penterosa.lat',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { src?: unknown };
    return typeof data?.src === 'string' && /^https:\/\//i.test(data.src) ? data.src : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req: any, res: any): Promise<void> {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  const slug = String(req.query?.slug || '').trim().toLowerCase();
  if (!isValidSlug(slug)) {
    res.status(400).json({ sources: [], error: 'Slug inválido.' });
    return;
  }
  try {
    // 1. Página exterior do embed -> iframe /__play/<slug>?pt=&pc=&ib=
    const outerUrl = `https://v1.rdembed.online/${slug}`;
    const outerHtml = await fetchText(outerUrl);
    const playPath = extractIframeSrc(outerHtml);
    if (!playPath) throw new Error('iframe __play não encontrado na página do embed');
    const playUrl = new URL(playPath, outerUrl).toString();
    // Só seguimos a cadeia conhecida — nada de seguir iframe arbitrário.
    if (new URL(playUrl).hostname !== 'v1.rdembed.online') {
      throw new Error('iframe __play fora do domínio esperado');
    }
    // 2. /__play/<slug> -> iframe penterosa.lat/?<token> (sem anúncios)
    const playHtml = await fetchText(playUrl, outerUrl);
    const playerUrl = extractIframeSrc(playHtml);
    if (!playerUrl) throw new Error('iframe do player não encontrado em __play');
    if (new URL(playerUrl).hostname !== 'penterosa.lat') {
      throw new Error('player fora do domínio esperado');
    }
    // 3. HTML do player -> var sources = [{label, type, ref}]
    const playerHtml = await fetchText(playerUrl, playUrl);
    const playerSources = parsePlayerSources(playerHtml);
    if (!playerSources.length) throw new Error('sources não encontrado no HTML do player');
    // 4. POST <ref> por variante -> { src }
    const resolved: Array<{ label: string; type?: string; src: string }> = [];
    for (const source of playerSources) {
      const src = await postRef(source.ref, playerUrl);
      if (src) resolved.push({ label: source.label, type: source.type, src });
    }
    if (!resolved.length) {
      res.status(502).json({
        sources: [],
        error: `Nenhuma das ${playerSources.length} fontes do player devolveu src.`,
      });
      return;
    }
    res.status(200).json({ slug, sources: resolved });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao resolver o embed.';
    res.status(502).json({ sources: [], error: message });
  }
}
