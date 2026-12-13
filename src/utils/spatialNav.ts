export type NavDirection = 'up' | 'down' | 'left' | 'right';

export interface FocusRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface FocusCandidate<T = HTMLElement> {
  item: T;
  rect: FocusRect;
  isSecondary?: boolean;
  zone?: TvNavZone;
  rail?: unknown;
}

export interface DirectionalNavOptions {
  currentIsSecondary?: boolean;
}

/**
 * Modelo de controle estilo Netflix/YouTube TV (comportamento, não
 * visual): a navegação principal é uma zona própria. Entrar nela foca
 * o item da aba ATUAL, dentro dela as pontas param (sem saltar para o
 * conteúdo), e sair dela volta ao último elemento de conteúdo focado.
 * Estas funções puras decidem índices/escolhas; o hook trata do DOM.
 */
export type TvNavZone = 'sidebar' | 'bottombar' | 'topbar' | 'content' | 'other';

/** Índice de entrada na navegação: item da aba ativa, senão o primeiro. */
export function pickNavEntryIndex(
  itemViews: Array<string | null | undefined>,
  activeView: string | null | undefined
): number {
  if (!itemViews.length) return -1;
  const active = activeView ? itemViews.indexOf(activeView) : -1;
  return active >= 0 ? active : 0;
}

/**
 * Próximo índice dentro da navegação, com as pontas a parar: baixo
 * depois do último item (Configurações) e cima antes do primeiro
 * (Início) ficam onde estão, nunca saltam para o conteúdo.
 */
export function clampNavIndex(current: number, delta: number, count: number): number {
  if (count <= 0) return -1;
  if (current < 0) return delta >= 0 ? 0 : count - 1;
  return Math.min(count - 1, Math.max(0, current + delta));
}

/** Memória de retorno: o elemento lembrado se ainda existir, senão null. */
export function pickRemembered<T>(remembered: T | null | undefined, available: T[]): T | null {
  if (!remembered) return null;
  return available.includes(remembered) ? remembered : null;
}

/** Sobreposição vertical suficiente para serem "a mesma linha". */
export function isSameRow(a: FocusRect, b: FocusRect): boolean {
  const overlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return overlap >= Math.min(a.height, b.height) * 0.5;
}

/**
 * Memória de coluna ao descer/subir entre trilhos: entre candidatos da
 * linha de destino, o de centro horizontal mais próximo da coluna onde
 * o utilizador estava. Empates resolvem pela ordem dada (DOM).
 */
export function pickColumnCandidate<T>(
  columnCenterX: number,
  candidates: FocusCandidate<T>[]
): T | null {
  let best: T | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const centerX = candidate.rect.left + candidate.rect.width / 2;
    const distance = Math.abs(centerX - columnCenterX);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate.item;
    }
  }
  return best;
}

export interface KeyEventLike {
  key?: string;
  code?: string;
  keyCode?: number;
}

export function mapRemoteDirection(e: KeyEventLike): NavDirection | null {
  const k = e.key || '';
  const kc = e.keyCode ?? 0;

  if (k === 'ArrowUp' || k === 'Up' || k === 'DPAD_UP' || kc === 38 || kc === 19) return 'up';
  if (k === 'ArrowDown' || k === 'Down' || k === 'DPAD_DOWN' || kc === 40 || kc === 20) return 'down';
  if (k === 'ArrowLeft' || k === 'Left' || k === 'DPAD_LEFT' || kc === 37 || kc === 21) return 'left';
  if (k === 'ArrowRight' || k === 'Right' || k === 'DPAD_RIGHT' || kc === 39 || kc === 22) return 'right';

  return null;
}

export function isOkKey(e: KeyEventLike): boolean {
  const k = e.key || '';
  const code = e.code || '';
  const kc = e.keyCode ?? 0;
  return (
    k === 'Enter' ||
    k === 'Select' ||
    k === 'Accept' ||
    k === 'DPAD_CENTER' ||
    code === 'NumpadEnter' ||
    kc === 13 ||
    kc === 23
  );
}

