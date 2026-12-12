// ---------------------------------------------------------------------------
// SantsTV Pro Max — aba "Adultos" condicional à fonte Restritos (18+)
//
// Regra pedida pelo utilizador: ligou a fonte Restritos em Configurações ›
// Fonte da lista, aparece a aba Adultos no menu; desligou, a aba some.
// Os canais restritos vivem SÓ nessa aba: nunca vazam para o Início
// (rails/continuar assistindo), Ao vivo, busca global nem guia EPG —
// mesmo que o controle dos pais tenha desbloqueado a categoria adulta.
// Desligada, a fonte nem é baixada (ver planSaimoTextFetches).
// ---------------------------------------------------------------------------

import type { ListSourcesConfig, MediaItem } from '../types/media';
import { itemCategoryIds, itemId } from './catalog';
import { RESTRITOS_CATEGORY_ID, resolveSaimoSources } from './saimoList';

/** Prefixo dos ids gerados por parseRestritosTxt. */
export const RESTRITO_ID_PREFIX = 'saimo-restrito:';

export function isRestritoId(id: string | number | null | undefined): boolean {
  return String(id || '').startsWith(RESTRITO_ID_PREFIX);
}

/** Item vindo da fonte Restritos (categoria única ou id reetiquetado). */
export function isRestritoItem(item: MediaItem | null | undefined): boolean {
  if (!item) return false;
  if (isRestritoId(itemId(item))) return true;
  return itemCategoryIds(item).includes(RESTRITOS_CATEGORY_ID);
}

/**
 * A aba Adultos existe apenas com a lista Saimo ativa E a sub-fonte
 * Restritos ligada. Qualquer outra fonte da lista (Stremio/Kodi/Xtream/
 * m3u) não tem Restritos, logo não tem aba. Estado guardado é respeitado
 * no arranque porque listSources já nasce do armazenamento.
 */
export function isAdultosTabVisible(
  listSources: Pick<ListSourcesConfig, 'sourceKind' | 'saimoSources'> | null | undefined
): boolean {
  const kind = String(listSources?.sourceKind || '')
    .trim()
    .toLowerCase();
  if (kind === 'stremio' || kind === 'kodi' || kind === 'xtream' || kind === 'm3u') {
    return false;
  }
  return resolveSaimoSources(listSources?.saimoSources).restritos;
}

/** Canais públicos: tudo menos os restritos (anti-vazamento). */
export function withoutRestritos(items: MediaItem[]): MediaItem[] {
  return (items || []).filter((item) => !isRestritoItem(item));
}

/** Só os canais restritos, para a aba Adultos. */
export function restritoItems(items: MediaItem[]): MediaItem[] {
  return (items || []).filter((item) => isRestritoItem(item));
}

/**
 * Insere o item Adultos no menu logo depois de `afterView`, só quando a
 * aba está visível; desligada, devolve o menu intacto (aba ausente).
 */
export function insertNavItemAfter<T extends { view: string }>(
  nav: readonly T[],
  item: T,
  afterView: string,
  visible: boolean
): T[] {
  if (!visible) return [...nav];
  const out = [...nav];
  const at = out.findIndex((entry) => entry.view === afterView);
  out.splice(at >= 0 ? at + 1 : out.length, 0, item);
  return out;
}
