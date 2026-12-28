import fs from "node:fs";
import path from "node:path";
import {
  expandMonthRange,
  normalizeDecimalString,
  parseCsv,
  parseOptionalNumber,
  round2,
} from "./csv";
import { getRepoPaths } from "./paths";
import { getQuotesForTickers } from "./quotes";
import {
  ACCOUNT_STATEMENT_SCHEDULES,
  AssetClass,
  BalancesFileMeta,
  BankBalanceRow,
  CashflowCategory,
  CashflowRow,
  CashflowStatus,
  CashflowTxType,
  CoverageAccountRow,
  CoverageCell,
  CoverageCellStatus,
  CoverageMatrixData,
  DashboardPayload,
  formatAccountLabel,
  InsightNote,
  LatestBankBalanceMeta,
  PositionRow,
  PositionsFileMeta,
  PriceSource,
  SpendTier,
  TradeAction,
  TradeRow,
  TradesFileMeta,
  VestingStatus,
} from "./types";

const CASHFLOW_HEADERS = [
  "account_id",
  "statement_date",
  "date",
  "merchant",
  "amount",
  "tx_type",
  "category",
  "spend_tier",
  "trip_or_event",
  "status",
  "notes",
];

const MONTH_NAME_MAP: Record<string, string> = {
  january: "01",
  jan: "01",
  february: "02",
  feb: "02",
  march: "03",
  mar: "03",
  april: "04",
  apr: "04",
  may: "05",
  june: "06",
  jun: "06",
  july: "07",
  jul: "07",
  august: "08",
  aug: "08",
  september: "09",
  sept: "09",
  sep: "09",
  october: "10",
  oct: "10",
  november: "11",
  nov: "11",
  december: "12",
  dec: "12",
};

const KNOWN_INVESTMENT_ACCOUNTS = new Set(["robinhood", "schwab_equity"]);

function extractMonthsFromCashflowFilename(fileName: string): {
  accountId: string;
  months: string[];
} {
  const base = fileName.replace(/\.csv$/i, "");
  const parts = base.split("__");
  const accountId = parts[0] ?? "";
  const span = parts[2] ?? "";

  const rangeMatch = /^(\d{4}-\d{2})_to_(\d{4}-\d{2})$/.exec(span);
  if (rangeMatch) {
    return {
      accountId,
      months: expandMonthRange(rangeMatch[1], rangeMatch[2]),
    };
  }
  const singleMatch = /^(\d{4}-\d{2})$/.exec(span);
  if (singleMatch) {
    return { accountId, months: [singleMatch[1]] };
  }
  return { accountId, months: [] };
}

