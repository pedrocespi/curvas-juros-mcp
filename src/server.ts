import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  SpotCurveSchema,
  ImpliedInflationSchema,
  ForwardRatesSchema,
  HistoricalCurvesSchema,
  FocusExpectationsSchema,
} from "./types/schemas.js";
import { getSpotCurve } from "./tools/spot.js";
import { getForwardRates } from "./tools/forward.js";
import { getImpliedInflation } from "./tools/inflation.js";
import { getHistoricalCurves } from "./tools/historical.js";
import { getFocusExpectationsTool } from "./tools/focus.js";
import { getRateForDate, RateForDateSchema } from "./tools/rateForDate.js";
import { getIpcaIndexTool, IpcaIndexSchema } from "./tools/ipcaIndex.js";

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "curvas-juros-mcp",
    version: "1.0.0",
  });

  // ── 1. Curva spot ───────────────────────────────────────────────────────────
  server.tool(
    "get_spot_curve",
    "Retorna os vértices da curva de juros spot brasileira para uma data específica. " +
    "curve_type='PRE' retorna a curva pré-fixada (DI/LTN/NTN-F, taxa nominal). " +
    "curve_type='IPCA' retorna a curva de juros reais (NTN-B/IPCA+). " +
    "Fonte primária: ANBIMA (publicada ~14h); fallback: Tesouro Direto (intraday).",
    SpotCurveSchema.shape,
    async (args) => {
      const parsed = SpotCurveSchema.parse(args);
      const result = await getSpotCurve(parsed);
      return { content: [{ type: "text", text: result }] };
    },
  );

  // ── 2. Taxas forward ────────────────────────────────────────────────────────
  server.tool(
    "get_forward_rates",
    "Calcula taxas forward implícitas na curva de juros brasileira. " +
    "Usa a convenção base 252 dias úteis com capitalização composta discreta. " +
    "fwd(t1,t2) = [(1+r2)^(du2/252) / (1+r1)^(du1/252)]^[252/(du2-du1)] - 1. " +
    "Útil para pricing de swaps, contratos a termo e análise de expectativas de mercado.",
    ForwardRatesSchema.shape,
    async (args) => {
      const parsed = ForwardRatesSchema.parse(args);
      const result = await getForwardRates(parsed);
      return { content: [{ type: "text", text: result }] };
    },
  );

  // ── 3. Inflação implícita ───────────────────────────────────────────────────
  server.tool(
    "get_implied_inflation",
    "Calcula a inflação implícita (breakeven inflation) a partir das curvas nominal (PRE) e real (IPCA+). " +
    "Usa a equação de Fisher: inflação = (1+r_nominal)/(1+r_real) - 1, anualizada base 252. " +
    "Representa a expectativa de inflação embutida nos preços de mercado para cada prazo.",
    ImpliedInflationSchema.shape,
    async (args) => {
      const parsed = ImpliedInflationSchema.parse(args);
      const result = await getImpliedInflation(parsed);
      return { content: [{ type: "text", text: result }] };
    },
  );

  // ── 4. Curvas históricas ────────────────────────────────────────────────────
  server.tool(
    "get_historical_curves",
    "Retorna curvas spot e forward para cada dia útil em um intervalo de datas (máx. 63 dias úteis ≈ 3 meses). " +
    "Permite acompanhar a evolução das curvas PRE, IPCA+ ou ambas ao longo do tempo, " +
    "incluindo breakeven de inflação implícita. Útil para análise de cenários e backtesting.",
    HistoricalCurvesSchema.shape,
    async (args) => {
      const parsed = HistoricalCurvesSchema.parse(args);
      const result = await getHistoricalCurves(parsed);
      return { content: [{ type: "text", text: result }] };
    },
  );

  // ── 5. Expectativas Focus ───────────────────────────────────────────────────
  server.tool(
    "get_focus_expectations",
    "Busca expectativas de mercado do Relatório Focus (Banco Central do Brasil). " +
    "Retorna projeções de analistas para IPCA, SELIC, IGP-M, INPC ou Câmbio por ano de referência. " +
    "Atualizado semanalmente pelo BCB. Opcionalmente retorna projeção rolling 12 meses do IPCA.",
    FocusExpectationsSchema.shape,
    async (args) => {
      const parsed = FocusExpectationsSchema.parse(args);
      const result = await getFocusExpectationsTool(parsed);
      return { content: [{ type: "text", text: result }] };
    },
  );

  // ── 6. Taxa spot para data futura específica ────────────────────────────────
  server.tool(
    "get_rate_for_date",
    "Interpola a taxa spot (PRE nominal ou IPCA+ real) para uma data futura específica. " +
    "Converte a data em dias úteis (du252) e interpola entre os vértices da curva ANBIMA. " +
    "Use para pricing de títulos, swaps ou contratos com vencimento em data exata.",
    RateForDateSchema.shape,
    async (args) => {
      const parsed = RateForDateSchema.parse(args);
      const result = await getRateForDate(parsed);
      return { content: [{ type: "text", text: result }] };
    },
  );

  // ── 7. Número Índice IPCA ───────────────────────────────────────────────────
  server.tool(
    "get_ipca_index",
    "Retorna o Número Índice IPCA (NI) do IBGE/BCB para um mês específico ou série histórica. " +
    "NI base agosto/1994=100. Inclui variação mensal e acumulado 12 meses. " +
    "Útil para contratos indexados ao IPCA, cálculo de correção monetária e pricing de NTN-B.",
    IpcaIndexSchema.shape,
    async (args) => {
      const parsed = IpcaIndexSchema.parse(args);
      const result = await getIpcaIndexTool(parsed);
      return { content: [{ type: "text", text: result }] };
    },
  );

  return server;
}
