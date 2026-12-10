import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWeservUrl, upgradeImageUrlToHttps } from './imageProxy';

test('upgradeImageUrlToHttps sobe http para https e deixa https intacto', () => {
  assert.equal(
    upgradeImageUrlToHttps('http://pixcdn.cfd/logo.png'),
    'https://pixcdn.cfd/logo.png'
  );
  assert.equal(
    upgradeImageUrlToHttps('https://pixcdn.cfd/logo.png'),
    'https://pixcdn.cfd/logo.png'
  );
  assert.equal(upgradeImageUrlToHttps(''), '');
});

test('buildWeservUrl constrói o URL do proxy sem esquema', () => {
  assert.equal(
    buildWeservUrl('https://pixcdn.cfd/logo.png'),
    'https://images.weserv.nl/?url=pixcdn.cfd%2Flogo.png'
  );
  assert.equal(
    buildWeservUrl('http://example.com/a/b.png'),
    'https://images.weserv.nl/?url=example.com%2Fa%2Fb.png'
  );
});
