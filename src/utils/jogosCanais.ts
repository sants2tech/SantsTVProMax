// SantsTV Pro Max — Vínculo entre o canal de transmissão de um jogo
// (repositório sants-jogos-do-dia) e o canal equivalente na lista do
// utilizador. Regra de ouro: só vincula quando o canal existe mesmo na
// lista carregada — streaming sem canal na lista (Disney+, OneFootball,
// YouTube avulso etc.) fica sem vínculo, nunca com play falso.
//
// O casamento é por nome normalizado exato contra uma tabela de aliases
// explícita. Nada de "parecido": DAZN não vira DAZN 2, ESPN 3 não vira
// ESPN, Disney+ não vira Disney Cartoon e os canais portugueses
// ("PT - Sporttv 1") nunca casam com o SporTV brasileiro.
import { normalizeChannelName } from './epg';

export interface CanalTransmissao {
  nome: string;
  chave: string;
  tipo: string;
}

export interface CanalDaLista {
  name?: string;
  title?: string;
}

export interface CanalVinculado<T extends CanalDaLista> {
  /** Canal de transmissão como veio no JSON dos jogos. */
  transmissao: CanalTransmissao;
  /** Canal equivalente encontrado na lista do utilizador. */
  canal: T;
}

/**
 * Aliases por chave de transmissão do sants-jogos-do-dia: nomes
 * normalizados aceites na lista, por ordem de preferência.
 * A primeira opção presente na lista é a escolhida.
 */
export const ALIASES_CANAIS: Readonly<Record<string, readonly string[]>> = {
  // TV aberta (regionais: a rede nacional primeiro, depois afiliadas
  // grandes; o jogo da agenda é o da rede).
  globo: ['globo', 'tv globo', 'globo sp', 'globo mg', 'globo rj', 'globo rs', 'globo df'],
  record: ['record', 'record sp', 'record rj', 'record mg', 'record df'],
  'record-news': ['record news'],
  sbt: ['sbt', 'sbt sp', 'sbt rj'],
  band: ['band', 'band sp', 'band rj', 'band mg'],
  'tv-brasil': ['tv brasil'],
  // TV fechada esportiva.
  sportv: ['sportv', 'sportv 1'],
  sportv2: ['sportv 2'],
  sportv3: ['sportv 3'],
  sportv4: ['sportv 4'],
  espn: ['espn', 'espn 1'],
  espn2: ['espn 2'],
  espn3: ['espn 3'],
  espn4: ['espn 4'],
  espn5: ['espn 5'],
  espn6: ['espn 6'],
  // Premiere genérico da agenda = Premiere Clubes quando não há número;
  // com número, só o canal numerado exato (cada número é um jogo).
  premiere: ['premiere', 'premiere clubes'],
  premiere2: ['premiere 2'],
  premiere3: ['premiere 3'],
  premiere4: ['premiere 4'],
  premiere5: ['premiere 5'],
  premiere6: ['premiere 6'],
  premiere7: ['premiere 7'],
  premiere8: ['premiere 8'],
  bandsports: ['band sports', 'bandsports'],
  combate: ['combate'],
  tnt: ['tnt'],
  'tnt-sports': ['tnt sports', 'tnt'],
  'tnt-sports2': ['tnt sports 2'],
  'tnt-sports3': ['tnt sports 3'],
  'tnt-sports4': ['tnt sports 4'],
  xsports: ['x sports', 'xsports'],
  sportynet: ['sportynet'],
  // Canais que nasceram no YouTube mas existem como canal na lista.
  cazetv: ['cazetv'],
  'canal-goat': ['canal goat'],
  'ge-tv': ['ge tv', 'getv'],
  'n-sports': ['n sports', 'nsports'],
  nsports: ['n sports', 'nsports'],
  // Simulcasts: o mesmo sinal no YouTube e no canal da lista.
  'youtube-sportynet': ['sportynet'],
  'youtube-record-news': ['record news'],
  // Streaming com canal numerado na lista (feeds de jogos).
  'prime-video': ['prime video', 'amazon prime video', 'amazon prime video 01'],
  'apple-tv': ['apple tv', 'apple tv 01'],
  // Sem alias de propósito (sem canal equivalente na lista):
  // disney-plus, globoplay, onefootball, dazn (só há DAZN 2, outro
  // sinal), youtube-* avulsos, romario-tv, jovem-pan-esportes,
  // esporte-na-band, canal-gol-brasil etc. Se um dia entrarem na lista
  // com o mesmo nome, o casamento exato abaixo passa a vinculá-los.
};

