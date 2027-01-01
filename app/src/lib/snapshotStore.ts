import { round2 } from "./csv";
import {
  DashboardPayload,
  PositionRow,
  PriceSource,
  QuoteRecord,
  QuoteServiceStatus,
  STOA_SNAPSHOT_SCHEMA_VERSION,
} from "./types";

const DB_NAME = "stoa_offline_db";
const DB_VERSION = 1;
const STORE_NAME = "snapshots";
const ACTIVE_KEY = "active_snapshot";

export interface SnapshotMetadata {
  snapshotSchemaVersion: string;
  generatedAt: string;
  importedAt: string;
  sourceFileName: string;
  byteSize: number;
}

export interface StoredSnapshotRecord extends SnapshotMetadata {
  payload: DashboardPayload;
}

function isObjectRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function isSupportedSchemaVersion(version: unknown): version is string {
  if (typeof version !== "string") return false;
  return (
    version === STOA_SNAPSHOT_SCHEMA_VERSION ||
    version.startsWith("stoa.snapshot.v1.")
  );
}

function validateDashboardPayloadShape(raw: unknown): DashboardPayload {
  if (!isObjectRecord(raw)) {
    throw new Error("快照缺少有效的 payload 数据对象。");
  }

  const coverage = raw.coverage;
  if (
    !isObjectRecord(coverage) ||
    !Array.isArray(coverage.months) ||
    !Array.isArray(coverage.accounts)
  ) {
    throw new Error("快照内的账期覆盖矩阵（coverage）结构缺失或损坏。");
  }

  const requiredArrays: Array<keyof DashboardPayload> = [
    "cashflow",
    "balances",
    "trades",
    "positions",
    "insights",
  ];
  for (const field of requiredArrays) {
    if (!Array.isArray(raw[field])) {
      throw new Error(`快照内的 ${field} 字段不是有效数组。`);
    }
  }

  if (!isObjectRecord(raw.quoteStatus)) {
    throw new Error("快照内的行情状态（quoteStatus）字段缺失。");
  }

  return raw as unknown as DashboardPayload;
}

/**
 * Validates and parses a user-selected `stoa_snapshot.json` text into a StoredSnapshotRecord.
 */
export function parseAndValidateSnapshotJson(
  rawText: string,
  sourceFileName = "stoa_snapshot.json"
): StoredSnapshotRecord {
  let parsed: unknown;
  try {
    const clean =
      rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
    parsed = JSON.parse(clean);
  } catch {
    throw new Error(
      "文件不是有效的 JSON 格式，请选择由 `npm run snapshot` 生成的 stoa_snapshot.json。"
    );
  }

  if (!isObjectRecord(parsed)) {
    throw new Error("快照文件内容格式不正确（顶层必须是 JSON 对象）。");
  }

  const version = parsed.snapshotSchemaVersion;
  if (!version) {
    throw new Error(
      "未检测到 snapshotSchemaVersion 字段。请确认选择的是 stoa_snapshot.json（而非导出的复盘摘要 JSON）。"
    );
  }

  if (!isSupportedSchemaVersion(version)) {
    throw new Error(
      `不支持的快照版本 "${String(
        version
      )}"（当前应用要求 ${STOA_SNAPSHOT_SCHEMA_VERSION}），请重新生成快照或刷新应用。`
    );
  }

  const payload = validateDashboardPayloadShape(parsed.payload);
  const generatedAt =
    typeof parsed.generatedAt === "string" && parsed.generatedAt.trim()
      ? parsed.generatedAt.trim()
      : payload.generatedAt || new Date().toISOString();

  const byteSize =
    typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(rawText).byteLength
      : rawText.length;

  return {
    snapshotSchemaVersion: version,
    generatedAt,
    importedAt: new Date().toISOString(),
    sourceFileName: sourceFileName || "stoa_snapshot.json",
    byteSize,
    payload,
  };
}

function openSnapshotDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("当前浏览器环境不支持 IndexedDB 本地存储。"));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("无法打开浏览器 IndexedDB 存储。"));
  });
}

export async function loadSnapshotFromIndexedDb(): Promise<StoredSnapshotRecord | null> {
  const db = await openSnapshotDb();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ACTIVE_KEY);

      req.onsuccess = () => {
        const val = req.result as StoredSnapshotRecord | undefined;
        if (!val || !isObjectRecord(val) || !isObjectRecord(val.payload)) {
          resolve(null);
          return;
        }
        resolve(val);
      };
      req.onerror = () =>
        reject(req.error ?? new Error("读取本机 IndexedDB 快照失败。"));
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch (err) {
      db.close();
      reject(err);
    }
  });
}

