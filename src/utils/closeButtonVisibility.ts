// SantsTV Pro Max — auto-ocultação do botão Fechar do player.
// O botão aparece ao abrir e em qualquer interação; sem interação,
// esconde-se ao fim de 3 segundos. Nunca se esconde com o próprio
// botão focado (controlo remoto/teclado) nem com um menu/diálogo do
// player aberto, para o utilizador não perder o lugar nem ficar preso.

export const CLOSE_BUTTON_HIDE_MS = 3000;

export interface CloseButtonHideState {
  /** Tempo desde a última interação, em milissegundos. */
  elapsedMs: number;
  /** O botão Fechar tem o foco do teclado/controlo remoto. */
  focused: boolean;
  /** Há um menu, grade ou diálogo aberto sobre o player. */
  blocked: boolean;
}

export function shouldHideCloseButton({
  elapsedMs,
  focused,
  blocked,
}: CloseButtonHideState): boolean {
  return elapsedMs >= CLOSE_BUTTON_HIDE_MS && !focused && !blocked;
}
