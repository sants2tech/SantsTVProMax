import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { futemaxCatalogToSection, futemaxEntryToMediaItem } from './futemax.ts';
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

test('Rei dos Embeds: cada entrada tem embed https://v1.rdembed.online/ e fonte iframe, sem duplicatas', () => {
  const section = futemaxCatalogToSection(file);
  const ids = new Set<string>();
  for (const item of section.items) {
    const sources = item.santstv_sources || [];
    assert.ok(sources.length >= 1, item.name);
    assert.ok(sources[0].url.startsWith('https://v1.rdembed.online/'), item.name);
    assert.equal(sources[0].kind, 'iframe');
    assert.equal(item._view, 'canais');
    assert.equal(item.stream_type, 'live');
    assert.ok(!ids.has(sources[0].url), `embed duplicado: ${sources[0].url}`);
    ids.add(sources[0].url);
  }
  assert.equal(ids.size, 327);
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
    assert.ok(item.santstv_sources![0].url.startsWith('https://v1.rdembed.online/'));
  }
  // Os demais 322 não foram testados individualmente: ficam como "ativo na API".
  const others = file.channels.filter((c) => !expected.some(([n]) => n === c.canal));
  assert.equal(others.length, 322);
  assert.ok(others.every((c) => c.status_opcao1 === 'ativo na API'));
});
