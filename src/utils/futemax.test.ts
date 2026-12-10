import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { futemaxCatalogToSection, futemaxEntryToMediaItem } from './futemax.ts';
import type { FutemaxCatalogFile } from './futemax.ts';

const jsonPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/futemax-channels.json');
const file = JSON.parse(readFileSync(jsonPath, 'utf-8')) as FutemaxCatalogFile;

test('FuteMax: lista local tem 153 entradas', () => {
  assert.equal(file.channels.length, 153);
  assert.equal(file.count, 153);
});

test('FuteMax: categorias do CSV presentes (5)', () => {
  const section = futemaxCatalogToSection(file);
  assert.equal(section.items.length, 153);
  assert.deepEqual(
    section.categories.map((c) => c.category_name).sort(),
    ['Documentarios/Variedades/Noticias', 'Esportes', 'Filmes/Series', 'Infantil', 'TV Aberta'].sort()
  );
});

test('FuteMax: cada entrada tem embed https e fonte iframe', () => {
  const section = futemaxCatalogToSection(file);
  for (const item of section.items) {
    const sources = item.santstv_sources || [];
    assert.ok(sources.length >= 1, item.name);
    assert.ok(sources[0].url.startsWith('https://v1.rdembed.online/') || sources[0].url.startsWith('https://nossoplayeronlinehd.sbs/'), item.name);
    assert.equal(sources[0].kind, 'iframe');
    assert.equal(item._view, 'canais');
    assert.equal(item.stream_type, 'live');
  }
});

test('FuteMax: nenhum canal aponta para a lista Saimo', () => {
  const raw = readFileSync(jsonPath, 'utf-8');
  assert.ok(!raw.includes('canais-saimo.pages.dev'));
  assert.ok(!raw.includes('filmes-saimo.pages.dev'));
  assert.ok(!raw.includes('saimo'));
});

test('FuteMax: canais com problema na extração continuam na lista', () => {
  const names = file.channels.map((c) => c.canal);
  for (const name of ['BBB 2026', 'Paramount Network', 'Record MG', 'Comedy Central', 'Nickelodeon', 'Nick Jr.']) {
    assert.ok(names.includes(name), name);
  }
  const bbb = futemaxEntryToMediaItem(file.channels.find((c) => c.canal === 'BBB 2026')!);
  assert.equal(bbb._futemaxStatus, 'FORA DO AR - dominio nao resolve');
});

test('FuteMax: variantes têm embeds alternativos como fontes de reserva', () => {
  const section = futemaxCatalogToSection(file);
  const espn2 = section.items.find((i) => i.name === 'ESPN 2');
  assert.ok(espn2);
  // ESPN 2 estava com tela preta no embed próprio; o embed do ESPN funciona e traz ESPN 2 como Fonte.
  assert.ok((espn2.santstv_sources || []).length > 1);
  assert.ok((espn2.santstv_sources || []).every((s) => s.kind === 'iframe'));
});
