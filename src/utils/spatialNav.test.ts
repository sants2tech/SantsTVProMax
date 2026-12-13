import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampNavIndex,
  findBestDirectionalCandidate,
  hasHiddenClassMarker,
  isBackKey,
  isOkKey,
  isSameRow,
  mapRemoteDirection,
  pickColumnCandidate,
  pickNavEntryIndex,
  pickRemembered,
  shouldCoalesceKeyRepeat,
  shouldLetElementHandleArrow,
  type FocusCandidate,
  type FocusRect,
} from './spatialNav';

function rect(left: number, top: number, width = 160, height = 220): FocusRect {
  return { left, top, right: left + width, bottom: top + height, width, height };
}

test('mapRemoteDirection recognizes keyboard arrows and Android/SmartTV D-pad codes', () => {
  assert.equal(mapRemoteDirection({ key: 'ArrowUp' }), 'up');
  assert.equal(mapRemoteDirection({ key: 'DPAD_DOWN' }), 'down');
  assert.equal(mapRemoteDirection({ keyCode: 21 }), 'left');
  assert.equal(mapRemoteDirection({ keyCode: 22 }), 'right');
  assert.equal(mapRemoteDirection({ key: 'a' }), null);
});

test('isOkKey and isBackKey recognize standard keyboard and Smart TV remote keys', () => {
  assert.equal(isOkKey({ key: 'Enter' }), true);
  assert.equal(isOkKey({ keyCode: 23 }), true);
  assert.equal(isOkKey({ key: 'Select' }), true);

  assert.equal(isBackKey({ key: 'Escape' }), true);
  assert.equal(isBackKey({ key: 'XF86Back' }), true);
  assert.equal(isBackKey({ keyCode: 10009 }), true);
  assert.equal(isBackKey({ key: 'Backspace' }, false), true);
  assert.equal(isBackKey({ key: 'Backspace' }, true), false);
});

test('findBestDirectionalCandidate navigates cleanly within rows and across columns', () => {
  const row1Col1 = rect(240, 100);
  const row1Col2 = rect(420, 100);
  const row1Col3 = rect(600, 100);
  const row2Col1 = rect(240, 360);
  const row2Col2 = rect(420, 360);
  const sidebarItem = rect(16, 120, 180, 44);

  const candidates: FocusCandidate<string>[] = [
    { item: 'r1c1', rect: row1Col1 },
    { item: 'r1c2', rect: row1Col2 },
    { item: 'r1c3', rect: row1Col3 },
    { item: 'r2c1', rect: row2Col1 },
    { item: 'r2c2', rect: row2Col2 },
    { item: 'sidebar', rect: sidebarItem },
  ];

  assert.equal(findBestDirectionalCandidate(row1Col1, candidates, 'right'), 'r1c2');
  assert.equal(findBestDirectionalCandidate(row1Col2, candidates, 'right'), 'r1c3');
  assert.equal(findBestDirectionalCandidate(row1Col2, candidates, 'left'), 'r1c1');
  assert.equal(findBestDirectionalCandidate(row1Col1, candidates, 'left'), 'sidebar');
  assert.equal(findBestDirectionalCandidate(row1Col2, candidates, 'down'), 'r2c2');
  assert.equal(findBestDirectionalCandidate(row2Col2, candidates, 'up'), 'r1c2');
});

test('findBestDirectionalCandidate prefers overlapping row neighbors over closer diagonal items', () => {
  const current = rect(100, 100, 140, 44);
  const sameRowFar = rect(360, 100, 140, 44);
  const diagonalSlightlyCloserX = rect(280, 260, 140, 44);

  const picked = findBestDirectionalCandidate(
    current,
    [
      { item: 'sameRow', rect: sameRowFar },
      { item: 'diagonal', rect: diagonalSlightlyCloserX },
    ],
    'right'
  );
  assert.equal(picked, 'sameRow');
});

