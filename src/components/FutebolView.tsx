// SantsTV Pro Max — Aba Futebol: jogos de hoje do repositório
// sants-jogos-do-dia (somente futebol, apenas o dia atual), com os
// canais de transmissão vinculados aos canais da lista do utilizador.
// Tocar num jogo (ou num canal vinculado) abre DIRETO em tela cheia no
// player existente, pelo mesmo fluxo de abrir canal da aba Ao vivo.
// Jogo só de streaming/a confirmar, sem canal na lista, não tem play.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, RefreshCw, Search, Trophy } from 'lucide-react';
import {
  FUTEBOL_REFRESH_MS,
  clearFutebolCache,
  featuredFutebolJogo,
  formatFutebolDate,
  formatFutebolHora,
  getFutebolDados,
  splitFutebolJogos,
  type FutebolDados,
  type FutebolJogo,
} from '../services/futebolApi';
import {
  canalPrincipalDoJogo,
  canaisVinculadosDoJogo,
  indexarCanaisDaLista,
  type CanalVinculado,
} from '../utils/jogosCanais';
import { normalizeChannelName } from '../utils/epg';
import type { MediaItem } from '../types/media';

interface FutebolViewProps {
  /** Canais visíveis da lista do utilizador (sem restritos). */
  channels: MediaItem[];
  /** Abre o canal direto em tela cheia (fluxo atual da aba Ao vivo). */
  onPlayChannel: (channel: MediaItem) => void;
  /** Aba ativa: só busca/atualiza quando está em uso. */
  active?: boolean;
}

function nomeDoCanal(canal: MediaItem): string {
  return String(canal.name || canal.title || '').trim();
}

function rotuloSemVinculo(tipo: string): string {
  if (tipo === 'streaming') return 'streaming';
  if (tipo === 'youtube') return 'YouTube';
  return 'sem canal na lista';
}

function ChannelChips({
  jogo,
  vinculados,
  onPlayChannel,
}: {
  jogo: FutebolJogo;
  vinculados: CanalVinculado<MediaItem>[];
  onPlayChannel: (channel: MediaItem) => void;
}) {
  if (!jogo.canais.length) {
    return <span className="text-[11px] text-[#8E9BB8]">Transmissão a confirmar</span>;
  }
  const chavesVinculadas = new Set(vinculados.map((v) => v.transmissao.chave));
  return (
    <span className="flex gap-1.5 flex-wrap">
      {vinculados.map(({ transmissao, canal }) => (
        <button
          key={`v-${transmissao.chave}-${nomeDoCanal(canal)}`}
          type="button"
          onClick={() => onPlayChannel(canal)}
          aria-label={`Assistir ${jogo.titulo} no canal ${nomeDoCanal(canal)}`}
          className="inline-flex items-center gap-1 bg-[#16D9C0]/15 text-[#7CF2DF] border border-[#16D9C0]/35 hover:border-[#16D9C0] focus-visible:border-[#16D9C0] rounded-md px-2 py-1 text-[11px] font-bold cursor-pointer transition-colors"
        >
          <Play className="w-3 h-3" aria-hidden="true" />
          {transmissao.nome}
          {normalizeChannelName(nomeDoCanal(canal)) !== normalizeChannelName(transmissao.nome) && (
            <span className="font-semibold text-[#8E9BB8]">· {nomeDoCanal(canal)}</span>
          )}
        </button>
      ))}
      {jogo.canais
        .filter((c) => !chavesVinculadas.has(c.chave))
        .map((c) => (
          <span
            key={`s-${c.chave}-${c.nome}`}
            className="bg-white/[0.04] text-[#8E9BB8] border border-white/[0.08] rounded-md px-2 py-1 text-[11px] font-semibold"
            title={`${c.nome}: ${rotuloSemVinculo(c.tipo)}, sem canal equivalente na sua lista`}
          >
            {c.nome} · {rotuloSemVinculo(c.tipo)}
          </span>
        ))}
    </span>
  );
}

