import { useEffect } from 'react';
import {
  clampNavIndex,
  findBestDirectionalCandidate,
  hasHiddenClassMarker,
  isBackKey,
  isEditableElement,
  isOkKey,
  isSameRow,
  mapRemoteDirection,
  pickColumnCandidate,
  pickNavEntryIndex,
  pickRemembered,
  shouldCoalesceKeyRepeat,
  shouldLetElementHandleArrow,
  type FocusCandidate,
  type NavDirection,
  type TvNavZone,
} from '../utils/spatialNav';
import { isLegacyTv } from '../utils/legacyTv';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled]):not([tabindex="-1"])',
  'a[href]:not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(',');

function getActiveScope(): HTMLElement {
  const modals = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
  );
  if (modals.length > 0) {
    return modals[modals.length - 1];
  }
  return document.body;
}

/**
 * Visibilidade barata, sem getComputedStyle: sobe os ancestrais só a ler
 * atributos/classes (hidden, aria-hidden, marcadores Tailwind de HUD
 * auto-oculto/vista keep-alive oculta, style inline). A versão anterior
 * fazia getComputedStyle em cada ancestral de cada focável do body —
 * incluindo abas ocultas com grelhas enormes — a cada seta, e a seleção
 * travava em CPU fraca. Display:none de um ancestral apanha-se pelo
 * rect 0x0 no fim.
 */
function effectiveViewportWidth(): number {
  // TV legacy: o layout é forçado para TV (barra lateral visível, sem
  // barras móveis) mesmo se um shell antigo der largura < md; resolver
  // as variantes responsivas como ecrã largo para a sidebar ser focável.
  return isLegacyTv ? Math.max(window.innerWidth, 1024) : window.innerWidth;
}