test('findBestDirectionalCandidate moves from wide button down into split tab row rather than skipping to lower wide input', () => {
  const wideButton = rect(529, 347, 382, 44);
  const leftTab = rect(534, 438, 185, 36);
  const rightTab = rect(723, 438, 185, 36);
  const lowerWideInput = rect(529, 531, 382, 40);

  const picked = findBestDirectionalCandidate(
    wideButton,
    [
      { item: 'leftTab', rect: leftTab },
      { item: 'rightTab', rect: rightTab },
      { item: 'lowerWideInput', rect: lowerWideInput },
    ],
    'down'
  );
  assert.equal(picked === 'leftTab' || picked === 'rightTab', true);
});

test('findBestDirectionalCandidate ignores nested card corner quick-actions so arrows glide across cards cleanly', () => {
  const card1 = rect(300, 500, 168, 310);
  const card1Fav = rect(392, 508, 32, 32);
  const card1Block = rect(428, 508, 32, 32);
  const card2 = rect(484, 500, 168, 310);
  const heroBtn = rect(288, 390, 150, 44);

  const candidates: FocusCandidate<string>[] = [
    { item: 'card1Fav', rect: card1Fav, isSecondary: true },
    { item: 'card1Block', rect: card1Block, isSecondary: true },
    { item: 'card2', rect: card2 },
    { item: 'heroBtn', rect: heroBtn },
  ];

  assert.equal(findBestDirectionalCandidate(card1, candidates, 'right'), 'card2');
  assert.equal(findBestDirectionalCandidate(card1, candidates, 'up'), 'heroBtn');

  // Moving left from card2 should focus card1, not card1Block micro-button
  const fromCard2 = findBestDirectionalCandidate(
    card2,
    [
      { item: 'card1', rect: card1 },
      { item: 'card1Block', rect: card1Block, isSecondary: true },
    ],
    'left'
  );
  assert.equal(fromCard2, 'card1');

  // Moving from a secondary button itself can still reach siblings and adjacent cards
  assert.equal(
    findBestDirectionalCandidate(
      card1Fav,
      [
        { item: 'card1Block', rect: card1Block, isSecondary: true },
        { item: 'card2', rect: card2 },
      ],
      'right',
      { currentIsSecondary: true }
    ),
    'card1Block'
  );
});

test('findBestDirectionalCandidate avoids jumping up/down to shorter elements on the exact same row', () => {
  const tallLeft = rect(100, 100, 140, 48);
  const shortRightSameRow = rect(260, 100, 100, 28);
  const rowAbove = rect(100, 30, 140, 40);

  const picked = findBestDirectionalCandidate(
    tallLeft,
    [
      { item: 'shortRightSameRow', rect: shortRightSameRow },
      { item: 'rowAbove', rect: rowAbove },
    ],
    'up'
  );
  assert.equal(picked, 'rowAbove');
});

test('shouldLetElementHandleArrow allows escaping inputs at boundaries and sliders marked data-spatial-pass', () => {
  const makeInput = (props: {
    type?: string;
    value?: string;
    selectionStart?: number;
    selectionEnd?: number;
    spatialPass?: boolean;
  }) =>
    ({
      tagName: 'INPUT',
      value: props.value ?? '',
      selectionStart: props.selectionStart ?? 0,
      selectionEnd: props.selectionEnd ?? 0,
      getAttribute: (name: string) => {
        if (name === 'type') return props.type ?? 'text';
        if (name === 'data-spatial-pass') return props.spatialPass ? 'true' : null;
        return null;
      },
    }) as unknown as Element;

  const emptySearch = makeInput({ type: 'search', value: '' });
  assert.equal(shouldLetElementHandleArrow(emptySearch, 'left'), false);
  assert.equal(shouldLetElementHandleArrow(emptySearch, 'right'), false);
  assert.equal(shouldLetElementHandleArrow(emptySearch, 'down'), false);

  const midWordText = makeInput({ type: 'text', value: 'Claro', selectionStart: 2, selectionEnd: 2 });
  assert.equal(shouldLetElementHandleArrow(midWordText, 'left'), true);
  assert.equal(shouldLetElementHandleArrow(midWordText, 'right'), true);
  assert.equal(shouldLetElementHandleArrow(midWordText, 'up'), false);

  const atStart = makeInput({ type: 'text', value: 'Claro', selectionStart: 0, selectionEnd: 0 });
  assert.equal(shouldLetElementHandleArrow(atStart, 'left'), false);
  assert.equal(shouldLetElementHandleArrow(atStart, 'right'), true);

  const atEnd = makeInput({ type: 'text', value: 'Claro', selectionStart: 5, selectionEnd: 5 });
  assert.equal(shouldLetElementHandleArrow(atEnd, 'right'), false);
  assert.equal(shouldLetElementHandleArrow(atEnd, 'left'), true);

  const passSlider = makeInput({ type: 'range', spatialPass: true });
  assert.equal(shouldLetElementHandleArrow(passSlider, 'left'), false);
  assert.equal(shouldLetElementHandleArrow(passSlider, 'right'), false);
});

