import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOUBLE_BACK_IDLE,
  DOUBLE_BACK_WINDOW_MS,
  cancelDoubleBack,
  isDoubleBackArmed,
  pressBackForExit,
} from './doubleBackExit';

test('primeiro Voltar na home só arma, segundo dentro da janela confirma', () => {
  const first = pressBackForExit(DOUBLE_BACK_IDLE, 1000);
  assert.equal(first.action, 'arm');
  assert.equal(isDoubleBackArmed(first.state, 1500), true);

  const second = pressBackForExit(first.state, 1000 + DOUBLE_BACK_WINDOW_MS);
  assert.equal(second.action, 'confirm');
  assert.equal(isDoubleBackArmed(second.state, 1000 + DOUBLE_BACK_WINDOW_MS), false);
});

test('janela expirada: o próximo Voltar é outra vez o primeiro', () => {
  const first = pressBackForExit(DOUBLE_BACK_IDLE, 1000);
  const late = pressBackForExit(first.state, 1000 + DOUBLE_BACK_WINDOW_MS + 1);
  assert.equal(late.action, 'arm');
  assert.equal(isDoubleBackArmed(late.state, 1000 + DOUBLE_BACK_WINDOW_MS + 1), true);
  // E o seguinte, já dentro da nova janela, confirma.
  const second = pressBackForExit(late.state, 1000 + DOUBLE_BACK_WINDOW_MS + 500);
  assert.equal(second.action, 'confirm');
});

test('cancelar (outra tecla/toque) desarma', () => {
  const first = pressBackForExit(DOUBLE_BACK_IDLE, 1000);
  const cancelled = cancelDoubleBack();
  assert.equal(isDoubleBackArmed(cancelled, 1100), false);
  const next = pressBackForExit(cancelled, 1200);
  assert.equal(next.action, 'arm');
  assert.equal(first.action, 'arm');
});

test('dois apertos seguidos rápidos contam como dois (anti-duplicação não come o segundo)', () => {
  // A guarda anti-duplicação do Tizen ignora o keydown que segue o
  // tizenhwkey do MESMO aperto; dois apertos físicos chegam como dois
  // eventos tizenhwkey, mesmo a 300 ms um do outro.
  const first = pressBackForExit(DOUBLE_BACK_IDLE, 1000);
  const second = pressBackForExit(first.state, 1300);
  assert.equal(second.action, 'confirm');
});
