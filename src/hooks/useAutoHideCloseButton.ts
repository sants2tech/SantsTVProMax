import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CLOSE_BUTTON_HIDE_MS,
  shouldHideCloseButton,
} from '../utils/closeButtonVisibility';

interface UseAutoHideCloseButtonOptions {
  /** Menu/grade/diálogo aberto: o botão fica visível enquanto durar. */
  blocked?: boolean;
  /** Muda quando o player abre outro item/canal: volta a mostrar. */
  resetKey?: unknown;
}

/**
 * Botão Fechar do player: visível ao abrir e em qualquer interação
 * (show), esconde-se após 3 s sem interação. Com o próprio botão
 * focado ou um menu/diálogo aberto, fica visível; ao perder o foco
 * ou fechar o menu, o prazo de 3 s recomeça do zero.
 */
export function useAutoHideCloseButton({
  blocked = false,
  resetKey,
}: UseAutoHideCloseButtonOptions = {}) {
  const [visible, setVisible] = useState(true);
  const [focused, setFocused] = useState(false);
  const timerRef = useRef<number | null>(null);
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;
  const focusedRef = useRef(false);

  const show = useCallback(() => {
    setVisible(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (
        shouldHideCloseButton({
          elapsedMs: CLOSE_BUTTON_HIDE_MS,
          focused: focusedRef.current,
          blocked: blockedRef.current,
        })
      ) {
        setVisible(false);
      }
      // Focado ou bloqueado: fica visível. O prazo recomeça quando o
      // foco sair do botão ou o menu/diálogo fechar (efeitos abaixo).
    }, CLOSE_BUTTON_HIDE_MS);
  }, []);

  // Ao abrir, ao mudar de item/canal e quando um menu/diálogo fecha
  // (blocked true -> false), mostrar e rearmar os 3 segundos.
  useEffect(() => {
    show();
  }, [show, blocked, resetKey]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    []
  );

  const onFocus = useCallback(() => {
    focusedRef.current = true;
    setFocused(true);
    show();
  }, [show]);

  const onBlur = useCallback(() => {
    focusedRef.current = false;
    setFocused(false);
    show();
  }, [show]);

  return { visible, focused, show, onFocus, onBlur };
}