test('findBestDirectionalCandidate: grelha completa anda sem saltos nem diagonais', () => {
  // Grelha 4x3 de cards + sidebar à esquerda + faixa de categorias acima.
  const cells: FocusCandidate<string>[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      cells.push({ item: `r${row}c${col}`, rect: rect(260 + col * 180, 200 + row * 260) });
    }
  }
  const sidebar = { item: 'sidebar', rect: rect(16, 220, 200, 48) };
  const chip = { item: 'chip', rect: rect(260, 120, 140, 40) };
  const all = [sidebar, chip, ...cells];
  const at = (id: string) => all.find((c) => c.item === id)!.rect;

  // Direita percorre a linha inteira, um card de cada vez.
  assert.equal(findBestDirectionalCandidate(at('r0c0'), all, 'right'), 'r0c1');
  assert.equal(findBestDirectionalCandidate(at('r0c1'), all, 'right'), 'r0c2');
  assert.equal(findBestDirectionalCandidate(at('r0c2'), all, 'right'), 'r0c3');
  // Baixo desce na mesma coluna; cima volta na mesma coluna.
  assert.equal(findBestDirectionalCandidate(at('r0c2'), all, 'down'), 'r1c2');
  assert.equal(findBestDirectionalCandidate(at('r1c2'), all, 'down'), 'r2c2');
  assert.equal(findBestDirectionalCandidate(at('r2c2'), all, 'up'), 'r1c2');
  // Esquerda da primeira coluna entra na sidebar; direita da sidebar
  // entra no card alinhado da primeira coluna.
  assert.equal(findBestDirectionalCandidate(at('r0c0'), all, 'left'), 'sidebar');
  assert.equal(findBestDirectionalCandidate(at('sidebar'), all, 'right'), 'r0c0');
  // Cima da primeira linha sobe para a faixa de categorias alinhada.
  assert.equal(findBestDirectionalCandidate(at('r0c0'), all, 'up'), 'chip');
  // Bordas: sem candidato na direção, null (foco fica onde está).
  assert.equal(findBestDirectionalCandidate(at('r0c3'), all, 'right'), null);
  assert.equal(findBestDirectionalCandidate(at('r2c0'), all, 'down'), null);
});

test('findBestDirectionalCandidate: rail horizontal não salta para a linha de baixo', () => {
  const rail1 = rect(260, 200);
  const rail2 = rect(440, 200);
  const rail3 = rect(620, 200);
  const belowNear = rect(300, 500, 300, 48); // botão largo logo abaixo
  const candidates: FocusCandidate<string>[] = [
    { item: 'rail2', rect: rail2 },
    { item: 'rail3', rect: rail3 },
    { item: 'below', rect: belowNear },
  ];
  assert.equal(findBestDirectionalCandidate(rail1, candidates, 'right'), 'rail2');
  assert.equal(findBestDirectionalCandidate(rail1, candidates, 'down'), 'below');
});

test('barra de progresso do player (div role=slider): setas movem o foco, nunca seek', () => {
  const progressBar = {
    tagName: 'DIV',
    getAttribute: (name: string) => (name === 'role' ? 'slider' : null),
  } as unknown as Element;
  for (const direction of ['left', 'right', 'up', 'down'] as const) {
    assert.equal(shouldLetElementHandleArrow(progressBar, direction), false);
  }
});

