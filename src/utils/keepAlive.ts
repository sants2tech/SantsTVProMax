// ---------------------------------------------------------------------------
// SantsTV Pro Max — transição instantânea de abas (keep-alive)
//
// Problema: cada troca de aba desmontava a vista anterior e remontava a
// nova do zero ({view === 'x' && ...} no App). Voltar a uma aba reconstruía
// centenas de cards/linhas, re-decodificava as imagens já carregadas (flash
// da capa gerada), perdia a posição de scroll e o filtro escolhido — a
// transição parecia lenta mesmo sem rede nem animação envolvidas.
//
// Solução: as abas de conteúdo, depois da primeira visita, ficam montadas e
// apenas ocultas (display:none + aria-hidden). Trocar de aba passa a ser só
// mostrar/ocultar: sem remontagem, sem re-decodificar imagens, com scroll e
// filtro preservados. A navegação espacial (useTVKeyboardNavigation) já
// exclui elementos display:none/aria-hidden dos candidatos a foco, e o Tab
// nativo também ignora display:none — vistas ocultas nunca capturam foco.
//
// Vistas de formulário (search/addons/perfil/configuracoes) continuam a
// montar sob demanda, como antes: o estado a meio de preencher não deve
// sobreviver escondido entre visitas.
// ---------------------------------------------------------------------------

import type { NavView } from '../types/media';

/** Abas de conteúdo que ficam montadas depois da primeira visita. */
export const KEEP_ALIVE_VIEWS: readonly NavView[] = [
  'inicio',
  'canais',
  'radios',
  'filmes',
  'series',
  'esportes',
  'favoritos',
  'historico',
];

const KEEP_ALIVE_SET: ReadonlySet<NavView> = new Set(KEEP_ALIVE_VIEWS);

export function isKeepAliveView(view: NavView): boolean {
  return KEEP_ALIVE_SET.has(view);
}

/**
 * Marca uma aba como visitada. Devolve o MESMO conjunto quando a aba já
 * estava visitada (ou não é keep-alive), para não disparar re-render à toa
 * em cada troca de aba.
 */
export function markViewVisited(
  visited: ReadonlySet<NavView>,
  view: NavView
): ReadonlySet<NavView> {
  if (!isKeepAliveView(view) || visited.has(view)) return visited;
  const next = new Set(visited);
  next.add(view);
  return next;
}

/**
 * Uma vista keep-alive renderiza a partir da primeira visita e nunca mais
 * desmonta; as restantes renderizam só quando são a aba ativa.
 */
export function shouldRenderView(
  view: NavView,
  activeView: NavView,
  visited: ReadonlySet<NavView>
): boolean {
  if (view === activeView) return true;
  return isKeepAliveView(view) && visited.has(view);
}

/** Vista montada mas fora de cena: oculta sem desmontar. */
export function isViewHidden(view: NavView, activeView: NavView): boolean {
  return view !== activeView;
}

// --- Paginação de listas pesadas (guia de canais) ---------------------------
// O guia renderizava os 386 canais de uma vez na primeira visita. Com
// páginas, a primeira montagem é leve e o resto entra ao rolar — o mesmo
// padrão que o MediaGrid já usa (48 cards + sentinela).

export const GUIDE_PAGE_SIZE = 60;

/** Quantas linhas mostrar a seguir ao pedir mais (nunca além do total). */
export function nextVisibleCount(
  current: number,
  total: number,
  pageSize: number = GUIDE_PAGE_SIZE
): number {
  if (total <= 0) return 0;
  return Math.min(total, Math.max(pageSize, current + pageSize));
}

/** Fatia visível de uma lista paginada. */
export function visibleSlice<T>(items: readonly T[], visibleCount: number): T[] {
  if (visibleCount >= items.length) return items.slice();
  return items.slice(0, Math.max(0, visibleCount));
}