export function isBackKey(e: KeyEventLike, insideTextInput = false): boolean {
  const k = e.key || '';
  const kc = e.keyCode ?? 0;
  if (
    k === 'Escape' ||
    k === 'GoBack' ||
    k === 'BrowserBack' ||
    k === 'XF86Back' ||
    kc === 10009 ||
    kc === 461 ||
    kc === 4
  ) {
    return true;
  }
  if (!insideTextInput && k === 'Backspace') {
    return true;
  }
  return false;
}

export function isEditableElement(el: Element | null | undefined): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea') return true;
  if (tag === 'input') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return ['text', 'email', 'password', 'search', 'url', 'tel', 'number'].includes(type);
  }
  return (el as HTMLElement).isContentEditable === true;
}

export function shouldLetElementHandleArrow(
  el: Element | null | undefined,
  direction: NavDirection
): boolean {
  if (!el) return false;
  if (el.getAttribute('data-spatial-pass') === 'true') {
    return false;
  }

  const tag = el.tagName.toLowerCase();
  if (tag === 'select') {
    return direction === 'up' || direction === 'down';
  }

  if (tag === 'textarea') {
    const ta = el as HTMLTextAreaElement;
    const val = ta.value || '';
    if (val.length === 0) return false;
    if (direction === 'left' && ta.selectionStart === 0 && ta.selectionEnd === 0) return false;
    if (direction === 'right' && ta.selectionStart === ta.selectionEnd && ta.selectionEnd === val.length) {
      return false;
    }
    return true;
  }

  if (tag === 'input') {
    const input = el as HTMLInputElement;
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (type === 'range') {
      return direction === 'left' || direction === 'right';
    }
    if (['text', 'email', 'password', 'search', 'url', 'tel', 'number'].includes(type)) {
      if (direction === 'up' || direction === 'down') {
        return false;
      }
      const val = input.value || '';
      if (val.length === 0) {
        return false;
      }
      try {
        const start = input.selectionStart;
        const end = input.selectionEnd;
        if (typeof start === 'number' && typeof end === 'number') {
          if (direction === 'left' && start === 0 && end === 0) return false;
          if (direction === 'right' && start === end && end >= val.length) return false;
        }
      } catch {
        // Inputs like type="email" or type="number" can throw or return null in some runtimes
      }
      return true;
    }
  }
  return false;
}

/**
 * Marcadores baratos de subárvore oculta (classes Tailwind que a app usa
 * para esconder vistas keep-alive e HUD auto-oculto). Verificar tokens de
 * classe evita getComputedStyle por ancestral por candidato — era esse
 * layout thrash, repetido a cada seta sobre o body inteiro (incluindo
 * abas ocultas com grelhas enormes), que fazia a seleção travar.
 *
 * ATENÇÃO às variantes responsivas: 'hidden md:flex' (barra lateral) está
 * VISÍVEL em ecrã médio/TV e escondido no celular; 'md:hidden' (topbar e
 * barra inferior móvel) é o inverso. Tratar o token 'hidden' como oculto
 * em qualquer largura excluiu todos os menus da barra lateral dos
 * candidatos de foco (regressão reportada pelo Cleisson em 2026-12-13).
 * Por isso o display/opacity/visibility/pointer-events efetivos são
 * resolvidos contra a largura da janela (uma leitura por tecla, passada
 * explicitamente para ser testável). Variantes de estado
 * (group-hover:opacity-100, focus-visible:opacity-100) não contam: sem
 * hover/foco prévio o elemento continua invisível para o controle.
 */
const BREAKPOINT_MIN_WIDTH: Record<string, number> = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
};

const DISPLAY_TOKENS = new Set([
  'hidden',
  'block',
  'inline-block',
  'inline',
  'flex',
  'inline-flex',
  'table',
  'inline-table',
  'table-caption',
  'table-cell',
  'table-column',
  'table-column-group',
  'table-footer-group',
  'table-header-group',
  'table-row-group',
  'table-row',
  'flow-root',
  'grid',
  'inline-grid',
  'contents',
  'list-item',
]);

type VisibilityProperty = 'display' | 'opacity' | 'visibility' | 'pointer-events';

