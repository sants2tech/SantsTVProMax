# SantsTV Pro Max

Canais ao vivo, filmes, séries e rádios — a mesma lista do SantsCine,
buscada ao vivo a cada abertura — interface Dark Neon
(`#080B16` / `#11182A` / `#286BFF` / `#16D9C0` / `#8B5CFF`), com player
estilo TiviMate, futebol, favoritos, histórico e addons Stremio/Kodi
adicionados pelo utilizador. Nome de exibição: **SantsTV Pro Max**.
Versão **1.4.0**.

> App separada, copiada do SantsTV+ 1.4.4. O SantsTV+ continua
> intacto no seu repositório/site; nada aqui toca nele.

## Lista (1.4.0 — mesma lista do SantsCine; lista antiga removida)

- **Fonte padrão Saimo**, sem snapshot guardado no app: canais de
  `catalogo.txt` + `canais.txt` (deduplicados por nome, fontes
  mescladas, fontes mortas `error.txt` descartadas), rádios de
  `radios.txt`, filmes e séries da base VOD (`indice.txt`,
  `categorias.txt`, shards e `fichas.txt` para pôsteres).
- **Cada parte liga/desliga** em Configurações › Fonte da lista:
  Canais, Rádios, Filmes e Séries e Restritos (18+). Restritos começa
  **desligado** (nem é baixado) e, ligado, fica escondido pelo
  bloqueio de categoria adulta até desbloquear no controle dos pais.
  "Canais (reserva)" não é interruptor separado: os dois ficheiros de
  canais são a mesma lista e são mesclados para dar mais fontes de
  fallback por canal.
- **Migração:** quem tinha a fonte antiga guardada cai na lista Saimo
  ligada — o app nunca abre vazio por causa da troca.
- **Navegação completa:** Início com fileiras (Ao vivo, Filmes,
  Séries, Rádios), Ao vivo com guia, Filmes, Séries, Rádios, busca
  cobrindo tudo, favoritos e continuar assistindo.
- **Capas 100% visual:** logo real do canal sobre placa clara, pôster
  do `fichas.txt` + `/api/poster`, capa gerada como base de todo card
  e retry de imagem (original → weserv → gerada). Nenhum card vazio.
- A lista antiga (Rei dos Embeds, snapshot local), o resolvedor de
  embed e o modo iframe foram **removidos** na 1.4.0.

## Como toca

- Toque num canal/rádio abre o player em **tela cheia direto**, sem
  passo intermediário e sem página de anúncio. Fontes ordenadas
  (https sem referer primeiro); erro ou ~25 s sem imagem avança para a
  próxima fonte do canal; fonte https direta que falha tenta uma vez
  pelo proxy antes de trocar.
- Fontes **http** e protegidas (referer/agente) tocam dentro da página
  https através do proxy do servidor (`/api/proxy`, que reescreve os
  segmentos da playlist). Fontes com ClearKey/DASH que o navegador não
  aplica são puladas pelo fallback.
- Filmes abrem o detalhe; séries carregam episódios a pedido, com
  retomar e próximo episódio automático.

## Correr localmente

```bash
npm install
npm run dev      # servidor Express em http://localhost:3000 (Vite + /api/*)
npm run build    # vite build + ficheiro único SantsTV.html
npm run preview  # serve dist/ (estático, sem /api/*)
npm test         # testes dos utils (tsx --test) — 241 testes
npm run lint     # tsc --noEmit
```

## Fontes de catálogo (só dados reais)

- **Lista Saimo** (padrão): canais, rádios, restritos (desligado) e
  filmes/séries buscados ao vivo das bases da lista, a cada abertura.
- **Addons**: zero pré-instalados. O utilizador adiciona addons Stremio por
  URL de manifesto e addons Kodi (repositório, addon único, ZIP ou M3U).
- **Xtream Codes / lista m3u**: configuráveis em Configurações › Fonte da lista.

## Player e proxy

- Watchdog de arranque (~25 s) em todas as aberturas de vídeo, incluindo
  retoma automática: pausa sem arranque conta como parado; sem sinal, tenta
  a próxima fonte; sem mais fontes, mostra erro com repetição.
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
4. **TMDB_API_KEY (opcional):** sem ela, os pôsteres vêm do
   `fichas.txt` e do `/api/poster` (TVMaze/Wikipedia). Definir a chave
   no projeto Vercel sobe a cobertura de pôster oficial.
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

## Estrutura (ficheiros da lista 1.4.0)

```src/utils/saimoList.ts          loader da lista Saimo (canais mesclados, rádios, restritos, interruptores)
src/utils/saimoList.test.ts     testes: dedupe, mortas descartadas, rádios pipe, restritos desligado não baixa
src/utils/listSource.test.ts    fonte padrão 'saimo' + migração da fonte antiga
src/services/streamingApi.ts    fetchers de canais/VOD/fichas/episódios + resolveItemSources
src/utils/santstvParser.ts      parser dos formatos da lista (blocos, shards, indice)
src/components/MediaImage.tsx   capa gerada base + logo em placa clara + retry
src/components/PlayerModal.tsx  player direto com fallback entre fontes (sem iframe/resolvedor)
src/components/MiniLivePlayer.tsx mini player com fallback entre fontes
src/services/storage.ts         fonte padrão 'saimo' + interruptores persistidos
src/App.tsx                     catálogo da lista, rails Filmes/Séries/Rádios, vista Rádios
src/components/HeaderNav.tsx    navegação completa (Filmes, Séries, Rádios)
```
