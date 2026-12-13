import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSameOriginImageUrl,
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

test('buildWeservUrl com opções pede versão redimensionada (TV legacy)', () => {
  assert.equal(
    buildWeservUrl('https://static.tvmaze.com/poster.jpg', {
      width: 240,
      output: 'jpg',
      quality: 70,
    }),
    'https://images.weserv.nl/?url=static.tvmaze.com%2Fposter.jpg&w=240&output=jpg&q=70'
  );
  assert.equal(
    buildWeservUrl('https://pixcdn.cfd/logo.png', { width: 320 }),
    'https://images.weserv.nl/?url=pixcdn.cfd%2Flogo.png&w=320'
  );
  // Logos da TV legacy: 480px sem ampliação — fontes grandes descem
  // nítidas, fontes pequenas (90px) ficam nativas em vez de incharem.
  assert.equal(
    buildWeservUrl('https://pixcdn.cfd/logo.png', {
      width: 480,
      output: 'png',
      withoutEnlargement: true,
    }),
    'https://images.weserv.nl/?url=pixcdn.cfd%2Flogo.png&w=480&output=png&we'
  );
  // Logos da TV legacy em jpg achatado sobre a cor da placa clara:
  // muito mais leve que png no roteamento do celular.
  assert.equal(
    buildWeservUrl('https://pixcdn.cfd/logo.png', {
      width: 480,
      output: 'jpg',
      quality: 80,
      withoutEnlargement: true,
      background: 'eef2fa',
    }),
    'https://images.weserv.nl/?url=pixcdn.cfd%2Flogo.png&w=480&output=jpg&q=80&we&bg=eef2fa'
  );
});

test('buildSameOriginImageUrl: imagem pela própria origem (TV legacy)', () => {
  // Logo de canal: 480px sem ampliação, jpg sobre a placa clara — o
  // /api/img busca a variante weserv no servidor e serve da nossa
  // origem, que é a única que a TV alcança de certeza.
  assert.equal(
    buildSameOriginImageUrl('https://pixcdn.cfd/logo.png', {
      width: 480,
      output: 'jpg',
      quality: 80,
      withoutEnlargement: true,
      background: 'eef2fa',
    }),
    '/api/img?url=https%3A%2F%2Fpixcdn.cfd%2Flogo.png&w=480&q=80&we=1&bg=eef2fa'
  );
  // http sobe para https antes de ir para o servidor (mixed-content).
  assert.equal(
    buildSameOriginImageUrl('http://example.com/poster.jpg', { width: 360, quality: 75 }),
    '/api/img?url=https%3A%2F%2Fexample.com%2Fposter.jpg&w=360&q=75'
  );
  // Já da própria origem / data: / vazio passam intactos.
  assert.equal(buildSameOriginImageUrl('/api/img?url=x'), '/api/img?url=x');
  assert.equal(buildSameOriginImageUrl('data:image/png;base64,AA'), 'data:image/png;base64,AA');
  assert.equal(buildSameOriginImageUrl(''), '');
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
