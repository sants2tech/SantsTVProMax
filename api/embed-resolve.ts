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
// MODO STREAM (?slug=<id>&stream=<índice>): o src devolvido pelo POST
// está ligado ao IP de quem resolveu — verificado ao vivo em
// 2026-12-11: buscar a playlist do src a partir da VM ou de outra
// invocação (/api/proxy) devolve 403 "Your request was blocked", com
// ou sem Referer/Origin; os SEGMENTOS também (502 via proxy). Por isso
// o cliente NÃO toca o src direto: toca
// /api/embed-resolve?slug=&stream=<índice>, que corre a cadeia, faz o
// POST e busca a playlist NA MESMA invocação (mesmo egress — playlist
// 200 verificada ao vivo), reescrevendo segmentos/chaves para
// ?slug=&stream=<índice>&seg=<url>: cada segmento re-resolve (POST
// fresco) e é buscado na mesma invocação que fez esse POST. Cada
// recarga da playlist pelo hls.js também re-resolve fresco.
//
// NOTA: autocontida de propósito — NÃO importar de ../src (a Vercel
// compila api/*.ts para ESM e o import sem extensão falhava com
// ERR_MODULE_NOT_FOUND; ver api/proxy.ts). O parsing espelha
// src/utils/embedResolve.ts — manter os dois em sincronia.

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const STEP_TIMEOUT_MS = 5000;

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

/**
 * Playlist com segmentos/chaves absolutizados para busca DIRETA pelo
 * navegador. Segmentos via servidor estão provados mortos: 403 tanto
 * via /api/proxy como re-resolvendo na invocação do segmento (mesmo
 * trocando pelo equivalente da playlist fresca) e 403 direto da VM —
 * o host dos segmentos bloqueia IP de datacenter. No aparelho do
 * utilizador (IP residencial, onde o embed toca) a busca direta é a
 * única hipótese; se o token também estiver ligado ao IP do POST,
 * falha e o cliente cai para o iframe (fallback). Só o teste no
 * aparelho decide — não está provado.
 */
function rewritePlaylist(playlistText: string, playlistUrl: string): string {
  const absolutize = (raw: string): string => {
    try {
      return new URL(raw, playlistUrl).toString();
    } catch {
      return raw;
    }
  };
  return String(playlistText || '')
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        const keyMatch = trimmed.match(/^(#EXT-X-KEY:[^]*?URI=")([^"]+)(".*)$/);
        return keyMatch ? `${keyMatch[1]}${absolutize(keyMatch[2])}${keyMatch[3]}` : line;
      }
      return absolutize(trimmed);
    })
    .join('\n');
}

/** Token __play NOVO e NÃO USADO para o fallback do cliente.
 *  O token é de USO ÚNICO (verificado por curl 2026-12-11: primeiro
 *  GET 200, segundo GET ao mesmo URL 404, com ou sem Referer). A
 *  1.3.2 devolvia o playUrl que o próprio resolvedor já tinha
 *  consumido no passo 2 — o iframe do cliente recebia sempre
 *  "404 Not Found" (Band BA/A Fazenda no aparelho). Por isso busca-se
 *  a página exterior outra vez no fim e devolve-se esse token fresco,
 *  nunca tocado; se falhar, devolve-se null e o cliente usa o iframe
 *  exterior sem sandbox de sempre. */