export function extractMonthFromRawFilename(fileName: string): string | null {
  const base = fileName.replace(/\.[^.]+$/, "");

  // 1. YYYY-MM-DD or YYYY-MM (with - or _)
  const isoMatch = /(?:^|[^0-9])(20\d{2})[-_](0[1-9]|1[0-2])(?:[-_](?:0[1-9]|[12]\d|3[01]))?(?:[^0-9]|$)/.exec(
    base
  );
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}`;
  }

  // 2. YYYYMMDD compact date (e.g., 20261105-statements-0000-.pdf)
  const compactMatch = /(?:^|[^0-9])(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:[^0-9]|$)/.exec(
    base
  );
  if (compactMatch) {
    return `${compactMatch[1]}-${compactMatch[2]}`;
  }

  // 3. English Month Name + Year (e.g., "Apple Card Statement - October 2026")
  const monthNamesPattern = Object.keys(MONTH_NAME_MAP).join("|");
  const forwardNameRe = new RegExp(
    `\\b(${monthNamesPattern})[\\s,_-]+(20\\d{2})\\b`,
    "i"
  );
  const m1 = forwardNameRe.exec(base);
  if (m1) {
    const mm = MONTH_NAME_MAP[m1[1].toLowerCase()];
    if (mm) return `${m1[2]}-${mm}`;
  }

  const reverseNameRe = new RegExp(
    `\\b(20\\d{2})[\\s,_-]+(${monthNamesPattern})\\b`,
    "i"
  );
  const m2 = reverseNameRe.exec(base);
  if (m2) {
    const mm = MONTH_NAME_MAP[m2[2].toLowerCase()];
    if (mm) return `${m2[1]}-${mm}`;
  }

  return null;
}

function listFilesSorted(dirPath: string, ext: string): string[] {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath)
    .filter((f) => !f.startsWith(".") && f.toLowerCase().endsWith(ext))
    .sort();
}

function loadInsights(insightsDir: string): InsightNote[] {
  const mdFiles = listFilesSorted(insightsDir, ".md").reverse(); // Latest first
  return mdFiles.map((fileName) => {
    const fullPath = path.join(insightsDir, fileName);
    const content = fs.readFileSync(fullPath, "utf-8").trim();
    const base = fileName.replace(/\.md$/i, "");
    const [datePart, ...slugParts] = base.split("__");
    const date = /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? datePart : "";
    const topicSlug = slugParts.join("__") || base;
    const h1Match = /^#\s+(.+)$/m.exec(content);
    const title = h1Match ? h1Match[1].trim() : topicSlug;

    return {
      fileName,
      date,
      topicSlug,
      title,
      content,
    };
  });
}

function formatLocalDateIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getExpectedStatementIssueWindow(
  accountId: string,
  statementMonth: string
): { expectedIssueDate: string; latestExpectedIssueDate: string } | null {
  const schedule = ACCOUNT_STATEMENT_SCHEDULES[accountId];
  if (!schedule) return null;

  const match = /^(\d{4})-(\d{2})$/.exec(statementMonth);
  if (!match) return null;

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1; // 0-based
  const issueMonthIndex = monthIndex + schedule.issueMonthOffset;

  const expected = new Date(year, issueMonthIndex, schedule.typicalDayEnd);
  const latest = new Date(
    year,
    issueMonthIndex,
    schedule.typicalDayEnd + schedule.weekendBufferDays
  );

  return {
    expectedIssueDate: formatLocalDateIso(expected),
    latestExpectedIssueDate: formatLocalDateIso(latest),
  };
}

export async function loadDashboardData(
  options: { forceRefreshQuotes?: boolean; referenceDate?: Date } = {}
): Promise<DashboardPayload> {
  const paths = getRepoPaths();

  // Discover investment account IDs so we don't mix brokerage raw dirs into cashflow matrix
  const investmentAccounts = new Set<string>(KNOWN_INVESTMENT_ACCOUNTS);
  for (const f of listFilesSorted(paths.tradesDir, ".csv")) {
    investmentAccounts.add(f.split("__")[0]);
  }
  for (const f of listFilesSorted(paths.positionsDir, ".csv")) {
    investmentAccounts.add(f.split("__")[0]);
  }

  // =========================================================================
  // 1. Load Cashflow CSVs & Raw Statement Inventory
  // =========================================================================
  const cashflowFiles = listFilesSorted(paths.cashflowDir, ".csv");
  const cashflowRows: CashflowRow[] = [];
  const globalCashflowSeen = new Set<string>();

  const accountSet = new Set<string>();
  const okMonthsByAcct = new Map<
    string,
    Map<string, { txCount: number; statementDates: Set<string>; sourceFiles: Set<string> }>
  >();
  const emptyMonthsByAcct = new Map<string, Map<string, Set<string>>>();

  for (const fileName of cashflowFiles) {
    const fullPath = path.join(paths.cashflowDir, fileName);
    const rawText = fs.readFileSync(fullPath, "utf-8");
    const { headers, rows } = parseCsv(rawText);
    const { accountId: fnAccountId, months: fnMonths } =
      extractMonthsFromCashflowFilename(fileName);

    if (fnAccountId) {
      accountSet.add(fnAccountId);
    }

    const validHeader =
      headers.length === CASHFLOW_HEADERS.length &&
      CASHFLOW_HEADERS.every((col, idx) => headers[idx] === col);

    if (validHeader && rows.length === 0 && fnAccountId && fnMonths.length > 0) {
      if (!emptyMonthsByAcct.has(fnAccountId)) {
        emptyMonthsByAcct.set(fnAccountId, new Map());
      }
      const acctEmptyMap = emptyMonthsByAcct.get(fnAccountId)!;
      for (const m of fnMonths) {
        if (!acctEmptyMap.has(m)) acctEmptyMap.set(m, new Set());
        acctEmptyMap.get(m)!.add(fileName);
      }
      continue;
    }

    const perFileOcc = new Map<string, number>();

    for (let idx = 0; idx < rows.length; idx++) {
      const r = rows[idx];
      const accountId = (r.account_id || fnAccountId).trim();
      const statementDate = (r.statement_date || "").trim();
      const date = (r.date || "").trim();
      const merchant = (r.merchant || "").trim();
      const amount = parseOptionalNumber(r.amount) ?? 0;
      const txType = (r.tx_type || "expense").trim() as CashflowTxType;
      const category = (r.category || "other_expense").trim() as CashflowCategory;
      const spendTier = (r.spend_tier || "").trim() as SpendTier;
      const tripOrEvent = (r.trip_or_event || "").trim();
      const status = (r.status || "confirmed").trim() as CashflowStatus;
      const notes = (r.notes || "").trim();

      const baseFp = `${accountId}|${statementDate}|${date}|${merchant}|${normalizeDecimalString(
        r.amount
      )}|${txType}|${category}`;
      const occ = perFileOcc.get(baseFp) ?? 0;
      perFileOcc.set(baseFp, occ + 1);
      const globalFp = `${baseFp}|#${occ}`;

      if (globalCashflowSeen.has(globalFp)) {
        continue;
      }
      globalCashflowSeen.add(globalFp);

      accountSet.add(accountId);
      const statementMonth = statementDate.slice(0, 7);
      const txMonth = date.slice(0, 7);

      if (/^\d{4}-\d{2}$/.test(statementMonth)) {
        if (!okMonthsByAcct.has(accountId)) {
          okMonthsByAcct.set(accountId, new Map());
        }
        const acctOk = okMonthsByAcct.get(accountId)!;
        if (!acctOk.has(statementMonth)) {
          acctOk.set(statementMonth, {
            txCount: 0,
            statementDates: new Set(),
            sourceFiles: new Set(),
          });
        }
        const cellInfo = acctOk.get(statementMonth)!;
        cellInfo.txCount += 1;
        cellInfo.statementDates.add(statementDate);
        cellInfo.sourceFiles.add(fileName);
      }

      cashflowRows.push({
        id: `cf-${cashflowRows.length + 1}`,
        sourceFile: fileName,
        accountId,
        statementDate,
        statementMonth,
        date,
        txMonth,
        merchant,
        amount: round2(amount),
        txType,
        category,
        spendTier,
        tripOrEvent,
        status,
        notes,
      });
    }
  }

  // Sort cashflow rows descending by transaction date (most recent first)
  cashflowRows.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (a.accountId !== b.accountId) return a.accountId.localeCompare(b.accountId);
    return a.id.localeCompare(b.id);
  });

  // Scan raw/<account_id>/ for statement files
  const rawMonthsByAcct = new Map<string, Map<string, Set<string>>>();
  if (fs.existsSync(paths.rawDir)) {
    const rawSubdirs = fs
      .readdirSync(paths.rawDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("."))
      .map((d) => d.name)
      .sort();

    for (const acct of rawSubdirs) {
      if (investmentAccounts.has(acct)) continue;
      const acctRawDir = path.join(paths.rawDir, acct);
      const rawFiles = fs
        .readdirSync(acctRawDir)
        .filter((f) => !f.startsWith("."));

      for (const rf of rawFiles) {
        const m = extractMonthFromRawFilename(rf);
        if (m) {
          accountSet.add(acct);
          if (!rawMonthsByAcct.has(acct)) {
            rawMonthsByAcct.set(acct, new Map());
          }
          const acctRawMap = rawMonthsByAcct.get(acct)!;
          if (!acctRawMap.has(m)) acctRawMap.set(m, new Set());
          acctRawMap.get(m)!.add(rf);
        }
      }
    }
  }

  // =========================================================================
  // 1b. Load Bank Account Ending Balance Snapshots (data/balances/*.csv)
  // =========================================================================
  const balanceFileNames = listFilesSorted(paths.balancesDir, ".csv");
  const balancesFilesMeta: BalancesFileMeta[] = [];
  const balanceByKey = new Map<string, Omit<BankBalanceRow, "id">>();

  for (const fileName of balanceFileNames) {
    const fullPath = path.join(paths.balancesDir, fileName);
    const rawText = fs.readFileSync(fullPath, "utf-8");
    const { rows } = parseCsv(rawText);
    const parts = fileName.replace(/\.csv$/i, "").split("__");
    const fnAcct = parts[0] ?? "";
    const dateSpan = (parts[2] ?? "").replace("_to_", " → ");

    let latestStmt: string | null = null;
    for (const r of rows) {
      const accountId = (r.account_id || fnAcct).trim();
      const statementDate = (r.statement_date || "").trim();
      if (!accountId || !statementDate) continue;
      if (!latestStmt || statementDate > latestStmt) latestStmt = statementDate;

      const checkingBalance = parseOptionalNumber(r.checking_balance);
      const savingsBalance = parseOptionalNumber(r.savings_balance);
      const endingBalance = parseOptionalNumber(r.ending_balance) ?? 0;
      const currency = (r.currency || "USD").trim().toUpperCase();
      const notes = (r.notes || "").trim();

      balanceByKey.set(`${accountId}|${statementDate}`, {
        sourceFile: fileName,
        accountId,
        statementDate,
        statementMonth: statementDate.slice(0, 7),
        checkingBalance: checkingBalance !== null ? round2(checkingBalance) : null,
        savingsBalance: savingsBalance !== null ? round2(savingsBalance) : null,
        endingBalance: round2(endingBalance),
        currency,
        notes,
      });
    }

    balancesFilesMeta.push({
      fileName,
      accountId: fnAcct,
      dateSpan: dateSpan || latestStmt || "—",
      rowCount: rows.length,
      latestStatementDate: latestStmt,
    });
  }

  const balances: BankBalanceRow[] = Array.from(balanceByKey.values())
    .sort((a, b) => {
      if (a.statementDate !== b.statementDate) {
        return a.statementDate.localeCompare(b.statementDate);
      }
      return a.accountId.localeCompare(b.accountId);
    })
    .map((item, idx) => ({
      id: `bal-${idx + 1}`,
      ...item,
    }));

  const latestBalanceByAccount: Record<string, LatestBankBalanceMeta> = {};
  for (const b of balances) {
    const prev = latestBalanceByAccount[b.accountId];
    if (!prev || b.statementDate >= prev.statementDate) {
      latestBalanceByAccount[b.accountId] = {
        accountId: b.accountId,
        accountLabel: formatAccountLabel(b.accountId),
        statementDate: b.statementDate,
        checkingBalance: b.checkingBalance,
        savingsBalance: b.savingsBalance,
        endingBalance: b.endingBalance,
      };
    }
  }

  // =========================================================================
  // 2. Load Investments: Trades (with Cross-File Fingerprint Deduplication)
  // =========================================================================
  const tradeFileNames = listFilesSorted(paths.tradesDir, ".csv");
  const trades: TradeRow[] = [];
  const tradesFilesMeta: TradesFileMeta[] = [];
  const globalTradeSeen = new Set<string>();

  for (const fileName of tradeFileNames) {
    const fullPath = path.join(paths.tradesDir, fileName);
    const rawText = fs.readFileSync(fullPath, "utf-8");
    const { rows } = parseCsv(rawText);
    const parts = fileName.replace(/\.csv$/i, "").split("__");
    const fnAcct = parts[0] ?? "";
    const dateSpan = (parts[2] ?? "").replace("_to_", " → ");

    const perFileOcc = new Map<string, number>();
    let loadedForFile = 0;
    let minDate: string | null = null;
    let maxDate: string | null = null;

    for (const r of rows) {
      const accountId = (r.account_id || fnAcct).trim();
      const date = (r.date || "").trim();
      const ticker = (r.ticker || "").trim().toUpperCase();
      const action = (r.action || "other").trim() as TradeAction;
      const quantity = parseOptionalNumber(r.quantity);
      const price = parseOptionalNumber(r.price);
      const totalAmount = parseOptionalNumber(r.total_amount);
      const currency = (r.currency || "USD").trim().toUpperCase();
      const notes = (r.notes || "").trim();

      if (date) {
        if (!minDate || date < minDate) minDate = date;
        if (!maxDate || date > maxDate) maxDate = date;
      }

      // Deterministic row fingerprint per docs/DATA_CONVENTIONS.md & schemas/trades.md:
      // (account_id, date, ticker, action, quantity, total_amount) + intra-file occurrence index
      // so overlapping export files deduplicate while same-day separate fills in one file are preserved.
      const baseFp = [
        accountId,
        date,
        ticker,
        action,
        normalizeDecimalString(r.quantity),
        normalizeDecimalString(r.total_amount),
      ].join("|");

      const occ = perFileOcc.get(baseFp) ?? 0;
      perFileOcc.set(baseFp, occ + 1);
      const globalFp = `${baseFp}|#${occ}`;

      if (globalTradeSeen.has(globalFp)) {
        continue;
      }
      globalTradeSeen.add(globalFp);
      loadedForFile++;

      trades.push({
        id: `tr-${trades.length + 1}`,
        sourceFile: fileName,
        accountId,
        date,
        ticker,
        action,
        quantity,
        price: price !== null ? round2(price) : null,
        totalAmount: totalAmount !== null ? round2(totalAmount) : null,
        currency,
        notes,
        isRecurringBuy:
          action === "buy" && /recurring\s+buy/i.test(notes),
      });
    }

    tradesFilesMeta.push({
      fileName,
      accountId: fnAcct,
      dateSpan: dateSpan || `${minDate ?? "?"} → ${maxDate ?? "?"}`,
      rawRowCount: rows.length,
      loadedRowCount: loadedForFile,
      minDate,
      maxDate,
    });
  }

  // Sort trades most-recent first for UI activity feed
  trades.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.id.localeCompare(a.id, undefined, { numeric: true });
  });

  // =========================================================================
  // 3. Load Investments: Positions (Latest as_of_date per account + Quotes)
  // =========================================================================
  const positionFileNames = listFilesSorted(paths.positionsDir, ".csv");
  interface ParsedPositionFile {
    fileName: string;
    accountId: string;
    asOfDate: string;
    rows: Record<string, string>[];
  }

  const parsedPosFiles: ParsedPositionFile[] = [];
  const latestAsOfByAccount: Record<string, string> = {};

  for (const fileName of positionFileNames) {
    const fullPath = path.join(paths.positionsDir, fileName);
    const rawText = fs.readFileSync(fullPath, "utf-8");
    const { rows } = parseCsv(rawText);
    const parts = fileName.replace(/\.csv$/i, "").split("__");
    const accountId = (parts[0] || rows[0]?.account_id || "").trim();
    const asOfDate = (parts[2] || rows[0]?.as_of_date || "").trim();

    parsedPosFiles.push({ fileName, accountId, asOfDate, rows });
    if (
      accountId &&
      asOfDate &&
      (!latestAsOfByAccount[accountId] || asOfDate > latestAsOfByAccount[accountId])
    ) {
      latestAsOfByAccount[accountId] = asOfDate;
    }
  }

  const positionsFilesMeta: PositionsFileMeta[] = parsedPosFiles.map((pf) => ({
    fileName: pf.fileName,
    accountId: pf.accountId,
    asOfDate: pf.asOfDate,
    rowCount: pf.rows.length,
    isLatestForAccount: latestAsOfByAccount[pf.accountId] === pf.asOfDate,
  }));

  const latestRawPositions: Array<{
    sourceFile: string;
    accountId: string;
    asOfDate: string;
    assetClass: AssetClass;
    ticker: string;
    vestingStatus: VestingStatus;
    quantity: number | null;
    avgCost: number | null;
    snapshotMarketValue: number | null;
    currency: string;
    notes: string;
  }> = [];

  for (const pf of parsedPosFiles) {
    if (latestAsOfByAccount[pf.accountId] !== pf.asOfDate) continue;
    for (const r of pf.rows) {
      latestRawPositions.push({
        sourceFile: pf.fileName,
        accountId: (r.account_id || pf.accountId).trim(),
        asOfDate: (r.as_of_date || pf.asOfDate).trim(),
        assetClass: (r.asset_class || "stock").trim() as AssetClass,
        ticker: (r.ticker || "").trim().toUpperCase(),
        vestingStatus: (r.vesting_status || "vested").trim() as VestingStatus,
        quantity: parseOptionalNumber(r.quantity),
        avgCost: parseOptionalNumber(r.avg_cost),
        snapshotMarketValue: parseOptionalNumber(r.market_value),
        currency: (r.currency || "USD").trim().toUpperCase(),
        notes: (r.notes || "").trim(),
      });
    }
  }

  // Deduplicated public tickers ONLY (zero quantity/account metadata passed)
  const uniquePublicTickers = Array.from(
    new Set(
      latestRawPositions
        .filter((p) => p.assetClass !== "cash" && p.ticker.length > 0)
        .map((p) => p.ticker)
    )
  ).sort();

  const quoteResult = await getQuotesForTickers(uniquePublicTickers, {
    forceRefresh: options.forceRefreshQuotes,
  });

  const positions: PositionRow[] = latestRawPositions.map((p, idx) => {
    if (p.assetClass === "cash") {
      const cashVal = round2(p.snapshotMarketValue ?? 0);
      return {
        id: `pos-${idx + 1}`,
        ...p,
        unitPrice: null,
        previousClose: null,
        dayChangePct: null,
        computedMarketValue: cashVal,
        costBasisTotal: null,
        unrealizedPnl: null,
        unrealizedPnlPct: null,
        priceSource: "cash",
        quoteUpdatedAt: p.asOfDate,
      };
    }

    const qty = p.quantity ?? 0;
    const quoteEntry = quoteResult.quotes[p.ticker];

    let unitPrice: number | null = null;
    let previousClose: number | null = null;
    let dayChangePct: number | null = null;
    let computedMarketValue = 0;
    let priceSource: PriceSource = "snapshot";
    let quoteUpdatedAt: string | null = p.asOfDate;

    if (quoteEntry) {
      unitPrice = quoteEntry.record.price;
      previousClose = quoteEntry.record.previousClose;
      dayChangePct = quoteEntry.record.changePct;
      computedMarketValue = round2(qty * unitPrice);
      priceSource = quoteEntry.origin;
      quoteUpdatedAt = quoteEntry.record.marketTime ?? quoteEntry.record.fetchedAt;
    } else if (p.snapshotMarketValue !== null) {
      computedMarketValue = round2(p.snapshotMarketValue);
      unitPrice = qty > 0 ? round2(p.snapshotMarketValue / qty) : null;
      priceSource = "snapshot";
      quoteUpdatedAt = p.asOfDate;
    } else if (p.avgCost !== null) {
      unitPrice = round2(p.avgCost);
      computedMarketValue = round2(qty * p.avgCost);
      priceSource = "cost_fallback";
      quoteUpdatedAt = p.asOfDate;
    }

    const costBasisTotal =
      p.avgCost !== null && qty > 0 ? round2(qty * p.avgCost) : null;
    const unrealizedPnl =
      costBasisTotal !== null ? round2(computedMarketValue - costBasisTotal) : null;
    const unrealizedPnlPct =
      costBasisTotal !== null && costBasisTotal > 0 && unrealizedPnl !== null
        ? round2((unrealizedPnl / costBasisTotal) * 100)
        : null;

    return {
      id: `pos-${idx + 1}`,
      ...p,
      unitPrice,
      previousClose,
      dayChangePct,
      computedMarketValue,
      costBasisTotal,
      unrealizedPnl,
      unrealizedPnlPct,
      priceSource,
      quoteUpdatedAt,
    };
  });

  // =========================================================================
  // 4. Build Coverage Matrix (Account × Statement Month YYYY-MM)
  // =========================================================================
  const allObservedMonths = new Set<string>();
  for (const acctMap of okMonthsByAcct.values()) {
    for (const m of acctMap.keys()) allObservedMonths.add(m);
  }
  for (const acctMap of emptyMonthsByAcct.values()) {
    for (const m of acctMap.keys()) allObservedMonths.add(m);
  }
  for (const acctMap of rawMonthsByAcct.values()) {
    for (const m of acctMap.keys()) allObservedMonths.add(m);
  }

  const sortedObserved = Array.from(allObservedMonths).sort();
  const minMonth = sortedObserved[0] ?? null;
  const maxMonth = sortedObserved[sortedObserved.length - 1] ?? null;
  const matrixMonths =
    minMonth && maxMonth ? expandMonthRange(minMonth, maxMonth) : [];

  // Put checking/savings first, then credit cards alphabetically for intuitive reading
  const orderedAccounts = Array.from(accountSet).sort((a, b) => {
    if (a === "chase_checking_savings") return -1;
    if (b === "chase_checking_savings") return 1;
    return a.localeCompare(b);
  });

  let totalOk = 0;
  let totalEmptyConfirmed = 0;
  let totalUnconverted = 0;
  let totalMissing = 0;
  let totalNotYetIssued = 0;

  const todayIso = formatLocalDateIso(options.referenceDate ?? new Date());

  const accountRows: CoverageAccountRow[] = orderedAccounts.map((accountId) => {
    const okMap = okMonthsByAcct.get(accountId);
    const emptyMap = emptyMonthsByAcct.get(accountId);
    const rawMap = rawMonthsByAcct.get(accountId);

    const acctMonths = [
      ...(okMap ? Array.from(okMap.keys()) : []),
      ...(emptyMap ? Array.from(emptyMap.keys()) : []),
      ...(rawMap ? Array.from(rawMap.keys()) : []),
    ].sort();

    const firstMonth = acctMonths[0] ?? null;
    const latestDataMonths = [
      ...(okMap ? Array.from(okMap.keys()) : []),
      ...(emptyMap ? Array.from(emptyMap.keys()) : []),
    ].sort();
    const latestMonth =
      latestDataMonths[latestDataMonths.length - 1] ?? null;

    let okCount = 0;
    let emptyCount = 0;
    let unconvertedCount = 0;
    let missingCount = 0;
    let notYetIssuedCount = 0;
    let totalRowsForAcct = 0;

    const cells: Record<string, CoverageCell> = {};

    for (const m of matrixMonths) {
      const okInfo = okMap?.get(m);
      const emptyFiles = emptyMap?.get(m);
      const rawFiles = rawMap?.get(m);

      let status: CoverageCellStatus = "INACTIVE";
      let txCount = 0;
      let statementDates: string[] = [];
      let sourceFiles: string[] = [];
      let expectedIssueDate: string | undefined;
      let latestExpectedIssueDate: string | undefined;

      if (okInfo && okInfo.txCount > 0) {
        status = "OK";
        txCount = okInfo.txCount;
        totalRowsForAcct += txCount;
        statementDates = Array.from(okInfo.statementDates).sort();
        sourceFiles = Array.from(okInfo.sourceFiles).sort();
        okCount++;
        totalOk++;
      } else if (emptyFiles && emptyFiles.size > 0) {
        status = "EMPTY_CONFIRMED";
        sourceFiles = Array.from(emptyFiles).sort();
        emptyCount++;
        totalEmptyConfirmed++;
      } else if (rawFiles && rawFiles.size > 0) {
        status = "UNCONVERTED";
        unconvertedCount++;
        totalUnconverted++;
      } else if (firstMonth && m >= firstMonth) {
        const issueWindow = getExpectedStatementIssueWindow(accountId, m);
        if (issueWindow) {
          expectedIssueDate = issueWindow.expectedIssueDate;
          latestExpectedIssueDate = issueWindow.latestExpectedIssueDate;
        }
        if (issueWindow && todayIso <= issueWindow.latestExpectedIssueDate) {
          status = "NOT_YET_ISSUED";
          notYetIssuedCount++;
          totalNotYetIssued++;
        } else {
          status = "MISSING";
          missingCount++;
          totalMissing++;
        }
      } else {
        status = "INACTIVE";
      }

      cells[m] = {
        month: m,
        status,
        txCount,
        statementDates,
        sourceFiles,
        rawFiles: rawFiles ? Array.from(rawFiles).sort() : [],
        expectedIssueDate,
        latestExpectedIssueDate,
      };
    }

    return {
      accountId,
      accountLabel: formatAccountLabel(accountId),
      firstMonth,
      latestMonth,
      totalRows: totalRowsForAcct,
      cells,
      okCount,
      emptyCount,
      unconvertedCount,
      missingCount,
      notYetIssuedCount,
    };
  });

  const coverage: CoverageMatrixData = {
    months: matrixMonths,
    minMonth,
    maxMonth,
    accounts: accountRows,
    totalOk,
    totalEmptyConfirmed,
    totalUnconverted,
    totalMissing,
    totalNotYetIssued,
    cashflowFilesCount: cashflowFiles.length,
    cashflowRowsCount: cashflowRows.length,
    balancesFiles: balancesFilesMeta,
    balancesRowsCount: balances.length,
    latestBalanceByAccount,
    tradesFiles: tradesFilesMeta,
    tradesRowsCount: trades.length,
    positionsFiles: positionsFilesMeta,
    positionsLatestRowsCount: positions.length,
    latestAsOfByAccount,
  };

  // =========================================================================
  // 5. Load Subjective Strategy & Review Notes (notes/insights/*.md)
  // =========================================================================
  const insights = loadInsights(paths.insightsDir);

  return {
    generatedAt: new Date().toISOString(),
    coverage,
    cashflow: cashflowRows,
    balances,
    trades,
    positions,
    quoteStatus: quoteResult.status,
    insights,
  };
}
