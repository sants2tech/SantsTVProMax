import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GUIDE_PAGE_SIZE,
  isKeepAliveView,
  isViewHidden,
  markViewVisited,
  nextVisibleCount,
  shouldRenderView,
  visibleSlice,
} from './keepAlive';
import type { NavView } from '../types/media';

test('abas de conteúdo são keep-alive; formulários montam sob demanda', () => {
  for (const view of [
    'inicio',
    'canais',
    'radios',
    'filmes',
    'series',
    'esportes',
    'favoritos',
    'historico',
  ] as NavView[]) {
    assert.equal(isKeepAliveView(view), true, view);
  }
  for (const view of ['search', 'addons', 'perfil', 'configuracoes'] as NavView[]) {
    assert.equal(isKeepAliveView(view), false, view);
  }
});

test('vista keep-alive visitada continua montada (oculta) ao trocar de aba', () => {
  let visited: ReadonlySet<NavView> = new Set(['inicio']);
  // Primeira visita a Canais: monta.
  assert.equal(shouldRenderView('canais', 'canais', visited), true);
  visited = markViewVisited(visited, 'canais');
  // Volta ao Início: Canais continua montado, apenas oculto — sem remontar
  // as 386 linhas do guia nem re-decodificar as logos.
  assert.equal(shouldRenderView('canais', 'inicio', visited), true);
  assert.equal(isViewHidden('canais', 'inicio'), true);
  assert.equal(isViewHidden('inicio', 'inicio'), false);
  // Aba keep-alive nunca visitada não monta escondida (primeira visita leve).
  assert.equal(shouldRenderView('filmes', 'inicio', visited), false);
  // Formulário fora da aba ativa nunca fica montado.
  assert.equal(shouldRenderView('configuracoes', 'inicio', visited), false);
  assert.equal(shouldRenderView('configuracoes', 'configuracoes', visited), true);
});

test('markViewVisited é idempotente e devolve o mesmo conjunto sem mudança', () => {
  const visited: ReadonlySet<NavView> = new Set(['inicio']);
  assert.equal(markViewVisited(visited, 'inicio'), visited);
  assert.equal(markViewVisited(visited, 'search'), visited);
  const next = markViewVisited(visited, 'series');
  assert.notEqual(next, visited);
  assert.equal(next.has('series'), true);
  assert.equal(visited.has('series'), false);
});

test('paginação do guia: primeira página leve, cresce até ao total', () => {
  assert.equal(GUIDE_PAGE_SIZE, 60);
  assert.equal(nextVisibleCount(60, 386), 120);
  assert.equal(nextVisibleCount(360, 386), 386);
  assert.equal(nextVisibleCount(386, 386), 386);
  assert.equal(nextVisibleCount(60, 0), 0);
  assert.equal(nextVisibleCount(0, 10), 10);
});

test('visibleSlice corta na página sem mutar a lista original', () => {
  const rows = Array.from({ length: 386 }, (_, i) => i);
  assert.equal(visibleSlice(rows, 60).length, 60);
  assert.equal(visibleSlice(rows, 386).length, 386);
  assert.equal(visibleSlice(rows, 999).length, 386);
  assert.equal(rows.length, 386);
});
