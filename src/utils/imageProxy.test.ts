import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeservUrl,
  mediaImageContainerClassName,
  upgradeImageUrlToHttps,
} from './imageProxy';

test('upgradeImageUrlToHttps sobe http para https e deixa https intacto', () => {
  assert.equal(
    upgradeImageUrlToHttps('http://pixcdn.cfd/logo.png'),
    'https://pixcdn.cfd/logo.png'
  );
  assert.equal(
    upgradeImageUrlToHttps('https://pixcdn.cfd/logo.png'),
    'https://pixcdn.cfd/logo.png'
  );
  assert.equal(upgradeImageUrlToHttps(''), '');
});

test('buildWeservUrl constrói o URL do proxy sem esquema', () => {
  assert.equal(
    buildWeservUrl('https://pixcdn.cfd/logo.png'),
    'https://images.weserv.nl/?url=pixcdn.cfd%2Flogo.png'
  );
  assert.equal(
    buildWeservUrl('http://example.com/a/b.png'),
    'https://images.weserv.nl/?url=example.com%2Fa%2Fb.png'
  );
});

test('mediaImageContainerClassName: só máximos não colapsam o logo dos rails', () => {
  // ContentRail (canais e rádios da página inicial): as camadas do
  // MediaImage são absolutas; sem w/h explícitos a caixa era 0×0 e o
  // logo não aparecia, mesmo com a URL correta.
  assert.equal(
    mediaImageContainerClassName(
      'max-h-14 max-w-[75%] object-contain drop-shadow-md group-hover/card:scale-105 transition-transform'
    ),
    'w-full h-full max-h-14 max-w-[75%] object-contain drop-shadow-md group-hover/card:scale-105 transition-transform'
  );
});

test('mediaImageContainerClassName: tamanho explícito e aspect-ratio ficam intactos', () => {
  assert.equal(
    mediaImageContainerClassName('w-full h-full object-cover'),
    'w-full h-full object-cover'
  );
  assert.equal(
    mediaImageContainerClassName('w-full h-56 sm:h-72 object-cover'),
    'w-full h-56 sm:h-72 object-cover'
  );
  assert.equal(
    mediaImageContainerClassName('w-full aspect-video object-cover'),
    'w-full aspect-video object-cover'
  );
  assert.equal(mediaImageContainerClassName('h-14 object-contain'), 'w-full h-14 object-contain');
  assert.equal(mediaImageContainerClassName(''), 'w-full h-full');
});
