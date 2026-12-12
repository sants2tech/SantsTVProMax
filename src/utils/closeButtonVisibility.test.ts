import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOSE_BUTTON_HIDE_MS, shouldHideCloseButton } from './closeButtonVisibility';

test('botão Fechar esconde-se após 3 segundos sem interação', () => {
  assert.equal(CLOSE_BUTTON_HIDE_MS, 3000);
  assert.equal(
    shouldHideCloseButton({ elapsedMs: 2999, focused: false, blocked: false }),
    false
  );
  assert.equal(
    shouldHideCloseButton({ elapsedMs: 3000, focused: false, blocked: false }),
    true
  );
  assert.equal(
    shouldHideCloseButton({ elapsedMs: 10000, focused: false, blocked: false }),
    true
  );
});

test('botão Fechar focado ou com menu/diálogo aberto nunca se esconde', () => {
  assert.equal(
    shouldHideCloseButton({ elapsedMs: 10000, focused: true, blocked: false }),
    false
  );
  assert.equal(
    shouldHideCloseButton({ elapsedMs: 10000, focused: false, blocked: true }),
    false
  );
  assert.equal(
    shouldHideCloseButton({ elapsedMs: 10000, focused: true, blocked: true }),
    false
  );
});
