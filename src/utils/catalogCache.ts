// ---------------------------------------------------------------------------
// SantsTV Pro Max — cache de catálogo no aparelho (reabrir instantâneo)
//
// Guarda a fase 1 (canais + rádios + categorias, NUNCA restritos) em
// IndexedDB com versão + timestamp. Ao reabrir, o App pinta já do
// cache e busca a lista fresca em segundo plano
// (stale-while-revalidate): tokens que rodam ao longo do dia chegam
// frescos segundos depois, sem a home esperar pela rede. A chave
// inclui a configuração da fonte — mudar a lista nas Configurações
// muda a chave e o cache antigo nunca é pintado. Só site principal:
// na TV legacy (Tizen 5.5) mantém-se o comportamento atual.
// ---------------------------------------------------------------------------

import type { CatalogMap, Category, MediaItem } from '../types/media';
import { RESTRITOS_CATEGORY_ID } from './saimoList';

export const CATALOG_CACHE_VERSION = 1;
/** Acima disto o cache nem pinta (lista pode ter mudado muito). */
export const CATALOG_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface CachedPhase1 {
  version: number;
  savedAt: number;
  categories: Category[];
  items: MediaItem[];
}

export interface CatalogCacheKeyInput {
  channelsUrl: string;
  canais: boolean;
  radios: boolean;
}

/** Chave estável da configuração que produziu a fase 1. */
export function catalogCacheKey(input: CatalogCacheKeyInput): string {
  return [
    `v${CATALOG_CACHE_VERSION}`,
    String(input.channelsUrl || '').trim().replace(/\/+$/, ''),
    input.canais ? 'canais' : 'sem-canais',
    input.radios ? 'radios' : 'sem-radios',
  ].join('|');
}

/**
 * Prepara a fase 1 para guardar: restritos NUNCA vão para o cache
 * (nem a categoria), mesmo com a fonte ligada — ao reabrir, a aba
 * Adultos enche quando a lista fresca chega, sem vazamento possível
 * a partir do cache.
 */
export function stripRestritosForCache(catalogs: CatalogMap): {
  categories: Category[];
  items: MediaItem[];
} {
  return {
    categories: catalogs.canais.categories.filter(
      (cat) => String(cat.category_id) !== RESTRITOS_CATEGORY_ID
    ),
    items: catalogs.canais.items.filter(
      (item) => String(item.category_id) !== RESTRITOS_CATEGORY_ID
    ),
  };
}

export function isCatalogCacheFresh(
  entry: CachedPhase1 | null | undefined,
  now: number = Date.now()
): entry is CachedPhase1 {
  if (!entry || entry.version !== CATALOG_CACHE_VERSION) return false;
  if (!Array.isArray(entry.items) || entry.items.length === 0) return false;
  if (!Array.isArray(entry.categories)) return false;
  const age = now - Number(entry.savedAt || 0);
  return age >= 0 && age <= CATALOG_CACHE_MAX_AGE_MS;
}

// --- IndexedDB (guardado: qualquer falha = sem cache, sem quebrar) ------

const DB_NAME = 'santstv-catalog-cache';
const STORE = 'phase1';

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function readCatalogCache(key: string): Promise<CachedPhase1 | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    return await new Promise<CachedPhase1 | null>((resolve) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => {
        const entry = req.result as CachedPhase1 | undefined;
        resolve(isCatalogCacheFresh(entry) ? entry : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function writeCatalogCache(
  key: string,
  catalogs: CatalogMap
): Promise<void> {
  const { categories, items } = stripRestritosForCache(catalogs);
  if (!items.length) return;
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const entry: CachedPhase1 = {
        version: CATALOG_CACHE_VERSION,
        savedAt: Date.now(),
        categories,
        items,
      };
      store.put(entry, key);
      // Poda: só fica a configuração atual (sem acumular listas velhas).
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        for (const existing of keysReq.result) {
          if (existing !== key) store.delete(existing);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Sem cache não é erro: a próxima abertura busca da rede como antes.
  } finally {
    db.close();
  }
}
