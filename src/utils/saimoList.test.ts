import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadSaimoCatalogs,
  loadSaimoReserveChannels,
  mergeChannelLists,
  mergeReserveIntoChannelItems,
  parseRadiosTxt,
  parseRestritosTxt,
  planSaimoTextFetches,
  resolveSaimoSources,
  RADIOS_CATEGORY_ID,
  RESTRITOS_CATEGORY_ID,
} from './saimoList';
import { parseSantsTVChannelsTxt } from './santstvParser';

const CATALOGO = `
canal: Band
categoria: TV Aberta
logo: https://img.exemplo.test/band.png
fonte: http://cdn.exemplo.test/band/index.m3u8
qualidade: HD
fonte: https://cdn.exemplo.test/band/index.m3u8
fonte: https://cdn.exemplo.test/error.txt

canal: Globo SP
categoria: TV Aberta
fonte: https://cdn.exemplo.test/globo/index.m3u8
`;

const CANAIS_RESERVA = `
canal: band
categoria: Abertos
logo: https://img.exemplo.test/band-reserva.png
fonte: https://cdn.exemplo.test/band/index.m3u8
fonte: https://reserva.exemplo.test/band/index.m3u8
referer: https://exemplo.test/

canal: SBT
categoria: TV Aberta
fonte: https://cdn.exemplo.test/sbt/index.m3u8
`;

test('mergeChannelLists deduplica por nome, mescla fontes e descarta mortas', () => {
  const merged = mergeChannelLists([
    parseSantsTVChannelsTxt(CATALOGO),
    parseSantsTVChannelsTxt(CANAIS_RESERVA),
  ]);
  assert.equal(merged.items.length, 3);
  const band = merged.items.find((i) => i.name === 'Band');
  assert.ok(band);
  const urls = (band.santstv_sources || []).map((s) => s.url);
  // Sem duplicar a URL repetida, sem a fonte morta error.txt.
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(!urls.some((u) => u.includes('error.txt')));
  assert.equal(urls.length, 3);
  // https sem referer primeiro.
  assert.ok(urls[0].startsWith('https://'));
  assert.equal(band.stream_icon, 'https://img.exemplo.test/band.png');
  assert.equal(band.stream_url, urls[0]);
});

test('parseRadiosTxt lê Nome|stream|logo, ignora inválidas e duplicadas', () => {
  const radios = parseRadiosTxt(
    [
      'Rádio Exemplo|https://stream.exemplo.test/radio|https://img.exemplo.test/r.png',
      'Sem Logo|http://stream.exemplo.test/semlogo|',
      'Rádio Exemplo|https://stream.exemplo.test/outra|',
      'Linha inválida sem pipes',
      '|https://stream.exemplo.test/sem-nome|',
      'Sem Stream||https://img.exemplo.test/x.png',
      '# comentário',
      '',
    ].join('\n')
  );
  assert.equal(radios.length, 2);
  assert.equal(radios[0].category_id, RADIOS_CATEGORY_ID);
  assert.equal(radios[0].stream_type, 'live');
  assert.equal(radios[0]._view, 'canais');
  assert.equal(radios[1].stream_icon, '');
});

test('parseRestritosTxt reetiqueta para a categoria adulta única', () => {
  const items = parseRestritosTxt(`
canal: Canal Adulto Exemplo
categoria: Variedades
fonte: https://cdn.exemplo.test/adulto/index.m3u8
`);
  assert.equal(items.length, 1);
  assert.equal(items[0].category_id, RESTRITOS_CATEGORY_ID);
  assert.equal(items[0].category_name, 'Restritos (18+)');
});

test('resolveSaimoSources: restritos nasce desligado, resto ligado', () => {
  assert.deepEqual(resolveSaimoSources(undefined), {
    canais: true,
    radios: true,
    restritos: false,
    vod: true,
  });
  assert.equal(resolveSaimoSources({ restritos: true }).restritos, true);
  assert.equal(resolveSaimoSources({ canais: false }).canais, false);
});

test('planSaimoTextFetches não inclui restritos desligado', () => {
  const urls = planSaimoTextFetches(resolveSaimoSources(undefined));
  assert.ok(urls.some((u) => u.endsWith('/catalogo.txt')));
  assert.ok(urls.some((u) => u.endsWith('/canais.txt')));
  assert.ok(urls.some((u) => u.endsWith('/radios.txt')));
  assert.ok(!urls.some((u) => u.includes('restritos')));
  const comRestritos = planSaimoTextFetches(resolveSaimoSources({ restritos: true }));
  assert.ok(comRestritos.some((u) => u.endsWith('/restritos.txt')));
});

