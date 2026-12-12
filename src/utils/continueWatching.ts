// ---------------------------------------------------------------------------
// SantsTV Pro Max — continuar assistindo (retomar exato + fontes/episódios)
// Pedido do utilizador: na aba de filmes/séries em andamento, continuar
// EXATAMENTE de onde parou, mostrando as fontes do filme e os episódios
// e fontes da série. Este módulo guarda o retomar de filmes (segundo
// exato, como o seriesResume faz para séries) e as regras puras do
// estado dos itens em andamento (percentagem, episódio visto/atual,
// fonte da última vez). Tudo dados reais do progresso — nada inventado.
// ---------------------------------------------------------------------------

import type { MediaItem, SantsTVEpisode, StreamSource } from '../types/media';
import type { ResumeStorage, SeriesResume } from './seriesResume';

/** Onde o utilizador parou num filme. */
export interface MovieResume {
  /** Segundo exato onde parou. */
  time: number;
  /** Duração em segundos (0 quando desconhecida). */
  duration: number;
  /** URL da fonte usada da última vez (para a marcar na lista). */
  sourceUrl?: string;
  updatedAt: number;
}

function readAll(storage: ResumeStorage, key: string): Record<string, MovieResume> {
  try {
    const raw = storage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, MovieResume> = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (!value || typeof value !== 'object') continue;
      const r = value as Partial<MovieResume>;
      const time = Number(r.time);
      const duration = Number(r.duration);
      if (!Number.isFinite(time) || time < 0) continue;
      out[id] = {
        time,
        duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
        sourceUrl: typeof r.sourceUrl === 'string' && r.sourceUrl ? r.sourceUrl : undefined,
        updatedAt: Number(r.updatedAt) || 0,
      };
    }
    return out;
  } catch {
    return {};
  }
}

function writeAll(storage: ResumeStorage, key: string, all: Record<string, MovieResume>): void {
  try {
    storage.setItem(key, JSON.stringify(all));
  } catch {
    // Quota cheia ou bloqueado: o retomar fica só nesta sessão.
  }
}

/** Retomar guardado de um filme, ou null quando nunca foi visto. */
export function loadMovieResume(
  storage: ResumeStorage,
  key: string,
  movieId: string
): MovieResume | null {
  if (!movieId) return null;
  return readAll(storage, key)[movieId] || null;
}

export function saveMovieResume(
  storage: ResumeStorage,
  key: string,
  movieId: string,
  resume: MovieResume
): void {
  if (!movieId) return;
  const all = readAll(storage, key);
  all[movieId] = { ...resume, updatedAt: Date.now() };
  writeAll(storage, key, all);
}

export function clearMovieResume(storage: ResumeStorage, key: string, movieId: string): void {
  if (!movieId) return;
  const all = readAll(storage, key);
  if (!(movieId in all)) return;
  delete all[movieId];
  writeAll(storage, key, all);
}

/**
 * O filme já estava praticamente no fim (últimos 15 s): retomar nele
 * seria tocar 15 s e acabar — quem chama começa do início e limpa o
 * retomar (mesma convenção das séries, isResumeFinished).
 */
export function isMovieResumeFinished(resume: MovieResume | null | undefined): boolean {
  if (!resume) return false;
  return resume.time > 0 && resume.duration > 0 && resume.time >= resume.duration - 15;
}

/**
 * Segundo onde a reprodução deve começar a partir do retomar guardado:
 * o segundo exato, ou 0 quando não há retomar útil (nunca visto, parou
 * nos primeiros segundos, ou já tinha acabado).
 */
export function movieResumeStartAt(resume: MovieResume | null | undefined): number {
  if (!resume || resume.time < 5 || isMovieResumeFinished(resume)) return 0;
  return resume.time;
}

/**
 * Percentagem assistida de um item do histórico. `_progress` guarda a
 * fração 0..1 (handlePlayerProgress); itens antigos/sincronizados podem
 * trazer segundos — nesse caso divide-se pela duração. Nunca inventa:
 * sem dados, 0.
 */
