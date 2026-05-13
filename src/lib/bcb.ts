/**
 * Fetcher BCB — Banco Central do Brasil.
 *
 * Dois sistemas:
 *   1. SGS (Sistema Gerenciador de Séries Temporais)
 *      GET https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados
 *      Séries principais: 11=SELIC, 12=CDI
 *
 *   2. Olinda (Expectativas de Mercado — Relatório Focus)
 *      GET https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/...
 */

import axios from "axios";
import NodeCache from "node-cache";

const cache = new NodeCache({ stdTTL: 3600 });

// ── SGS ───────────────────────────────────────────────────────────────────────

export const SGS_SERIES = {
  CDI: 12,
  SELIC_DIARIA: 11,
  SELIC_ACUM_MES: 4189,
  IPCA_MENSAL: 433,        // variação % mensal
  IPCA_NI: 1625,           // Número Índice base ago/1994=100
  IPCA_ACUM_12M: 13522,    // IPCA acumulado 12 meses
} as const;

export interface SgsSeries {
  data: string;   // "DD/MM/YYYY"
  valor: string;  // taxa % a.a.
}

export interface RateObservation {
  date: string;   // "YYYY-MM-DD"
  rate: number;   // decimal (0.105 = 10.5%)
}

async function fetchSgsSeries(
  codigo: number,
  startDate?: string,
  endDate?: string,
): Promise<SgsSeries[]> {
  const params: Record<string, string> = { formato: "json" };
  if (startDate) {
    const [y, m, d] = startDate.split("-");
    params.dataInicial = `${d}/${m}/${y}`;
  }
  if (endDate) {
    const [y, m, d] = endDate.split("-");
    params.dataFinal = `${d}/${m}/${y}`;
  }

  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados`;
  const response = await axios.get<SgsSeries[]>(url, {
    params,
    headers: { "User-Agent": "curvas-juros-mcp/1.0" },
    timeout: 15000,
  });
  return response.data;
}

/**
 * Retorna série CDI ou SELIC como {date, rate} para um intervalo de datas.
 */
export async function getCdiHistory(
  startDate: string,
  endDate: string,
): Promise<RateObservation[]> {
  const cacheKey = `bcb:cdi:${startDate}:${endDate}`;
  const cached = cache.get<RateObservation[]>(cacheKey);
  if (cached) return cached;

  const raw = await fetchSgsSeries(SGS_SERIES.CDI, startDate, endDate);
  const result = raw.map((r) => {
    const [d, m, y] = r.data.split("/");
    return {
      date: `${y}-${m}-${d}`,
      rate: parseFloat(r.valor.replace(",", ".")) / 100,
    };
  });

  cache.set(cacheKey, result);
  return result;
}

/**
 * Retorna a taxa CDI acumulada no período (produto dos fatores diários).
 * Cada registro SGS CDI é a taxa diária efetiva (% a.d.).
 */
export async function getCdiAccumulated(
  startDate: string,
  endDate: string,
): Promise<{ accumulatedFactor: number; annualizedRate: number; businessDays: number }> {
  const obs = await getCdiHistory(startDate, endDate);
  if (obs.length === 0) throw new Error("Sem dados CDI para o período");

  let accumulatedFactor = 1;
  for (const o of obs) {
    // o.rate já está em decimal (0.000534 = 0.0534% a.d.) após /100 no parse
    accumulatedFactor *= 1 + o.rate;
  }

  const businessDays = obs.length;
  const annualizedRate = Math.pow(accumulatedFactor, 252 / businessDays) - 1;

  return { accumulatedFactor, annualizedRate, businessDays };
}

// ── Olinda / Focus Report ─────────────────────────────────────────────────────

export type FocusIndicator = "IPCA" | "SELIC" | "IGP-M" | "INPC" | "Câmbio";

export interface FocusExpectation {
  indicator: string;
  referenceDate: string;    // "YYYY-MM-DD" — data do relatório
  referenceYear: number;
  mean: number;             // média das projeções dos analistas
  median: number;
  min: number;
  max: number;
  stdDev: number;
  respondents: number;
}

interface OlindaAnnualRaw {
  Indicador: string;
  Data: string;             // "YYYY-MM-DD"
  DataReferencia: string;   // "2025" ou "2025/12" ou "12/2025"
  Media: number;
  Mediana: number;
  Minimo: number;
  Maximo: number;
  DesvioPadrao: number;
  numeroRespondentes: number;
}

interface OlindaResponse {
  value: OlindaAnnualRaw[];
}

/**
 * Busca expectativas anuais do Focus Report para um indicador.
 * Retorna as projeções mais recentes disponíveis, opcionalmente filtrando
 * por ano de referência.
 */
export async function getFocusExpectations(
  indicator: FocusIndicator,
  referenceYear?: number,
  lastNDays = 7,
): Promise<FocusExpectation[]> {
  const cacheKey = `bcb:focus:${indicator}:${referenceYear ?? "all"}:${lastNDays}`;
  const cached = cache.get<FocusExpectation[]>(cacheKey);
  if (cached) return cached;

  const today = new Date();
  const cutoff = new Date(today);
  cutoff.setDate(cutoff.getDate() - lastNDays);
  const cutoffStr = cutoff.toISOString().slice(0, 10);

  let filter = `Indicador eq '${indicator}' and Data ge '${cutoffStr}'`;
  if (referenceYear) {
    filter += ` and DataReferencia eq '${referenceYear}'`;
  }

  const url =
    `https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/` +
    `ExpectativasMercadoAnuais?$filter=${encodeURIComponent(filter)}` +
    `&$format=json` +
    `&$select=Indicador,Data,DataReferencia,Media,Mediana,Minimo,Maximo,DesvioPadrao,numeroRespondentes` +
    `&$orderby=Data desc,DataReferencia asc`;

  const response = await axios.get<OlindaResponse>(url, {
    headers: { "User-Agent": "curvas-juros-mcp/1.0" },
    timeout: 15000,
  });

  const raw = response.data.value;

  const result: FocusExpectation[] = raw.map((r) => ({
    indicator: r.Indicador,
    referenceDate: r.Data,
    referenceYear: parseInt(String(r.DataReferencia).replace(/\D.*/, ""), 10),
    mean: r.Media,
    median: r.Mediana,
    min: r.Minimo,
    max: r.Maximo,
    stdDev: r.DesvioPadrao,
    respondents: r.numeroRespondentes,
  }));

  // Pega apenas a observação mais recente por ano de referência
  const byYear = new Map<number, FocusExpectation>();
  for (const item of result) {
    const existing = byYear.get(item.referenceYear);
    if (!existing || item.referenceDate > existing.referenceDate) {
      byYear.set(item.referenceYear, item);
    }
  }

  const deduped = Array.from(byYear.values()).sort((a, b) => a.referenceYear - b.referenceYear);
  cache.set(cacheKey, deduped);
  return deduped;
}

/**
 * Busca expectativas de inflação para 12 meses rolling (suavizado).
 */
export async function getFocusInflation12m(): Promise<FocusExpectation[]> {
  const cacheKey = "bcb:focus:ipca12m";
  const cached = cache.get<FocusExpectation[]>(cacheKey);
  if (cached) return cached;

  const url =
    `https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/` +
    `ExpectativasMercadoInflacao12Meses?$filter=Indicador eq 'IPCA'` +
    `&$format=json` +
    `&$select=Indicador,Data,Suavizado,Media,Mediana,Minimo,Maximo,DesvioPadrao,numeroRespondentes` +
    `&$orderby=Data desc&$top=20`;

  const response = await axios.get<{ value: Array<Record<string, unknown>> }>(url, {
    headers: { "User-Agent": "curvas-juros-mcp/1.0" },
    timeout: 15000,
  });

  const raw = response.data.value;
  const result = raw.map((r) => ({
    indicator: "IPCA-12m",
    referenceDate: String(r["Data"]),
    referenceYear: 0,
    mean: Number(r["Media"]),
    median: Number(r["Mediana"]),
    min: Number(r["Minimo"]),
    max: Number(r["Maximo"]),
    stdDev: Number(r["DesvioPadrao"]),
    respondents: Number(r["numeroRespondentes"]),
  }));

  cache.set(cacheKey, result);
  return result;
}

// ── IPCA — Número Índice e variação mensal ────────────────────────────────────

export interface IpcaObservation {
  date: string;        // "YYYY-MM-DD" (sempre dia 1 do mês na SGS)
  yearMonth: string;   // "YYYY-MM"
  monthlyChange: number;  // variação % no mês (ex.: 0.52 = 0.52%)
  indexLevel: number;  // Número Índice acumulado (base ago/1994=100)
  accumulated12m?: number; // variação acumulada 12 meses %
}

// NI base: Dez/1993 = 100 (padrão contratos BR, início do Plano Real)
// Acumulamos a partir de Jan/1994 em diante (pós-hiperinflação).
const IPCA_NI_START_YEAR_MONTH = "1994-01"; // primeiro mês a acumular
const IPCA_NI_BASE_VALUE = 100.0;           // NI em Dez/1993 = 100

// Cache em memória para a série histórica completa (evita refetch)
let _fullIpcaHistory: Array<{ ym: string; monthly: number; ni: number; acum12m?: number }> | null = null;

async function buildFullIpcaHistory(): Promise<typeof _fullIpcaHistory> {
  if (_fullIpcaHistory) return _fullIpcaHistory;

  const [varRaw, acum12mRaw] = await Promise.all([
    fetchSgsSeries(SGS_SERIES.IPCA_MENSAL),
    fetchSgsSeries(SGS_SERIES.IPCA_ACUM_12M),
  ]);

  const acumMap = new Map<string, number>();
  for (const r of acum12mRaw) {
    const [, m, y] = r.data.split("/");
    acumMap.set(`${y}-${m}`, parseFloat(r.valor.replace(",", ".")));
  }

  // Acumula NI a partir de Jan/1994 (base Dez/1993=100)
  const result: Array<{ ym: string; monthly: number; ni: number; acum12m?: number }> = [];
  let ni = IPCA_NI_BASE_VALUE;
  let started = false;

  for (const r of varRaw) {
    const [, m, y] = r.data.split("/");
    const ym = `${y}-${m}`;
    if (ym < IPCA_NI_START_YEAR_MONTH) continue; // ignora pré-1994
    started = true;

    const monthly = parseFloat(r.valor.replace(",", "."));
    ni = ni * (1 + monthly / 100);
    result.push({ ym, monthly, ni, acum12m: acumMap.get(ym) });
  }

  _fullIpcaHistory = result;
  // Invalida cache em 1h (dados mensais raramente mudam intraday)
  setTimeout(() => { _fullIpcaHistory = null; }, 3600_000);

  return result;
}

/**
 * Retorna o Número Índice IPCA para um mês específico (formato YYYY-MM).
 * NI é computado acumulando a variação mensal (série SGS 433) desde Jan/1980=100.
 * Se yearMonth=undefined, retorna os últimos N meses.
 */
export async function getIpcaIndex(
  yearMonth?: string,
  lastN?: number,
): Promise<IpcaObservation[]> {
  const n = lastN ?? 12;
  const history = await buildFullIpcaHistory();
  if (!history) return [];

  let slice = yearMonth
    ? history.filter((h) => h.ym === yearMonth)
    : history.slice(-n);

  return slice.map((h) => ({
    date: `${h.ym}-01`,
    yearMonth: h.ym,
    monthlyChange: h.monthly,
    indexLevel: h.ni,
    accumulated12m: h.acum12m,
  }));
}
