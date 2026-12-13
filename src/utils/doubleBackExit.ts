/**
 * Duplo Voltar na tela de início para sair (pedido do Cleisson,
 * 2026-12-13): o primeiro Voltar na home só arma e mostra o aviso
 * "Aperte Voltar de novo para sair"; o segundo dentro da janela abre a
 * confirmação "Deseja fechar o app?". Janela expirada ou qualquer outra
 * tecla/toque cancela a armação e o próximo Voltar é outra vez o
 * primeiro. Fora da home o Voltar nem chega aqui (fecha player/detalhe/
 * volta à home sem contar como primeiro).
 */
export const DOUBLE_BACK_WINDOW_MS = 2000;

export interface DoubleBackState {
  armedAt: number | null;
}

export const DOUBLE_BACK_IDLE: DoubleBackState = { armedAt: null };

export type DoubleBackAction = 'arm' | 'confirm';

export function pressBackForExit(
  state: DoubleBackState,
  now: number,
  windowMs: number = DOUBLE_BACK_WINDOW_MS
): { state: DoubleBackState; action: DoubleBackAction } {
  if (state.armedAt !== null && now - state.armedAt <= windowMs) {
    return { state: DOUBLE_BACK_IDLE, action: 'confirm' };
  }
  return { state: { armedAt: now }, action: 'arm' };
}

export function cancelDoubleBack(): DoubleBackState {
  return DOUBLE_BACK_IDLE;
}

export function isDoubleBackArmed(
  state: DoubleBackState,
  now: number,
  windowMs: number = DOUBLE_BACK_WINDOW_MS
): boolean {
  return state.armedAt !== null && now - state.armedAt <= windowMs;
}
