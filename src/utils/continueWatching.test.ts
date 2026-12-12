import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearMovieResume,
  continueSourceLabel,
  episodeStartAt,
  episodeWatchState,
  historyProgressPercent,
  historyProgressSeconds,
  isMovieResumeFinished,
  loadMovieResume,
  movieResumeStartAt,
  orderSourcesPreferredFirst,
  saveMovieResume,
} from './continueWatching';
import { memoryResumeStorage, type SeriesResume } from './seriesResume';

test('movie resume: guarda e lê o segundo exato por filme', () => {
  const storage = memoryResumeStorage();
  saveMovieResume(storage, 'k', 'filme-1', { time: 2530.5, duration: 5400, sourceUrl: 'https://a/x.m3u8', updatedAt: 1 });
  const loaded = loadMovieResume(storage, 'k', 'filme-1');
  assert.equal(loaded?.time, 2530.5);
  assert.equal(loaded?.duration, 5400);
  assert.equal(loaded?.sourceUrl, 'https://a/x.m3u8');
  assert.equal(loadMovieResume(storage, 'k', 'outro'), null);
  clearMovieResume(storage, 'k', 'filme-1');
  assert.equal(loadMovieResume(storage, 'k', 'filme-1'), null);
});

test('movie resume: arranque exato, início e fim', () => {
  assert.equal(movieResumeStartAt(null), 0);
  assert.equal(movieResumeStartAt({ time: 3, duration: 5400, updatedAt: 0 }), 0);
  assert.equal(movieResumeStartAt({ time: 2530, duration: 5400, updatedAt: 0 }), 2530);
  assert.equal(isMovieResumeFinished({ time: 5395, duration: 5400, updatedAt: 0 }), true);
  assert.equal(movieResumeStartAt({ time: 5395, duration: 5400, updatedAt: 0 }), 0);
  assert.equal(movieResumeStartAt({ time: 900, duration: 0, updatedAt: 0 }), 900);
});

test('history percent: fração, segundos e dados antigos', () => {
  assert.equal(historyProgressPercent({ _progress: 0.5, _duration: 5400 }), 50);
  assert.equal(historyProgressPercent({ _progressSeconds: 1350, _duration: 5400 }), 25);
  assert.equal(historyProgressPercent({ _progress: 2700, _duration: 5400 }), 50);
  assert.equal(historyProgressPercent({}), 0);
  assert.equal(historyProgressSeconds({ _progress: 0.5, _duration: 5400 }), 2700);
  assert.equal(historyProgressSeconds({ _progressSeconds: 42, _duration: 5400 }), 42);
});

test('fontes: a escolhida/última usada vai primeiro', () => {
  const sources = [{ url: 'a' }, { url: 'b' }, { url: 'c' }];
  assert.deepEqual(orderSourcesPreferredFirst(sources, 'c').map((s) => s.url), ['c', 'a', 'b']);
  assert.deepEqual(orderSourcesPreferredFirst(sources, 'a').map((s) => s.url), ['a', 'b', 'c']);
  assert.deepEqual(orderSourcesPreferredFirst(sources, 'zzz').map((s) => s.url), ['a', 'b', 'c']);
  assert.deepEqual(orderSourcesPreferredFirst(sources, null).map((s) => s.url), ['a', 'b', 'c']);
});

test('episódios: visto/atual/por ver e arranque exato só no atual', () => {
  const resume: SeriesResume = { season: '2', episode: '3', time: 754, duration: 2700, updatedAt: 0 };
  assert.equal(episodeWatchState({ season: '1', episode: '9' }, resume), 'watched');
  assert.equal(episodeWatchState({ season: '2', episode: '2' }, resume), 'watched');
  assert.equal(episodeWatchState({ season: '2', episode: '3' }, resume), 'current');
  assert.equal(episodeWatchState({ season: '2', episode: '4' }, resume), 'unwatched');
  assert.equal(episodeWatchState({ season: '3', episode: '1' }, resume), 'unwatched');
  assert.equal(episodeWatchState({ season: '2', episode: '3' }, null), 'unwatched');
  assert.equal(episodeStartAt({ season: '2', episode: '3' }, resume), 754);
  assert.equal(episodeStartAt({ season: '2', episode: '4' }, resume), 0);
  assert.equal(
    episodeStartAt({ season: '2', episode: '3' }, { ...resume, time: 2695 }),
    0
  );
});

test('rótulo de fonte sem expor URL', () => {
  assert.equal(continueSourceLabel({ url: 'https://x/y.m3u8' }, 0), 'Fonte 1');
  assert.equal(
    continueSourceLabel({ url: 'https://x/y.m3u8', label: 'Servidor A', quality: 'FHD', language: 'dub' }, 1),
    'Servidor A · FHD · Dublado'
  );
});
