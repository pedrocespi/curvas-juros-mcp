import express, { type Request, type Response, type NextFunction } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "./server.js";
import { getSpotCurve } from "./tools/spot.js";
import { getForwardRates } from "./tools/forward.js";
import { getImpliedInflation } from "./tools/inflation.js";
import { getRateForDate } from "./tools/rateForDate.js";
import { getIpcaIndexTool } from "./tools/ipcaIndex.js";
import { getFocusExpectationsTool } from "./tools/focus.js";
import { getHistoricalCurves } from "./tools/historical.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

// ── Bearer token auth middleware ──────────────────────────────────────────────
const AUTH_TOKEN = process.env.MCP_AUTH_TOKEN;

function bearerAuth(req: Request, res: Response, next: NextFunction): void {
  if (!AUTH_TOKEN) {
    next();
    return;
  }
  const header = req.headers.authorization ?? "";
  if (header !== `Bearer ${AUTH_TOKEN}`) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  next();
}

// ── MCP endpoint ──────────────────────────────────────────────────────────────
app.post("/mcp", bearerAuth, async (req: Request, res: Response) => {
  try {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    const server = createMcpServer();
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP request error:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error" });
    }
  }
});

app.get("/mcp", bearerAuth, (_req: Request, res: Response) => {
  res.status(405).json({
    error: "Method not allowed. Use POST for MCP requests.",
  });
});

// ── REST API (para consumo em apps mobile/web) ────────────────────────────────
// CORS aberto por padrão — restrinja com MCP_ALLOWED_ORIGINS em produção
const ALLOWED_ORIGINS = process.env.MCP_ALLOWED_ORIGINS?.split(",") ?? ["*"];

app.use((_req: Request, res: Response, next: NextFunction) => {
  const origin = _req.headers.origin ?? "*";
  const allowed = ALLOWED_ORIGINS.includes("*") || ALLOWED_ORIGINS.includes(origin);
  if (allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin === "*" ? "*" : origin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  }
  if (_req.method === "OPTIONS") { res.status(204).end(); return; }
  next();
});

function apiHandler(fn: (params: Record<string, string>) => Promise<string>) {
  return async (req: Request, res: Response) => {
    try {
      const params = { ...req.query, ...req.params } as Record<string, string>;
      const text = await fn(params);
      res.json({ ok: true, text });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ ok: false, error: msg });
    }
  };
}

/**
 * GET /api/spot-curve?curve_type=PRE&date=2026-05-09&source=auto
 * Retorna curva spot em texto markdown.
 */
app.get("/api/spot-curve", bearerAuth, apiHandler((p) =>
  getSpotCurve({ curve_type: (p["curve_type"] ?? "PRE") as "PRE" | "IPCA", date: p["date"], source: (p["source"] ?? "auto") as "auto" }),
));

/**
 * GET /api/forward-rates?curve_type=PRE&date=2026-05-09&from_du=252&to_du=1260
 */
app.get("/api/forward-rates", bearerAuth, apiHandler((p) =>
  getForwardRates({
    curve_type: (p["curve_type"] ?? "PRE") as "PRE" | "IPCA",
    date: p["date"],
    from_du: p["from_du"] ? parseInt(p["from_du"]) : undefined,
    to_du: p["to_du"] ? parseInt(p["to_du"]) : undefined,
    source: (p["source"] ?? "auto") as "auto",
  }),
));

/**
 * GET /api/implied-inflation?date=2026-05-09&source=auto
 */
app.get("/api/implied-inflation", bearerAuth, apiHandler((p) =>
  getImpliedInflation({ date: p["date"], source: (p["source"] ?? "auto") as "auto" }),
));

/**
 * GET /api/rate-for-date?target_date=2028-01-15&curve_type=PRE
 */
app.get("/api/rate-for-date", bearerAuth, apiHandler((p) =>
  getRateForDate({
    target_date: p["target_date"] ?? "",
    curve_type: (p["curve_type"] ?? "PRE") as "PRE" | "IPCA",
    curve_date: p["curve_date"],
    source: (p["source"] ?? "auto") as "auto",
  }),
));

/**
 * GET /api/ipca-index?year_month=2025-03
 * GET /api/ipca-index  (últimos 12 meses)
 */
app.get("/api/ipca-index", bearerAuth, apiHandler((p) =>
  getIpcaIndexTool({
    year_month: p["year_month"],
    last_n_months: p["last_n_months"] ? parseInt(p["last_n_months"]) : 12,
  }),
));

/**
 * GET /api/focus?indicator=IPCA&reference_year=2025
 */
app.get("/api/focus", bearerAuth, apiHandler((p) =>
  getFocusExpectationsTool({
    indicator: (p["indicator"] ?? "IPCA") as "IPCA" | "SELIC" | "IGP-M" | "INPC" | "Câmbio",
    reference_year: p["reference_year"] ? parseInt(p["reference_year"]) : undefined,
    last_n_days: p["last_n_days"] ? parseInt(p["last_n_days"]) : 7,
    include_12m: p["include_12m"] === "true",
  }),
));

/**
 * GET /api/historical-curves?start_date=2026-04-01&end_date=2026-05-09&curve_type=BOTH
 */
app.get("/api/historical-curves", bearerAuth, apiHandler((p) =>
  getHistoricalCurves({
    start_date: p["start_date"] ?? "",
    end_date: p["end_date"] ?? "",
    curve_type: (p["curve_type"] ?? "BOTH") as "PRE" | "IPCA" | "BOTH",
    include_forward: p["include_forward"] !== "false",
    include_implied_inflation: p["include_implied_inflation"] === "true",
  }),
));

// ── Health check ──────────────────────────────────────────────────────────────
app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "curvas-juros-mcp",
    version: "1.0.0",
    mcp_endpoint: "POST /mcp",
    rest_endpoints: [
      "GET /api/spot-curve?curve_type=PRE&date=YYYY-MM-DD",
      "GET /api/forward-rates?curve_type=PRE&from_du=252&to_du=1260",
      "GET /api/implied-inflation?date=YYYY-MM-DD",
      "GET /api/rate-for-date?target_date=YYYY-MM-DD&curve_type=PRE",
      "GET /api/ipca-index?year_month=YYYY-MM",
      "GET /api/focus?indicator=IPCA&reference_year=2025",
      "GET /api/historical-curves?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD",
    ],
  });
});

// ── Start server ──────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT ?? "3001", 10);
app.listen(PORT, () => {
  const authMode = AUTH_TOKEN ? "bearer token auth ENABLED" : "NO AUTH (dev mode)";
  console.log(`curvas-juros-mcp listening on port ${PORT} [${authMode}]`);
});