function visibilityPropertyOf(utility: string): VisibilityProperty | null {
  if (DISPLAY_TOKENS.has(utility)) return 'display';
  if (/^opacity-\d+$/.test(utility)) return 'opacity';
  if (utility === 'visible' || utility === 'invisible' || utility === 'collapse') {
    return 'visibility';
  }
  if (utility === 'pointer-events-none' || utility === 'pointer-events-auto') {
    return 'pointer-events';
  }
  return null;
}

/**
 * Prioridade de uma declaração na largura dada, ou null se não se aplica
 * (variante de estado, ou breakpoint fora da largura). Base = 0; variante
 * min-width aplicável ganha à base e a breakpoints menores; variante
 * max-width aplicável ganha à base (e a max maiores). Sem largura
 * conhecida assume-se ecrã largo (TV/desktop), onde a barra lateral
 * 'hidden md:flex' está visível — nunca excluir o que pode estar visível.
 */
function declarationPriority(
  prefixes: string[],
  viewportWidth: number | undefined
): number | null {
  const width = viewportWidth ?? Number.POSITIVE_INFINITY;
  let priority = 0;
  for (const prefix of prefixes) {
    if (prefix in BREAKPOINT_MIN_WIDTH) {
      const min = BREAKPOINT_MIN_WIDTH[prefix];
      if (width < min) return null;
      priority = Math.max(priority, min);
    } else if (prefix.startsWith('max-') && prefix.slice(4) in BREAKPOINT_MIN_WIDTH) {
      const max = BREAKPOINT_MIN_WIDTH[prefix.slice(4)];
      if (width >= max) return null;
      priority = Math.max(priority, 10000 - max);
    } else {
      // group-hover:, focus-visible:, hover:, dark:, etc. — estado, não
      // largura: não decide visibilidade para o controle remoto.
      return null;
    }
  }
  return priority;
}

export function hasHiddenClassMarker(
  className: string | null | undefined,
  viewportWidth?: number
): boolean {
  if (!className || typeof className !== 'string') return false;
  const effective = new Map<VisibilityProperty, { priority: number; utility: string }>();
  for (const token of className.split(/\s+/)) {
    if (!token) continue;
    const parts = token.split(':');
    const utility = parts[parts.length - 1];
    const property = visibilityPropertyOf(utility);
    if (!property) continue;
    const priority = declarationPriority(parts.slice(0, -1), viewportWidth);
    if (priority === null) continue;
    const current = effective.get(property);
    if (!current || priority >= current.priority) {
      effective.set(property, { priority, utility });
    }
  }
  if (effective.get('display')?.utility === 'hidden') return true;
  if (effective.get('opacity')?.utility === 'opacity-0') return true;
  const visibility = effective.get('visibility')?.utility;
  if (visibility === 'invisible' || visibility === 'collapse') return true;
  if (effective.get('pointer-events')?.utility === 'pointer-events-none') return true;
  return false;
}

/**
 * Coalescência de key-repeat do controle: repetições que chegam mais
 * depressa do que o intervalo mínimo são fundidas numa única pendente
 * (última direção), em vez de enfileirar movimentos que continuam a
 * andar depois de largar a tecla. A primeira pressão nunca espera.
 */
export const KEY_REPEAT_MIN_INTERVAL_MS = 45;

export function shouldCoalesceKeyRepeat(
  isRepeat: boolean,
  lastMoveAt: number,
  now: number,
  minIntervalMs: number = KEY_REPEAT_MIN_INTERVAL_MS
): boolean {
  if (!isRepeat) return false;
  return now - lastMoveAt < minIntervalMs;
}

function intervalGap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  if (aEnd >= bStart && bEnd >= aStart) return 0;
  if (aEnd < bStart) return bStart - aEnd;
  return aStart - bEnd;
}

function intervalOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

function isRectContained(inner: FocusRect, outer: FocusRect, tolerance = 8): boolean {
  const ix = inner.left + inner.width / 2;
  const iy = inner.top + inner.height / 2;
  const centerInside =
    ix >= outer.left - tolerance &&
    ix <= outer.right + tolerance &&
    iy >= outer.top - tolerance &&
    iy <= outer.bottom + tolerance;
  const boundsInside =
    inner.left >= outer.left - tolerance &&
    inner.right <= outer.right + tolerance &&
    inner.top >= outer.top - tolerance &&
    inner.bottom <= outer.bottom + tolerance;
  return centerInside && boundsInside;
}