test('hasHiddenClassMarker: vistas keep-alive ocultas e HUD auto-oculto saem sem getComputedStyle', () => {
  // Vista keep-alive oculta (hidden + aria-hidden no contentor).
  assert.equal(hasHiddenClassMarker('sants-page px-4 py-5 hidden'), true);
  // HUD do player auto-oculto.
  assert.equal(hasHiddenClassMarker('opacity-0 pointer-events-none'), true);
  assert.equal(hasHiddenClassMarker('opacity-0 invisible pointer-events-none'), true);
  // Visível: opacity-100, e variantes hover/focus não escondem por si.
  assert.equal(hasHiddenClassMarker('sants-page px-4 py-5'), false);
  assert.equal(hasHiddenClassMarker('opacity-100'), false);
  assert.equal(hasHiddenClassMarker('opacity-0 group-hover/card:opacity-100'), true);
  assert.equal(hasHiddenClassMarker('group-hover:opacity-100 focus-visible:opacity-100'), false);
  assert.equal(hasHiddenClassMarker(''), false);
  assert.equal(hasHiddenClassMarker(null), false);
  assert.equal(hasHiddenClassMarker(undefined), false);
  // Tokens parecidos não contam (só o token exato esconde).
  assert.equal(hasHiddenClassMarker('overflow-hidden'), false);
  assert.equal(hasHiddenClassMarker('opacity-05'), false);
});

test('hasHiddenClassMarker: variantes responsivas resolvem pela largura (regressão barra lateral)', () => {
  const sidebar = 'sants-sidebar hidden md:flex w-52 lg:w-56 flex-col';
  // TV/desktop (md+): barra lateral visível e focável — era isto que a
  // correção anterior partiu ao tratar 'hidden' como oculto sempre.
  assert.equal(hasHiddenClassMarker(sidebar, 1024), false);
  assert.equal(hasHiddenClassMarker(sidebar, 768), false);
  assert.equal(hasHiddenClassMarker(sidebar, 1366), false);
  // Celular (< md): barra lateral escondida, fora dos candidatos.
  assert.equal(hasHiddenClassMarker(sidebar, 767), true);
  assert.equal(hasHiddenClassMarker(sidebar, 390), true);

  // Inverso: topbar/barra inferior móvel 'md:hidden' — visíveis no
  // celular, excluídas em ecrã largo (antes eram candidatas escondidas).
  const bottomNav = 'sants-bottomnav md:hidden h-14 grid';
  assert.equal(hasHiddenClassMarker(bottomNav, 390), false);
  assert.equal(hasHiddenClassMarker(bottomNav, 767), false);
  assert.equal(hasHiddenClassMarker(bottomNav, 768), true);
  assert.equal(hasHiddenClassMarker(bottomNav, 1024), true);
  assert.equal(hasHiddenClassMarker('sants-topbar md:hidden flex', 1024), true);
  assert.equal(hasHiddenClassMarker('sants-topbar md:hidden flex', 390), false);

  // Outras variantes reais da app: setas de trilho/herói e spans.
  assert.equal(hasHiddenClassMarker('hidden md:flex opacity-0 group-hover/rail:opacity-100', 1024), true); // opacity-0 continua a esconder
  assert.equal(hasHiddenClassMarker('hidden sm:inline', 390), true);
  assert.equal(hasHiddenClassMarker('hidden sm:inline', 640), false);
  assert.equal(hasHiddenClassMarker('hidden lg:block', 1024), false);
  assert.equal(hasHiddenClassMarker('hidden lg:block', 800), true);
  assert.equal(hasHiddenClassMarker('hidden md:inline', 1024), false);

  // 'hidden' sozinho (keep-alive) oculta em qualquer largura.
  assert.equal(hasHiddenClassMarker('sants-page hidden', 390), true);
  assert.equal(hasHiddenClassMarker('sants-page hidden', 1366), true);

  // max-*: esconde só abaixo do breakpoint.
  assert.equal(hasHiddenClassMarker('flex max-md:hidden', 390), true);
  assert.equal(hasHiddenClassMarker('flex max-md:hidden', 1024), false);

  // Opacity/visibility/pointer-events responsivos resolvem igual.
  assert.equal(hasHiddenClassMarker('opacity-0 md:opacity-100', 1024), false);
  assert.equal(hasHiddenClassMarker('opacity-0 md:opacity-100', 390), true);
  assert.equal(hasHiddenClassMarker('invisible lg:visible', 1366), false);
  assert.equal(hasHiddenClassMarker('pointer-events-none md:pointer-events-auto', 1024), false);
  assert.equal(hasHiddenClassMarker('opacity-100 md:opacity-0', 1024), true);

  // Variantes de estado nunca revelam para o controle.
  assert.equal(hasHiddenClassMarker('hidden group-hover:flex', 1366), true);
  assert.equal(hasHiddenClassMarker('opacity-0 focus-visible:opacity-100', 1366), true);
});

