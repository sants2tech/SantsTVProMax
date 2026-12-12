import assert from 'node:assert/strict';
import test from 'node:test';
import type { MediaItem } from '../types/media';
import {
  insertNavItemAfter,
  isAdultosTabVisible,
  isRestritoId,
  isRestritoItem,
  restritoItems,
  withoutRestritos,
} from './adultos';
import { RESTRITOS_CATEGORY_ID } from './saimoList';

const publico: MediaItem = {
  stream_id: 'saimo:globo',
  name: 'Globo',
  category_id: 'abertos',
  category_ids: ['abertos'],
  _view: 'canais',
};
const restrito: MediaItem = {
  stream_id: 'saimo-restrito:canal-x',
  name: 'Canal X',
  category_id: RESTRITOS_CATEGORY_ID,
  category_ids: [RESTRITOS_CATEGORY_ID],
  _view: 'canais',
};
const restritoSoCategoria: MediaItem = {
  stream_id: 'outro-id',
  name: 'Canal Y',
  category_ids: [RESTRITOS_CATEGORY_ID],
  _view: 'canais',
};

test('aba Adultos só aparece com Restritos ligado na lista Saimo', () => {
  assert.equal(isAdultosTabVisible(null), false);
  assert.equal(isAdultosTabVisible({ sourceKind: 'saimo' }), false);
  assert.equal(
    isAdultosTabVisible({
      sourceKind: 'saimo',
      saimoSources: { canais: true, radios: true, restritos: false, vod: true },
    }),
    false
  );
  assert.equal(
    isAdultosTabVisible({
      sourceKind: 'saimo',
      saimoSources: { canais: true, radios: true, restritos: true, vod: true },
    }),
    true
  );
  // Sem sourceKind guardado a lista padrão é a Saimo.
  assert.equal(
    isAdultosTabVisible({
      saimoSources: { canais: true, radios: true, restritos: true, vod: true },
    }),
    true
  );
  // Outra fonte da lista não tem Restritos nem aba, mesmo com o
  // interruptor guardado ligado.
  for (const sourceKind of ['stremio', 'kodi', 'xtream', 'm3u'] as const) {
    assert.equal(
      isAdultosTabVisible({
        sourceKind,
        saimoSources: { canais: true, radios: true, restritos: true, vod: true },
      }),
      false
    );
  }
});

test('isRestritoItem reconhece categoria única e id reetiquetado', () => {
  assert.equal(isRestritoItem(restrito), true);
  assert.equal(isRestritoItem(restritoSoCategoria), true);
  assert.equal(isRestritoItem(publico), false);
  assert.equal(isRestritoItem(null), false);
  assert.equal(isRestritoId('saimo-restrito:canal-x'), true);
  assert.equal(isRestritoId('saimo:globo'), false);
});

test('restritos não vazam para as listas públicas e vivem só em Adultos', () => {
  const todos = [publico, restrito, restritoSoCategoria];
  assert.deepEqual(withoutRestritos(todos), [publico]);
  assert.deepEqual(restritoItems(todos), [restrito, restritoSoCategoria]);
  assert.deepEqual(withoutRestritos([]), []);
  assert.deepEqual(restritoItems([]), []);
});

test('menu ganha Adultos depois de Rádios só quando a aba está visível', () => {
  const nav = [{ view: 'inicio' }, { view: 'canais' }, { view: 'radios' }, { view: 'esportes' }];
  const adultos = { view: 'adultos' };
  assert.deepEqual(
    insertNavItemAfter(nav, adultos, 'radios', true).map((i) => i.view),
    ['inicio', 'canais', 'radios', 'adultos', 'esportes']
  );
  assert.deepEqual(
    insertNavItemAfter(nav, adultos, 'radios', false).map((i) => i.view),
    ['inicio', 'canais', 'radios', 'esportes']
  );
});
