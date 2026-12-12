// SantsTV Pro Max — contorno de redes que bloqueiam os hosts de
// conteúdo: planos de rota (listas e reprodução), memória da sessão e
// busca com fallback direto → servidor.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canBypassViaProxy,
  fetchRoutePlan,
  fetchTextWithBypass,
  forgetProxyPreference,
  normalizeConnectionMode,
  noteProxyBypassWorked,
  resetConnectionRouteForTests,
  shouldPreferProxyForUrl,
  sourceAttemptSequence,
  sourceRoutePlan,
} from './connectionRoute';
import { fetchText } from '../services/streamingApi';

test('normalizeConnectionMode: só auto/server/direct, resto volta a auto', () => {
  assert.equal(normalizeConnectionMode('server'), 'server');
  assert.equal(normalizeConnectionMode(' DIRECT '), 'direct');
  assert.equal(normalizeConnectionMode('auto'), 'auto');
  assert.equal(normalizeConnectionMode('vpn'), 'auto');
  assert.equal(normalizeConnectionMode(null), 'auto');
  assert.equal(normalizeConnectionMode(undefined), 'auto');
});

test('fetchRoutePlan: https em auto vai direto → servidor; memorizado inverte', () => {
  const url = 'https://saimo-canais.pages.dev/catalogo.txt';
  assert.deepEqual(fetchRoutePlan(url, 'auto', false), ['direct', 'proxy']);
  assert.deepEqual(fetchRoutePlan(url, 'auto', true), ['proxy', 'direct']);
  assert.deepEqual(fetchRoutePlan(url, 'server', false), ['proxy']);
  assert.deepEqual(fetchRoutePlan(url, 'direct', true), ['direct']);
});

test('fetchRoutePlan: http passa sempre pelo servidor; relativa é direta', () => {
  assert.deepEqual(fetchRoutePlan('http://lista.test/canais.m3u', 'auto', false), ['proxy']);
  assert.deepEqual(fetchRoutePlan('http://lista.test/canais.m3u', 'direct', false), ['proxy']);
  assert.deepEqual(fetchRoutePlan('/api/poster?title=X', 'server', false), ['direct']);
  assert.deepEqual(fetchRoutePlan('', 'auto', false), ['direct']);
});

test('sourceRoutePlan: mp4 https de filme/série é elegível ao contorno', () => {
  const movie = { url: 'https://nixplay.lat/movie/saimo-vods/221097/475754.mp4' };
  assert.equal(canBypassViaProxy(movie), true);
  assert.deepEqual(sourceRoutePlan(movie, 'auto', false), ['direct', 'bypass']);
  assert.deepEqual(sourceRoutePlan(movie, 'auto', true), ['bypass', 'direct']);
  assert.deepEqual(sourceRoutePlan(movie, 'server', false), ['bypass']);
  assert.deepEqual(sourceRoutePlan(movie, 'direct', false), ['direct']);
});

test('sourceRoutePlan: canal HLS https simples igual ao VOD; http/protegida mantém proxy e ganha contorno', () => {
  assert.deepEqual(
    sourceRoutePlan({ url: 'https://live.lixe.net/hls/g3/canal/live.m3u8' }, 'auto', false),
    ['direct', 'bypass']
  );
  const http = { url: 'http://cdn.test/canal/live.m3u8' };
  assert.equal(canBypassViaProxy(http), false);
  assert.deepEqual(sourceRoutePlan(http, 'auto', false), ['proxy', 'bypass']);
  assert.deepEqual(sourceRoutePlan(http, 'direct', false), ['proxy', 'bypass']);
  const protected_ = {
    url: 'https://hls.redecanaisby.cv:8443/live/x/canal/live.m3u8',
    referer: 'https://redeflixapi.my/',
  };
  assert.equal(canBypassViaProxy(protected_), false);
  assert.deepEqual(sourceRoutePlan(protected_, 'auto', false), ['proxy', 'bypass']);
});

test('sourceAttemptSequence: rota única repete uma vez (falha transitória)', () => {
  const movie = { url: 'https://nixplay.lat/movie/x/1.mp4' };
  assert.deepEqual(sourceAttemptSequence(movie, 'server', false), ['bypass', 'bypass']);
  assert.deepEqual(sourceAttemptSequence(movie, 'direct', false), ['direct', 'direct']);
  assert.deepEqual(sourceAttemptSequence(movie, 'auto', false), ['direct', 'bypass']);
});

test('memória da sessão: host memorizado prefere servidor; esquecer volta ao direto', () => {
  resetConnectionRouteForTests('auto');
  const url = 'https://live.lixe.net/hls/g3/canal/live.m3u8';
  assert.equal(shouldPreferProxyForUrl(url), false);
  noteProxyBypassWorked(url);
  assert.equal(shouldPreferProxyForUrl('https://live.lixe.net/hls/g3/outro/live.m3u8'), true);
  assert.equal(shouldPreferProxyForUrl('https://nixplay.lat/movie/x/1.mp4'), false);
  forgetProxyPreference(url);
  assert.equal(shouldPreferProxyForUrl(url), false);
  resetConnectionRouteForTests('auto');
});

function okText(text: string) {
  return { ok: true, status: 200, text: async () => text };
}

