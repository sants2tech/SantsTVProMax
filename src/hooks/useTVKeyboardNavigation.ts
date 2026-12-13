import { useEffect } from 'react';
import {
  findBestDirectionalCandidate,
  hasHiddenClassMarker,
  isEditableElement,
  isOkKey,
  mapRemoteDirection,
  shouldCoalesceKeyRepeat,
  shouldLetElementHandleArrow,
  type FocusCandidate,
  type NavDirection,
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

// Último elemento focado por navegação: quando o foco se perde (elemento
// desmontado/oculto, clique no fundo), a próxima seta retoma daí em vez
// de saltar para o primeiro elemento da página.
let lastFocusedElement: HTMLElement | null = null;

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
  lastFocusedElement = el;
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

  if (!activeInScope) {
    // Retomar do último foco conhecido quando ele ainda existe e está
    // visível neste âmbito; senão, autofocus declarado; senão o
    // elemento mais próximo do canto de entrada da direção pedida.
    if (
      lastFocusedElement &&
      scope.contains(lastFocusedElement) &&
      isElementEffectivelyVisible(lastFocusedElement)
    ) {
      focusElementForTV(lastFocusedElement);
      return true;
    }
    const auto = scope.querySelector<HTMLElement>('[data-tv-autofocus="true"]');
    if (auto && isElementEffectivelyVisible(auto)) {
      focusElementForTV(auto);
      return true;
    }
    const sorted = [...candidates].sort((a, b) => {
      const ay = a.rect.top;
      const by = b.rect.top;
      if (Math.abs(ay - by) > 8) return direction === 'up' ? by - ay : ay - by;
      return direction === 'left' ? b.rect.left - a.rect.left : a.rect.left - b.rect.left;
    });
    focusElementForTV(sorted[0].item);
    return true;
  }

  const curRect = activeInScope.getBoundingClientRect();
  const filtered = candidates.filter((c) => c.item !== activeInScope);
  const next = findBestDirectionalCandidate(
    {
      left: curRect.left,
      top: curRect.top,
      right: curRect.right,
      bottom: curRect.bottom,
      width: curRect.width,
      height: curRect.height,
    },
    filtered,
    direction,
    { currentIsSecondary: activeInScope.dataset.navSecondary === 'true' }
  );

  if (next) {
    focusElementForTV(next);
    return true;
  }
  return false;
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

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;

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
    return () => {
      clearPending();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);
}
