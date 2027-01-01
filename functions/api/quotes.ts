/**
 * Stateless Cloudflare Pages Function: GET /api/quotes?tickers=AAPL,GOOG,QQQ
 *
 * Privacy & Zero-Cloud Guarantee:
 * - Receives ONLY deduplicated public ticker symbols in query string.
 * - Never receives, logs, or stores any share quantities, cost basis, balances, or user identifiers.
 * - Pure Web Fetch implementation compatible with Cloudflare Workers / Pages Edge Runtime.
 */

interface StatelessQuoteRecord {
  ticker: string;
  price: number;
  previousClose: number | null;
  changePct: number | null;
  currency: string;
  marketTime: string | null;
  fetchedAt: string;
}

interface YahooQuoteNode {
  meta?: {
    currency?: string;
    symbol?: string;
    regularMarketPrice?: number;
    regularMarketPreviousClose?: number;
    previousClose?: number;
    chartPreviousClose?: number;
    regularMarketTime?: number;
  };
  indicators?: {
    quote?: Array<{
      close?: Array<number | null>;
    }>;
  };
}

interface YahooSparkBatchResponse {
  spark?: {
    result?: Array<{
      symbol?: string;
      response?: YahooQuoteNode[];
    }>;
  };
}

const SPARK_BATCH_SIZE = 20;
const MAX_TICKERS = 60;
const FETCH_TIMEOUT_MS = 7000;
const TICKER_PATTERN = /^[A-Z0-9.\-^]{1,12}$/;
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36";

function round2(val: number): number {
  const res = Math.round((val + Number.EPSILON) * 100) / 100;
  return Object.is(res, -0) ? 0 : res;
}

function toYahooSymbol(ticker: string): string {
  return ticker.trim().toUpperCase().replace(/\./g, "-");
}

function parseQuoteNode(
  ticker: string,
  node: YahooQuoteNode | undefined
): StatelessQuoteRecord | null {
  if (!node) return null;
  const meta = node.meta;
  const closes =
    node.indicators?.quote?.[0]?.close?.filter(
      (c): c is number => typeof c === "number" && Number.isFinite(c) && c > 0
    ) ?? [];

  const rawPrice =
    typeof meta?.regularMarketPrice === "number" && meta.regularMarketPrice > 0
      ? meta.regularMarketPrice
      : closes.length > 0
      ? closes[closes.length - 1]
      : null;

  if (rawPrice === null || !Number.isFinite(rawPrice) || rawPrice <= 0) {
    return null;
  }

  let prevCloseCandidate: number | null =
    typeof meta?.regularMarketPreviousClose === "number" &&
    meta.regularMarketPreviousClose > 0
      ? meta.regularMarketPreviousClose
      : typeof meta?.previousClose === "number" && meta.previousClose > 0
      ? meta.previousClose
      : null;

  if (prevCloseCandidate === null && closes.length >= 2) {
    const lastBarClose = closes[closes.length - 1];
    prevCloseCandidate =
      Math.abs(lastBarClose - rawPrice) < 0.02
        ? closes[closes.length - 2]
        : lastBarClose;
  }
  if (
    prevCloseCandidate === null &&
    typeof meta?.chartPreviousClose === "number" &&
    meta.chartPreviousClose > 0
  ) {
    prevCloseCandidate = meta.chartPreviousClose;
  }

  const price = round2(rawPrice);
  const previousClose =
    prevCloseCandidate !== null &&
    Number.isFinite(prevCloseCandidate) &&
    prevCloseCandidate > 0
      ? round2(prevCloseCandidate)
      : null;

  const changePct =
    previousClose && previousClose > 0
      ? round2(((price - previousClose) / previousClose) * 100)
      : null;

  const marketTime =
    typeof meta?.regularMarketTime === "number" && meta.regularMarketTime > 0
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : null;

  return {
    ticker,
    price,
    previousClose,
    changePct,
    currency: (meta?.currency || "USD").toUpperCase(),
    marketTime,
    fetchedAt: new Date().toISOString(),
  };
}

export const onRequestGet = async (context: {
  request: Request;
}): Promise<Response> => {
  const url = new URL(context.request.url);
  const rawParam = url.searchParams.get("tickers") ?? "";

  const tickers = Array.from(
    new Set(
      rawParam
        .split(",")
        .map((t) => t.trim().toUpperCase())
        .filter((t) => TICKER_PATTERN.test(t) && !t.includes("_"))
    )
  )
    .slice(0, MAX_TICKERS)
    .sort();

  if (tickers.length === 0) {
    return new Response(
      JSON.stringify({
        updatedAt: new Date().toISOString(),
        quotes: {},
        errors: [],
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const quotes: Record<string, StatelessQuoteRecord> = {};
  const errors: string[] = [];
  const hosts = ["query2.finance.yahoo.com", "query1.finance.yahoo.com"];

  for (let offset = 0; offset < tickers.length; offset += SPARK_BATCH_SIZE) {
    const batch = tickers.slice(offset, offset + SPARK_BATCH_SIZE);
    const yahooToOrig = new Map<string, string>();
    const yahooSymbols: string[] = [];

    for (const orig of batch) {
      const ySym = toYahooSymbol(orig);
      yahooToOrig.set(ySym, orig);
      yahooSymbols.push(ySym);
    }

    let batchSucceeded = false;
    let lastErr = "fetch failed";

    for (const host of hosts) {
      const symbolsParam = yahooSymbols
        .map((s) => encodeURIComponent(s))
        .join(",");
      const upstreamUrl = `https://${host}/v7/finance/spark?symbols=${symbolsParam}&range=5d&interval=1d`;

      try {
        const res = await fetch(upstreamUrl, {
          method: "GET",
          headers: {
            "User-Agent": USER_AGENT,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const data = (await res.json()) as YahooSparkBatchResponse;
        const resultList = data?.spark?.result ?? [];

        for (const item of resultList) {
          const ySym = (item.symbol || "").toUpperCase();
          const origTicker = yahooToOrig.get(ySym) ?? ySym;
          const parsed = parseQuoteNode(origTicker, item.response?.[0]);
          if (parsed) {
            quotes[origTicker] = parsed;
          }
        }

        batchSucceeded = true;
        break;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
      }
    }

    for (const orig of batch) {
      if (!quotes[orig]) {
        errors.push(`${orig}: ${batchSucceeded ? "no quote data" : lastErr}`);
      }
    }
  }

  return new Response(
    JSON.stringify({
      updatedAt: new Date().toISOString(),
      quotes,
      errors,
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }
  );
};
