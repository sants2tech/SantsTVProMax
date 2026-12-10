# SantsTV+ — merged export v2 (2026-12-08)

Source zips:
- v1: workspace/user/files/kamuflatv__3_1dsm.zip (25 MB, 119 files, 27 empty)
- v2: workspace/user/files/kamuflatv___1__0_4soq.zip (32 MB, 189 files, 13 empty)

Merged tree: ~/workspace/santstv-plus-work (v2 over v1; server.ts restored from v1, which was intact there and empty in v2).

## Still empty (13) — cannot build as-is
- SantsTV.html, public/SantsTV.html (placeholders, likely build output)
- server.ts — RESTORED from v1 (Express + /api/embedtv proxy, 5.6 KB)
- src/App.tsx
- src/components/DetailModal.tsx
- src/components/LiveTVGuide.tsx
- src/components/MiniLivePlayer.tsx
- src/components/PlayerModal.tsx
- src/types/media.ts
- src/services/streamingApi.ts
- src/utils/saimoParser.ts (test file src/utils/saimoParser.test.ts IS intact and specifies its API)
- src/utils/streamProxy.ts
- src/utils/streamProxy.test.ts

## Now intact in v2 (were empty in v1)
- index.html (title "SantsTV · Dark Neon Experience"), src/index.css, scripts/build-single-html.mjs
- src/components/AuthBridgeView, AuthGate, ContentRail, ErrorBoundary, HeaderNav, HeroCarousel, HistoryView, MediaGrid, ProfileView, SantsLogo, SearchView, SettingsView
- src/components/AddonsView.tsx (new), src/utils/addonManager.ts (new), src/utils/iptvFallback.ts (now 16.7 KB)
- src/utils/saimoParser.test.ts, src/utils/iptvFallback.test.ts

## Notes
- Display name: SantsTV+ (metadata name in zip was KamuflaTV+). GitHub slug must be SantsTVPlus ('+' not allowed). sants2tech/SantsTVPlus was free on 2026-12-08.
- index.html title already SantsTV · Dark Neon Experience, theme #080B16.
- .aistudio/ holds screenshots/design artefacts only — exclude from repo/deploy.
- Firebase applet config: firebase-applet-config.json (project excellent-legend-c03js) ships in the export; flag before publishing.

## Reconstrução local (2026-12-08, sem publicar)
- Repositório previsto: PÚBLICO sants2tech/SantsTVPlus, nome de exibição SantsTV+.
- Reconstruídos: src/types/media.ts, src/utils/saimoParser.ts (testes intactos 5/5),
  src/utils/streamProxy.ts + teste (5/5), src/services/streamingApi.ts,
  src/components/PlayerModal.tsx (watchdog 25 s), LiveTVGuide.tsx,
  DetailModal.tsx, MiniLivePlayer.tsx, src/App.tsx.
- Vercel: api/proxy.ts, api/embedtv/[resource].ts, api/embedtv/resolve.ts,
  vercel.json (build `npm run build`, output `dist/`); server.ts ganhou
  a rota /api/proxy para dev local.
- Corrigido: package.json esbuild ^0.25.0 -> ^0.28.0 (Vite 8 exigia
  ^0.27/0.28; `npm install` falhava); scripts/build-single-html.mjs alvo
  esbuild ['es2020','chrome87','safari14'] -> ['es2022','chrome100','safari16']
  (o alvo antigo falhava com 673 erros de destructuring em firebase/hls.js).
- Corrigido (1 linha, intacto): MediaGrid.tsx onSelectCategory com cast
  String(category_id) para satisfazer `tsc --noEmit`.
- Movido para fora de public/: public/assets/aistudio/* -> archive/aistudio/
  (HTML antigo KamuflaTV, PDF e poster do design; nada no código os usa).
  .gitignore passou a excluir .aistudio/, archive/ e o SantsTV.html gerado.
- Verificação: `npm run build` exit 0; `npm test` 58/58; `tsc --noEmit` limpo.
- firebase-applet-config.json (projeto excellent-legend-c03js) continua no
  tree tal como veio no export — decisão do utilizador antes de publicar.
- Validação com dados reais (2026-12-08): parseSaimoChannelsTxt no
  catalogo.txt real (https://canais-saimo.pages.dev/catalogo.txt) devolve
  329 canais / 10 categorias; 159 canais com 2+ fontes. O ficheiro tem
  358 blocos `canal:` mas 29 só têm fontes error.txt (mortas) e são
  descartados — e o cabeçalho do ficheiro diz "408 canais", número que
  não corresponde aos 358 blocos presentes. O parser foi corrigido para
  isto: linhas em branco NÃO terminam um bloco (o ficheiro real tem
  brancos dentro dos blocos), e passou a suportar `nome:` e `chave:`
  (ClearKey DASH; guardado em StreamSource.clearKey, ainda sem
  reprodução ClearKey no player).
