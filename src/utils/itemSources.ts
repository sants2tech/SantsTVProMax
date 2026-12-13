// ---------------------------------------------------------------------------
// SantsTV Pro Max — fontes de um item para o player (leve, arranque)
//
// Separado do streamingApi: o App e o MiniLivePlayer precisam disto
// síncrono ao tocar/minimizar um canal, sem arrastar os parsers de
// VOD/EPG/addons para o bundle inicial. O streamingApi reexporta.
// ---------------------------------------------------------------------------

import type { MediaItem, StreamSource } from '../types/media';
import { buildEmbedStreamSources } from './embedtv';
import { proxySourceUrl } from './streamProxy';
import { filterSourcesByServers, isItemBlockedByAddonServer } from './servers';

/**
 * Fontes ordenadas para o player; URLs http são reescritas para
 * /api/proxy — e fontes https protegidas (com referer/agente) também,
 * com os cabeçalhos da fonte (proxySourceUrl).
 *
 * `disabledServers` (opcional) é o ÚNICO ponto onde a escolha de
 * servidores de Configurações › Servidores é aplicada: só as fontes
 * dos servidores ativos chegam ao player (canais, filmes e séries;
 * o MiniLivePlayer usa esta mesma função). Fontes de embed e fontes
 * sem servidor atribuível não são filtradas. Sem o parâmetro, nada é
 * filtrado (comportamento anterior).
 */
export function resolveItemSources(
  item: MediaItem | null | undefined,
  disabledServers?: ReadonlySet<string>
): StreamSource[] {
  if (!item) return [];
  // Item de addon desligado como servidor (chave `stremio:<id>` ou
  // `kodi:<id>`): sem fontes — o PlayerModal mostra a mensagem de
  // servidor desligado em vez de tela preta ou "A ligar…" eterno.
  if (isItemBlockedByAddonServer(item, disabledServers)) return [];
  let sources: StreamSource[] = [];
  if (Array.isArray(item.santstv_sources) && item.santstv_sources.length) {
    sources = item.santstv_sources.map((s, i) => ({
      ...s,
      label: s.label || `Fonte ${i + 1}`,
      kind: 'video' as const,
    }));
  } else if (item.embed_players?.length || item.stream_url) {
    sources = buildEmbedStreamSources(item);
  }
  if (!sources.length && item.stream_url) {
    sources = [{ url: item.stream_url, kind: 'video', label: 'Fonte 1' }];
  }
  sources = filterSourcesByServers(sources, disabledServers);
  return sources.map((s) => ({
    ...s,
    url: proxySourceUrl(s),
  }));
}

