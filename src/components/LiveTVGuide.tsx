// ---------------------------------------------------------------------------
// SantsTV Pro Max — grade de canais com EPG
// RECONSTRUÍDO (2026-12-08): este ficheiro veio com 0 bytes no export.
// Usa computeEpgWindow (iptvFallback) e resolveChannelEPG /
// getCurrentAndNextEPG (epg.ts). O guia casa com os canais pelo nome
// normalizado, como o resto do código.
// ---------------------------------------------------------------------------

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Info, Play, Tv } from 'lucide-react';
import type { Category, ChannelDBRecord, EPGProgram, MediaItem } from '../types/media';
import { computeEpgWindow } from '../utils/iptvFallback';
import { formatEPGTime, getCurrentAndNextEPG, normalizeChannelName, resolveChannelEPG } from '../utils/epg';
import { itemId, itemImg, itemName } from '../utils/catalog';
import { GUIDE_PAGE_SIZE, nextVisibleCount, visibleSlice } from '../utils/keepAlive';
import { MediaImage } from './MediaImage';

export interface LiveTVGuideProps {
  channels: MediaItem[];
  categories: Category[];
  epgMap: Record<string, EPGProgram[]>;
  selectedChannelId?: string | null;
  /** 1.2.0: o toque no nome do canal abre o player em tela cheia direto
      (onPlayChannel). O detalhe continua acessível pelo botão (i) ao lado
      do nome — nunca como passo obrigatório antes de tocar. */
  onOpenDetail?: (channel: MediaItem) => void;
  onPlayChannel: (channel: MediaItem) => void;
  /** Aba keep-alive visível? O relógio do EPG só avança com ela à vista. */
  active?: boolean;
}

