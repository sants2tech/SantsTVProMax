# SantsTV Pro Max

Só canais ao vivo — 327 canais Rei dos Embeds — interface Dark Neon
(`#080B16` / `#11182A` / `#286BFF` / `#16D9C0` / `#8B5CFF`), com player
estilo TiviMate, futebol, favoritos, histórico e addons Stremio/Kodi
adicionados pelo utilizador. Nome de exibição: **SantsTV Pro Max**.
Versão **1.3.5** (inclui a 1.3.4, a 1.3.3, a 1.3.2, a 1.3.1, a 1.3.0 e a 1.2.1).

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

## Como os canais tocam (1.3.5 — diretos com autoplay; só-embed no iframe simples)

> **1.3.5 — REVERTIDO o autoplay via resolvedor dos canais
> só-embed.** As camadas de resolução (1.3.0–1.3.4) partiram canais
> que funcionavam: A Fazenda/ESPN tocavam no embed simples e passaram
> a ficar lentos, pretos, "404 Not Found" ou congelados nos retestes
> no aparelho de 2026-12-11. A partir da 1.3.5, os 192 canais sem
> link direto (A Fazenda, ESPN, Globo AL, Globo BA, Band BA, …)
> voltam ao comportamento da 1.1.0: tocar no canal abre o player em
> tela cheia com o iframe exterior `https://v1.rdembed.online/<id>`
> **imediatamente** — sem chamada ao resolvedor, sem "A resolver a
> fonte…", sem corrida/sonda, sem `__play`, sem sandbox (a sandbox
> faz o rdembed redirecionar para o diretório). Um toque no play
> dentro do embed inicia a reprodução; as variantes ficam no seletor
> "Fonte" do próprio embed; os botões Fontes/Fechar do app continuam
> sempre visíveis acima do iframe. Limite honesto: esses canais
> precisam desse toque no play e o fornecedor pode abrir uma aba de
> anúncio no primeiro toque. Os 135 canais com link direto Lixe
> (.m3u8) não mudam: autoplay em tela cheia no player do app, com
> desbloqueio de áudio no toque. O mini player dos canais só-embed
> mostra o iframe do embed, como antes. `api/embed-resolve.ts` fica
> no repositório, mas o cliente já não o chama.
>
> **1.3.4 — resolução híbrida (reteste no aparelho 2026-12-11
> 09:55–09:59, 1.3.3).** Band BA presa >50 s, A Fazenda preta, Globo
> AL/ESPN "404 Not Found" no player externo, Globo BA congelada; só o
> SporTV (direto) tocou. Causa estrutural: o `src`/segmentos estão
> ligados ao IP de quem faz o POST do `ref` — no embed real esse POST
> sai do navegador/IP do utilizador (por isso A Fazenda/ESPN tocam no
> embed), e 403 quando a Vercel resolve. CORS medido por curl: a
> página exterior e o `/__play` não devolvem
> `Access-Control-Allow-Origin` e penterosa.lat dá 403 da VM
> (Cloudflare), logo o POST cross-origin só se prova no aparelho.
> Agora o servidor corre os passos 1–3 e devolve só os `ref`s
> (`?refs=1`, sem POSTs sequenciais nem corrida de sondas a
> re-resolver por variante — era isso que prendia a Band); o
> **navegador faz o POST final** a penterosa.lat, idêntico ao player
> deles. Se o CORS bloquear, cai **já** para o iframe exterior sem
> sandbox (o que tocava em 1.1.0, um toque no play, popup possível) —
> o fallback `__play` sandboxed foi removido (404 no aparelho; token
> de uso único). Single-flight por slug evita consumo duplo de
> tokens. Pior caso limitado: refs 6 s + POST 4 s + prazo da fonte
> 12 s. Falta o reteste no aparelho confirmar se o POST do navegador
> é aceite (autoplay A Fazenda/Globo AL/Globo BA/ESPN/Band) ou se cai
> rápido para o embed.