function isElementEffectivelyVisible(
  el: HTMLElement,
  viewportWidth: number = effectiveViewportWidth()
): boolean {
  if ((el as HTMLButtonElement).disabled || el.hasAttribute('disabled')) return false;
  let node: HTMLElement | null = el;
  while (node && node !== document.body) {
    if (node.hidden) return false;
    if (node.getAttribute('aria-hidden') === 'true') return false;
    if (hasHiddenClassMarker(node.className, viewportWidth)) return false;
    const inline = node.style;
    if (inline && (inline.display === 'none' || inline.visibility === 'hidden')) return false;
    node = node.parentElement;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 1 && rect.height > 1;
}

function isCheaplyVisible(el: HTMLElement, viewportWidth: number): boolean {
  // Sem rect: para filtrar candidatos antes da passagem de geometria.
  if ((el as HTMLButtonElement).disabled || el.hasAttribute('disabled')) return false;
  let node: HTMLElement | null = el;
  while (node && node !== document.body) {
    if (node.hidden) return false;
    if (node.getAttribute('aria-hidden') === 'true') return false;
    if (hasHiddenClassMarker(node.className, viewportWidth)) return false;
    const inline = node.style;
    if (inline && (inline.display === 'none' || inline.visibility === 'hidden')) return false;
    node = node.parentElement;
  }
  return true;
}

// Memória de foco estilo Netflix/YouTube TV, barata (refs, sem
// re-render): último focado geral, último conteúdo (para voltar da
// barra lateral exatamente onde estava), último por aba e último
// cartão por trilho. Quando o foco se perde (elemento desmontado/
// oculto, troca de aba, fechar detalhe/player), recupera para o
// vizinho lógico lembrado, nunca para o body/sem seleção.
let lastFocusedElement: HTMLElement | null = null;
let lastContentElement: HTMLElement | null = null;
const lastContentByView = new Map<string, HTMLElement>();
const lastByRail = new WeakMap<HTMLElement, HTMLElement>();
let lastInputModality: 'keyboard' | 'pointer' = 'keyboard';
let pointerInteracted = false;
let ringElement: HTMLElement | null = null;
let navFocusToken = 0;

function zoneOf(el: HTMLElement): TvNavZone {
  const nav = el.closest<HTMLElement>('[data-tv-nav]');
  const zone = nav?.dataset.tvNav;
  if (zone === 'sidebar' || zone === 'bottombar' || zone === 'topbar') return zone;
  if (el.closest('[data-tv-content]')) return 'content';
  return 'other';
}

function railOf(el: HTMLElement): HTMLElement | null {
  return el.closest<HTMLElement>('[data-tv-rail]');
}

function currentViewName(): string | null {
  return document.querySelector<HTMLElement>('[data-tv-content]')?.dataset.tvView ?? null;
}

function recordFocus(el: HTMLElement, showRing: boolean): void {
  lastFocusedElement = el;
  if (zoneOf(el) === 'content') {
    lastContentElement = el;
    const view = currentViewName();
    if (view) lastContentByView.set(view, el);
    const rail = railOf(el);
    if (rail) lastByRail.set(rail, el);
  }
  if (ringElement && ringElement !== el) {
    ringElement.classList.remove('sants-focus-ring');
    ringElement = null;
  }
  if (showRing) {
    el.classList.add('sants-focus-ring');
    ringElement = el;
  }
}

function hasClassToken(el: HTMLElement, token: string): boolean {
  return typeof el.className === 'string' && el.className.split(/\s+/).includes(token);
}

function getHorizontalScrollContainer(el: HTMLElement): HTMLElement | null {
  let parent = el.parentElement;
  while (parent && parent !== document.body) {
    if (hasClassToken(parent, 'overflow-x-auto') || hasClassToken(parent, 'overflow-x-scroll')) {
      return parent.scrollWidth > parent.clientWidth + 4 ? parent : null;
    }
    parent = parent.parentElement;
  }
  return null;
}

function getVerticalScrollContainer(el: HTMLElement): HTMLElement | null {
  let parent = el.parentElement;
  while (parent && parent !== document.body) {
    if (hasClassToken(parent, 'overflow-y-auto') || hasClassToken(parent, 'overflow-y-scroll')) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

function collectCandidates(
  scope: HTMLElement,
  activeInScope: HTMLElement | null
): FocusCandidate<HTMLElement>[] {
  const nodes = Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  const viewportWidth = effectiveViewportWidth();
  const out: FocusCandidate<HTMLElement>[] = [];
  // Rect dos contentores horizontais em cache nesta tecla: trilhos têm
  // muitos cartões e o rect do contentor é o mesmo para todos.
  const containerRects = new Map<HTMLElement, DOMRect>();

  for (const el of nodes) {
    // Primeiro o filtro barato: abas keep-alive ocultas e HUD invisível
    // saem sem tocar em layout. Só depois o rect (geometria).
    if (!isCheaplyVisible(el, viewportWidth)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) continue;

    // If entering a horizontally scrollable rail/strip from outside, skip cards currently scrolled off-screen
    // so D-pad lands on the visible card in view rather than behind the sidebar or off the right edge.
    const hScroll = getHorizontalScrollContainer(el);
    if (hScroll && (!activeInScope || !hScroll.contains(activeInScope))) {
      let cRect = containerRects.get(hScroll);
      if (!cRect) {
        cRect = hScroll.getBoundingClientRect();
        containerRects.set(hScroll, cRect);
      }
      if (rect.right < cRect.left + 8 || rect.left > cRect.right - 8) {
        continue;
      }
    }

    out.push({
      item: el,
      isSecondary: el.dataset.navSecondary === 'true',
      zone: zoneOf(el),
      rail: railOf(el) ?? undefined,
      rect: {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      },
    });
  }
  return out;
}

export function focusElementForTV(el: HTMLElement | null | undefined): void {
  if (!el) return;
  lastInputModality = 'keyboard';
  recordFocus(el, true);
  el.focus({ preventScroll: true });
  // Scroll manual e mínimo: só mexe nos contentores conhecidos e só o
  // preciso para revelar o selecionado com margem. scrollIntoView a
  // cada foco rolava todos os ancestrais (incl. saltos verticais quando
  // o cartão já estava visível) e lutava com o scroll-smooth do trilho.
  try {
    const rect = el.getBoundingClientRect();
    const hScroll = getHorizontalScrollContainer(el);
    if (hScroll) {
      const cRect = hScroll.getBoundingClientRect();
      const margin = 24;
      if (rect.left < cRect.left + margin) {
        hScroll.scrollLeft -= cRect.left + margin - rect.left;
      } else if (rect.right > cRect.right - margin) {
        hScroll.scrollLeft += rect.right - (cRect.right - margin);
      }
    }
    const vScroll = getVerticalScrollContainer(el);
    if (vScroll) {
      const cRect = vScroll.getBoundingClientRect();
      // Margem para cabeçalho/barra inferior não taparem o selecionado.
      const topMargin = 96;
      const bottomMargin = 96;
      if (rect.top < cRect.top + topMargin) {
        vScroll.scrollTop -= cRect.top + topMargin - rect.top;
      } else if (rect.bottom > cRect.bottom - bottomMargin) {
        vScroll.scrollTop += rect.bottom - (cRect.bottom - bottomMargin);
      }
      return;
    }
    if (hScroll) return;
    el.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
  } catch {
    try {
      el.scrollIntoView();
    } catch {
      // Sem scroll: o foco já está no elemento.
    }
  }
}

function navItems(
  zone: TvNavZone,
  candidates: FocusCandidate<HTMLElement>[]
): FocusCandidate<HTMLElement>[] {
  return candidates.filter((c) => c.zone === zone && c.item.dataset.tvNavItem);
}

function contentCandidates(
  candidates: FocusCandidate<HTMLElement>[]
): FocusCandidate<HTMLElement>[] {
  return candidates.filter((c) => c.zone === 'content');
}

function firstContentCandidate(
  candidates: FocusCandidate<HTMLElement>[]
): HTMLElement | null {
  const content = contentCandidates(candidates);
  const primary = content.filter((c) => !c.isSecondary);
  const pool = primary.length ? primary : content;
  if (!pool.length) return null;
  return [...pool].sort((a, b) => {
    if (Math.abs(a.rect.top - b.rect.top) > 8) return a.rect.top - b.rect.top;
    return a.rect.left - b.rect.left;
  })[0].item;
}

/**
 * Voltar ao conteúdo (da barra lateral/inferior, ao abrir uma aba com
 * OK, ou recuperar foco perdido): último elemento focado nessa aba,
 * senão o autofocus declarado (botão principal do herói), senão o
 * primeiro elemento útil da vista.
 */
function focusReturnContent(
  candidates?: FocusCandidate<HTMLElement>[],
  targetView?: string
): boolean {
  const all = candidates ?? collectCandidates(document.body, null);
  const content = contentCandidates(all);
  if (!content.length) return false;
  const items = content.map((c) => c.item);
  const view = targetView ?? currentViewName();
  const remembered =
    pickRemembered(view ? lastContentByView.get(view) : null, items) ??
    pickRemembered(lastContentElement, items);
  if (remembered) {
    focusElementForTV(remembered);
    return true;
  }
  const auto = content.find((c) => c.item.dataset.tvAutofocus === 'true');
  if (auto) {
    focusElementForTV(auto.item);
    return true;
  }
  const first = firstContentCandidate(all);
  if (first) {
    focusElementForTV(first);
    return true;
  }
  return false;
}

/** Entrar na navegação principal: foca o item da aba ativa. */
function focusNavEntry(
  zone: TvNavZone,
  candidates: FocusCandidate<HTMLElement>[]
): boolean {
  const items = navItems(zone, candidates);
  if (!items.length) return false;
  const ariaIndex = items.findIndex((c) => c.item.getAttribute('aria-current') === 'page');
  const index =
    ariaIndex >= 0
      ? ariaIndex
      : pickNavEntryIndex(
          items.map((c) => c.item.dataset.tvNavItem),
          currentViewName()
        );
  if (index < 0) return false;
  focusElementForTV(items[index].item);
  return true;
}

/**
 * Foco inicial pós-splash estilo app de TV: seleção já visível no
 * botão principal do herói/primeiro cartão. Não rouba foco de quem já
 * está a usar mouse/toque nem de modal/player aberto.
 */
export function focusInitialContent(): boolean {
  if (getActiveScope() !== document.body) return false;
  if (pointerInteracted && lastInputModality === 'pointer') return false;
  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body && isElementEffectivelyVisible(active)) return false;
  return focusReturnContent();
}

function scheduleFocusContentAfterNav(targetView: string): void {
  const token = ++navFocusToken;
  const expected = targetView === 'adultos' ? targetView : targetView;
  for (const delay of [0, 60, 160, 350, 700]) {
    window.setTimeout(() => {
      if (token !== navFocusToken) return;
      const active = document.activeElement as HTMLElement | null;
      const activeZone =
        active && active !== document.body ? zoneOf(active) : null;
      // Utilizador já mexeu para o conteúdo: não lutar com ele.
      if (activeZone === 'content' && active && isElementEffectivelyVisible(active)) {
        navFocusToken += 1;
        return;
      }
      const viewNow = currentViewName();
      if (viewNow !== expected && !(expected === 'adultos' && viewNow === 'inicio')) return;
      if (focusReturnContent(undefined, viewNow ?? expected)) {
        navFocusToken += 1;
      }
    }, delay);
  }
}

export function moveFocusInDirection(direction: NavDirection): boolean {
  const scope = getActiveScope();
  const rawActive = document.activeElement as HTMLElement | null;
  const activeInScope =
    rawActive &&
    rawActive !== document.body &&
    scope.contains(rawActive) &&
    isElementEffectivelyVisible(rawActive)
      ? rawActive
      : null;

  const candidates = collectCandidates(scope, activeInScope);
  if (!candidates.length) return false;

  // Modal/player/detalhe: âmbito fechado, geometria pura como antes.
  if (scope !== document.body) {
    if (!activeInScope) {
      if (
        lastFocusedElement &&
        scope.contains(lastFocusedElement) &&
        isElementEffectivelyVisible(lastFocusedElement)
      ) {
        focusElementForTV(lastFocusedElement);
        return true;
      }
      const auto = scope.querySelector<HTMLElement>(
        '[data-tv-autofocus="true"], [data-player-primary="true"]'
      );
      if (auto && isElementEffectivelyVisible(auto)) {
        focusElementForTV(auto);
        return true;
      }
      const sorted = [...candidates].sort((a, b) => {
        if (Math.abs(a.rect.top - b.rect.top) > 8) return a.rect.top - b.rect.top;
        return a.rect.left - b.rect.left;
      });
      focusElementForTV(sorted[0].item);
      return true;
    }
    const curRect = activeInScope.getBoundingClientRect();
    const next = findBestDirectionalCandidate(
      {
        left: curRect.left,
        top: curRect.top,
        right: curRect.right,
        bottom: curRect.bottom,
        width: curRect.width,
        height: curRect.height,
      },
      candidates.filter((c) => c.item !== activeInScope),
      direction,
      { currentIsSecondary: activeInScope.dataset.navSecondary === 'true' }
    );
    if (next) focusElementForTV(next);
    return true;
  }

  // Sem foco válido (perdeu-se/desmontou/trocou de aba): recuperar
  // para o conteúdo lembrado em vez de saltar para o canto da página.
  if (!activeInScope) {
    if (focusReturnContent(candidates)) return true;
    return focusNavEntry('sidebar', candidates) || focusNavEntry('bottombar', candidates);
  }

  const zone = zoneOf(activeInScope);
  const curRect = activeInScope.getBoundingClientRect();
  const cur = {
    left: curRect.left,
    top: curRect.top,
    right: curRect.right,
    bottom: curRect.bottom,
    width: curRect.width,
    height: curRect.height,
  };
  const geometric = (
    pool: FocusCandidate<HTMLElement>[],
    dir: NavDirection
  ): FocusCandidate<HTMLElement> | null => {
    const item = findBestDirectionalCandidate(
      cur,
      pool.filter((c) => c.item !== activeInScope),
      dir,
      { currentIsSecondary: activeInScope.dataset.navSecondary === 'true' }
    );
    return item ? pool.find((c) => c.item === item) ?? null : null;
  };

  // --- Barra lateral: cima/baixo um a um com pontas a parar,
  // esquerda não faz nada, direita volta ao último conteúdo focado.
  if (zone === 'sidebar') {
    if (direction === 'left') return true;
    if (direction === 'right') {
      focusReturnContent(candidates);
      return true;
    }
    const items = navItems('sidebar', candidates);
    const index = items.findIndex((c) => c.item === activeInScope);
    const nextIndex = clampNavIndex(index, direction === 'down' ? 1 : -1, items.length);
    if (nextIndex >= 0) focusElementForTV(items[nextIndex].item);
    return true;
  }

  // --- Barra inferior móvel: esquerda/direita um a um com pontas a
  // parar, baixo não faz nada, cima volta ao último conteúdo focado.
  if (zone === 'bottombar') {
    if (direction === 'down') return true;
    if (direction === 'up') {
      focusReturnContent(candidates);
      return true;
    }
    const items = navItems('bottombar', candidates);
    const index = items.findIndex((c) => c.item === activeInScope);
    const nextIndex = clampNavIndex(index, direction === 'right' ? 1 : -1, items.length);
    if (nextIndex >= 0) focusElementForTV(items[nextIndex].item);
    return true;
  }

  // --- Topbar móvel: idem, baixo volta ao conteúdo.
  if (zone === 'topbar') {
    if (direction === 'up') return true;
    if (direction === 'down') {
      focusReturnContent(candidates);
      return true;
    }
    const items = navItems('topbar', candidates);
    const index = items.findIndex((c) => c.item === activeInScope);
    const nextIndex = clampNavIndex(index, direction === 'right' ? 1 : -1, items.length);
    if (nextIndex >= 0) focusElementForTV(items[nextIndex].item);
    return true;
  }

  if (zone === 'content') {
    const content = contentCandidates(candidates);

    if (direction === 'left') {
      // Só conta vizinho na mesma linha: diagonal para outra linha não
      // é "esquerda" — na borda da linha entra-se na barra lateral,
      // focando a aba ativa (estilo Netflix/YouTube TV).
      const sameRowLeft = content.filter(
        (c) =>
          c.item !== activeInScope &&
          c.rect.left + c.rect.width / 2 < cur.left + cur.width / 2 - 2 &&
          isSameRow(cur, c.rect)
      );
      const next = geometric(sameRowLeft, 'left');
      if (next) {
        focusElementForTV(next.item);
        return true;
      }
      if (focusNavEntry('sidebar', candidates)) return true;
      return true; // borda sem sidebar (celular): fica, sem salto
    }

    if (direction === 'right') {
      const next = geometric(content, 'right');
      if (next) focusElementForTV(next.item);
      return true;
    }

    // Cima/baixo entre trilhos/grelhas: geometria com memória de
    // coluna e de último cartão de cada trilho.
    const next = geometric(content, direction);
    if (next) {
      const nextRail = next.rail as HTMLElement | undefined;
      if (nextRail && nextRail !== railOf(activeInScope)) {
        const remembered = pickRemembered(
          lastByRail.get(nextRail),
          content.map((c) => c.item)
        );
        if (remembered && railOf(remembered) === nextRail) {
          focusElementForTV(remembered);
          return true;
        }
        const inRail = content.filter((c) => c.rail === nextRail && !c.isSecondary);
        const columnPick = pickColumnCandidate(cur.left + cur.width / 2, inRail);
        if (columnPick) {
          focusElementForTV(columnPick);
          return true;
        }
      }
      focusElementForTV(next.item);
      return true;
    }
    // Borda vertical do conteúdo: baixo chega à barra inferior
    // (celular), cima chega à topbar; em ecrã largo fica onde está.
    if (direction === 'down' && focusNavEntry('bottombar', candidates)) return true;
    if (direction === 'up' && focusNavEntry('topbar', candidates)) return true;
    return true;
  }

  // Fora das zonas conhecidas (ex.: aviso de sair): geometria geral.
  const next = geometric(candidates, direction);
  if (next) focusElementForTV(next.item);
  return true;
}

export function useTVKeyboardNavigation(): void {
  useEffect(() => {
    // Coalescência de key-repeat: no máximo um movimento pendente, com a
    // última direção; largar a tecla cancela o pendente para a seleção
    // não continuar a andar sozinha.
    let lastMoveAt = 0;
    let pendingDirection: NavDirection | null = null;
    let pendingTimer: number | null = null;

    const clearPending = () => {
      pendingDirection = null;
      if (pendingTimer !== null) {
        window.clearTimeout(pendingTimer);
        pendingTimer = null;
      }
    };

    const runMove = (direction: NavDirection) => {
      lastMoveAt = performance.now();
      moveFocusInDirection(direction);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (mapRemoteDirection(e)) clearPending();
    };

    // Memória de foco + modalidade: focusin regista onde o utilizador
    // está (conteúdo/aba/trilho); pointerdown marca mouse/toque para o
    // foco inicial/recuperação não lutarem com ele.
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target !== document.body) {
        recordFocus(target, lastInputModality === 'keyboard');
      }
    };
    const onPointerDown = () => {
      lastInputModality = 'pointer';
      pointerInteracted = true;
      navFocusToken += 1;
      if (ringElement) {
        ringElement.classList.remove('sants-focus-ring');
        ringElement = null;
      }
    };
    // Recuperação: elemento focado desmontou (fechar detalhe/player,
    // item de menu que desaparece) e o foco caiu para o body — volta
    // ao conteúdo lembrado, como nos apps de TV. Só em modalidade
    // teclado/controle e sem modal/splash aberto.
    const recoverFocusIfLost = () => {
      if (lastInputModality !== 'keyboard') return;
      if (getActiveScope() !== document.body) return;
      if (document.querySelector('[data-tv-splash="true"]')) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body && isElementEffectivelyVisible(active)) return;
      focusReturnContent();
    };
    const onFocusOut = () => {
      window.setTimeout(recoverFocusIfLost, 0);
    };
    // Troca de aba (Voltar/mouse/programática): se o foco ficou numa
    // vista agora oculta, recupera para o conteúdo da aba nova.
    const mainEl = document.querySelector<HTMLElement>('[data-tv-content]');
    const viewObserver =
      mainEl && typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            window.setTimeout(recoverFocusIfLost, 0);
          })
        : null;
    if (mainEl && viewObserver) {
      viewObserver.observe(mainEl, { attributes: true, attributeFilter: ['data-tv-view'] });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (mapRemoteDirection(e) || isOkKey(e) || isBackKey(e) || e.key === 'Tab') {
        lastInputModality = 'keyboard';
      }

      // OK num menu da navegação principal: abre a aba e leva o foco
      // para o conteúdo dela (último focado nela ou primeiro útil),
      // como Netflix/YouTube TV. Clique de mouse/toque não passa aqui
      // e não rouba foco.
      if (isOkKey(e) && !e.repeat) {
        const active = document.activeElement as HTMLElement | null;
        const navView = active?.dataset.tvNavItem;
        if (active && navView && zoneOf(active) !== 'content' && zoneOf(active) !== 'other') {
          e.preventDefault();
          active.click();
          scheduleFocusContentAfterNav(navView);
          return;
        }
      }

      // Quick search shortcut '/' on PC keyboard when not typing inside a field or modal
      if (e.key === '/' && !isEditableElement(document.activeElement)) {
        const scope = getActiveScope();
        if (scope === document.body) {
          const searchEl = document.getElementById('sants-search-input') as HTMLInputElement | null;
          if (searchEl && isElementEffectivelyVisible(searchEl)) {
            e.preventDefault();
            focusElementForTV(searchEl);
            return;
          }
        }
      }

      // Support Tab trapping inside open modals so keyboard/TV focus never escapes behind overlays
      if (e.key === 'Tab') {
        const scope = getActiveScope();
        if (scope !== document.body) {
          const active = document.activeElement as HTMLElement | null;
          const candidates = collectCandidates(scope, active);
          if (candidates.length > 0) {
            const first = candidates[0].item;
            const last = candidates[candidates.length - 1].item;
            if (!active || !scope.contains(active) || !isElementEffectivelyVisible(active)) {
              e.preventDefault();
              focusElementForTV(first);
              return;
            }
            if (e.shiftKey && active === first) {
              e.preventDefault();
              focusElementForTV(last);
              return;
            }
            if (!e.shiftKey && active === last) {
              e.preventDefault();
              focusElementForTV(first);
              return;
            }
          }
        }
        return;
      }

      // Remote OK/Select aliases that browsers don't always map to native button click (e.g. Android DPAD_CENTER 23)
      if (isOkKey(e) && e.key !== 'Enter') {
        const active = document.activeElement as HTMLElement | null;
        if (active && active !== document.body && !isEditableElement(active)) {
          e.preventDefault();
          active.click();
          return;
        }
      }

      const direction = mapRemoteDirection(e);
      if (!direction) return;

      const active = document.activeElement as HTMLElement | null;
      if (shouldLetElementHandleArrow(active, direction)) {
        return;
      }

      // Seta é sempre do controle/teclado: mesmo na borda (sem vizinho,
      // foco fica), impedir o scroll da página para a vista não saltar.
      if (document.activeElement !== document.body) {
        e.preventDefault();
      }
      if (shouldCoalesceKeyRepeat(e.repeat, lastMoveAt, performance.now())) {
        pendingDirection = direction;
        if (pendingTimer === null) {
          pendingTimer = window.setTimeout(() => {
            pendingTimer = null;
            const dir = pendingDirection;
            pendingDirection = null;
            if (dir) runMove(dir);
          }, 45);
        }
        return;
      }
      clearPending();
      runMove(direction);
      if (document.activeElement !== document.body) {
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('focusout', onFocusOut);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      clearPending();
      viewObserver?.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, []);
}