export async function saveSnapshotToIndexedDb(
  record: StoredSnapshotRecord
): Promise<void> {
  const db = await openSnapshotDb();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(record, ACTIVE_KEY);

      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        const err = tx.error ?? new Error("写入本机 IndexedDB 快照失败。");
        db.close();
        reject(err);
      };
    } catch (err) {
      db.close();
      reject(err);
    }
  });
}

export async function clearSnapshotFromIndexedDb(): Promise<void> {
  const db = await openSnapshotDb();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.clear();

      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        const err = tx.error ?? new Error("清除本机 IndexedDB 数据失败。");
        db.close();
        reject(err);
      };
    } catch (err) {
      db.close();
      reject(err);
    }
  });
}

/**
 * Re-values non-cash positions in client memory when stateless `/api/quotes` returns fresh public quotes.
 */
export function applyStatelessQuotesToPayload(
  payload: DashboardPayload,
  liveQuotes: Record<string, QuoteRecord>,
  updatedAt: string
): DashboardPayload {
  const requestedTickers = Array.from(
    new Set(
      payload.positions
        .filter((p) => p.assetClass !== "cash" && p.ticker.length > 0)
        .map((p) => p.ticker.toUpperCase())
    )
  ).sort();

  const liveTickers: string[] = [];
  const cachedTickers: string[] = [];
  const fallbackTickers: string[] = [];

  for (const ticker of requestedTickers) {
    if (liveQuotes[ticker]) {
      liveTickers.push(ticker);
    } else {
      const existing = payload.positions.find((p) => p.ticker === ticker);
      if (
        existing &&
        (existing.priceSource === "live" || existing.priceSource === "cache")
      ) {
        cachedTickers.push(ticker);
      } else {
        fallbackTickers.push(ticker);
      }
    }
  }

  const nextPositions: PositionRow[] = payload.positions.map((pos) => {
    if (pos.assetClass === "cash") return pos;
    const rec = liveQuotes[pos.ticker.toUpperCase()];
    if (!rec) return pos;

    const qty = pos.quantity ?? 0;
    const unitPrice = rec.price;
    const computedMarketValue = round2(qty * unitPrice);
    const costBasisTotal =
      pos.avgCost !== null && qty > 0 ? round2(qty * pos.avgCost) : null;
    const unrealizedPnl =
      costBasisTotal !== null
        ? round2(computedMarketValue - costBasisTotal)
        : null;
    const unrealizedPnlPct =
      costBasisTotal !== null && costBasisTotal > 0 && unrealizedPnl !== null
        ? round2((unrealizedPnl / costBasisTotal) * 100)
        : null;
    const priceSource: PriceSource = "live";

    return {
      ...pos,
      unitPrice,
      previousClose: rec.previousClose,
      dayChangePct: rec.changePct,
      computedMarketValue,
      costBasisTotal,
      unrealizedPnl,
      unrealizedPnlPct,
      priceSource,
      quoteUpdatedAt: rec.marketTime ?? rec.fetchedAt,
    };
  });

  let mode: QuoteServiceStatus["mode"] = "live";
  if (liveTickers.length === requestedTickers.length) {
    mode = "live";
  } else if (liveTickers.length === 0 && cachedTickers.length > 0) {
    mode = "cache";
  } else if (liveTickers.length === 0) {
    mode = "fallback";
  } else {
    mode = "mixed";
  }

  const missingCount = requestedTickers.length - liveTickers.length;
  const warning =
    missingCount > 0
      ? liveTickers.length === 0
        ? "无状态行情接口未返回最新价格，已继续使用快照内置缓存收盘价。"
        : `部分标的未获取到最新价格（${missingCount} 项），已保留快照缓存收盘价。`
      : null;

  return {
    ...payload,
    positions: nextPositions,
    quoteStatus: {
      mode,
      cacheUpdatedAt: liveTickers.length > 0 ? updatedAt : payload.quoteStatus.cacheUpdatedAt,
      requestedTickers,
      liveTickers,
      cachedTickers,
      fallbackTickers,
      warning,
    },
  };
}