export function findBestDirectionalCandidate<T>(
  currentRect: FocusRect,
  candidates: FocusCandidate<T>[],
  direction: NavDirection,
  options: DirectionalNavOptions = {}
): T | null {
  const cx = currentRect.left + currentRect.width / 2;
  const cy = currentRect.top + currentRect.height / 2;
  const currentIsSecondary = Boolean(options.currentIsSecondary);

  let bestItem: T | null = null;
  let bestKey: number[] | null = null;

  candidates.forEach((candidate, index) => {
    const r = candidate.rect;
    if (r.width <= 0 || r.height <= 0) return;

    // Do not get trapped inside a card's own corner overlay quick-action icons when navigating away from a primary element
    if (!currentIsSecondary && candidate.isSecondary && isRectContained(r, currentRect)) {
      return;
    }

    const nx = r.left + r.width / 2;
    const ny = r.top + r.height / 2;

    // Semi-plano estrito na direção pedida (centro do candidato além do
    // centro atual): a tecla vai sempre para onde o utilizador pediu,
    // nunca para trás nem para o lado contrário.
    let primaryGap = 0; // distância entre bordas no eixo principal
    let crossGap = 0; // desalinhamento perpendicular (0 = mesma linha/coluna)
    let crossCenter = 0;

    if (direction === 'right') {
      if (nx <= cx + 2) return;
      primaryGap = Math.max(0, r.left - currentRect.right);
      crossCenter = Math.abs(ny - cy);
      crossGap = intervalGap(currentRect.top, currentRect.bottom, r.top, r.bottom);
    } else if (direction === 'left') {
      if (nx >= cx - 2) return;
      primaryGap = Math.max(0, currentRect.left - r.right);
      crossCenter = Math.abs(ny - cy);
      crossGap = intervalGap(currentRect.top, currentRect.bottom, r.top, r.bottom);
    } else if (direction === 'down') {
      if (ny <= cy + 2) return;
      primaryGap = Math.max(0, r.top - currentRect.bottom);
      crossCenter = Math.abs(nx - cx);
      crossGap = intervalGap(currentRect.left, currentRect.right, r.left, r.right);
      // Skip shorter elements sitting on the exact same horizontal row when navigating down
      if (
        crossGap > 0 &&
        intervalOverlap(currentRect.top, currentRect.bottom, r.top, r.bottom) >=
          Math.min(currentRect.height, r.height) * 0.5
      ) {
        return;
      }
    } else {
      if (ny >= cy - 2) return;
      primaryGap = Math.max(0, currentRect.top - r.bottom);
      crossCenter = Math.abs(nx - cx);
      crossGap = intervalGap(currentRect.left, currentRect.right, r.left, r.right);
      // Skip shorter elements sitting on the exact same horizontal row when navigating up
      if (
        crossGap > 0 &&
        intervalOverlap(currentRect.top, currentRect.bottom, r.top, r.bottom) >=
          Math.min(currentRect.height, r.height) * 0.5
      ) {
        return;
      }
    }

    // Pontuação geométrica: distância de borda no eixo principal manda,
    // desalinhamento perpendicular pesa forte (mesma linha/coluna ganha
    // sempre a um diagonal mais perto no eixo), e o desempate é
    // determinístico (crossGap, crossCenter, primaryGap, ordem no DOM).
    const alignmentPenalty = crossGap > 0 ? 600 + crossGap * 6 : 0;
    const secondaryPenalty = !currentIsSecondary && candidate.isSecondary ? 500 : 0;
    const score = primaryGap * 2 + crossCenter * 0.35 + alignmentPenalty + secondaryPenalty;
    const key = [score, crossGap, crossCenter, primaryGap, index];

    let better = !bestKey;
    if (bestKey) {
      for (let i = 0; i < key.length; i++) {
        if (key[i] < bestKey[i]) { better = true; break; }
        if (key[i] > bestKey[i]) break;
      }
    }
    if (better) {
      bestKey = key;
      bestItem = candidate.item;
    }
  });

  return bestItem;
}