/** Nome normalizado de um canal da lista; '' para canais estrangeiros PT. */
export function nomeNormalizadoDaLista(canal: CanalDaLista): string {
  const bruto = String(canal.name || canal.title || '').trim();
  // "PT - Sporttv 1" é o canal português, não o SporTV brasileiro.
  if (/^pt\s*[-–]/i.test(bruto)) return '';
  return normalizeChannelName(bruto);
}

function chaveDaTransmissao(canal: CanalTransmissao): string {
  const chave = String(canal.chave || '').trim().toLowerCase();
  if (chave) return chave;
  return normalizeChannelName(canal.nome).replace(/\s+/g, '-');
}

/** Candidatos na lista para uma transmissão, por ordem de preferência. */
export function candidatosDaTransmissao(canal: CanalTransmissao): string[] {
  const chave = chaveDaTransmissao(canal);
  const aliases = ALIASES_CANAIS[chave];
  if (aliases) return [...aliases];
  // Sem alias conhecido: só casa se existir na lista um canal com o
  // mesmo nome exato (normalizado) da transmissão.
  const porNome = normalizeChannelName(canal.nome);
  const porChave = normalizeChannelName(chave.replace(/-/g, ' '));
  return [...new Set([porNome, porChave].filter(Boolean))];
}

/** Índice nome normalizado -> canal da lista (primeiro de cada nome). */
export function indexarCanaisDaLista<T extends CanalDaLista>(
  canais: readonly T[]
): Map<string, T> {
  const indice = new Map<string, T>();
  for (const canal of canais) {
    const nome = nomeNormalizadoDaLista(canal);
    if (nome && !indice.has(nome)) indice.set(nome, canal);
  }
  return indice;
}

/** Canal da lista equivalente a uma transmissão, ou null sem vínculo. */
export function vincularCanal<T extends CanalDaLista>(
  transmissao: CanalTransmissao,
  indice: ReadonlyMap<string, T>
): T | null {
  for (const candidato of candidatosDaTransmissao(transmissao)) {
    const canal = indice.get(candidato);
    if (canal) return canal;
  }
  return null;
}

/**
 * Todos os canais de transmissão de um jogo vinculados à lista, sem
 * repetir o mesmo canal da lista (ex.: SportyNet + YouTube SportyNet).
 */
export function canaisVinculadosDoJogo<T extends CanalDaLista>(
  transmissoes: readonly CanalTransmissao[],
  indice: ReadonlyMap<string, T>
): CanalVinculado<T>[] {
  const vistos = new Set<T>();
  const out: CanalVinculado<T>[] = [];
  for (const transmissao of transmissoes) {
    const canal = vincularCanal(transmissao, indice);
    if (canal && !vistos.has(canal)) {
      vistos.add(canal);
      out.push({ transmissao, canal });
    }
  }
  return out;
}

/**
 * Canal principal do jogo: o `canal_principal_chave` do JSON quando
 * está vinculado; senão, o primeiro canal vinculado. Null quando o
 * jogo só tem streaming/a confirmar sem canal na lista.
 */
export function canalPrincipalDoJogo<T extends CanalDaLista>(
  transmissoes: readonly CanalTransmissao[],
  principalChave: string | null | undefined,
  indice: ReadonlyMap<string, T>
): CanalVinculado<T> | null {
  const vinculados = canaisVinculadosDoJogo(transmissoes, indice);
  if (!vinculados.length) return null;
  if (principalChave) {
    const principal = vinculados.find(
      (v) => chaveDaTransmissao(v.transmissao) === principalChave.toLowerCase()
    );
    if (principal) return principal;
  }
  return vinculados[0];
}
