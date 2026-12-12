// SantsTV Pro Max — Aba Futebol: jogos de hoje do repositório
// sants2tech/sants-jogos-do-dia (somente futebol, apenas o dia atual,
// atualizado de hora em hora a partir de agendas públicas brasileiras).
// Substitui a antiga central FutebolAoVivo/Football-Data.org: agora cada
// jogo traz os canais de transmissão no Brasil, vinculados na UI aos
// canais da lista do utilizador (utils/jogosCanais).
import { buildProxyUrl } from '../utils/streamProxy';
import type { CanalTransmissao } from '../utils/jogosCanais';
import { fetchText } from './streamingApi';
import { store } from './storage';

export const FUTEBOL_DATA_URL =
  'https://sants2tech.github.io/sants-jogos-do-dia/data/jogos.json';
export const FUTEBOL_SOURCE_LABEL = 'Sants Jogos do Dia';
/** O JSON muda de hora em hora; 5 min apanha a virada e o relógio do jogo. */
export const FUTEBOL_REFRESH_MS = 5 * 60_000;

const CACHE_KEY = 'santstv-jogos-hoje-cache-v1';
/** Janela estimada de um jogo para o estado ao vivo (o JSON é horário). */
const JANELA_AO_VIVO_MS = 2 * 60 * 60_000 + 15 * 60_000;

export type FutebolStatus = 'ao_vivo' | 'agendado' | 'encerrado';

export interface FutebolJogo {
  id: string;
  competicao: string;
  titulo: string;
  mandante: string;
  visitante: string;
  /** Data do jogo (AAAA-MM-DD, horário de Brasília). */
  data: string;
  /** Hora do jogo (HH:MM, horário de Brasília). */
  hora: string;
  inicioIso: string;
  status: FutebolStatus;
  /** 'confirmada' quando há canal; 'a_confirmar' sem transmissão. */
  transmissao: string;
  canais: CanalTransmissao[];
  canalPrincipalChave: string | null;
  confianca: string;
}

export interface FutebolDados {
  atualizado: string | null;
  /** Dia dos jogos (AAAA-MM-DD). */
  hoje: string | null;
  fonte: string;
  jogos: FutebolJogo[];
  /** True quando veio da última lista boa guardada (rede falhou). */
  stale?: boolean;
}

export interface FutebolSplit {
  live: FutebolJogo[];
  soon: FutebolJogo[];
  finished: FutebolJogo[];
}

function safeText(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

/** Dia atual em America/Sao_Paulo (AAAA-MM-DD). */
export function hojeBrasilia(now = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now));
}

/** Estado pelo relógio: o JSON só atualiza de hora em hora. */
export function statusDoJogo(inicioIso: string, now = Date.now()): FutebolStatus {
  const inicio = Date.parse(inicioIso);
  if (Number.isNaN(inicio)) return 'agendado';
  if (now < inicio) return 'agendado';
  if (now < inicio + JANELA_AO_VIVO_MS) return 'ao_vivo';
  return 'encerrado';
}

/** Normaliza um jogo bruto; devolve null quando não dá para exibir. */
export function normalizeFutebolJogo(raw: unknown, now = Date.now()): FutebolJogo | null {
  if (!raw || typeof raw !== 'object') return null;
  const ev = raw as Record<string, unknown>;
  // Escopo do produto: somente futebol.
  if (safeText(ev.esporte).toLowerCase() !== 'futebol') return null;
  const id = safeText(ev.id);
  const data = safeText(ev.data);
  const inicioIso = safeText(ev.inicio_iso);
  const titulo = safeText(ev.titulo);
  if (!id || !data || !inicioIso || Number.isNaN(Date.parse(inicioIso))) return null;
  if (!titulo && !safeText(ev.mandante) && !safeText(ev.visitante)) return null;
  const canaisRaw = Array.isArray(ev.canais) ? ev.canais : [];
  const canais: CanalTransmissao[] = canaisRaw
    .map((c) => {
      const ch = (c ?? {}) as Record<string, unknown>;
      const nome = safeText(ch.nome);
      if (!nome) return null;
      return {
        nome,
        chave: safeText(ch.chave),
        tipo: safeText(ch.tipo, 'outro'),
      };
    })
    .filter((c): c is CanalTransmissao => c !== null);
  const santstv = (ev.santstv ?? {}) as Record<string, unknown>;
  return {
    id,
    competicao: safeText(ev.categoria, 'Futebol'),
    titulo,
    mandante: safeText(ev.mandante),
    visitante: safeText(ev.visitante),
    data,
    hora: safeText(ev.hora),
    inicioIso,
    status: statusDoJogo(inicioIso, now),
    transmissao: safeText(ev.transmissao, canais.length ? 'confirmada' : 'a_confirmar'),
    canais,
    canalPrincipalChave: safeText(santstv.canal_principal_chave) || null,
    confianca: safeText(ev.confianca),
  };
}

/**
 * Valida o JSON do sants-jogos-do-dia e fica só com os jogos de hoje
 * (o repositório já publica 1 dia; o filtro protege de cache velho).
 */
