// SantsTV Pro Max — Aba Futebol (repositório sants-jogos-do-dia).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FUTEBOL_DATA_URL,
  clearFutebolCache,
  featuredFutebolJogo,
  fetchFutebolDados,
  formatFutebolHora,
  futebolDataUrl,
  getFutebolDados,
  hojeBrasilia,
  normalizeFutebolJogo,
  parseFutebolDados,
  splitFutebolJogos,
  statusDoJogo,
  type FutebolJogo,
} from '../services/futebolApi';

// 12/12/2026 19:32 em Brasília.
const NOW = Date.parse('2026-12-12T19:32:00-03:00');

const RAW_JOGO = {
  id: '2026-12-12-1400-palmeiras-x-mamelodi-sundowns',
  esporte: 'Futebol',
  categoria: 'Copa Intercontinental',
  titulo: 'Palmeiras x Mamelodi Sundowns',
  mandante: 'Palmeiras',
  visitante: 'Mamelodi Sundowns',
  data: '2026-12-12',
  hora: '14:00',
  inicio_iso: '2026-12-12T14:00:00-03:00',
  status: 'encerrado',
  transmissao: 'confirmada',
  canais: [
    { nome: 'Globo', chave: 'globo', tipo: 'tv_aberta' },
    { nome: 'sportv', chave: 'sportv', tipo: 'tv_fechada' },
    { nome: 'CazéTV', chave: 'cazetv', tipo: 'youtube' },
  ],
  confianca: 'alta',
  santstv: { canais_chave: ['globo', 'sportv', 'cazetv'], canal_principal_chave: 'globo' },
};

function makeJogo(overrides: Partial<FutebolJogo> = {}): FutebolJogo {
  return {
    id: '1',
    competicao: 'Brasileirão Série A',
    titulo: 'Flamengo x Palmeiras',
    mandante: 'Flamengo',
    visitante: 'Palmeiras',
    data: '2026-12-12',
    hora: '20:00',
    inicioIso: '2026-12-12T20:00:00-03:00',
    status: 'agendado',
    transmissao: 'confirmada',
    canais: [{ nome: 'Premiere', chave: 'premiere', tipo: 'tv_fechada' }],
    canalPrincipalChave: 'premiere',
    confianca: 'alta',
    ...overrides,
  };
}

test('normalizeFutebolJogo aceita o formato real do sants-jogos-do-dia', () => {
  const jogo = normalizeFutebolJogo(RAW_JOGO, NOW);
  assert.ok(jogo);
  assert.equal(jogo?.competicao, 'Copa Intercontinental');
  assert.equal(jogo?.canais.length, 3);
  assert.equal(jogo?.canalPrincipalChave, 'globo');
  assert.equal(jogo?.status, 'encerrado');
});

test('normalizeFutebolJogo rejeita outro esporte e jogo sem data válida', () => {
  assert.equal(normalizeFutebolJogo({ ...RAW_JOGO, esporte: 'Basquete' }, NOW), null);
  assert.equal(normalizeFutebolJogo({ ...RAW_JOGO, esporte: 'Futsal' }, NOW), null);
  assert.equal(normalizeFutebolJogo({ ...RAW_JOGO, inicio_iso: 'não-data' }, NOW), null);
  assert.equal(normalizeFutebolJogo(null, NOW), null);
});

test('parseFutebolDados fica só com futebol de hoje, ordenado por horário', () => {
  const parsed = parseFutebolDados(
    {
      gerado_em: '2026-12-12T19:17:00-03:00',
      hoje: '2026-12-12',
      escopo: 'futebol',
      dias: 1,
      jogos: [
        { ...RAW_JOGO, id: 'tarde', hora: '21:00', inicio_iso: '2026-12-12T21:00:00-03:00' },
        RAW_JOGO,
        { ...RAW_JOGO, id: 'amanha', data: '2026-12-13', inicio_iso: '2026-12-13T14:00:00-03:00' },
        { ...RAW_JOGO, id: 'volei', esporte: 'Vôlei' },
      ],
    },
    NOW
  );
  assert.ok(parsed);
  assert.deepEqual(parsed?.jogos.map((j) => j.id), [RAW_JOGO.id, 'tarde']);
  assert.equal(parseFutebolDados({ jogos: 'não-lista' }, NOW), null);
  assert.equal(parseFutebolDados(null, NOW), null);
});

