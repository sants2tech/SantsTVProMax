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
  test(`${file}: iframe exterior sem sandbox; sandbox só no __play (1.3.2)`, () => {
    const src = readFileSync(join(root, file), 'utf-8');
    // 1.3.2: a ÚNICA sandbox permitida é a do fallback limpo __play
    // (EMBED_FALLBACK_SANDBOX, sem allow-popups), condicionada ao modo
    // 'play'. Um atributo sandbox literal no iframe exterior continua
    // proibido — o rdembed redireciona para o diretório.
    assert.ok(
      !/sandbox="/.test(src),
      `${file} não pode ter sandbox literal no iframe do embed (o rdembed redireciona para o diretório)`,
    );
    assert.ok(src.includes('EMBED_FALLBACK_SANDBOX'));
    assert.ok(src.includes("iframePlayMode === 'play'"));
    assert.ok(
      src.includes('referrerPolicy="no-referrer"'),
      `${file} deve manter referrerPolicy="no-referrer" no iframe do embed`,
    );
  });
}

test('PlayerModal: botão "Fechar player" sempre visível, em qualquer fonte (1.2.0)', () => {
  const src = readFileSync(join(root, 'src/components/PlayerModal.tsx'), 'utf-8');
  // Sem um botão fechar fora do HUD, o utilizador fica preso no player:
  // os toques dentro do iframe nunca chegam ao contentor, o HUD não volta
  // e a barra superior não tem botão fechar. Reteste 2026-12-10: foi
  // preciso recarregar a página para sair do canal. Em 1.1.0 o botão só
  // existia para fontes iframe; em 1.2.0 passou a existir sempre — nas
  // fontes diretas (.m3u8) o fechar vivia só no HUD, que se esconde após
  // 4 s. Por isso o botão NÃO pode estar condicionado a isIframeSource.
  assert.ok(src.includes('aria-label="Fechar player"'));
  assert.ok(src.includes('>Fechar</span>'));
  assert.ok(!src.includes('{isIframeSource && ('), 'o botão Fechar não pode estar condicionado ao iframe');
  // A barra superior tem de deixar espaço à esquerda para o botão.
  assert.ok(src.includes('pl-28 pr-4 sm:pl-32 sm:pr-6'));
});

test('PlayerModal: botão "Fontes" sempre visível em fontes iframe', () => {
  const src = readFileSync(join(root, 'src/components/PlayerModal.tsx'), 'utf-8');
  // Os eventos de rato/toque dentro do iframe nunca chegam ao contentor
  // do player, por isso o HUD esconde-se e a "Troca de fonte" da barra
  // fica inalcançável; tem de haver um botão fora do HUD.
  assert.ok(src.includes("isIframeSource && effectiveSources.length > 1"));
  assert.ok(src.includes('>Fontes<'));
});