test('loadSaimoCatalogs não baixa restritos desligado nem VOD desligado', async () => {
  const fetched: string[] = [];
  let vodCalls = 0;
  const result = await loadSaimoCatalogs({ vod: false }, '', '', {
    fetchText: async (url) => {
      fetched.push(url);
      if (url.endsWith('catalogo.txt')) return CATALOGO;
      if (url.endsWith('canais.txt')) return CANAIS_RESERVA;
      if (url.endsWith('radios.txt'))
        return 'Rádio Exemplo|https://stream.exemplo.test/radio|';
      throw new Error(`não devia buscar ${url}`);
    },
    fetchVod: async () => {
      vodCalls += 1;
      return { movies: [], series: [], categories: [], errors: [] };
    },
  });
  assert.ok(!fetched.some((u) => u.includes('restritos')));
  assert.equal(vodCalls, 0);
  assert.equal(result.counts.canais, 3);
  assert.equal(result.counts.radios, 1);
  assert.equal(result.counts.restritos, 0);
  assert.match(result.catalogs.filmes.error || '', /desligados/);
  // Rádios entram em Ao vivo com categoria própria.
  assert.ok(
    result.catalogs.canais.categories.some((c) => c.category_id === RADIOS_CATEGORY_ID)
  );
});

test('loadSaimoCatalogs com tudo ligado conta filmes e séries do VOD', async () => {
  const result = await loadSaimoCatalogs({ restritos: true }, '', '', {
    fetchText: async (url) => {
      if (url.endsWith('catalogo.txt')) return CATALOGO;
      if (url.endsWith('canais.txt')) return '';
      if (url.endsWith('radios.txt')) return '';
      if (url.endsWith('restritos.txt'))
        return 'canal: Adulto\nfonte: https://cdn.exemplo.test/a/index.m3u8\n';
      throw new Error(url);
    },
    fetchVod: async () => ({
      movies: [{ name: 'Filme Exemplo' }],
      series: [{ name: 'Série Exemplo' }],
      categories: [],
      errors: [],
    }),
  });
  assert.equal(result.counts.restritos, 1);
  assert.equal(result.counts.filmes, 1);
  assert.equal(result.counts.series, 1);
  assert.equal(result.catalogs.filmes.error, null);
});

test('channelMode primary não busca canais.txt no arranque; reserva mescla depois', async () => {
  const fetched: string[] = [];
  const result = await loadSaimoCatalogs({ vod: false }, '', '', {
    channelMode: 'primary',
    fetchText: async (url) => {
      fetched.push(url);
      if (url.endsWith('catalogo.txt')) return CATALOGO;
      if (url.endsWith('radios.txt'))
        return 'Rádio Exemplo|https://stream.exemplo.test/radio|';
      throw new Error(`não devia buscar ${url} na fase 1`);
    },
    fetchVod: async () => ({ movies: [], series: [], categories: [], errors: [] }),
  });
  assert.ok(!fetched.some((u) => u.endsWith('canais.txt')));
  assert.equal(result.counts.canais, 2);

  // Segundo plano: a reserva traz fonte extra da Band + canal novo (SBT),
  // sem mexer nas rádios nem duplicar URLs.
  const reserve = await loadSaimoReserveChannels('', async (url) => {
    assert.ok(url.endsWith('canais.txt'));
    return CANAIS_RESERVA;
  });
  assert.ok(reserve);
  const mergedItems = mergeReserveIntoChannelItems(result.catalogs.canais.items, reserve);
  const band = mergedItems.find((i) => i.name === 'Band');
  assert.ok(band);
  const urls = (band.santstv_sources || []).map((src) => src.url);
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(urls.some((u) => u.includes('reserva.exemplo.test')));
  assert.ok(mergedItems.some((i) => i.name === 'SBT'));
  assert.ok(mergedItems.some((i) => i.category_id === RADIOS_CATEGORY_ID));
});

test('channelMode primary cai para a reserva se o catalogo falhar', async () => {
  const result = await loadSaimoCatalogs({ vod: false, radios: false }, '', '', {
    channelMode: 'primary',
    fetchText: async (url) => {
      if (url.endsWith('catalogo.txt')) throw new Error('host bloqueado');
      if (url.endsWith('canais.txt')) return CANAIS_RESERVA;
      throw new Error(url);
    },
    fetchVod: async () => ({ movies: [], series: [], categories: [], errors: [] }),
  });
  assert.equal(result.counts.canais, 2);
});
