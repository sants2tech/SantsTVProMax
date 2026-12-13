import assert from 'node:assert/strict';
import test from 'node:test';
import { scheduleIdle } from './idle';

test('scheduleIdle corre o callback e pode ser cancelado', async () => {
  let ran = 0;
  scheduleIdle(() => {
    ran += 1;
  }, 50);
  const cancel = scheduleIdle(() => {
    ran += 10;
  }, 50);
  cancel();
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(ran, 1);
});