export const LiveTVGuide: React.FC<LiveTVGuideProps> = React.memo(function LiveTVGuide({
  channels,
  categories,
  epgMap,
  selectedChannelId,
  onOpenDetail,
  onPlayChannel,
  active = true,
}) {
  const [offsetHours, setOffsetHours] = useState(0);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  // Paginação de linhas: a primeira visita monta só uma página do guia
  // (antes eram os 386 canais de uma vez); o resto entra ao rolar. Com o
  // keep-alive, voltar à aba não remonta nada disto.
  const [visibleCount, setVisibleCount] = useState(GUIDE_PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);
  // "Agora" do guia: avança de minuto a minuto só com a aba visível, para
  // a janela/programa atual não ficarem velhos numa aba keep-alive — sem
  // re-renderizar centenas de linhas escondidas.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [active]);

  const channelDB = useMemo(() => {
    const map = new Map<string, ChannelDBRecord>();
    for (const ch of channels) {
      const id = itemId(ch) || normalizeChannelName(ch.name);
      if (!id) continue;
      map.set(id, {
        id,
        name: ch.name || ch.title || '',
        epg_id: ch.epg_slug,
        aliases: ch.name ? [ch.name] : [],
      });
    }
    return map;
  }, [channels]);

  const windowInfo = useMemo(
    () => computeEpgWindow(nowMs, offsetHours, 2, 30),
    [nowMs, offsetHours]
  );

  const filtered = useMemo(
    () =>
      selectedCategoryId
        ? channels.filter((c) => String(c.category_id) === selectedCategoryId || (c.category_ids || []).includes(selectedCategoryId))
        : channels,
    [channels, selectedCategoryId]
  );

  // Trocar de categoria volta à primeira página do guia.
  useEffect(() => {
    setVisibleCount(GUIDE_PAGE_SIZE);
  }, [selectedCategoryId]);

  const visibleChannels = visibleSlice(filtered, visibleCount);

  // Sentinela: aproxima-se do fim → mais uma página de linhas (mesmo
  // padrão do MediaGrid). Só observa com a aba visível.
  useEffect(() => {
    if (!active || visibleCount >= filtered.length) return;
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => nextVisibleCount(prev, filtered.length));
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [active, visibleCount, filtered.length]);

  const programsFor = (channel: MediaItem): EPGProgram[] => {
    const { epgIds } = resolveChannelEPG(channel, channelDB);
    for (const key of epgIds) {
      if (epgMap[`id:${key}`]?.length) return epgMap[`id:${key}`];
      if (epgMap[key]?.length) return epgMap[key];
    }
    const norm = normalizeChannelName(channel.name);
    return epgMap[norm] || [];
  };

  const programAt = (programs: EPGProgram[], slotMs: number): EPGProgram | null => {
    for (const p of programs) {
      const start = new Date(p.start).getTime();
      const stop = new Date(p.stop).getTime();
      if (Number.isFinite(start) && Number.isFinite(stop) && slotMs >= start && slotMs < stop) return p;
    }
    return null;
  };

  return (
    <section className="sants-guide flex flex-col gap-4" aria-label="Guia de programação">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setOffsetHours((h) => h - 2)} aria-label="Guia anterior" className="p-2 rounded-xl bg-[#11182A] border border-white/10 text-white hover:bg-[#286BFF] cursor-pointer">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-semibold text-white tabular-nums">
            {windowInfo.slots[0]?.label || ''} — {windowInfo.slots[windowInfo.slots.length - 1]?.label || ''}
          </span>
          <button type="button" onClick={() => setOffsetHours((h) => h + 2)} aria-label="Próximo guia" className="p-2 rounded-xl bg-[#11182A] border border-white/10 text-white hover:bg-[#286BFF] cursor-pointer">
            <ChevronRight className="w-4 h-4" />
          </button>
          {offsetHours !== 0 && (
            <button type="button" onClick={() => setOffsetHours(0)} className="px-3 py-1.5 rounded-xl bg-[#17213B] text-xs font-semibold text-white hover:bg-[#286BFF] cursor-pointer">
              Agora
            </button>
          )}
        </div>
        <div
          data-tv-rail="guia-categorias"
          className="sants-guide-cats flex gap-2 overflow-x-auto no-scrollbar max-w-full"
        >
          <button
            type="button"
            onClick={() => setSelectedCategoryId(null)}
            className={`sants-chip px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${selectedCategoryId === null ? 'bg-[#286BFF] text-white' : 'bg-[#11182A] text-[#8E9BB8] hover:text-white'}`}
          >
            Todos
          </button>
          {categories.map((cat) => (
            <button
              key={String(cat.category_id)}
              type="button"
              onClick={() => setSelectedCategoryId(String(cat.category_id))}
              className={`sants-chip px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${selectedCategoryId === String(cat.category_id) ? 'bg-[#286BFF] text-white' : 'bg-[#11182A] text-[#8E9BB8] hover:text-white'}`}
            >
              {cat.category_name}
            </button>
          ))}
        </div>
      </div>

      {!filtered.length && (
        <p className="text-sm text-[#8E9BB8]">Nenhum canal nesta categoria.</p>
      )}

      <div data-tv-rail="guia" className="overflow-x-auto sants-scroll rounded-2xl border border-white/[0.08] bg-[#11182A]">
        <div className="sants-guide-inner min-w-[720px]">
          <div className="sants-guide-row sants-guide-head-row grid grid-cols-[180px_repeat(4,1fr)] border-b border-white/[0.06]">
            <div className="px-3 py-2 text-xs font-semibold text-[#8E9BB8]">Canal</div>
            {windowInfo.slots.map((slot) => (
              <div key={slot.timestampMs} className="px-3 py-2 text-xs font-semibold text-[#8E9BB8] tabular-nums">
                {slot.label}
              </div>
            ))}
          </div>
          {visibleChannels.map((channel) => {
            const id = itemId(channel);
            const programs = programsFor(channel);
            const { current } = getCurrentAndNextEPG(
              programs.length ? { source: 'guide', programs } : null,
              nowMs
            );
            const isSelected = selectedChannelId === id;
            return (
              <div
                key={id || channel.name}
                className={`sants-guide-row grid grid-cols-[180px_repeat(4,1fr)] border-b border-white/[0.04] ${isSelected ? 'bg-[#286BFF]/10' : ''}`}
              >
                <div className="flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => onPlayChannel(channel)}
                    className="sants-guide-channel flex items-center gap-2 px-3 py-2.5 text-left cursor-pointer min-w-0 flex-1"
                    aria-label={`Assistir ${itemName(channel)} em tela cheia`}
                  >
                  <span className="sants-guide-logo w-8 h-8 rounded-lg bg-[#17213B] overflow-hidden shrink-0 flex items-center justify-center">
                    {itemImg(channel) ? (
                      <MediaImage src={itemImg(channel)} alt={itemName(channel)} kind="canais" className="w-full h-full object-cover" />
                    ) : (
                      <Tv className="w-4 h-4 text-[#8E9BB8]" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="sants-guide-name block text-[13px] font-semibold text-white truncate">{itemName(channel)}</span>
                    <span className="sants-guide-sub block text-[11px] text-[#8E9BB8] truncate">
                      {current ? current.title : 'Sem programação'}
                    </span>
                  </span>
                </button>
                {onOpenDetail && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDetail(channel);
                    }}
                    aria-label={`Detalhes de ${itemName(channel)}`}
                    title="Detalhes"
                    className="shrink-0 self-center mr-1 p-2 rounded-lg bg-[#17213B] hover:bg-[#286BFF] text-[#8E9BB8] hover:text-white cursor-pointer"
                  >
                    <Info className="w-4 h-4" />
                  </button>
                )}
                </div>
                {windowInfo.slots.map((slot) => {
                  const program = programAt(programs, slot.timestampMs);
                  return (
                    <button
                      key={slot.timestampMs}
                      type="button"
                      onClick={() => onPlayChannel(channel)}
                      className="sants-guide-program px-3 py-2.5 text-left text-[12px] text-[#F4F7FF]/85 hover:bg-white/[0.04] truncate cursor-pointer"
                      title={program ? `${program.title} · ${formatEPGTime(program.start)}–${formatEPGTime(program.stop)}` : undefined}
                    >
                      {program ? program.title : '—'}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {visibleCount < filtered.length && (
        <div ref={sentinelRef} className="py-2 text-center">
          <button
            type="button"
            onClick={() =>
              setVisibleCount((prev) => nextVisibleCount(prev, filtered.length))
            }
            className="px-5 py-2 rounded-xl bg-[#11182A] hover:bg-[#286BFF] border border-white/10 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            Carregar mais canais ({filtered.length - visibleCount} restantes)
          </button>
        </div>
      )}

      <p className="text-xs text-[#8E9BB8]">
        Toque num canal para abrir o player em tela cheia e começar a tocar. O botão (i) ao lado do nome abre os detalhes do canal. Use “Agora” para voltar ao horário atual.
      </p>
      {filtered.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {filtered.slice(0, 8).map((channel) => (
            <button
              key={itemId(channel)}
              type="button"
              onClick={() => onPlayChannel(channel)}
              className="px-3 py-2 rounded-xl bg-[#11182A] border border-white/10 text-xs font-semibold text-white hover:bg-[#286BFF] flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> {itemName(channel)}
            </button>
          ))}
        </div>
      )}
    </section>
  );
});
