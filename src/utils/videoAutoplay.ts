// ---------------------------------------------------------------------------
// SantsTV Pro Max — arranque de vídeo com a política de autoplay do navegador.
// O player pede play() com som; num telemóvel/navegador sem gesto do
// utilizador na cadeia, o navegador rejeita com NotAllowedError — e isso
// NÃO é uma fonte morta. Antes, a rejeição caía no "Carregue em
// reproduzir para começar." e o watchdog (25 s sem arranque) declarava
// a fonte parada e mostrava o cartão "Este título não iniciou a
// reprodução" por cima do player, sem forma de tocar: era assim que
// TODOS os filmes e séries acabavam no cartão de erro no telemóvel.
// Agora: rejeição de autoplay → nova tentativa silenciada (o autoplay
// silenciado é sempre permitido: a imagem arranca e o utilizador ativa
// o som com um toque); se nem silenciado arrancar, o player mostra
// "Toque para reproduzir" e o watchdog NÃO dispara enquanto espera
// pelo gesto. Erros de rede/decodificação não passam por aqui: voltam
// ao caminho normal de erro (onError / watchdog / próxima fonte).
// ---------------------------------------------------------------------------

/** O mínimo que o arranque precisa de um <video>: muted + play(). */
export interface PlaybackVideoLike {
  muted: boolean;
  play(): Promise<void>;
}

export interface StartPlaybackResult {
  /** play() resolveu (com ou sem som). */
  started: boolean;
  /** O vídeo ficou silenciado por causa do autoplay. */
  muted: boolean;
  /** Nem silenciado arrancou: é preciso um toque do utilizador. */
  needsGesture: boolean;
}

/** Verdadeiro só para a rejeição de autoplay (NotAllowedError). */
export function isAutoplayNotAllowedError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'NotAllowedError'
  );
}

/** Estado mínimo de um <video> para decidir se está mesmo a tocar. */
export interface PlaybackStateLike {
  paused: boolean;
  ended: boolean;
  readyState: number;
  currentTime: number;
}

/**
 * Reprodução demonstradamente a andar: não pausado, não acabado, com
 * dados (readyState >= 2) e tempo a avançar face à última amostra —
 * ou buffer futuro pronto (readyState >= 3) já depois do arranque.
 * Usado pelo watchdog/cartão de erro do player para NUNCA declarar
 * "não iniciou a reprodução" por cima de um vídeo que está a tocar
 * (relato da TV Tizen 5.5: mensagem de erro com o vídeo a rodar —
 * o arranque só era marcado no timeupdate e os temporizadores de
 * erro/repetição disparavam sem reverificar o estado real).
 */
export function isPlaybackRunning(
  video: PlaybackStateLike | null | undefined,
  lastObservedTime: number
): boolean {
  if (!video || video.paused || video.ended) return false;
  if (video.readyState < 2) return false;
  if (video.currentTime > lastObservedTime + 0.05) return true;
  return video.readyState >= 3 && video.currentTime > 0.5;
}

/**
 * Tenta arrancar o vídeo com som; se o navegador bloquear o autoplay
 * com som, tenta silenciado; se nem isso passar, pede um gesto.
 * Nunca lança: devolve sempre o resultado para o player decidir.
 */
export async function startVideoPlayback(
  video: PlaybackVideoLike
): Promise<StartPlaybackResult> {
  video.muted = false;
  try {
    await video.play();
    return { started: true, muted: false, needsGesture: false };
  } catch (err) {
    if (!isAutoplayNotAllowedError(err)) {
      // Erro de rede/decodificação: o caminho normal de erro decide.
      return { started: false, muted: false, needsGesture: false };
    }
    video.muted = true;
    try {
      await video.play();
      return { started: true, muted: true, needsGesture: false };
    } catch {
      return { started: false, muted: true, needsGesture: true };
    }
  }
}
