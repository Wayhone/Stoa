import fs from "node:fs";
import path from "node:path";
import { getRepoPaths } from "./paths";
import { QuoteCacheFile, QuoteRecord, QuoteServiceStatus } from "./types";
import { round2 } from "./csv";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours fresh window for automatic page loads
const FETCH_TIMEOUT_MS = 7000;
const SPARK_BATCH_SIZE = 20;

const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36";

function toYahooSymbol(ticker: string): string {
  // Yahoo Finance uses hyphen for share classes like BRK.B -> BRK-B
  return ticker.trim().toUpperCase().replace(/\./g, "-");
}

export function readQuoteCache(): QuoteCacheFile | null {
  const { quoteCachePath } = getRepoPaths();
  try {
    if (!fs.existsSync(quoteCachePath)) return null;
    const raw = fs.readFileSync(quoteCachePath, "utf-8");
    const parsed = JSON.parse(raw) as QuoteCacheFile;
    if (!parsed || typeof parsed !== "object" || !parsed.quotes) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeQuoteCache(cache: QuoteCacheFile): void {
  const { quoteCachePath } = getRepoPaths();
  try {
    fs.mkdirSync(path.dirname(quoteCachePath), { recursive: true });
    fs.writeFileSync(quoteCachePath, JSON.stringify(cache, null, 2) + "\n", "utf-8");
  } catch {
    // Non-fatal if filesystem is read-only
  }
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

function parseQuoteNode(ticker: string, node: YahooQuoteNode | undefined): QuoteRecord | null {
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
    prevCloseCandidate !== null && Number.isFinite(prevCloseCandidate) && prevCloseCandidate > 0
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

/**
 * Fetches public closing prices in batched Yahoo Finance Spark requests (up to 20 symbols per HTTP request)
 * to avoid per-symbol burst rate limits (HTTP 429).
 */
async function fetchBatchYahooQuotes(
  tickers: string[]
): Promise<{ records: Record<string, QuoteRecord>; errors: string[] }> {
  const records: Record<string, QuoteRecord> = {};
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
    let lastBatchErr = "fetch failed";

    for (const host of hosts) {
      const symbolsParam = yahooSymbols.map((s) => encodeURIComponent(s)).join(",");
      const url = `https://${host}/v7/finance/spark?symbols=${symbolsParam}&range=5d&interval=1d`;

      try {
        const res = await fetch(url, {
          method: "GET",
          headers: {
            "User-Agent": USER_AGENT,
            Accept: "application/json",
          },
          cache: "no-store",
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
            records[origTicker] = parsed;
          }
        }

        batchSucceeded = true;
        break;
      } catch (err) {
        lastBatchErr = err instanceof Error ? err.message : String(err);
      }
    }

    for (const orig of batch) {
      if (!records[orig]) {
        errors.push(`${orig}: ${batchSucceeded ? "no quote data" : lastBatchErr}`);
      }
    }
  }

  return { records, errors };
}

export interface QuotesLookupResult {
  quotes: Record<string, { record: QuoteRecord; origin: "live" | "cache" }>;
  status: QuoteServiceStatus;
}

/**
 * Privacy guarantee: ONLY deduplicated public ticker strings are passed to this service.
 * No account IDs, share quantities, or portfolio values ever leave the local process.
 */
export async function getQuotesForTickers(
  rawTickers: string[],
  options: { forceRefresh?: boolean } = {}
): Promise<QuotesLookupResult> {
  const tickers = Array.from(
    new Set(
      rawTickers
        .map((t) => t.trim().toUpperCase())
        .filter((t) => t.length > 0 && !t.includes("_"))
    )
  ).sort();

  const existingCache = readQuoteCache();
  const cachedQuotes = existingCache?.quotes ?? {};

  if (tickers.length === 0) {
    return {
      quotes: {},
      status: {
        mode: "cache",
        cacheUpdatedAt: existingCache?.updatedAt ?? null,
        requestedTickers: [],
        liveTickers: [],
        cachedTickers: [],
        fallbackTickers: [],
        warning: null,
      },
    };
  }

  const now = Date.now();
  const cacheAgeMs = existingCache?.updatedAt
    ? now - new Date(existingCache.updatedAt).getTime()
    : Number.POSITIVE_INFINITY;
  const isCacheFresh =
    Number.isFinite(cacheAgeMs) && cacheAgeMs >= 0 && cacheAgeMs < CACHE_TTL_MS;
  const allPresentInCache = tickers.every((t) => Boolean(cachedQuotes[t]));

  // Fast path: use fresh local cache unless user clicked "刷新行情"
  if (!options.forceRefresh && isCacheFresh && allPresentInCache) {
    const out: Record<string, { record: QuoteRecord; origin: "live" | "cache" }> = {};
    for (const t of tickers) {
      out[t] = { record: cachedQuotes[t], origin: "cache" };
    }
    return {
      quotes: out,
      status: {
        mode: "cache",
        cacheUpdatedAt: existingCache?.updatedAt ?? null,
        requestedTickers: tickers,
        liveTickers: [],
        cachedTickers: tickers,
        fallbackTickers: [],
        warning: null,
      },
    };
  }

  const tickersToFetch =
    !options.forceRefresh && isCacheFresh
      ? tickers.filter((t) => !cachedQuotes[t])
      : tickers;

  const { records: liveRecords, errors } = await fetchBatchYahooQuotes(
    tickersToFetch
  );

  const mergedCacheQuotes: Record<string, QuoteRecord> = { ...cachedQuotes };
  const liveSet = new Set<string>();

  for (const [ticker, rec] of Object.entries(liveRecords)) {
    mergedCacheQuotes[ticker] = rec;
    liveSet.add(ticker);
  }

  let updatedAt = existingCache?.updatedAt ?? null;
  if (liveSet.size > 0) {
    updatedAt = new Date().toISOString();
    writeQuoteCache({
      updatedAt,
      source: "yahoo_finance",
      quotes: mergedCacheQuotes,
    });
  }

  const out: Record<string, { record: QuoteRecord; origin: "live" | "cache" }> = {};
  const liveTickers: string[] = [];
  const cachedTickers: string[] = [];
  const fallbackTickers: string[] = [];

  for (const t of tickers) {
    if (liveSet.has(t) && mergedCacheQuotes[t]) {
      out[t] = { record: mergedCacheQuotes[t], origin: "live" };
      liveTickers.push(t);
    } else if (mergedCacheQuotes[t]) {
      out[t] = { record: mergedCacheQuotes[t], origin: "cache" };
      cachedTickers.push(t);
    } else {
      fallbackTickers.push(t);
    }
  }

  let mode: QuoteServiceStatus["mode"] = "live";
  if (liveTickers.length === tickers.length) {
    mode = "live";
  } else if (liveTickers.length === 0 && cachedTickers.length === tickers.length) {
    mode = "cache";
  } else if (liveTickers.length === 0 && cachedTickers.length === 0) {
    mode = "fallback";
  } else {
    mode = "mixed";
  }

  const warning =
    errors.length > 0
      ? liveTickers.length === 0
        ? cachedTickers.length > 0
          ? "行情接口暂不可达，已自动回退至本地缓存收盘价。"
          : "行情接口暂不可达且尚无本地缓存，已回退至 CSV 快照市值/成本基准。"
        : `部分标的拉取失败（${errors.length} 项），已回退至本地缓存或快照值。`
      : null;

  return {
    quotes: out,
    status: {
      mode,
      cacheUpdatedAt: updatedAt,
      requestedTickers: tickers,
      liveTickers,
      cachedTickers,
      fallbackTickers,
      warning,
    },
  };
}