function StatusBadge({ jogo }: { jogo: FutebolJogo }) {
  if (jogo.status === 'ao_vivo') {
    return (
      <span className="text-[10px] font-extrabold tracking-wider rounded-full px-2.5 py-1 border bg-[#FF425D]/15 text-[#FF7285] border-[#FF425D]/40 whitespace-nowrap">
        ● AO VIVO
      </span>
    );
  }
  if (jogo.status === 'agendado') {
    return (
      <span className="text-[10px] font-extrabold tracking-wider rounded-full px-2.5 py-1 border bg-[#16D9C0]/10 text-[#16D9C0] border-[#16D9C0]/30 whitespace-nowrap tabular-nums">
        {formatFutebolHora(jogo)}
      </span>
    );
  }
  return (
    <span className="text-[10px] font-extrabold tracking-wider rounded-full px-2.5 py-1 border bg-white/[0.04] text-[#8E9BB8] border-white/[0.08] whitespace-nowrap tabular-nums">
      {formatFutebolHora(jogo)} · FIM
    </span>
  );
}

function MatchCard({
  jogo,
  vinculados,
  principal,
  onPlayChannel,
}: {
  jogo: FutebolJogo;
  vinculados: CanalVinculado<MediaItem>[];
  principal: CanalVinculado<MediaItem> | null;
  onPlayChannel: (channel: MediaItem) => void;
}) {
  const corpo = (
    <>
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="min-w-0 truncate text-[11px] text-[#8E9BB8] font-semibold">
          {jogo.competicao}
        </span>
        <StatusBadge jogo={jogo} />
      </div>
      <div className="text-center">
        <b className="block text-sm font-extrabold text-[#F4F7FF] break-words">
          {jogo.mandante || jogo.titulo}
        </b>
        {jogo.visitante && (
          <>
            <span className="block text-[10px] font-bold text-[#737B8D] my-1">×</span>
            <b className="block text-sm font-extrabold text-[#F4F7FF] break-words">
              {jogo.visitante}
            </b>
          </>
        )}
      </div>
      {principal && (
        <span className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-[#7CF2DF]">
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          Assistir em {nomeDoCanal(principal.canal)}
        </span>
      )}
    </>
  );
  return (
    <article className="sants-match-card scroll-snap-align-start rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#151722] to-[#10121A] p-4 min-w-[255px] max-w-[320px] flex-1 flex flex-col">
      {principal ? (
        <button
          type="button"
          onClick={() => onPlayChannel(principal.canal)}
          aria-label={`Assistir ${jogo.titulo} em ${nomeDoCanal(principal.canal)}`}
          className="text-left cursor-pointer rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#286BFF]"
        >
          {corpo}
        </button>
      ) : (
        <div>{corpo}</div>
      )}
      <div className="border-t border-white/[0.06] pt-3 mt-4">
        <ChannelChips jogo={jogo} vinculados={vinculados} onPlayChannel={onPlayChannel} />
      </div>
    </article>
  );
}

function FeaturedMatch({
  jogo,
  vinculados,
  principal,
  onPlayChannel,
}: {
  jogo: FutebolJogo;
  vinculados: CanalVinculado<MediaItem>[];
  principal: CanalVinculado<MediaItem> | null;
  onPlayChannel: (channel: MediaItem) => void;
}) {
  return (
    <div className="sants-futebol-hero relative rounded-2xl overflow-hidden bg-gradient-to-br from-[#121D3D] via-[#0E1630] to-[#090D1C] border border-[#286BFF]/30 p-6 sm:p-8 min-h-[250px] flex flex-col justify-between">
      <div
        className="pointer-events-none absolute -right-12 -top-12 w-72 h-72 rounded-full bg-[#286BFF]/22 blur-[80px]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -left-10 -bottom-16 w-64 h-64 rounded-full bg-[#16D9C0]/16 blur-[80px]"
        aria-hidden="true"
      />
      <div className="relative z-10 flex items-center justify-between gap-3">
        <span className="text-xs font-bold text-[#D5D2E2]">{jogo.competicao}</span>
        <StatusBadge jogo={jogo} />
      </div>

      <div className="sants-futebol-center relative z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-5 max-w-3xl mx-auto w-full my-6">
        <div className="sants-futebol-team text-center text-base sm:text-xl font-extrabold text-white break-words">
          {jogo.mandante || jogo.titulo}
        </div>
        <div className="text-center min-w-[110px]">
          <strong className="text-3xl sm:text-4xl font-extrabold text-white tracking-wider tabular-nums">
            {formatFutebolHora(jogo)}
          </strong>
          <small className="block text-[11px] text-[#B5B6C7] mt-1">horário de Brasília</small>
        </div>
        <div className="sants-futebol-team text-center text-base sm:text-xl font-extrabold text-white break-words">
          {jogo.visitante}
        </div>
      </div>

      <div className="relative z-10 flex flex-col items-center gap-3">
        {principal && (
          <button
            type="button"
            onClick={() => onPlayChannel(principal.canal)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#286BFF] hover:bg-[#3A7BFF] focus-visible:bg-[#3A7BFF] text-white text-sm font-extrabold cursor-pointer transition-colors"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            Assistir em {nomeDoCanal(principal.canal)}
          </button>
        )}
        <ChannelChips jogo={jogo} vinculados={vinculados} onPlayChannel={onPlayChannel} />
      </div>
    </div>
  );
}

function Rail({
  title,
  events,
  emptyTitle,
  emptyDetail,
  renderCard,
}: {
  title: string;
  events: FutebolJogo[];
  emptyTitle: string;
  emptyDetail: string;
  renderCard: (jogo: FutebolJogo) => React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <div className="flex items-center justify-between mb-3">
        <h3 className="sants-section-title font-display text-base sm:text-lg font-bold text-[#F4F7FF] flex items-center gap-2.5">
          <span className="w-1 h-5 rounded-lg bg-[#286BFF]" aria-hidden="true" />
          {title}
        </h3>
        <span className="text-[11px] text-[#8E9BB8] bg-white/[0.04] px-2.5 py-1 rounded-full tabular-nums">
          {events.length} {events.length === 1 ? 'jogo' : 'jogos'}
        </span>
      </div>
      {!events.length ? (
        <div className="rounded-2xl border border-dashed border-[#343849] bg-white/[0.02] p-6 text-center">
          <b className="block text-sm text-[#E4E6EF]">{emptyTitle}</b>
          <span className="text-xs text-[#8E9BB8]">{emptyDetail}</span>
        </div>
      ) : (
        <div
          data-tv-rail="futebol"
          className="sants-futebol-rail flex gap-3.5 overflow-x-auto sants-scroll pb-3.5 snap-x">
          {events.map(renderCard)}
        </div>
      )}
    </section>
  );
}

export const FutebolView: React.FC<FutebolViewProps> = React.memo(function FutebolView({
  channels,
  onPlayChannel,
  active = true,
}) {
  const [data, setData] = useState<FutebolDados | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const mountedRef = useRef(true);

  const load = useCallback(async (force = false) => {
    if (force) {
      clearFutebolCache();
      setRefreshing(true);
    }
    try {
      const next = await getFutebolDados();
      if (!mountedRef.current) return;
      setData(next);
      setError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Falha ao buscar jogos');
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (!active) return () => {
      mountedRef.current = false;
    };
    void load();
    const timer = globalThis.setInterval(() => void load(), FUTEBOL_REFRESH_MS);
    return () => {
      mountedRef.current = false;
      globalThis.clearInterval(timer);
    };
  }, [active, load]);

  const indice = useMemo(() => indexarCanaisDaLista(channels), [channels]);

  const jogosFiltrados = useMemo(() => {
    const jogos = data?.jogos ?? [];
    const q = normalizeChannelName(query);
    if (!q) return jogos;
    return jogos.filter((j) =>
      normalizeChannelName(
        `${j.titulo} ${j.competicao} ${j.canais.map((c) => c.nome).join(' ')}`
      ).includes(q)
    );
  }, [data, query]);

  const split = splitFutebolJogos(jogosFiltrados);
  const featured = query ? null : featuredFutebolJogo(jogosFiltrados);
  const comCanalNaLista = useMemo(
    () =>
      (data?.jogos ?? []).filter(
        (j) => canaisVinculadosDoJogo(j.canais, indice).length > 0
      ).length,
    [data, indice]
  );

  const renderCard = useCallback(
    (jogo: FutebolJogo) => (
      <MatchCard
        key={jogo.id}
        jogo={jogo}
        vinculados={canaisVinculadosDoJogo(jogo.canais, indice)}
        principal={canalPrincipalDoJogo(jogo.canais, jogo.canalPrincipalChave, indice)}
        onPlayChannel={onPlayChannel}
      />
    ),
    [indice, onPlayChannel]
  );

  return (
    <section className="h-full flex flex-col overflow-hidden bg-[#080B16]" aria-label="Futebol de hoje">
      <div className="sants-grid-head shrink-0 px-4 sm:px-6 lg:px-8 pt-5 pb-3 border-b border-white/[0.06] bg-[#080B16]">
        <div className="flex items-baseline justify-between gap-4 flex-wrap">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F7FF] tracking-tight">
              Futebol
            </h1>
            <p className="text-xs text-[#8E9BB8] mt-0.5">
              Jogos de hoje e onde assistir · toque num jogo para abrir o canal
              {data && !loading
                ? ` · ${data.jogos.length} jogos, ${comCanalNaLista} com canal na sua lista`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <label className="flex items-center gap-2 bg-[#11182A] border border-white/[0.07] rounded-lg px-3 py-1.5">
              <Search className="w-3.5 h-3.5 text-[#8E9BB8]" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar jogo ou canal"
                aria-label="Buscar jogo ou canal"
                className="bg-transparent outline-none text-xs text-[#F4F7FF] placeholder:text-[#737B8D] w-36 sm:w-44"
              />
            </label>
            <span className="hidden lg:block text-[11px] text-[#8E9BB8] tabular-nums">
              {loading
                ? 'Buscando jogos…'
                : data?.stale
                  ? 'Sem rede: última lista guardada'
                  : data?.atualizado
                    ? `Atualizado ${formatFutebolDate(data.atualizado)}`
                    : ''}
            </span>
            <button
              type="button"
              onClick={() => void load(true)}
              disabled={refreshing}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-white/[0.07] bg-[#11182A] text-[#DFE3EF] hover:border-[#286BFF] transition-colors cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto sants-scroll px-4 sm:px-6 lg:px-8 py-5 space-y-7">
        {loading && !data ? (
          <div className="rounded-2xl bg-[#11182A] border border-white/[0.06] p-8 text-center text-sm text-[#8E9BB8]">
            A carregar jogos de hoje…
          </div>
        ) : error && !data ? (
          <div className="rounded-2xl bg-[#11182A] border border-white/[0.06] p-8 text-center">
            <b className="block text-sm text-[#F4F7FF]">Não foi possível carregar os jogos</b>
            <span className="block text-xs text-[#8E9BB8] mt-1">
              Verifique a ligação e tente novamente.
            </span>
            <button
              type="button"
              onClick={() => void load(true)}
              className="mt-4 px-5 py-2 rounded-xl bg-[#286BFF] hover:bg-[#3A7BFF] text-white text-sm font-semibold cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        ) : !jogosFiltrados.length ? (
          <div className="rounded-2xl border border-dashed border-[#343849] bg-white/[0.02] p-8 text-center">
            <b className="block text-sm text-[#E4E6EF]">
              {query ? 'Nenhum jogo encontrado para essa busca' : 'Nenhum jogo de futebol hoje'}
            </b>
            <span className="block text-xs text-[#8E9BB8] mt-1">
              A lista é atualizada de hora em hora.
            </span>
          </div>
        ) : (
          <>
            {data?.stale && (
              <p className="text-[11px] font-semibold text-[#FFC46B]">
                Sem ligação agora: a mostrar a última lista guardada de hoje.
              </p>
            )}
            {featured && (
              <FeaturedMatch
                jogo={featured}
                vinculados={canaisVinculadosDoJogo(featured.canais, indice)}
                principal={canalPrincipalDoJogo(
                  featured.canais,
                  featured.canalPrincipalChave,
                  indice
                )}
                onPlayChannel={onPlayChannel}
              />
            )}
            <Rail
              title="Ao vivo agora"
              events={split.live}
              emptyTitle="Nenhum jogo ao vivo neste momento"
              emptyDetail="Veja os próximos jogos de hoje abaixo."
              renderCard={renderCard}
            />
            <Rail
              title="Ainda hoje"
              events={split.soon}
              emptyTitle="Nenhum jogo por começar hoje"
              emptyDetail="A lista vira automaticamente à meia-noite."
              renderCard={renderCard}
            />
            {split.finished.length > 0 && (
              <Rail
                title="Já terminaram hoje"
                events={split.finished}
                emptyTitle="Sem jogos encerrados"
                emptyDetail="A lista é atualizada de hora em hora."
                renderCard={renderCard}
              />
            )}
            <p className="text-[11px] text-[#737B8D] flex items-center gap-1.5 pb-2">
              <Trophy className="w-3.5 h-3.5 text-[#286BFF]" />
              Fonte: Sants Jogos do Dia · Canais em verde estão na sua lista e abrem direto;
              os restantes são streaming ou transmissão a confirmar.
            </p>
          </>
        )}
      </div>
    </section>
  );
});
