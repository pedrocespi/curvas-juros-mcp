import { z } from "zod";

// ── Helpers ───────────────────────────────────────────────────────────────────

const DateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data deve estar no formato YYYY-MM-DD")
  .describe("Data no formato YYYY-MM-DD");

const CurveTypeEnum = z
  .enum(["PRE", "IPCA"])
  .describe("Tipo de curva: PRE = pré-fixada (nominal), IPCA = juros reais (IPCA+)");

// ── Schemas por ferramenta ────────────────────────────────────────────────────

export const SpotCurveSchema = z.object({
  date: DateString.describe(
    "Data de referência da curva (dia útil). Se omitido, usa o último dia útil disponível.",
  ).optional(),
  curve_type: CurveTypeEnum,
  source: z
    .enum(["anbima", "tesouro", "auto"])
    .default("auto")
    .describe(
      "Fonte dos dados: 'anbima' (oficial, publicação ~14h), " +
      "'tesouro' (Tesouro Direto, disponível no intraday), " +
      "'auto' (tenta ANBIMA, fallback para Tesouro)",
    )
    .optional(),
});

export const ImpliedInflationSchema = z.object({
  date: DateString.optional().describe(
    "Data de referência. Padrão: último dia útil disponível.",
  ),
  source: z.enum(["anbima", "tesouro", "auto"]).default("auto").optional(),
});

export const ForwardRatesSchema = z.object({
  date: DateString.optional(),
  curve_type: CurveTypeEnum,
  from_du: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Vértice inicial em dias úteis (padrão: 0 = hoje)"),
  to_du: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Vértice final em dias úteis (padrão: maior vértice disponível)"),
  source: z.enum(["anbima", "tesouro", "auto"]).default("auto").optional(),
});

export const HistoricalCurvesSchema = z.object({
  start_date: DateString,
  end_date: DateString,
  curve_type: z
    .enum(["PRE", "IPCA", "BOTH"])
    .describe("Tipo de curva. BOTH retorna pré e IPCA+ para cada dia útil."),
  include_forward: z
    .boolean()
    .default(true)
    .optional()
    .describe("Incluir taxas forward além da curva spot"),
  include_implied_inflation: z
    .boolean()
    .default(false)
    .optional()
    .describe("Incluir breakeven inflation (requer curve_type=BOTH ou separado)"),
});

export const FocusExpectationsSchema = z.object({
  indicator: z
    .enum(["IPCA", "SELIC", "IGP-M", "INPC", "Câmbio"])
    .describe("Indicador do relatório Focus/BCB"),
  reference_year: z
    .number()
    .int()
    .min(2020)
    .max(2040)
    .optional()
    .describe("Ano de referência da projeção (ex.: 2025, 2026). Omitir para todos os anos disponíveis."),
  last_n_days: z
    .number()
    .int()
    .min(1)
    .max(30)
    .default(7)
    .optional()
    .describe("Quantos dias retroativos buscar no Focus (padrão: 7)"),
  include_12m: z
    .boolean()
    .default(false)
    .optional()
    .describe("Incluir também projeção rolling 12 meses (apenas IPCA)"),
});

// ── Tipos inferidos ───────────────────────────────────────────────────────────

export type SpotCurveInput = z.infer<typeof SpotCurveSchema>;
export type ImpliedInflationInput = z.infer<typeof ImpliedInflationSchema>;
export type ForwardRatesInput = z.infer<typeof ForwardRatesSchema>;
export type HistoricalCurvesInput = z.infer<typeof HistoricalCurvesSchema>;
export type FocusExpectationsInput = z.infer<typeof FocusExpectationsSchema>;