export function historyProgressPercent(item: MediaItem): number {
  const progress = Number(item._progress) || 0;
  const duration = Number(item._duration) || 0;
  const seconds = Number(item._progressSeconds) || 0;
  let fraction = 0;
  if (seconds > 0 && duration > 0) fraction = seconds / duration;
  else if (progress > 0 && progress <= 1) fraction = progress;
  else if (progress > 1 && duration > 0) fraction = progress / duration;
  if (!Number.isFinite(fraction) || fraction <= 0) return 0;
  return Math.min(100, Math.round(fraction * 100));
}

/**
 * Segundo exato guardado num item do histórico (para "Continuar ·
 * 42:10"), ou 0 quando desconhecido.
 */
export function historyProgressSeconds(item: MediaItem): number {
  const seconds = Number(item._progressSeconds) || 0;
  if (seconds > 0) return seconds;
  const progress = Number(item._progress) || 0;
  const duration = Number(item._duration) || 0;
  if (progress > 1) return progress;
  if (progress > 0 && progress <= 1 && duration > 0) return progress * duration;
  return 0;
}

/**
 * Põe a fonte escolhida/da última vez em primeiro lugar (o player
 * arranca na fonte 0 e o fallback segue a ordem da lista). Sem
 * correspondência, a ordem fica como veio.
 */
export function orderSourcesPreferredFirst(
  sources: StreamSource[],
  preferredUrl: string | null | undefined
): StreamSource[] {
  if (!preferredUrl || sources.length < 2) return sources;
  const idx = sources.findIndex((s) => s.url === preferredUrl);
  if (idx <= 0) return sources;
  return [sources[idx], ...sources.slice(0, idx), ...sources.slice(idx + 1)];
}

/** Estado de um episódio face ao retomar da série. */
export type EpisodeWatchState = 'watched' | 'current' | 'unwatched';

/**
 * Episódios antes do retomar = vistos; o do retomar = atual (parou a
 * meio, ou é o seguinte por ver quando time=0); depois = por ver. Sem
 * retomar, tudo por ver.
 */
export function episodeWatchState(
  episode: SantsTVEpisode,
  resume: SeriesResume | null | undefined
): EpisodeWatchState {
  if (!resume) return 'unwatched';
  const season = Number(episode.season);
  const ep = Number(episode.episode);
  const resumeSeason = Number(resume.season);
  const resumeEp = Number(resume.episode);
  if (![season, ep, resumeSeason, resumeEp].every(Number.isFinite)) return 'unwatched';
  if (season < resumeSeason || (season === resumeSeason && ep < resumeEp)) return 'watched';
  if (season === resumeSeason && ep === resumeEp) return 'current';
  return 'unwatched';
}

/**
 * Segundo de arranque ao tocar um episódio da aba em andamento: o
 * episódio atual retoma no segundo exato; os outros começam do início
 * (não há posição guardada por episódio além do atual).
 */
export function episodeStartAt(
  episode: SantsTVEpisode,
  resume: SeriesResume | null | undefined
): number {
  if (episodeWatchState(episode, resume) !== 'current' || !resume) return 0;
  if (resume.time < 5) return 0;
  if (resume.duration > 0 && resume.time >= resume.duration - 15) return 0;
  return resume.time;
}

/** Rótulo curto de uma fonte para a lista (sem expor a URL). */
export function continueSourceLabel(source: StreamSource, index: number): string {
  const parts = [source.label || `Fonte ${index + 1}`];
  if (source.quality) parts.push(source.quality);
  if (source.language) {
    const lang = source.language.toLowerCase();
    parts.push(lang === 'dub' ? 'Dublado' : lang === 'leg' ? 'Legendado' : source.language);
  }
  if (source.kind === 'embed') parts.push('Embed');
  return parts.join(' · ');
}
