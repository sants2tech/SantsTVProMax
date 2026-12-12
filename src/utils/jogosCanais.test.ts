// SantsTV Pro Max — Vínculo canal de transmissão x canal da lista.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canalPrincipalDoJogo,
  canaisVinculadosDoJogo,
  indexarCanaisDaLista,
  nomeNormalizadoDaLista,
  vincularCanal,
  type CanalTransmissao,
} from './jogosCanais';

// Lista representativa do que o app carrega (nomes reais da lista dele).
const LISTA = [
  'Globo SP', 'Globo MG', 'GloboNews', 'Globoplay Novelas',
  'Record', 'Record News', 'SBT', 'Band', 'Band Sports', 'TV Brasil',
  'SporTV', 'SporTV 2', 'SporTV 3', 'PT - Sporttv 1', 'PT - Sporttv 2',
  'ESPN', 'ESPN 2', 'ESPN 4', 'ESPN 5', 'ESPN 6',
  'Premiere 2', 'Premiere 3', 'Premiere Clubes',
  'Combate', 'TNT', 'TNT Sports 2', 'X Sports', 'SportyNet',
  'CazeTV', 'CazeTV 2', 'Canal GOAT', 'GE TV', 'N Sports',
  'Amazon Prime Video 01', 'Apple TV 01', 'DAZN 2', 'Disney Cartoon',
].map((name) => ({ name }));

const indice = indexarCanaisDaLista(LISTA);

function tx(nome: string, chave: string, tipo = 'tv_fechada'): CanalTransmissao {
  return { nome, chave, tipo };
}

function nomeVinculado(nome: string, chave: string, tipo?: string): string | null {
  return vincularCanal(tx(nome, chave, tipo), indice)?.name ?? null;
}

test('TV aberta vincula à rede/afiliada da lista, nunca a canal de notícias', () => {
  assert.equal(nomeVinculado('Globo', 'globo', 'tv_aberta'), 'Globo SP');
  assert.equal(nomeVinculado('Record', 'record', 'tv_aberta'), 'Record');
  assert.equal(nomeVinculado('Record News', 'record-news', 'tv_aberta'), 'Record News');
  assert.equal(nomeVinculado('SBT', 'sbt', 'tv_aberta'), 'SBT');
  assert.equal(nomeVinculado('Band', 'band', 'tv_aberta'), 'Band');
  assert.equal(nomeVinculado('TV Brasil', 'tv-brasil', 'tv_aberta'), 'TV Brasil');
});

test('SporTV/ESPN/Premiere vinculam só o número exato', () => {
  assert.equal(nomeVinculado('sportv', 'sportv'), 'SporTV');
  assert.equal(nomeVinculado('sportv2', 'sportv2'), 'SporTV 2');
  assert.equal(nomeVinculado('sportv3', 'sportv3'), 'SporTV 3');
  assert.equal(nomeVinculado('sportv4', 'sportv4'), null); // não existe na lista
  assert.equal(nomeVinculado('ESPN', 'espn'), 'ESPN');
  assert.equal(nomeVinculado('ESPN 2', 'espn2'), 'ESPN 2');
  assert.equal(nomeVinculado('ESPN 3', 'espn3'), null); // não existe na lista
  assert.equal(nomeVinculado('ESPN 4', 'espn4'), 'ESPN 4');
  assert.equal(nomeVinculado('Premiere', 'premiere'), 'Premiere Clubes');
  assert.equal(nomeVinculado('Premiere 2', 'premiere2'), 'Premiere 2');
  assert.equal(nomeVinculado('Premiere 7', 'premiere7'), null);
});

test('canais portugueses PT nunca casam com o SporTV brasileiro', () => {
  assert.equal(nomeNormalizadoDaLista({ name: 'PT - Sporttv 1' }), '');
  const soPortugueses = indexarCanaisDaLista([{ name: 'PT - Sporttv 1' }]);
  assert.equal(vincularCanal(tx('sportv', 'sportv'), soPortugueses), null);
});