async function freshPlayUrl(outerUrl: string): Promise<string | null> {
  try {
    const html = await fetchText(outerUrl);
    const path = extractIframeSrc(html);
    if (!path) return null;
    const url = new URL(path, outerUrl);
    return url.hostname === 'v1.rdembed.online' && url.pathname.startsWith('/__play/')
      ? url.toString()
      : null;
  } catch {
    return null;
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
    // Modo refs (1.3.4, híbrido): devolver só os refs das variantes.
    // O POST final tem de sair do navegador do utilizador — o src e os
    // segmentos ficam ligados ao IP de quem faz o POST, e no embed real
    // esse POST sai do IP do utilizador (é por isso que A Fazenda/Globo
    // tocam no embed e 403 quando a Vercel resolve). Sem POSTs aqui, a
    // resposta é rápida (antes: POST sequencial por variante + corrida
    // de sondas a re-resolver por variante = Band >50 s no aparelho).
    if (String(req.query?.refs || '') === '1') {
      res.status(200).json({
        slug,
        sources: playerSources.map((source, index) => ({
          index,
          label: source.label,
          type: source.type,
          ref: source.ref,
        })),
      });
      return;
    }
    // Modo stream: POST só da variante pedida + playlist na mesma
    // invocação (o src está ligado ao IP de quem fez o POST).
    const streamIndex = Number.parseInt(String(req.query?.stream ?? ''), 10);
    if (Number.isInteger(streamIndex) && streamIndex >= 0) {
      const source = playerSources[streamIndex];
      if (!source) {
        res.status(404).json({ sources: [], error: 'Variante não encontrada.' });
        return;
      }
      const src = await postRef(source.ref, playerUrl);
      if (!src) {
        res.status(502).json({ sources: [], error: 'A variante não devolveu src.' });
        return;
      }
      // Segmento/chave: buscar na mesma invocação que acabou de fazer
      // o POST (os segmentos também estão ligados ao IP — 403 via
      // proxy verificado ao vivo). Só https público.
      const segUrl = String(req.query?.seg || '').trim();
      if (segUrl) {
        let parsedSeg: URL;
        try {
          parsedSeg = new URL(segUrl);
        } catch {
          res.status(400).json({ sources: [], error: 'Segmento inválido.' });
          return;
        }
        if (parsedSeg.protocol !== 'https:') {
          res.status(400).json({ sources: [], error: 'Segmento inválido.' });
          return;
        }
        // O URL do segmento pedido foi emitido sob o POST de OUTRA
        // invocação e continua 403 mesmo depois de um POST fresco
        // (verificado ao vivo). Por isso busca-se a playlist desta
        // invocação e troca-se o segmento pelo equivalente emitido
        // sob ESTE POST (mesmo nome de ficheiro; se já rodou para
        // fora da janela ao vivo, o último segmento da playlist).
        let segTarget = parsedSeg.toString();
        try {
          const plRes = await fetch(src, {
            headers: {
              'User-Agent': USER_AGENT,
              Accept: '*/*',
              Referer: playerUrl,
              Origin: 'https://penterosa.lat',
            },
          });
          if (plRes.ok) {
            const plText = await plRes.text();
            const segLines = plText
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter((l) => l && !l.startsWith('#'));
            const wantedBase = parsedSeg.pathname.split('/').pop();
            const match = segLines.find((l) => {
              try {
                return new URL(l, plRes.url || src).pathname.split('/').pop() === wantedBase;
              } catch {
                return false;
              }
            });
            const chosen = match || segLines[segLines.length - 1];
            if (chosen) segTarget = new URL(chosen, plRes.url || src).toString();
          }
        } catch {
          // Sem playlist fresca, tenta-se o URL pedido como está.
        }
        const segController = new AbortController();
        const segTimeout = setTimeout(() => segController.abort(), 15000);
        try {
          const segUpstream = await fetch(segTarget, {
            signal: segController.signal,
            headers: {
              'User-Agent': USER_AGENT,
              Accept: '*/*',
              Referer: playerUrl,
              Origin: 'https://penterosa.lat',
            },
          });
          if (!segUpstream.ok) {
            res
              .status(502)
              .json({ sources: [], error: `Segmento respondeu HTTP ${segUpstream.status}.` });
            return;
          }
          const contentType = segUpstream.headers.get('content-type');
          if (contentType) res.setHeader('Content-Type', contentType);
          const body = Buffer.from(await segUpstream.arrayBuffer());
          res.status(200).send(body);
          return;
        } finally {
          clearTimeout(segTimeout);
        }
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), STEP_TIMEOUT_MS);
      try {
        const upstream = await fetch(src, {
          signal: controller.signal,
          headers: {
            'User-Agent': USER_AGENT,
            Accept: '*/*',
            Referer: playerUrl,
            Origin: 'https://penterosa.lat',
          },
        });
        if (!upstream.ok) {
          res
            .status(502)
            .json({ sources: [], error: `Playlist do stream respondeu HTTP ${upstream.status}.` });
          return;
        }
        const text = await upstream.text();
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.status(200).send(rewritePlaylist(text, upstream.url || src));
        return;
      } finally {
        clearTimeout(timeout);
      }
    }
    // 4. POST <ref> por variante -> { src }
    const resolved: Array<{ index: number; label: string; type?: string; src: string }> = [];
    for (let index = 0; index < playerSources.length; index++) {
      const source = playerSources[index];
      const src = await postRef(source.ref, playerUrl);
      // index = posição da variante no player (o modo stream usa-a;
      // variantes que falham o POST não deslocam as outras).
      if (src) resolved.push({ index, label: source.label, type: source.type, src });
    }
    if (!resolved.length) {
      // playUrl vai mesmo no erro: é o fallback limpo do cliente
      // (iframe direto ao __play, sem a camada de clique do anúncio).
      res.status(502).json({
        sources: [],
        playUrl: await freshPlayUrl(outerUrl),
        playUrlIssuedAt: Date.now(),
        error: `Nenhuma das ${playerSources.length} fontes do player devolveu src.`,
      });
      return;
    }
    // playUrl: token __play FRESCO e não usado (ver freshPlayUrl —
    // o do passo 2 já foi consumido e daria 404 no cliente) para o
    // fallback limpo: iframe direto ao __play com sandbox sem
    // allow-popups, saltando a página exterior (anti-sandbox +
    // clique do anúncio). playUrlIssuedAt permite ao cliente
    // descartar um token velho demais e usar o iframe exterior.
    res.status(200).json({
      slug,
      sources: resolved,
      playUrl: await freshPlayUrl(outerUrl),
      playUrlIssuedAt: Date.now(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao resolver o embed.';
    res.status(502).json({ sources: [], error: message });
  }
}
