// Página de teste isolada public/teste-embed.html (2026-12-11):
// prova se um token __play fresco em iframe sandboxed (sem
// allow-popups) toca sem a página de anúncio. Fora da navegação,
// URL direta apenas; o player principal NÃO usa isto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const page = readFileSync(join(root, 'public/teste-embed.html'), 'utf-8');

test('teste-embed: sandbox só allow-scripts allow-same-origin, sem popups/top-navigation', () => {
  assert.ok(page.includes("'allow-scripts allow-same-origin'"));
  // O valor do sandbox é exatamente esse — sem allow-popups (é o que
  // bloqueia o anúncio) e sem allow-top-navigation. (Os comentários da
  // página mencionam os nomes; o que importa é o atributo aplicado.)
  const applied = page.match(/setAttribute\('sandbox', '([^']+)'\)/);
  assert.ok(applied, 'sandbox aplicado via setAttribute');
  assert.equal(applied[1], 'allow-scripts allow-same-origin');
});

test('teste-embed: resolvedor chamado uma vez (token __play é de uso único)', () => {
  assert.ok(page.includes('var started = false'));
  assert.ok(page.includes('if (started) return;'));
  const fetches = page.match(/fetch\('\/api\/embed-resolve/g) || [];
  assert.equal(fetches.length, 1, 'um único fetch ao resolvedor');
});

test('teste-embed: três modos comparáveis (sandbox / sandbox=0 / outer=1)', () => {
  assert.ok(page.includes("params.get('outer') === '1'"));
  assert.ok(page.includes("params.get('sandbox') !== '0'"));
  assert.ok(page.includes("'https://v1.rdembed.online/'"));
});

test('teste-embed: valida playUrl e não faz fallback silencioso', () => {
  assert.ok(page.includes("url.hostname !== 'v1.rdembed.online'"));
  assert.ok(page.includes("url.pathname.indexOf('/__play/') !== 0"));
  assert.ok(page.includes('referrerpolicy="no-referrer"'));
  assert.ok(page.includes('noindex'), 'fora de indexação/navegação');
});