> **1.3.3 — correção da regressão da 1.3.2 (reteste no aparelho
> 2026-12-11 09:39–09:42).** Na 1.3.2 a Band BA e a A Fazenda caíam numa
> página branca "404 Not Found" e a Band deixou de tocar (tocava na
> 1.3.1 via Band PA). Causas provadas por curl: (1) o token `__play` é
> de **uso único** — primeiro GET 200, segundo 404 — e o resolvedor
> devolvia ao cliente o token que ele próprio já tinha consumido;
> agora busca a página exterior outra vez no fim e devolve um token
> **fresco e não usado** (com `playUrlIssuedAt`; token velho demais é
> descartado no cliente e usa-se o iframe exterior, nunca um 404);
> (2) a sonda buscava o segmento com `Range`, o que dispara preflight
> CORS — o host aberto da Band PA não autoriza `range` no preflight e
> o navegador bloqueava a sonda, embora o hls.js (GET simples) toque;
> a sonda agora usa **GET simples sem Range**, como o hls.js, lendo só
> o primeiro pedaço. Corrida limitada a 12 s. Globo AL/BA têm uma só
> variante, com segmentos 403 fora do IP do resolvedor (como a A
> Fazenda): para esses canais o resultado honesto continua a ser o
> player do canal no fallback limpo, com um toque no play — não é
> autoplay, mas também não é 404 nem página de anúncio. Falta o
> reteste no aparelho confirmar Band a tocar, A Fazenda/Globo AL/Globo
> BA no player do canal sem 404 e sem anúncio.

> **1.3.2 — correções do reteste no aparelho de 2026-12-11 (09:00–09:03,
> versão 1.3.1 confirmada no Perfil).** SporTV direto tocou sozinho sem
> "Ativar som"; Band BA saiu da BA e só mostrou imagem ~65 s depois (Band
> PA); A Fazenda percorreu as fontes e ficou presa na fonte 7 >90 s,
> preta, sem cair no embed. Causa do travamento: o `timeupdate` marcava
> progresso real e limpava o prazo duro só com `currentTime > 0,5` — um
> stream preto que avança desarmava o deadline para sempre. Correções:
> (1) progresso real = **fotograma visível não-preto** amostrado do
> vídeo; o prazo duro de 12 s dispara mesmo com stream preto a avançar;
> (2) **corrida de sondas em paralelo** (playlist + primeiro segmento
> buscado direto pelo navegador) — toca a primeira variante provada,
> com 3 s de graça para a variante própria do canal; pior caso até ao
> fallback limitado a ~61 s (resolução 10 s + corrida 15 s + até 3
> tentativas de 12 s), nunca ecrã preto indefinido; (3) **fallback
> limpo**: iframe direto ao `__play` do rdembed com
> `sandbox="allow-scripts allow-same-origin"` e sem `allow-popups`
> (salta a página da camada de clique do anúncio; se não carregar em
> 8 s, volta ao iframe exterior sem sandbox) — este fallback **continua
> a precisar de um toque no play dentro do embed**, não é autoplay;
> (4) mini player com a mesma corrida/prazo e **som herdado** do player
> inteiro. Evidência (curl, 2026-12-11): todas as variantes da A
> Fazenda têm os segmentos num CDN que devolve **403 fora do IP do
> resolvedor** — para esses canais o resultado honesto é o fallback
> limpo rápido, não mais retries; Band PA/PE estão em hosts abertos.
> **Nada disto está provado no aparelho ainda** — falta o reteste
> confirmar Band rápida (BA ou PA), A Fazenda a cair no player do canal
> sem anúncio em ~30 s, e o mini player com imagem e som herdado.

