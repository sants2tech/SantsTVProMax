import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { directLinkLabel, futemaxCatalogToSection, futemaxEntryToMediaItem } from './futemax.ts';
import type { FutemaxCatalogFile } from './futemax.ts';

// A lista local do Pro Max é a do Rei dos Embeds (reidosembeds.lat), snapshot
// de 2026-12-10 em ~/workspace/reidosembeds-lista-completa.csv. O módulo
// mantém o nome histórico "futemax" (e o kind interno 'futemax') para não
// quebrar storage/listSource/App; só o ficheiro e o conteúdo mudaram.
const jsonPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/reidosembeds-channels.json');
const file = JSON.parse(readFileSync(jsonPath, 'utf-8')) as FutemaxCatalogFile;

test('Rei dos Embeds: lista local tem 327 entradas', () => {
  assert.equal(file.channels.length, 327);
  assert.equal(file.count, 327);
  assert.equal(file.source, 'Rei dos Embeds (https://reidosembeds.lat/)');
  assert.equal(file.verified, '2026-12-10');
});

test('Rei dos Embeds: categorias do CSV presentes (15)', () => {
  const section = futemaxCatalogToSection(file);
  assert.equal(section.items.length, 327);
  assert.deepEqual(
    section.categories.map((c) => c.category_name).sort(),
    ['24 Horas', 'Adulto', 'Canais Abertos', 'Desenhos', 'Documentários', 'Esportes', 'Filmes', 'Geral', 'Infantil', 'Inglês', 'MiamiTV', 'Notícias', 'Realitys', 'Séries', 'Variedades'].sort()
  );
});

test('Rei dos Embeds: 135 canais têm link direto Lixe (.m3u8) como PRIMEIRA fonte; 192 só têm o embed', () => {
  const section = futemaxCatalogToSection(file);
  const withDirect = file.channels.filter((c) => (c.links_diretos || []).length > 0);
  const withoutDirect = file.channels.filter((c) => (c.links_diretos || []).length === 0);
  assert.equal(withDirect.length, 135);
  assert.equal(withoutDirect.length, 192);
  assert.equal(
    withDirect.reduce((n, c) => n + (c.links_diretos || []).length, 0),
    254
  );
  for (const item of section.items) {
    const sources = item.santstv_sources || [];
    const entry = file.channels.find((c) => c.canal === item.name)!;
    const directs = (entry.links_diretos || []).filter((u) => u.startsWith('https://live.lixe.net/hls/g3/'));
    assert.equal(directs.length, (entry.links_diretos || []).length, item.name);
    assert.equal(entry.direct_url, directs[0] || null, item.name);
    // As fontes diretas vêm primeiro, com kind 'video'; o embed fica
    // sempre depois, como fallback, com kind 'iframe'.
    for (let i = 0; i < directs.length; i++) {
      assert.equal(sources[i].kind, 'video', item.name);
      assert.equal(sources[i].url, directs[i], item.name);
      assert.ok(sources[i].label?.startsWith('Direto · '), item.name);
      assert.ok(/\.m3u8$/.test(sources[i].url), item.name);
    }
    const embed = sources.find((s) => s.kind === 'iframe');
    assert.ok(embed, item.name);
    assert.ok(embed!.url.startsWith('https://v1.rdembed.online/'), item.name);
    assert.equal(item._view, 'canais');
    assert.equal(item.stream_type, 'live');
  }
  // Sem duplicatas de embed.
  const embeds = section.items.map((i) => i.santstv_sources!.find((s) => s.kind === 'iframe')!.url);
  assert.equal(new Set(embeds).size, 327);
});

test('Rei dos Embeds: rótulo do link direto usa o nome/qualidade da URL Lixe', () => {
  assert.equal(
    directLinkLabel('https://live.lixe.net/hls/g3/SporTV%20UHD%20TV/index.m3u8', 'SporTV'),
    'Direto · SporTV UHD'
  );
  assert.equal(
    directLinkLabel('https://live.lixe.net/hls/g3/A%26E%2B%20TV/index.m3u8', 'A&E'),
    'Direto · A&E+'
  );
  assert.equal(directLinkLabel('https://exemplo.com/x.m3u8', 'Canal X'), 'Direto · Canal X');
});

test('Rei dos Embeds: nenhum canal aponta para a lista Saimo nem para o FuteMax', () => {
  const raw = readFileSync(jsonPath, 'utf-8');
  assert.ok(!raw.includes('canais-saimo.pages.dev'));
  assert.ok(!raw.includes('filmes-saimo.pages.dev'));
  assert.ok(!raw.includes('saimo'));
  assert.ok(!raw.includes('futemaxtvs.rest'));
  assert.ok(!raw.includes('futemax-channels.json'));
});

test('Rei dos Embeds: os 5 canais que falharam no teste de 2026-12-10 continuam na lista com o status registrado', () => {
  const byName = new Map(file.channels.map((c) => [c.canal, c]));
  const expected: Array<[string, string]> = [
    ['A&E', 'conexao recusada (pentersa.lat) no teste 2026-12-10'],
    ['Globo SP', 'tela cinza / imagem quebrada no teste 2026-12-10'],
    ['Premiere 1', 'tela cinza / imagem quebrada no teste 2026-12-10'],
    ['SporTV', 'tela cinza / imagem quebrada no teste 2026-12-10'],
    ['CNN Brasil', 'tela preta / iframe vazio no teste 2026-12-10'],
  ];
  for (const [name, observacao] of expected) {
    const entry = byName.get(name);
    assert.ok(entry, name);
    assert.equal(entry!.observacao, observacao);
    assert.equal(entry!.status_opcao1, 'falhou no teste 2026-12-10');
    const item = futemaxEntryToMediaItem(entry!);
    assert.equal(item._futemaxStatus, 'falhou no teste 2026-12-10');
    // O embed continua presente como fallback (1.2.0: os diretos vêm
    // primeiro; A&E tem 2 links diretos, os outros 4 aqui não têm).
    assert.ok(
      item.santstv_sources!.some(
        (s) => s.kind === 'iframe' && s.url.startsWith('https://v1.rdembed.online/')
      )
    );
  }
  // Os demais 322 não foram testados individualmente: ficam como "ativo na API".
  const others = file.channels.filter((c) => !expected.some(([n]) => n === c.canal));
  assert.equal(others.length, 322);
  assert.ok(others.every((c) => c.status_opcao1 === 'ativo na API'));
});

test('1.3.5: A Fazenda/ESPN/Globo AL/Globo BA/Band BA abrem iframe já; SporTV continua direto primeiro', () => {
  const section = futemaxCatalogToSection(file);
  for (const name of ['A Fazenda', 'ESPN', 'Globo AL', 'Globo BA', 'Band BA']) {
    const item = section.items.find((i) => i.name === name)!;
    assert.ok(item, name);
    assert.equal(item.santstv_sources![0].kind, 'iframe', name);
    assert.ok(item.santstv_sources![0].url.startsWith('https://v1.rdembed.online/'), name);
    assert.equal(item.santstv_sources![0].resolveSlug, undefined, name);
  }
  const sportv = section.items.find((i) => i.name === 'SporTV')!;
  assert.equal(sportv.santstv_sources![0].kind, 'video');
  assert.ok(/\.m3u8$/.test(sportv.santstv_sources![0].url));
  // Nenhuma fonte de nenhum canal leva resolveSlug (sem resolvedor).
  for (const item of section.items) {
    for (const src of item.santstv_sources || []) {
      assert.equal(src.resolveSlug, undefined, item.name);
    }
  }
});
