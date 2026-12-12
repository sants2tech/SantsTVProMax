import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyAudioTrack,
  hasPortugueseTrack,
  pickPreferredAudioTrack,
  pickSilentFallbackTrack,
} from './audioTrackPreference';

const engFirst = [
  { id: 0, name: 'English', lang: 'eng' },
  { id: 1, name: 'Português', lang: 'por' },
];

test('classifyAudioTrack: códigos e nomes pt/en/outras/desconhecida', () => {
  assert.equal(classifyAudioTrack({ id: 0, name: 'Áudio 1', lang: 'pt-BR' }), 'pt');
  assert.equal(classifyAudioTrack({ id: 0, name: 'Dublado' }), 'pt');
  assert.equal(classifyAudioTrack({ id: 0, name: 'Português', lang: 'und' }), 'pt');
  assert.equal(classifyAudioTrack({ id: 0, name: 'Original', lang: 'eng' }), 'en');
  assert.equal(classifyAudioTrack({ id: 0, name: 'Inglês' }), 'en');
  assert.equal(classifyAudioTrack({ id: 0, name: 'Español', lang: 'spa' }), 'other');
  assert.equal(classifyAudioTrack({ id: 0, name: 'Áudio 2' }), 'unknown');
});

test('pickPreferredAudioTrack: português vence a predefinida inglesa', () => {
  assert.equal(pickPreferredAudioTrack(engFirst, 0), 1);
  assert.equal(pickPreferredAudioTrack(engFirst, 1), 1);
});

test('pickPreferredAudioTrack: escolha manual lembrada manda', () => {
  assert.equal(pickPreferredAudioTrack(engFirst, 1, 'en'), 0);
  assert.equal(pickPreferredAudioTrack(engFirst, 0, 'pt'), 1);
});

test('pickPreferredAudioTrack: sem português mantém a atual; sem faixas -1', () => {
  const onlyEn = [{ id: 0, name: 'English', lang: 'en' }];
  assert.equal(pickPreferredAudioTrack(onlyEn, 0), 0);
  assert.equal(pickPreferredAudioTrack([], -1), -1);
});

test('pickSilentFallbackTrack: havendo português nunca troca para inglês', () => {
  // Atual portuguesa silenciosa, alternativa só inglesa: fica (null).
  assert.equal(pickSilentFallbackTrack(engFirst, 1, new Set([1])), null);
  const twoPt = [
    { id: 0, name: 'English', lang: 'eng' },
    { id: 1, name: 'Português AC3', lang: 'por' },
    { id: 2, name: 'Português AAC', lang: 'por' },
  ];
  assert.equal(pickSilentFallbackTrack(twoPt, 1, new Set([1])), 2);
  const ptAndUnknown = [
    { id: 0, name: 'Áudio 1' },
    { id: 1, name: 'Português', lang: 'por' },
    { id: 2, name: 'English', lang: 'eng' },
  ];
  assert.equal(pickSilentFallbackTrack(ptAndUnknown, 1, new Set([1])), 0);
});

test('pickSilentFallbackTrack: sem português tenta desconhecida/outra antes de inglês', () => {
  const tracks = [
    { id: 0, name: 'English', lang: 'eng' },
    { id: 1, name: 'Español', lang: 'spa' },
    { id: 2, name: 'Áudio 3' },
  ];
  assert.equal(pickSilentFallbackTrack(tracks, 0, new Set([0])), 2);
  assert.equal(pickSilentFallbackTrack(tracks, 0, new Set([0, 2])), 1);
  assert.equal(hasPortugueseTrack(tracks), false);
  assert.equal(hasPortugueseTrack(engFirst), true);
});