export function parseFutebolDados(raw: unknown, now = Date.now()): FutebolDados | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (!Array.isArray(data.jogos)) return null;
  const hoje = safeText(data.hoje) || hojeBrasilia(now);
  const jogos = data.jogos
    .map((j) => normalizeFutebolJogo(j, now))
    .filter((j): j is FutebolJogo => j !== null && j.data === hoje)
    .sort((a, b) => Date.parse(a.inicioIso) - Date.parse(b.inicioIso));
  return {
    atualizado: safeText(data.gerado_em) || null,
    hoje,
    fonte: FUTEBOL_SOURCE_LABEL,
    jogos,
  };
}

const byInicioAsc = (a: FutebolJogo, b: FutebolJogo) =>
  Date.parse(a.inicioIso) - Date.parse(b.inicioIso);
const byInicioDesc = (a: FutebolJogo, b: FutebolJogo) =>
  Date.parse(b.inicioIso) - Date.parse(a.inicioIso);

/** Ao vivo primeiro, depois os próximos de hoje, encerrados no fim. */
export function splitFutebolJogos(jogos: FutebolJogo[]): FutebolSplit {
  return {
    live: jogos.filter((j) => j.status === 'ao_vivo').sort(byInicioAsc),
    soon: jogos.filter((j) => j.status === 'agendado').sort(byInicioAsc),
    finished: jogos.filter((j) => j.status === 'encerrado').sort(byInicioDesc),
  };
}

/** Jogo em destaque: o primeiro ao vivo, senão o próximo a começar. */
export function featuredFutebolJogo(jogos: FutebolJogo[]): FutebolJogo | null {
  const { live, soon } = splitFutebolJogos(jogos);
  return live[0] || soon[0] || null;
}

/** Hora pt-BR (HH:MM) a partir do ISO, sempre em Brasília. */
export function formatFutebolHora(jogo: Pick<FutebolJogo, 'hora' | 'inicioIso'>): string {
  if (/^\d{2}:\d{2}$/.test(jogo.hora)) return jogo.hora;
  const d = new Date(jogo.inicioIso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/** Data/hora pt-BR (dd/mm hh:mm) para o carimbo de atualização. */
export function formatFutebolDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Horário não informado';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/** URL do JSON com cache-buster de hora em hora (ritmo do repositório). */
export function futebolDataUrl(now = Date.now()): string {
  return `${FUTEBOL_DATA_URL}?v=${Math.floor(now / 3600000)}`;
}

export type FutebolFetcher = (url: string) => Promise<string>;

/**
 * Busca os jogos de hoje: GitHub Pages direto e, se falhar, o
 * /api/proxy do próprio app. Lança erro quando nenhum responde.
 */
export async function fetchFutebolDados(
  fetcher: FutebolFetcher = fetchText,
  now = Date.now()
): Promise<FutebolDados> {
  const candidates = [futebolDataUrl(now), buildProxyUrl(futebolDataUrl(now))];
  let lastError: unknown = null;
  for (const url of candidates) {
    try {
      const text = await fetcher(url);
      const parsed = parseFutebolDados(JSON.parse(text), now);
      if (!parsed) throw new Error('Formato de dados inválido');
      return parsed;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Falha ao buscar jogos');
}

/** Cache curto em memória para não refazer a busca ao trocar de aba. */
let cachedFutebol: { at: number; data: FutebolDados } | null = null;

export function clearFutebolCache(): void {
  cachedFutebol = null;
}

function readLastGood(): FutebolDados | null {
  const raw = store.get<unknown>(CACHE_KEY, null);
  if (!raw) return null;
  // Revalida e refiltra para hoje: lista de ontem não volta como atual.
  const parsed = parseFutebolDados(raw);
  return parsed && parsed.hoje === hojeBrasilia() ? parsed : null;
}

/**
 * Jogos de hoje com reserva: se a rede falhar, devolve a última lista
 * boa guardada (marcada `stale`) em vez de uma aba vazia.
 */
export async function getFutebolDados(
  fetcher: FutebolFetcher = fetchText,
  now = Date.now()
): Promise<FutebolDados> {
  if (cachedFutebol && now - cachedFutebol.at < FUTEBOL_REFRESH_MS) {
    return cachedFutebol.data;
  }
  try {
    const data = await fetchFutebolDados(fetcher, now);
    cachedFutebol = { at: now, data };
    store.set(CACHE_KEY, {
      gerado_em: data.atualizado,
      hoje: data.hoje,
      jogos: data.jogos.map((j) => ({
        id: j.id,
        esporte: 'Futebol',
        categoria: j.competicao,
        titulo: j.titulo,
        mandante: j.mandante,
        visitante: j.visitante,
        data: j.data,
        hora: j.hora,
        inicio_iso: j.inicioIso,
        transmissao: j.transmissao,
        canais: j.canais,
        confianca: j.confianca,
        santstv: { canal_principal_chave: j.canalPrincipalChave },
      })),
    });
    return data;
  } catch (error) {
    const lastGood = cachedFutebol?.data || readLastGood();
    if (lastGood) return { ...lastGood, stale: true };
    throw error;
  }
}
