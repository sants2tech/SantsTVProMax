// ---------------------------------------------------------------------------
// SantsTV Pro Max 1.3.1 — failover rápido das fontes resolvidas do embed.
//
// Teste no aparelho (2026-12-11 08:50–08:55): a Band BA ficou ~90 s em
// "A ligar…" na fonte 1 antes de avançar, e a A Fazenda ficou ~2–3 min
// presa na fonte 1 de 9 sem avançar. Causas no caminho antigo:
//  - o watchdog geral é de 25 s e, a cada erro fatal, a MESMA fonte era
//    repetida uma vez (loadSource repõe openedAtRef) — só o ciclo
//    watchdog+repetição já soma ~50 s por variante;
//  - os retries internos do hls.js por omissão (manifest/frag com
//    maxRetry alto e timeouts de 10 s) adiam o erro fatal muito além
//    do watchdog, e um play() silenciado que resolve / timeupdate de
//    um stream preto marca a fonte como "arrancada", desarmando o
//    ramo "nunca arrancou" do watchdog.
// Correção: fonte resolvida tem um prazo DURO de 12 s desde o início
// do carregamento para mostrar progresso real (currentTime a avançar
// além de 0,5 s). Sem progresso: avança JÁ para a próxima variante —
// sem repetição da mesma fonte, sem proxy — até esgotar as resolvidas
// e cair no iframe embed (com o aviso existente). O hls.js das fontes
// resolvidas usa retries curtos para o erro fatal também chegar cedo.
// ---------------------------------------------------------------------------

import type { StreamSource } from '../types/media';
import { embedResolveSlugFor } from './embedResolve';

/** Prazo duro de uma fonte resolvida até ao primeiro progresso real. */
export const RESOLVED_SOURCE_BUDGET_MS = 12000;

/** Retries curtos do hls.js para fontes resolvidas (erro fatal cedo). */
export const RESOLVED_HLS_CONFIG = {
  manifestLoadingTimeOut: 6000,
  manifestLoadingMaxRetry: 1,
  manifestLoadingRetryDelay: 500,
  levelLoadingTimeOut: 6000,
  levelLoadingMaxRetry: 1,
  levelLoadingRetryDelay: 500,
  fragLoadingTimeOut: 8000,
  fragLoadingMaxRetry: 2,
  fragLoadingRetryDelay: 500,
} as const;

export function isResolvedEmbedSource(source: StreamSource | undefined | null): boolean {
  return Boolean(source?.resolvedEmbed);
}

export type ResolvedAdvanceAction = 'wait' | 'next' | 'exhausted';

export interface ResolvedAdvanceDecision {
  action: ResolvedAdvanceAction;
  /** Índice seguinte quando action === 'next'. */
  nextIndex: number | null;
}

/**
 * Decisão do prazo duro: com progresso real, ou dentro do orçamento,
 * espera; sem progresso e orçamento esgotado, avança para a próxima
 * fonte (variante resolvida seguinte ou, no fim delas, o iframe
 * embed); sem mais fontes, esgotado (cartão de erro).
 */
export function resolvedAdvanceDecision(input: {
  index: number;
  total: number;
  elapsedMs: number;
  hasRealProgress: boolean;
  budgetMs?: number;
}): ResolvedAdvanceDecision {
  const budget = input.budgetMs ?? RESOLVED_SOURCE_BUDGET_MS;
  if (input.hasRealProgress || input.elapsedMs < budget) {
    return { action: 'wait', nextIndex: null };
  }
  if (input.index + 1 < input.total) {
    return { action: 'next', nextIndex: input.index + 1 };
  }
  return { action: 'exhausted', nextIndex: null };
}

/** Texto honesto enquanto o failover percorre as variantes. */
export function tryingSourceStatus(index: number, total: number): string {
  return `A tentar fonte ${index + 1} de ${total}…`;
}

// --- Mini player -------------------------------------------------------------
// Ao fechar o ecrã inteiro, o mini player recebia a primeira fonte crua
// do canal — para um canal só-embed isso é o iframe rdembed, que volta a
// pedir toque no play (teste 2026-12-11). O plano do mini player para
// esses canais é resolver o embed outra vez (tokens frescos) e tocar a
// variante resolvida no próprio <video>; o iframe só entra se a
// resolução falhar. Canais com link direto continuam no vídeo direto.

export type MiniPlaybackPlan =
  | { kind: 'resolved'; slug: string }
  | { kind: 'video'; url: string }
  | { kind: 'iframe'; url: string }
  | { kind: 'none' };

export function miniPlaybackPlan(sources: StreamSource[] | undefined | null): MiniPlaybackPlan {
  const list = sources || [];
  const slug = embedResolveSlugFor(list);
  if (slug) return { kind: 'resolved', slug };
  const first = list[0];
  if (!first?.url) return { kind: 'none' };
  return first.kind === 'iframe'
    ? { kind: 'iframe', url: first.url }
    : { kind: 'video', url: first.url };
}
