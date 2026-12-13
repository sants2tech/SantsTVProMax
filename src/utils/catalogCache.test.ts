import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOG_CACHE_MAX_AGE_MS,
  CATALOG_CACHE_VERSION,
  catalogCacheKey,
  isCatalogCacheFresh,
  stripRestritosForCache,
} from './catalogCache';
import { RESTRITOS_CATEGORY_ID, RADIOS_CATEGORY_ID } from './saimoList';
import type { CatalogMap } from '../types/media';

function catalogsFixture(): CatalogMap {
  return {
    canais: {
      categories: [
        { category_id: 'aberta', category_name: 'TV Aberta', parent_id: 0 },
        { category_id: RADIOS_CATEGORY_ID, category_name: 'Rádios', parent_id: 0 },
        { category_id: RESTRITOS_CATEGORY_ID, category_name: 'Restritos (18+)', parent_id: 0 },
      ],
      items: [
        { name: 'Band', category_id: 'aberta' },
        { name: 'Rádio Exemplo', category_id: RADIOS_CATEGORY_ID },
        { name: 'Adulto Exemplo', category_id: RESTRITOS_CATEGORY_ID },
      ],
      loaded: true,
      error: null,
    },
    filmes: { categories: [], items: [], loaded: true, error: null },
    series: { categories: [], items: [], loaded: true, error: null },
    kids: { categories: [], items: [], loaded: true, error: null },
  };
}

test('stripRestritosForCache nunca guarda restritos nem a categoria', () => {
  const { categories, items } = stripRestritosForCache(catalogsFixture());
  assert.ok(!items.some((i) => String(i.category_id) === RESTRITOS_CATEGORY_ID));
  assert.ok(!categories.some((c) => String(c.category_id) === RESTRITOS_CATEGORY_ID));
  assert.equal(items.length, 2);
  assert.equal(categories.length, 2);
});

test('catalogCacheKey muda com a configuração da fonte', () => {
  const base = { channelsUrl: 'https://lista.exemplo.test/', canais: true, radios: true };
  assert.equal(catalogCacheKey(base), catalogCacheKey({ ...base, channelsUrl: 'https://lista.exemplo.test' }));
  assert.notEqual(catalogCacheKey(base), catalogCacheKey({ ...base, radios: false }));
  assert.notEqual(
    catalogCacheKey(base),
    catalogCacheKey({ ...base, channelsUrl: 'https://outra.exemplo.test/' })
  );
});

test('isCatalogCacheFresh exige versão, itens e idade máxima', () => {
  const now = 1_700_000_000_000;
  const entry = {
    version: CATALOG_CACHE_VERSION,
    savedAt: now - 60_000,
    categories: [],
    items: [{ name: 'Band' }],
  };
  assert.equal(isCatalogCacheFresh(entry, now), true);
  assert.equal(
    isCatalogCacheFresh({ ...entry, savedAt: now - CATALOG_CACHE_MAX_AGE_MS - 1 }, now),
    false
  );
  assert.equal(isCatalogCacheFresh({ ...entry, version: 999 }, now), false);
  assert.equal(isCatalogCacheFresh({ ...entry, items: [] }, now), false);
  assert.equal(isCatalogCacheFresh(null, now), false);
});
