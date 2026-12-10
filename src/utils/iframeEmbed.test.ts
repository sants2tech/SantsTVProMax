// ---------------------------------------------------------------------------
// Regressão: o iframe dos embeds ReiDosEmbeds NUNCA pode ter `sandbox`.
// A página do rdembed deteta sandbox (window.frameElement.hasAttribute(
// 'sandbox') → detectSandbox) e redireciona-se para /sanbox.php, que
// devolve o diretório "Rei dos Embeds" (reidosembeds.lat) em vez do canal.
// Verificado em 2026-12-10: no Pro Max o canal abria o diretório; numa
// aba nova (sem sandbox) o mesmo embed tocava o canal. Sem sandbox o
// canal abre direto, como no FuteMax.
// ---------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

for (const file of ['src/components/PlayerModal.tsx', 'src/components/MiniLivePlayer.tsx']) {
  test(`${file}: iframe do embed sem sandbox`, () => {
    const src = readFileSync(join(root, file), 'utf-8');
    assert.ok(
      !src.includes('sandbox='),
      `${file} não pode ter atributo sandbox no iframe do embed (o rdembed redireciona para o diretório)`,
    );
    assert.ok(
      src.includes('referrerPolicy="no-referrer"'),
      `${file} deve manter referrerPolicy="no-referrer" no iframe do embed`,
    );
  });
}

test('PlayerModal: botão "Fontes" sempre visível em fontes iframe', () => {
  const src = readFileSync(join(root, 'src/components/PlayerModal.tsx'), 'utf-8');
  // Os eventos de rato/toque dentro do iframe nunca chegam ao contentor
  // do player, por isso o HUD esconde-se e a "Troca de fonte" da barra
  // fica inalcançável; tem de haver um botão fora do HUD.
  assert.ok(src.includes("isIframeSource && effectiveSources.length > 1"));
  assert.ok(src.includes('>Fontes<'));
});
