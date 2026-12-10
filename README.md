# SantsTV Pro Max

Só canais ao vivo — 327 canais Rei dos Embeds — interface Dark Neon
(`#080B16` / `#11182A` / `#286BFF` / `#16D9C0` / `#8B5CFF`), com player
estilo TiviMate, futebol, favoritos, histórico e addons Stremio/Kodi
adicionados pelo utilizador. Nome de exibição: **SantsTV Pro Max**.
Versão **1.1.0**.

> Nova app separada, copiada do SantsTV+ 1.4.4. O SantsTV+ continua
> intacto no seu repositório/site; nada aqui toca nele.

## O que é diferente do SantsTV+

- **Só canais:** sem Filmes/Séries na navegação nem no Início; a pesquisa
  é só de canais. (Com outra fonte — Xtream/Stremio/Kodi — as vistas de
  VOD continuam a funcionar, porque essas fontes trazem o seu próprio VOD.)
- **Lista padrão Rei dos Embeds:** `public/reidosembeds-channels.json` (327 canais,
  snapshot de 2026-12-10 de https://reidosembeds.lat/ — API
  https://reidosembeds.lat/api/channels; o catálogo do site é dinâmico e
  mudou durante a extração). A lista Saimo
  (`canais-saimo.pages.dev` / `filmes-saimo.pages.dev`) **não** é carregada
  por omissão e já não é opção em Configurações › Fonte da lista.
- **Sem EPG:** a lista Rei dos Embeds não traz guia — o guia mostra os canais com
  “Sem programação”.
- **Novo logo:** triângulo de play azul→violeta com rebordo dourado e selo
  “PRO MAX” em ouro `#F5B301` (`src/components/SantsLogo.tsx`,
  `public/logo.svg`, `public/favicon.svg`, `public/manifest.webmanifest`,
  `public/icon-192.png`, `public/icon-512.png`, `public/apple-touch-icon.png`).

## Como os canais tocam

Cada canal é um embed ReiDosEmbeds (`https://v1.rdembed.online/<slug>`).
Não há URL direta de stream (`.m3u8`) — o embed é uma página que só toca
dentro de um `<iframe>`. Por isso as fontes da lista saem com
`kind: 'iframe'` (`src/utils/futemax.ts`) e o `PlayerModal` mostra o embed
num iframe em sandbox (sem `allow-top-navigation`, para o embed não poder
navegar a app). Não há seletor de Fonte/Opções dentro do embed: cada canal
tem um único embed. O caminho antigo `/api/embedtv/resolve` só aceita
`embedtv.cc`, por isso não serve para o rdembed — foi verificado, não assumido.

5 canais falharam no teste de 2026-12-10 no navegador em nuvem (A&E:
conexão recusada; Globo SP, Premiere 1 e SporTV: tela cinza / imagem
quebrada; CNN Brasil: tela preta / iframe vazio) e continuam na lista com
o status registrado; os outros 322 não foram testados individualmente e
estão como “ativo na API”.

## Correr localmente

```bash
npm install
npm run dev      # servidor Express em http://localhost:3000 (Vite + /api/*)
npm run build    # vite build + ficheiro único SantsTV.html
npm run preview  # serve dist/ (estático, sem /api/*)
npm test         # testes dos utils (tsx --test) — 234 testes
npm run lint     # tsc --noEmit
```

## Fontes de catálogo (só dados reais)

- **Rei dos Embeds** (padrão): 327 canais locais em `public/reidosembeds-channels.json`
  (gerado de `reidosembeds-lista-completa.csv`).
- **Addons**: zero pré-instalados. O utilizador adiciona addons Stremio por
  URL de manifesto e addons Kodi (repositório, addon único, ZIP ou M3U).
- **Xtream Codes / lista m3u**: configuráveis em Configurações › Fonte da lista.

## Player e proxy

- Watchdog de arranque (~25 s) em todas as aberturas de vídeo, incluindo
  retoma automática: pausa sem arranque conta como parado; sem sinal, tenta
  a próxima fonte; sem mais fontes, mostra erro com repetição. Fontes
  `iframe` não têm watchdog de vídeo (o iframe não expõe progresso/pausa);
  a troca de fonte é manual no seletor do player.
- Fontes **http** tocam dentro da página https através do proxy do servidor
  (`/api/proxy`, que reescreve os segmentos da playlist para URLs https do
  proxy). Na Vercel o proxy e o EmbedTV são funções serverless em `api/`;
  localmente são rotas do `server.ts` (Express).

## Publicar (checklist)

1. Criar o repositório **público** `sants2tech/SantsTVProMax` (o GitHub não
   aceita `+` no nome) e enviar este código. O utilizador cria o repo
   manualmente — a criação pela integração falhou com 403 no passado.
2. Vercel: importar o repo, projeto **`santstv-pro-max`**, `npm run build`,
   output `dist/`, framework Vite.
3. Firebase: o projeto é o mesmo do SantsTV+ (`excellent-legend-c03js`,
   `firebase-applet-config.json` veio no export do AI Studio). Autorizar o
   domínio **`santstv-pro-max.vercel.app`** em Authentication → Settings →
   Authorized domains. Rever/remover a config se preferir um projeto próprio.
4. **TMDB_API_KEY: NÃO é precisa** — app só de canais, sem posters/sinopses
   de VOD. Não definir.
5. `SantsTV.html` (ficheiro único, ~1,8 MB) é gerado pelo build em
   `dist/SantsTV.html` e também pode ser descarregado nas Configurações.

## Atenção antes de publicar (repositório público)

- **`firebase-applet-config.json` veio no export do AI Studio** (projeto
  `excellent-legend-c03js`, com `apiKey` de app web Firebase). Chaves de app
  web Firebase não são segredos de servidor, mas a configuração identifica
  o projeto Firebase do applet — rever/remover ou trocar pelo projeto
  próprio antes de publicar.
- **Não há outras credenciais no repo**: `GEMINI_API_KEY` só existe como
  placeholder em `.env.example`. Não reutilizar chaves TMDB/VOD embutidas
  noutros projetos.
- Ficheiros binários/artefactos fora do snapshot de texto: `favicon.ico`,
  `public/favicon.ico`, `archive/aistudio/` (HTML único antigo do KamuflaTV,
  PDF e poster do design) — ver o relatório de reconstrução do SantsTV+.

## Estrutura (ficheiros novos/alterados no Pro Max)

```src/utils/futemax.ts            loader + conversão da lista Rei dos Embeds (327 canais)
src/utils/futemax.test.ts        testes da lista (327, categorias, embeds, sem Saimo)
public/reidosembeds-channels.json a lista (única fonte padrão)
public/manifest.webmanifest      PWA Pro Max (+ icon-192/512.png, apple-touch-icon.png)
public/logo.svg / favicon.svg    logo Pro Max
src/components/SantsLogo.tsx     logo com selo PRO MAX dourado
src/components/PlayerModal.tsx   modo iframe (fontes kind:'iframe')
src/components/MiniLivePlayer.tsx pré-visualização por iframe
src/services/storage.ts          fonte padrão 'futemax' (sem URL Saimo)
src/App.tsx                      catálogo Rei dos Embeds, sem rails Filmes/Séries
src/components/HeaderNav.tsx     sem Filmes/Séries na navegação
```