> **1.3.1 — correções do teste no aparelho de 2026-12-11 (08:50–08:55).**
> Nesse teste o SporTV (direto) tocou sozinho em tela cheia sem anúncio,
> mas: a Band BA ficou ~90 s em "A ligar…" na fonte 1 antes de avançar
> para outra afiliada; a A Fazenda ficou ~2–3 min presa na fonte 1 de 9
> sem imagem nem avanço; o arranque pareceu silenciado ("Ativar som");
> e ao fechar com o X o mini player voltava ao embed antigo a pedir
> toque no play. Correções: (1) fonte resolvida tem prazo duro de
> **12 s sem progresso real → próxima variante** (sem repetir a mesma
> fonte; retries curtos do hls.js; texto "A tentar fonte X de Y…";
> esgotadas as variantes, iframe embed com o aviso); (2) **desbloqueio
> de áudio sincronamente no toque** (AudioContext + prime de vídeo
> oculto, antes de qualquer await da resolução) para o autoplay tentar
> arrancar com som — o fallback silenciado + "Ativar som" mantém-se se
> o navegador bloquear; (3) o **mini player resolve o embed outra vez**
> e continua a tocar a variante resolvida no próprio player, em vez do
> iframe. **Nada disto está provado no aparelho ainda**: falta o reteste
> confirmar A Fazenda com imagem+som sem toque no play nem popup, a
> Band BA a ficar na BA ou avançar rápido, e som no autoplay.

Um toque num canal (guia, grade "Ao vivo agora", favoritos, histórico ou
pesquisa — incluindo a prateleira **"Continuar assistindo"** do Início,
que em 1.2.0 ainda abria o detalhe primeiro) abre o `PlayerModal` em tela
cheia direto e começa a tocar — sem modal de detalhe nem botão "Assistir
ao vivo" no meio. O detalhe continua acessível pelo botão de info (i) ao
lado do nome do canal no guia. Filmes/séries de outras fontes continuam a
abrir o detalhe, porque aí escolhe-se episódio/versão antes de tocar.

**O player abre sempre na Fonte 1 — a primeira direta (.m3u8).** No
reteste em nuvem de 2026-12-11 a Globo SP apareceu na "Fonte 4 de 4" (o
embed) como se abrisse no embed por defeito: na verdade abriu na Fonte 1
direta e avançou sozinha — as 3 diretas falharam naquele navegador no
momento (ficaram em "A ligar… / A tentar novamente…") e o avanço caiu no
embed depois de mais de 1 minuto, sem dizer porquê. Verificado por curl
em 2026-12-11: as 3 playlists da Globo SP devolvem 200 com `#EXTM3U` e
os primeiros segmentos 200, tal como as da SporTV, e o `/api/proxy` ao
vivo também devolve 200 com `#EXTM3U` para ambas — nem os links nem o
proxy estavam mortos. Desde 1.2.1, quando o avanço esgota as diretas e
cai no embed, o player mostra **"As fontes diretas não responderam — a
abrir o player do canal…"** em vez de "A carregar player…".

Dois níveis de autoplay, por canal:

- **135 canais com link direto Lixe** (`https://live.lixe.net/hls/g3/.../index.m3u8`,
  254 endereços: 127 canais/246 endereços verificados em 2026-12-10 +
  Max 2–5, Paramount+ 3, Canal E!, Futura e Gazeta verificados em
  2026-12-11, todos 200 com `#EXTM3U`, guardados em `direct_url` /
  `links_diretos` no JSON): o link direto é a PRIMEIRA fonte, com kind
  `'video'` — o player toca-o com hls.js e, como o toque é um gesto do
  utilizador, o `play()` com som já é permitido; se o navegador bloquear
  o som, cai para autoplay silenciado com um toque para ativar o som
  (`src/utils/videoAutoplay.ts`). O embed fica como fallback se o direto
  falhar.