test('shouldCoalesceKeyRepeat: primeira pressão nunca espera, repeat rápido funde', () => {
  assert.equal(shouldCoalesceKeyRepeat(false, 1000, 1005), false);
  assert.equal(shouldCoalesceKeyRepeat(true, 1000, 1010), true);
  assert.equal(shouldCoalesceKeyRepeat(true, 1000, 1044), true);
  assert.equal(shouldCoalesceKeyRepeat(true, 1000, 1045), false);
  assert.equal(shouldCoalesceKeyRepeat(true, 1000, 1200), false);
});

test('pickNavEntryIndex: entrar na barra lateral foca a aba ativa, não item alinhado', () => {
  const views = ['inicio', 'canais', 'filmes', 'series', 'radios', 'perfil', 'configuracoes'];
  assert.equal(pickNavEntryIndex(views, 'inicio'), 0);
  assert.equal(pickNavEntryIndex(views, 'filmes'), 2);
  assert.equal(pickNavEntryIndex(views, 'configuracoes'), 6);
  // Aba sem item no menu (ex.: Adultos desligado) cai no primeiro.
  assert.equal(pickNavEntryIndex(views, 'adultos'), 0);
  assert.equal(pickNavEntryIndex(views, null), 0);
  assert.equal(pickNavEntryIndex([], 'inicio'), -1);
});

test('clampNavIndex: pontas da navegação param, sem saltar para o conteúdo', () => {
  assert.equal(clampNavIndex(0, -1, 12), 0); // cima antes de Início fica
  assert.equal(clampNavIndex(11, 1, 12), 11); // baixo depois de Configurações fica
  assert.equal(clampNavIndex(0, 1, 12), 1);
  assert.equal(clampNavIndex(11, -1, 12), 10);
  assert.equal(clampNavIndex(-1, 1, 12), 0);
  assert.equal(clampNavIndex(-1, -1, 12), 11);
  assert.equal(clampNavIndex(0, 1, 0), -1);
});

test('pickRemembered: memória de retorno só vale se o elemento ainda existir', () => {
  const card = { id: 'card' };
  assert.equal(pickRemembered(card, [{ id: 'x' }, card]), card);
  assert.equal(pickRemembered(card, [{ id: 'x' }]), null);
  assert.equal(pickRemembered(null, [card]), null);
});

test('isSameRow: esquerda na borda da linha não é diagonal para outra linha', () => {
  const card = rect(300, 500, 220, 140);
  assert.equal(isSameRow(card, rect(60, 520, 220, 140)), true);
  assert.equal(isSameRow(card, rect(60, 560, 220, 140)), true);
  assert.equal(isSameRow(card, rect(60, 300, 220, 140)), false); // herói acima
  assert.equal(isSameRow(card, rect(60, 760, 220, 140)), false); // trilho abaixo
});

test('pickColumnCandidate: descer entre trilhos mantém a coluna', () => {
  const row: FocusCandidate<string>[] = [
    { item: 'c1', rect: rect(240, 600) },
    { item: 'c2', rect: rect(420, 600) },
    { item: 'c3', rect: rect(600, 600) },
  ];
  assert.equal(pickColumnCandidate(500, row), 'c2'); // centro de c2
  assert.equal(pickColumnCandidate(320, row), 'c1');
  assert.equal(pickColumnCandidate(900, row), 'c3');
  assert.equal(pickColumnCandidate(500, []), null);
});