test('fetchTextWithBypass: direto bloqueado (403) repete pelo servidor e memoriza o host', async () => {
  resetConnectionRouteForTests('auto');
  const calls: string[] = [];
  const fetchImpl = (async (url: string) => {
    calls.push(String(url));
    if (String(url).startsWith('/api/proxy')) return okText('catalogo via servidor');
    return { ok: false, status: 403, text: async () => 'bloqueado' };
  }) as typeof fetch;
  const text = await fetchTextWithBypass('https://saimo-canais.pages.dev/catalogo.txt', {
    fetchImpl,
  });
  assert.equal(text, 'catalogo via servidor');
  assert.equal(calls.length, 2);
  assert.ok(calls[1].startsWith('/api/proxy?url='));
  // Próxima busca ao mesmo host vai primeiro pelo servidor.
  assert.equal(shouldPreferProxyForUrl('https://saimo-canais.pages.dev/radios.txt'), true);
  assert.deepEqual(
    fetchRoutePlan('https://saimo-canais.pages.dev/radios.txt', 'auto'),
    ['proxy', 'direct']
  );
  resetConnectionRouteForTests('auto');
});

test('fetchTextWithBypass: direto pendurado sem cabeçalhos cai para o servidor', async () => {
  resetConnectionRouteForTests('auto');
  const fetchImpl = ((url: string, init?: { signal?: AbortSignal }) => {
    if (String(url).startsWith('/api/proxy')) return Promise.resolve(okText('via servidor'));
    // Ligação pendurada: só rejeita quando o limite de ligação aborta.
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  }) as typeof fetch;
  const started = Date.now();
  const text = await fetchTextWithBypass('https://saimo-filmes.pages.dev/indice.txt', {
    fetchImpl,
    timeoutMs: 10000,
    connectTimeoutMs: 30,
  });
  assert.equal(text, 'via servidor');
  assert.ok(Date.now() - started < 5000, 'não esperou o timeout total');
  resetConnectionRouteForTests('auto');
});

test('fetchTextWithBypass: direto a funcionar nunca chama o servidor', async () => {
  resetConnectionRouteForTests('auto');
  const calls: string[] = [];
  const fetchImpl = (async (url: string) => {
    calls.push(String(url));
    return okText('direto');
  }) as typeof fetch;
  assert.equal(
    await fetchTextWithBypass('https://saimo-canais.pages.dev/catalogo.txt', { fetchImpl }),
    'direto'
  );
  assert.equal(calls.length, 1);
  resetConnectionRouteForTests('auto');
});

test('fetchTextWithBypass: modo Via servidor só usa o servidor; Direta só o direto', async () => {
  resetConnectionRouteForTests('server');
  const serverCalls: string[] = [];
  const serverFetch = (async (url: string) => {
    serverCalls.push(String(url));
    return okText('servidor');
  }) as typeof fetch;
  assert.equal(
    await fetchTextWithBypass('https://saimo-canais.pages.dev/catalogo.txt', {
      fetchImpl: serverFetch,
    }),
    'servidor'
  );
  assert.equal(serverCalls.length, 1);
  assert.ok(serverCalls[0].startsWith('/api/proxy?url='));

  resetConnectionRouteForTests('direct');
  const directCalls: string[] = [];
  const directFetch = (async (url: string) => {
    directCalls.push(String(url));
    return { ok: false, status: 403, text: async () => 'bloqueado' };
  }) as typeof fetch;
  await assert.rejects(
    fetchTextWithBypass('https://saimo-canais.pages.dev/catalogo.txt', {
      fetchImpl: directFetch,
    }),
    /HTTP 403/
  );
  assert.equal(directCalls.length, 1);
  resetConnectionRouteForTests('auto');
});

test('fetchTextWithBypass: as duas rotas falham → sobe o erro do direto', async () => {
  resetConnectionRouteForTests('auto');
  const fetchImpl = (async (url: string) => {
    if (String(url).startsWith('/api/proxy')) {
      return { ok: false, status: 502, text: async () => 'erro' };
    }
    return { ok: false, status: 403, text: async () => 'bloqueado' };
  }) as typeof fetch;
  await assert.rejects(
    fetchTextWithBypass('https://saimo-canais.pages.dev/catalogo.txt', { fetchImpl }),
    /HTTP 403 em saimo-canais\.pages\.dev/
  );
  resetConnectionRouteForTests('auto');
});

test('fetchTextWithBypass: host memorizado que volta a responder direto é esquecido', async () => {
  resetConnectionRouteForTests('auto');
  noteProxyBypassWorked('https://saimo-canais.pages.dev/catalogo.txt');
  const fetchImpl = (async (url: string) => {
    if (String(url).startsWith('/api/proxy')) {
      return { ok: false, status: 502, text: async () => 'erro' };
    }
    return okText('direto outra vez');
  }) as typeof fetch;
  assert.equal(
    await fetchTextWithBypass('https://saimo-canais.pages.dev/catalogo.txt', { fetchImpl }),
    'direto outra vez'
  );
  assert.equal(shouldPreferProxyForUrl('https://saimo-canais.pages.dev/catalogo.txt'), false);
  resetConnectionRouteForTests('auto');
});

test('fetchText (catálogos): lista bloqueada direto carrega pelo servidor', async () => {
  resetConnectionRouteForTests('auto');
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  (globalThis as unknown as { fetch: unknown }).fetch = async (url: unknown) => {
    calls.push(String(url));
    if (String(url).startsWith('/api/proxy')) return okText('canal: Band');
    throw new TypeError('Failed to fetch');
  };
  try {
    const text = await fetchText('https://saimo-canais.pages.dev/catalogo.txt?v=1');
    assert.equal(text, 'canal: Band');
    assert.equal(calls.length, 2);
    assert.ok(calls[1].startsWith('/api/proxy?url='));
  } finally {
    globalThis.fetch = originalFetch;
    resetConnectionRouteForTests('auto');
  }
});
