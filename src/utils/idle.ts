// ---------------------------------------------------------------------------
// SantsTV Pro Max — trabalho em segundo plano sem bloquear o arranque.
// scheduleIdle corre o callback quando o navegador estiver livre
// (requestIdleCallback), com teto de espera; sem a API (TV legacy
// Chromium 63, Safari antigo) cai para setTimeout. Nunca bloqueia a
// primeira pintura nem a interação: é só para pré-carregar chunks e
// fases de catálogo que não são precisas já.
// ---------------------------------------------------------------------------

type IdleCallback = () => void;

/** Agenda `cb` para tempo livre; devolve função para cancelar. */
export function scheduleIdle(cb: IdleCallback, timeoutMs = 2000): () => void {
  if (typeof window === 'undefined') {
    const timer = setTimeout(cb, 0);
    return () => clearTimeout(timer);
  }
  const ric = (
    window as unknown as {
      requestIdleCallback?: (fn: IdleCallback, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    }
  ).requestIdleCallback;
  if (typeof ric === 'function') {
    const id = ric(cb, { timeout: timeoutMs });
    return () => {
      const cic = (
        window as unknown as { cancelIdleCallback?: (id: number) => void }
      ).cancelIdleCallback;
      if (typeof cic === 'function') cic(id);
    };
  }
  const timer = window.setTimeout(cb, Math.min(timeoutMs, 300));
  return () => window.clearTimeout(timer);
}
