// ---------------------------------------------------------------------------
// SantsTV Pro Max — preferência de faixa de áudio (português primeiro).
//
// Relato do utilizador (2026-12-12): "ele está trocando de áudio para
// inglês sozinho". Causas no código anterior: (1) nenhuma preferência de
// língua ao carregar — ficava a faixa predefinida do manifesto/ficheiro,
// que pode ser a inglesa; (2) a deteção de silêncio media 5 s uma única
// vez e trocava para a faixa seguinte (normalmente o AAC em inglês) —
// uma cena quieta, uma introdução silenciosa ou uma sonda Web Audio sem
// sinal (contexto suspenso, média cross-origin sem CORS) bastavam para
// abandonar a dublagem.
//
// Regras agora:
//  - ao carregar, se existe faixa em português, é ela que toca (antes de
//    qualquer automação de silêncio);
//  - a automação NUNCA troca para inglês (nem para outra língua) havendo
//    faixa em português — no máximo tenta outra faixa em português ou
//    uma sem língua anunciada; se a portuguesa estiver mesmo sem som,
//    avisa e deixa a troca para o utilizador (botão de áudio);
//  - a escolha manual do utilizador é lembrada (por título e como
//    preferência geral de língua) e nunca é anulada pela automação.
// ---------------------------------------------------------------------------

export interface AudioTrackInfo {
  id: number;
  name: string;
  lang?: string;
}

export type AudioLanguageClass = 'pt' | 'en' | 'other' | 'unknown';

const PT_PATTERNS = [
  /^pt($|[-_])/,
  /^por($|[-_])/,
  /portugu/,
  /\bdublado\b/,
  /\bdublagem\b/,
  /brazil|brasil/,
];
const EN_PATTERNS = [/^en($|[-_])/, /^eng($|[-_])/, /english/, /ingl[eê]s/, /\boriginal\b/];

function normalize(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Classifica a língua de uma faixa pelo código (lang) e/ou nome anunciado. */
export function classifyAudioTrack(track: AudioTrackInfo): AudioLanguageClass {
  const lang = normalize(track.lang || '');
  const name = normalize(track.name || '');
  // O código de língua manda; o nome só decide quando o código falta ou
  // não é reconhecido (ex.: lang "und" com nome "Português").
  for (const text of [lang, name]) {
    if (!text) continue;
    if (PT_PATTERNS.some((p) => p.test(text))) return 'pt';
    if (EN_PATTERNS.some((p) => p.test(text))) return 'en';
  }
  // Código de língua real mas de outra língua (spa, fra, jpn…).
  if (/^[a-z]{2,3}($|[-_])/.test(lang) && lang !== 'und' && lang !== 'unk') return 'other';
  if (
    /espanhol|spanish|frances|french|alemao|german|italiano|italian|japones|japanese|coreano|korean/.test(
      name
    )
  ) {
    return 'other';
  }
  return 'unknown';
}

/**
 * Faixa que deve tocar ao carregar: escolha manual lembrada (língua) se
 * existir nesta fonte; senão português; senão a atual (predefinida do
 * stream); senão a primeira. -1 quando não há faixas.
 */
export function pickPreferredAudioTrack(
  tracks: AudioTrackInfo[],
  current: number,
  rememberedLanguage?: AudioLanguageClass | null
): number {
  if (!tracks.length) return -1;
  if (rememberedLanguage) {
    const remembered = tracks.find((t) => classifyAudioTrack(t) === rememberedLanguage);
    if (remembered) return remembered.id;
  }
  const portuguese = tracks.find((t) => classifyAudioTrack(t) === 'pt');
  if (portuguese) return portuguese.id;
  if (tracks.some((t) => t.id === current)) return current;
  return tracks[0].id;
}

/**
 * Próxima faixa a tentar quando a atual está comprovadamente sem som.
 * Havendo português na fonte, a automação só tenta português ou faixa
 * sem língua anunciada — nunca inglês/outra língua por iniciativa
 * própria. Sem português, tenta desconhecidas, depois outras línguas e
 * só em último caso inglês (nunca abandona uma faixa audível: isto só
 * corre após silêncio sustentado e confirmado).
 */
export function pickSilentFallbackTrack(
  tracks: AudioTrackInfo[],
  current: number,
  tried: ReadonlySet<number>
): number | null {
  const hasPortuguese = tracks.some((t) => classifyAudioTrack(t) === 'pt');
  const order: AudioLanguageClass[] = hasPortuguese
    ? ['pt', 'unknown']
    : ['unknown', 'other', 'en'];
  for (const cls of order) {
    const candidate = tracks.find(
      (t) => t.id !== current && !tried.has(t.id) && classifyAudioTrack(t) === cls
    );
    if (candidate) return candidate.id;
  }
  return null;
}

/** Verdadeiro quando a fonte tem faixa em português (a automação protege-a). */
export function hasPortugueseTrack(tracks: AudioTrackInfo[]): boolean {
  return tracks.some((t) => classifyAudioTrack(t) === 'pt');
}

// --- Memória da escolha manual ---------------------------------------------

const GLOBAL_LANG_KEY = 'santstv-audio-lang-v1';
const TITLE_KEY_PREFIX = 'santstv-audio-choice-v1:';

function readStored(key: string): AudioLanguageClass | null {
  try {
    const value = window.localStorage.getItem(key);
    return value === 'pt' || value === 'en' || value === 'other' || value === 'unknown'
      ? value
      : null;
  } catch {
    return null;
  }
}

/** Língua escolhida manualmente para este título, ou a preferência geral. */
export function rememberedAudioLanguage(titleKey: string): {
  language: AudioLanguageClass | null;
  /** True quando a escolha foi feita neste título (automação não mexe). */
  perTitle: boolean;
} {
  const perTitle = titleKey ? readStored(TITLE_KEY_PREFIX + titleKey) : null;
  if (perTitle) return { language: perTitle, perTitle: true };
  return { language: readStored(GLOBAL_LANG_KEY), perTitle: false };
}

/** Guarda a escolha manual (por título + preferência geral de língua). */
export function rememberAudioLanguage(titleKey: string, language: AudioLanguageClass): void {
  try {
    if (titleKey) window.localStorage.setItem(TITLE_KEY_PREFIX + titleKey, language);
    window.localStorage.setItem(GLOBAL_LANG_KEY, language);
  } catch {
    // Sem localStorage (modo privado/TV): a escolha vale só nesta sessão.
  }
}