- **192 canais só com embed** ReiDosEmbeds (`https://v1.rdembed.online/<slug>`):
  desde 1.3.0, ao abrir o canal o player chama primeiro
  `GET /api/embed-resolve?slug=<id>`, que resolve a cadeia do embed no
  servidor (rdembed → `/__play/<slug>` → player penterosa → POST do
  `ref` de cada variante → `src` do stream; cadeia verificada em
  2026-12-11) e devolve as fontes HLS. O canal toca então no próprio
  player do Pro Max, com autoplay e **sem o popup de anúncio** do embed
  (a página exterior com a camada de clique nunca é mostrada); as
  variantes ("Fonte") viram fontes normais do seletor "Fontes". A
  resolução é fresca a cada abertura (tokens de ~10 min; o `src` nunca
  é cacheado nem guardado). O `src` está ligado ao IP de quem fez o
  POST (403 de outro IP, verificado ao vivo em 2026-12-11), por isso o
  player toca o modo stream do resolvedor
  (`/api/embed-resolve?slug=&stream=<índice>`), que re-resolve e busca
  a playlist na mesma invocação (playlist 200 verificada ao vivo). Os
  segmentos vão diretos do navegador: via servidor estão provados
  mortos (403 de IP de datacenter, verificado de três maneiras); no IP
  residencial do aparelho podem funcionar, como o embed funciona lá —
  **não está provado**, só o teste no aparelho decide. **Fallback obrigatório:** se a
  resolução ou a reprodução falhar, cai para o iframe embed atual
  (**sem sandbox** — a sandbox faz o rdembed redirecionar para o
  diretório "Rei dos Embeds" em vez do canal, verificado em 2026-12-10),
  com o toque no play do embed e o possível popup, como antes. Limite
  honesto: o fornecedor pode rodar domínios/anti-bot e partir a cadeia
  a qualquer momento — aí o fallback é o que resta até atualizar o
  resolvedor. O caminho antigo `/api/embedtv/resolve` só aceita
  `embedtv.cc`, por isso não serve para o rdembed.

O botão **"Fechar"** do player é sempre visível (canto superior
esquerdo, acima do vídeo e do iframe), em qualquer fonte — antes só
existia para iframe e, nas diretas, o fechar vivia no HUD, que se
esconde após 4 s. O botão **"Fontes"** continua sempre visível para
trocar de fonte sem o HUD.

5 canais falharam no teste de 2026-12-10 no navegador em nuvem (A&E:
conexão recusada; Globo SP, Premiere 1 e SporTV: tela cinza / imagem
quebrada; CNN Brasil: tela preta / iframe vazio) e continuam na lista com
o status registrado; os outros 322 não foram testados individualmente e
estão como “ativo na API”. O som nunca foi confirmado pelo navegador nos
testes no aparelho (não conseguiu ler o áudio) — só a imagem em movimento.

## Correr localmente

```bash
npm install
npm run dev      # servidor Express em http://localhost:3000 (Vite + /api/*)
npm run build    # vite build + ficheiro único SantsTV.html
npm run preview  # serve dist/ (estático, sem /api/*)
npm test         # testes dos utils (tsx --test) — 249 testes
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

```src/utils/futemax.ts            loader + conversão da lista Rei dos Embeds (327 canais; 1.2.0: links diretos Lixe primeiro)
src/utils/futemax.test.ts        testes da lista (327, categorias, diretos 135/254, embeds, sem Saimo)
api/embed-resolve.ts             resolvedor server-side do embed (1.3.0; cadeia rdembed → __play → penterosa → POST ref)
src/utils/embedResolve.ts        parsing/mapa do resolvedor (espelho testável da função serverless)
src/utils/embedResolve.test.ts   regressão 1.3.0: parsing da cadeia, fallback, 192 só-embed resolvem / 135 diretos não
src/utils/directFirst.test.ts    regressão 1.2.1: Globo SP direta-primeiro + player arranca na Fonte 1 + aviso de queda para o embed
src/utils/tapToPlay.test.ts      regressão 1.2.0: toque no canal abre o player direto, sem detalhe (1.2.1: "Continuar assistindo" também)
src/utils/iframeEmbed.test.ts    regressão: iframe sem sandbox; botão Fechar sempre visível
public/reidosembeds-channels.json a lista (única fonte padrão; 1.2.0 com direct_url/links_diretos)
public/manifest.webmanifest      PWA Pro Max (+ icon-192/512.png, apple-touch-icon.png)
public/logo.svg / favicon.svg    logo Pro Max
src/components/SantsLogo.tsx     logo com selo PRO MAX dourado
src/components/PlayerModal.tsx   resolve o embed ao abrir (1.3.0) + modo iframe como fallback
src/components/MiniLivePlayer.tsx pré-visualização por iframe
src/services/storage.ts          fonte padrão 'futemax' (sem URL Saimo)
src/App.tsx                      catálogo Rei dos Embeds, sem rails Filmes/Séries
src/components/HeaderNav.tsx     sem Filmes/Séries na navegação
```