test('aliases de grafia: BandSports, XSports, ge tv, CazéTV, GOAT', () => {
  assert.equal(nomeVinculado('BandSports', 'bandsports'), 'Band Sports');
  assert.equal(nomeVinculado('XSports', 'xsports', 'tv_aberta'), 'X Sports');
  assert.equal(nomeVinculado('ge tv', 'ge-tv', 'youtube'), 'GE TV');
  assert.equal(nomeVinculado('CazéTV', 'cazetv', 'youtube'), 'CazeTV');
  assert.equal(nomeVinculado('Canal GOAT', 'canal-goat', 'youtube'), 'Canal GOAT');
  assert.equal(nomeVinculado('SportyNet', 'sportynet', 'youtube'), 'SportyNet');
  assert.equal(nomeVinculado('Combate', 'combate'), 'Combate');
  assert.equal(nomeVinculado('TNT Sports', 'tnt-sports'), 'TNT');
  assert.equal(nomeVinculado('TNT Sports 2', 'tnt-sports2'), 'TNT Sports 2');
});

test('streaming sem canal na lista fica sem vínculo (sem play falso)', () => {
  assert.equal(nomeVinculado('Disney+', 'disney-plus', 'streaming'), null);
  assert.equal(nomeVinculado('OneFootball', 'onefootball', 'streaming'), null);
  assert.equal(nomeVinculado('Globoplay', 'globoplay', 'streaming'), null);
  assert.equal(nomeVinculado('DAZN', 'dazn', 'streaming'), null); // só há DAZN 2
  assert.equal(nomeVinculado('Canal GOL Brasil', 'canal-gol-brasil', 'youtube'), null);
  assert.equal(nomeVinculado('YouTube A-Leagues', 'youtube-a-leagues', 'youtube'), null);
  assert.equal(nomeVinculado('Romário TV', 'romario-tv', 'youtube'), null);
});

test('streaming com canal na lista vincula (Prime Video, Apple TV)', () => {
  assert.equal(nomeVinculado('Prime Video', 'prime-video', 'streaming'), 'Amazon Prime Video 01');
  assert.equal(nomeVinculado('Apple TV', 'apple-tv', 'streaming'), 'Apple TV 01');
});

test('simulcast do YouTube vincula ao canal da lista, sem duplicar', () => {
  const vinculados = canaisVinculadosDoJogo(
    [tx('SportyNet', 'sportynet', 'youtube'), tx('YouTube SportyNet', 'youtube-sportynet', 'youtube')],
    indice
  );
  assert.equal(vinculados.length, 1);
  assert.equal(vinculados[0].canal.name, 'SportyNet');
});

test('canal principal: o do JSON se vinculado, senão o primeiro vinculado', () => {
  const canais = [
    tx('Disney+', 'disney-plus', 'streaming'),
    tx('ESPN 4', 'espn4'),
    tx('sportv', 'sportv'),
  ];
  assert.equal(canalPrincipalDoJogo(canais, 'sportv', indice)?.canal.name, 'SporTV');
  // Principal é streaming sem canal na lista: cai para o primeiro vinculado.
  assert.equal(canalPrincipalDoJogo(canais, 'disney-plus', indice)?.canal.name, 'ESPN 4');
  assert.equal(canalPrincipalDoJogo(canais, null, indice)?.canal.name, 'ESPN 4');
});

test('jogo só de streaming/a confirmar não tem canal principal', () => {
  assert.equal(
    canalPrincipalDoJogo([tx('Disney+', 'disney-plus', 'streaming')], 'disney-plus', indice),
    null
  );
  assert.equal(canalPrincipalDoJogo([], null, indice), null);
});

test('canal novo na lista com o mesmo nome passa a vincular sozinho', () => {
  const comGol = indexarCanaisDaLista([...LISTA, { name: 'Canal GOL Brasil' }]);
  assert.equal(
    vincularCanal(tx('Canal GOL Brasil', 'canal-gol-brasil', 'youtube'), comGol)?.name,
    'Canal GOL Brasil'
  );
});