test('statusDoJogo usa o relógio, não o carimbo horário do JSON', () => {
  assert.equal(statusDoJogo('2026-12-12T21:00:00-03:00', NOW), 'agendado');
  assert.equal(statusDoJogo('2026-12-12T19:00:00-03:00', NOW), 'ao_vivo');
  assert.equal(statusDoJogo('2026-12-12T14:00:00-03:00', NOW), 'encerrado');
});

test('hojeBrasilia vira o dia à meia-noite de Brasília', () => {
  assert.equal(hojeBrasilia(Date.parse('2026-12-13T02:30:00Z')), '2026-12-12');
  assert.equal(hojeBrasilia(Date.parse('2026-12-13T03:30:00Z')), '2026-12-13');
});

test('splitFutebolJogos separa ao vivo, ainda hoje e encerrados', () => {
  const live = makeJogo({ id: 'live', status: 'ao_vivo', inicioIso: '2026-12-12T19:00:00-03:00' });
  const soon = makeJogo({ id: 'soon' });
  const done = makeJogo({ id: 'done', status: 'encerrado', inicioIso: '2026-12-12T14:00:00-03:00' });
  const split = splitFutebolJogos([soon, done, live]);
  assert.deepEqual(split.live.map((j) => j.id), ['live']);
  assert.deepEqual(split.soon.map((j) => j.id), ['soon']);
  assert.deepEqual(split.finished.map((j) => j.id), ['done']);
  assert.equal(featuredFutebolJogo([soon, live])?.id, 'live');
  assert.equal(featuredFutebolJogo([soon])?.id, 'soon');
  assert.equal(featuredFutebolJogo([]), null);
});

test('formatFutebolHora mostra a hora de Brasília do JSON', () => {
  assert.equal(formatFutebolHora(makeJogo()), '20:00');
  assert.equal(formatFutebolHora({ hora: '', inicioIso: '2026-12-12T23:30:00Z' }), '20:30');
});

test('futebolDataUrl aponta para o jogos.json do sants-jogos-do-dia', () => {
  const url = futebolDataUrl(NOW);
  assert.ok(url.startsWith(FUTEBOL_DATA_URL));
  assert.match(url, /sants-jogos-do-dia\/data\/jogos\.json\?v=\d+$/);
});

test('fetchFutebolDados tenta o Pages direto e cai para o /api/proxy', async () => {
  const payload = JSON.stringify({
    gerado_em: '2026-12-12T19:17:00-03:00',
    hoje: '2026-12-12',
    jogos: [RAW_JOGO],
  });
  const seen: string[] = [];
  const fetcher = async (url: string) => {
    seen.push(url);
    if (url.startsWith(FUTEBOL_DATA_URL)) throw new Error('rede direta falhou');
    return payload;
  };
  const data = await fetchFutebolDados(fetcher, NOW);
  assert.equal(data.jogos.length, 1);
  assert.equal(seen.length, 2);
  assert.ok(seen[1].includes('/api/proxy?url='));
});

test('fetchFutebolDados lança erro quando tudo falha ou o formato é inválido', async () => {
  await assert.rejects(() =>
    fetchFutebolDados(async () => { throw new Error('sem rede'); }, NOW)
  );
  await assert.rejects(() => fetchFutebolDados(async () => '{"jogos":"não-lista"}', NOW));
});

test('getFutebolDados usa o cache curto e refaz depois', async () => {
  clearFutebolCache();
  let calls = 0;
  const payload = JSON.stringify({ gerado_em: null, hoje: '2026-12-12', jogos: [] });
  const fetcher = async () => { calls += 1; return payload; };
  await getFutebolDados(fetcher, NOW);
  await getFutebolDados(fetcher, NOW + 60_000);
  assert.equal(calls, 1);
  await getFutebolDados(fetcher, NOW + 6 * 60_000);
  assert.equal(calls, 2);
  clearFutebolCache();
});
