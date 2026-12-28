import { expandMonthRange, fromCents, round2, toCents } from "./csv";
import {
  AssetClass,
  BankBalanceRow,
  BaselineMode,
  CashflowCategory,
  CashflowRow,
  CATEGORY_LABELS,
  formatAccountLabel,
  OffsetMode,
  PortfolioScope,
  PositionRow,
  PriceSource,
  TradeRow,
  VestingStatus,
} from "./types";

const SPENDING_TX_TYPES = new Set([
  "expense",
  "credit",
  "refund",
  "reimbursement",
]);

export interface MonthlyCashflowPoint {
  month: string;
  income: number;
  spend: number; // Positive expenditure under current (baselineMode, offsetMode)
  grossSpend: number;
  offsetAmount: number; // Positive offset total (credit + refund + reimbursement)
  netSpendAll: number;
  netSpendBaseline: number;
  fixedSpend: number;
  variableSpend: number;
  outlierSpend: number;
  surplus: number; // income - spend
  savingsRate: number | null; // null when income <= 0
  isPartialBoundary: boolean;
}

export interface CategorySpendItem {
  category: CashflowCategory;
  label: string;
  spend: number; // Positive expenditure under current mode (can be negative if net credit > expense)
  grossSpend: number;
  offsetAmount: number;
  sharePct: number;
  txCount: number;
  fixedSpend: number;
  variableSpend: number;
  outlierSpend: number;
}

export interface NeedsReviewSummary {
  count: number;
  netTotal: number;
  outflowTotal: number;
  inflowTotal: number;
  rows: CashflowRow[];
}

export interface TripEventSpendItem {
  tripOrEvent: string;
  netSpend: number;
  grossSpend: number;
  txCount: number;
}

export interface CashflowAnalytics {
  totalIncome: number;
  totalSpend: number;
  totalGrossSpend: number;
  totalOffsets: number;
  totalSurplus: number;
  overallSavingsRate: number | null;
  avgMonthlySpendFullMonths: number;
  fullMonthsCount: number;
  fixedTotal: number;
  variableTotal: number;
  outlierTotal: number;
  excludedCcPaymentCount: number;
  excludedCcPaymentTotal: number;
  excludedInvestmentTransferCount: number;
  excludedInvestmentTransferNet: number;
  needsReview: NeedsReviewSummary;
  monthlySeries: MonthlyCashflowPoint[];
  categoryBreakdown: CategorySpendItem[];
  tripEvents: TripEventSpendItem[];
  availableMonths: string[];
  availableAccounts: string[];
}

export function computeCashflowAnalytics(
  allRows: CashflowRow[],
  options: {
    baselineMode: BaselineMode;
    offsetMode: OffsetMode;
    filterMonth?: string; // Optional month slice for KPI/Category if needed, default "all"
  }
): CashflowAnalytics {
  const { baselineMode, offsetMode, filterMonth } = options;

  const needsReviewRows: CashflowRow[] = [];
  let nrNetCents = 0;
  let nrOutflowCents = 0;
  let nrInflowCents = 0;

  let ccCount = 0;
  let ccTotalCents = 0;
  let invCount = 0;
  let invNetCents = 0;

  const observedMonths = new Set<string>();
  const observedAccounts = new Set<string>();

  for (const r of allRows) {
    if (r.txMonth) observedMonths.add(r.txMonth);
    if (r.accountId) observedAccounts.add(r.accountId);

    if (r.status === "needs_review") {
      needsReviewRows.push(r);
      const c = toCents(r.amount);
      nrNetCents += c;
      if (c < 0) nrOutflowCents += c;
      else nrInflowCents += c;
      continue;
    }

    if (r.txType === "cc_payment") {
      ccCount++;
      ccTotalCents += toCents(Math.abs(r.amount));
      continue;
    }

    if (r.txType === "investment_transfer") {
      invCount++;
      invNetCents += toCents(r.amount);
      continue;
    }
  }

  const sortedObservedMonths = Array.from(observedMonths).sort();
  const allMonths =
    sortedObservedMonths.length >= 2
      ? expandMonthRange(
          sortedObservedMonths[0],
          sortedObservedMonths[sortedObservedMonths.length - 1]
        )
      : sortedObservedMonths;

  interface MonthAccum {
    incomeCents: number;
    spendCents: number; // Positive cents = expenditure
    grossCents: number;
    offsetCents: number;
    netAllCents: number;
    netBaselineCents: number;
    fixedCents: number;
    variableCents: number;
    outlierCents: number;
  }

  const monthMap = new Map<string, MonthAccum>();
  for (const m of allMonths) {
    monthMap.set(m, {
      incomeCents: 0,
      spendCents: 0,
      grossCents: 0,
      offsetCents: 0,
      netAllCents: 0,
      netBaselineCents: 0,
      fixedCents: 0,
      variableCents: 0,
      outlierCents: 0,
    });
  }

  interface CatAccum {
    spendCents: number;
    grossCents: number;
    offsetCents: number;
    txCount: number;
    fixedCents: number;
    variableCents: number;
    outlierCents: number;
  }
  const catMap = new Map<CashflowCategory, CatAccum>();
  const tripMap = new Map<
    string,
    { netCents: number; grossCents: number; txCount: number }
  >();

  let totalIncomeCents = 0;
  let totalSpendCents = 0;
  let totalGrossCents = 0;
  let totalOffsetCents = 0;
  let fixedTotalCents = 0;
  let variableTotalCents = 0;
  let outlierTotalCents = 0;

  for (const r of allRows) {
    if (r.status === "needs_review") continue;
    if (r.txType === "cc_payment" || r.txType === "investment_transfer" || r.txType === "transfer") {
      continue;
    }

    const m = r.txMonth;
    const mAcc = monthMap.get(m);
    const inSelectedMonth = !filterMonth || filterMonth === "all" || m === filterMonth;
    const signedCents = toCents(r.amount);

    if (r.txType === "income") {
      if (mAcc) mAcc.incomeCents += signedCents;
      if (inSelectedMonth) totalIncomeCents += signedCents;
      continue;
    }

    if (!SPENDING_TX_TYPES.has(r.txType)) continue;

    // Convert signed cashflow amount (expense < 0, credit/refund/reimbursement > 0)
    // into expenditure cents (expense > 0, offset < 0)
    const netExpCents = -signedCents;
    const isExpense = r.txType === "expense";
    const grossExpCents = isExpense ? -signedCents : 0;
    const offsetCreditCents = !isExpense ? signedCents : 0;

    const activeModeExpCents = offsetMode === "net" ? netExpCents : grossExpCents;
    const includedInBaseline =
      baselineMode === "all"
        ? true
        : baselineMode === "exclude_outlier"
        ? r.spendTier !== "outlier"
        : r.spendTier === "outlier";

    if (mAcc) {
      mAcc.netAllCents += netExpCents;
      if (r.spendTier !== "outlier") {
        mAcc.netBaselineCents += netExpCents;
      }
      if (r.spendTier === "fixed") mAcc.fixedCents += activeModeExpCents;
      else if (r.spendTier === "variable") mAcc.variableCents += activeModeExpCents;
      else if (r.spendTier === "outlier") mAcc.outlierCents += activeModeExpCents;

      if (includedInBaseline) {
        mAcc.spendCents += activeModeExpCents;
        mAcc.grossCents += grossExpCents;
        mAcc.offsetCents += offsetCreditCents;
      }
    }

    if (!inSelectedMonth) continue;

    if (r.tripOrEvent) {
      const tAcc = tripMap.get(r.tripOrEvent) ?? {
        netCents: 0,
        grossCents: 0,
        txCount: 0,
      };
      tAcc.netCents += netExpCents;
      tAcc.grossCents += grossExpCents;
      tAcc.txCount += 1;
      tripMap.set(r.tripOrEvent, tAcc);
    }

    if (r.spendTier === "fixed") fixedTotalCents += activeModeExpCents;
    else if (r.spendTier === "variable") variableTotalCents += activeModeExpCents;
    else if (r.spendTier === "outlier") outlierTotalCents += activeModeExpCents;

    if (!includedInBaseline) continue;

    // Always track offsets within the active baseline/month slice so gross mode can display un-deducted offsets
    totalOffsetCents += offsetCreditCents;
    if (offsetMode === "gross" && !isExpense) continue;

    totalSpendCents += activeModeExpCents;
    totalGrossCents += grossExpCents;

    const cAcc = catMap.get(r.category) ?? {
      spendCents: 0,
      grossCents: 0,
      offsetCents: 0,
      txCount: 0,
      fixedCents: 0,
      variableCents: 0,
      outlierCents: 0,
    };
    cAcc.spendCents += activeModeExpCents;
    cAcc.grossCents += grossExpCents;
    cAcc.offsetCents += offsetCreditCents;
    cAcc.txCount += 1;
    if (r.spendTier === "fixed") cAcc.fixedCents += activeModeExpCents;
    else if (r.spendTier === "variable") cAcc.variableCents += activeModeExpCents;
    else if (r.spendTier === "outlier") cAcc.outlierCents += activeModeExpCents;
    catMap.set(r.category, cAcc);
  }

  const firstMonth = allMonths[0];
  const lastMonth = allMonths[allMonths.length - 1];

  const monthlySeries: MonthlyCashflowPoint[] = allMonths.map((m) => {
    const acc = monthMap.get(m)!;
    const income = fromCents(acc.incomeCents);
    const spend = fromCents(acc.spendCents);
    const surplus = fromCents(acc.incomeCents - acc.spendCents);
    const savingsRate =
      acc.incomeCents > 0
        ? round2(((acc.incomeCents - acc.spendCents) / acc.incomeCents) * 100)
        : null;

    // Boundary months in statement-based exports often cover only part of a calendar month
    // Use all-spend net total so boundary detection stays consistent across baseline modes
    const isPartialBoundary =
      acc.incomeCents === 0 ||
      (allMonths.length >= 4 && (m === firstMonth || m === lastMonth) && acc.netAllCents < 250000);

    return {
      month: m,
      income,
      spend,
      grossSpend: fromCents(acc.grossCents),
      offsetAmount: fromCents(acc.offsetCents),
      netSpendAll: fromCents(acc.netAllCents),
      netSpendBaseline: fromCents(acc.netBaselineCents),
      fixedSpend: fromCents(acc.fixedCents),
      variableSpend: fromCents(acc.variableCents),
      outlierSpend: fromCents(acc.outlierCents),
      surplus,
      savingsRate,
      isPartialBoundary,
    };
  });

  // Compute average monthly spend across complete months (where income > 0 and not partial boundary)
  const completeMonths = monthlySeries.filter(
    (pt) => !pt.isPartialBoundary && pt.income > 0
  );
  const avgBasis = completeMonths.length > 0 ? completeMonths : monthlySeries;
  const avgMonthlySpendFullMonths =
    avgBasis.length > 0
      ? round2(avgBasis.reduce((s, p) => s + p.spend, 0) / avgBasis.length)
      : 0;

  // Positive spend sum for percentage share denominator
  const positiveCatSpendCents = Array.from(catMap.values()).reduce(
    (sum, c) => sum + Math.max(0, c.spendCents),
    0
  );

  const categoryBreakdown: CategorySpendItem[] = Array.from(catMap.entries())
    .map(([category, acc]) => ({
      category,
      label: CATEGORY_LABELS[category] ?? category,
      spend: fromCents(acc.spendCents),
      grossSpend: fromCents(acc.grossCents),
      offsetAmount: fromCents(acc.offsetCents),
      sharePct:
        positiveCatSpendCents > 0 && acc.spendCents > 0
          ? round2((acc.spendCents / positiveCatSpendCents) * 100)
          : 0,
      txCount: acc.txCount,
      fixedSpend: fromCents(acc.fixedCents),
      variableSpend: fromCents(acc.variableCents),
      outlierSpend: fromCents(acc.outlierCents),
    }))
    .sort((a, b) => b.spend - a.spend);

  const tripEvents: TripEventSpendItem[] = Array.from(tripMap.entries())
    .map(([tripOrEvent, t]) => ({
      tripOrEvent,
      netSpend: fromCents(t.netCents),
      grossSpend: fromCents(t.grossCents),
      txCount: t.txCount,
    }))
    .sort((a, b) => b.netSpend - a.netSpend);

  const totalSurplusCents = totalIncomeCents - totalSpendCents;
  const overallSavingsRate =
    totalIncomeCents > 0
      ? round2((totalSurplusCents / totalIncomeCents) * 100)
      : null;

  return {
    totalIncome: fromCents(totalIncomeCents),
    totalSpend: fromCents(totalSpendCents),
    totalGrossSpend: fromCents(totalGrossCents),
    totalOffsets: fromCents(totalOffsetCents),
    totalSurplus: fromCents(totalSurplusCents),
    overallSavingsRate,
    avgMonthlySpendFullMonths,
    fullMonthsCount: avgBasis.length,
    fixedTotal: fromCents(fixedTotalCents),
    variableTotal: fromCents(variableTotalCents),
    outlierTotal: fromCents(outlierTotalCents),
    excludedCcPaymentCount: ccCount,
    excludedCcPaymentTotal: fromCents(ccTotalCents),
    excludedInvestmentTransferCount: invCount,
    excludedInvestmentTransferNet: fromCents(invNetCents),
    needsReview: {
      count: needsReviewRows.length,
      netTotal: fromCents(nrNetCents),
      outflowTotal: fromCents(nrOutflowCents),
      inflowTotal: fromCents(nrInflowCents),
      rows: needsReviewRows,
    },
    monthlySeries,
    categoryBreakdown,
    tripEvents,
    availableMonths: allMonths,
    availableAccounts: Array.from(observedAccounts).sort(),
  };
}

// ===========================================================================
// Investments Analytics (3 Scopes + Aggregated Holdings + Trades Summary)
// ===========================================================================

export interface AggregatedHolding {
  key: string;
  ticker: string; // "CASH" for cash rows in display, raw "" preserved in isCash
  displaySymbol: string;
  isCash: boolean;
  assetClass: AssetClass;
  vestingStatus: VestingStatus;
  accountIds: string[];
  accountLabels: string[];
  asOfDate: string;
  quantity: number | null;
  avgCost: number | null;
  unitPrice: number | null;
  dayChangePct: number | null;
  marketValue: number;
  weightPct: number;
  costBasisTotal: number | null;
  unrealizedPnl: number | null;
  unrealizedPnlPct: number | null;
  priceSource: PriceSource;
  quoteUpdatedAt: string | null;
  notesSummary: string;
  rawRowCount: number;
  lots: PositionRow[];
}

export interface AccountAllocationItem {
  accountId: string;
  accountLabel: string;
  asOfDate: string;
  marketValue: number;
  equityValue: number;
  cashValue: number;
  weightPct: number;
}

export interface TradesActivitySummary {
  totalRows: number;
  minDate: string | null;
  maxDate: string | null;
  buyCount: number;
  buyTotalOutflow: number;
  recurringBuyCount: number;
  recurringBuyOutflow: number;
  sellCount: number;
  sellTotalProceeds: number;
  dividendCount: number;
  grossDividends: number;
  foreignTaxCount: number;
  foreignTaxTotal: number;
  netDividends: number;
  shareReceiveCount: number;
}

export interface PortfolioAnalytics {
  scope: PortfolioScope;
  rawRowCount: number;
  totalMarketValue: number;
  equityMarketValue: number;
  etfMarketValue: number;
  stockMarketValue: number;
  cashMarketValue: number;
  cashWeightPct: number;
  etfWeightPct: number;
  stockWeightPct: number;
  costTrackedMarketValue: number;
  totalCostBasis: number;
  totalUnrealizedPnl: number | null;
  totalUnrealizedPnlPct: number | null;
  untrackedCostMarketValue: number;
  accountAllocations: AccountAllocationItem[];
  holdings: AggregatedHolding[];
  tradesSummary: TradesActivitySummary;
}

export function filterPositionsByScope(
  positions: PositionRow[],
  scope: PortfolioScope
): PositionRow[] {
  if (scope === "vested") {
    return positions.filter((p) => p.vestingStatus === "vested");
  }
  if (scope === "robinhood") {
    return positions.filter((p) => p.accountId === "robinhood");
  }
  return positions;
}

export function computeTradesSummary(
  trades: TradeRow[],
  scope: PortfolioScope
): TradesActivitySummary {
  const scopedTrades =
    scope === "robinhood"
      ? trades.filter((t) => t.accountId === "robinhood")
      : trades;

  let minDate: string | null = null;
  let maxDate: string | null = null;
  let buyCount = 0;
  let buyCents = 0;
  let recurringBuyCount = 0;
  let recurringBuyCents = 0;
  let sellCount = 0;
  let sellCents = 0;
  let dividendCount = 0;
  let divCents = 0;
  let foreignTaxCount = 0;
  let taxCents = 0;
  let shareReceiveCount = 0;

  for (const t of scopedTrades) {
    if (t.date) {
      if (!minDate || t.date < minDate) minDate = t.date;
      if (!maxDate || t.date > maxDate) maxDate = t.date;
    }
    const amtCents = t.totalAmount !== null ? toCents(t.totalAmount) : 0;

    if (t.action === "buy") {
      buyCount++;
      buyCents += Math.abs(amtCents);
      if (t.isRecurringBuy) {
        recurringBuyCount++;
        recurringBuyCents += Math.abs(amtCents);
      }
    } else if (t.action === "sell") {
      sellCount++;
      sellCents += Math.abs(amtCents);
    } else if (t.action === "dividend") {
      dividendCount++;
      divCents += amtCents;
    } else if (t.action === "foreign_tax") {
      foreignTaxCount++;
      taxCents += amtCents; // negative
    } else if (t.action === "share_receive") {
      shareReceiveCount++;
    }
  }

  return {
    totalRows: scopedTrades.length,
    minDate,
    maxDate,
    buyCount,
    buyTotalOutflow: fromCents(buyCents),
    recurringBuyCount,
    recurringBuyOutflow: fromCents(recurringBuyCents),
    sellCount,
    sellTotalProceeds: fromCents(sellCents),
    dividendCount,
    grossDividends: fromCents(divCents),
    foreignTaxCount,
    foreignTaxTotal: fromCents(taxCents),
    netDividends: fromCents(divCents + taxCents),
    shareReceiveCount,
  };
}

export function computePortfolioAnalytics(
  allPositions: PositionRow[],
  allTrades: TradeRow[],
  scope: PortfolioScope
): PortfolioAnalytics {
  const scoped = filterPositionsByScope(allPositions, scope);

  let totalMvCents = 0;
  let etfMvCents = 0;
  let stockMvCents = 0;
  let cashMvCents = 0;

  let costTrackedMvCents = 0;
  let totalCostCents = 0;
  let untrackedCostMvCents = 0;

  const acctMap = new Map<
    string,
    { asOfDate: string; mvCents: number; equityCents: number; cashCents: number }
  >();

  // Group non-cash holdings by (ticker + vestingStatus) per schemas/positions.md §2.2,
  // and keep cash rows per account so brokerage vs equity-award cash remain clearly distinguishable.
  const groupMap = new Map<string, PositionRow[]>();

  for (const p of scoped) {
    const mvCents = toCents(p.computedMarketValue);
    totalMvCents += mvCents;

    if (p.assetClass === "cash") {
      cashMvCents += mvCents;
    } else if (p.assetClass === "etf") {
      etfMvCents += mvCents;
    } else {
      stockMvCents += mvCents;
    }

    if (p.assetClass !== "cash") {
      if (p.costBasisTotal !== null) {
        costTrackedMvCents += mvCents;
        totalCostCents += toCents(p.costBasisTotal);
      } else {
        untrackedCostMvCents += mvCents;
      }
    }

    const aEntry = acctMap.get(p.accountId) ?? {
      asOfDate: p.asOfDate,
      mvCents: 0,
      equityCents: 0,
      cashCents: 0,
    };
    aEntry.mvCents += mvCents;
    if (p.assetClass === "cash") aEntry.cashCents += mvCents;
    else aEntry.equityCents += mvCents;
    if (p.asOfDate > aEntry.asOfDate) aEntry.asOfDate = p.asOfDate;
    acctMap.set(p.accountId, aEntry);

    const groupKey =
      p.assetClass === "cash"
        ? `CASH|${p.accountId}|${p.vestingStatus}`
        : `EQ|${p.ticker}|${p.vestingStatus}`;
    if (!groupMap.has(groupKey)) groupMap.set(groupKey, []);
    groupMap.get(groupKey)!.push(p);
  }

  const holdings: AggregatedHolding[] = Array.from(groupMap.entries()).map(
    ([key, rows]) => {
      const first = rows[0];
      const isCash = first.assetClass === "cash";
      const mvCents = rows.reduce((s, r) => s + toCents(r.computedMarketValue), 0);
      const marketValue = fromCents(mvCents);
      const weightPct =
        totalMvCents > 0 ? round2((mvCents / totalMvCents) * 100) : 0;

      const accountIds = Array.from(new Set(rows.map((r) => r.accountId)));
      const accountLabels = accountIds.map(formatAccountLabel);

      if (isCash) {
        return {
          key,
          ticker: "",
          displaySymbol: "CASH",
          isCash: true,
          assetClass: "cash",
          vestingStatus: first.vestingStatus,
          accountIds,
          accountLabels,
          asOfDate: first.asOfDate,
          quantity: null,
          avgCost: null,
          unitPrice: null,
          dayChangePct: null,
          marketValue,
          weightPct,
          costBasisTotal: null,
          unrealizedPnl: null,
          unrealizedPnlPct: null,
          priceSource: "cash",
          quoteUpdatedAt: first.asOfDate,
          notesSummary:
            rows
              .map((r) => r.notes)
              .filter(Boolean)
              .join(" · ") || `${accountLabels.join(" / ")} 现金`,
          rawRowCount: rows.length,
          lots: rows,
        };
      }

      const totalQty = rows.reduce((s, r) => s + (r.quantity ?? 0), 0);
      const allHaveCost = rows.every((r) => r.costBasisTotal !== null);
      const costCents = allHaveCost
        ? rows.reduce((s, r) => s + toCents(r.costBasisTotal ?? 0), 0)
        : null;
      const costBasisTotal = costCents !== null ? fromCents(costCents) : null;
      const avgCost =
        costBasisTotal !== null && totalQty > 0
          ? round2(costBasisTotal / totalQty)
          : null;
      const unrealizedPnl =
        costCents !== null ? fromCents(mvCents - costCents) : null;
      const unrealizedPnlPct =
        costCents !== null && costCents > 0
          ? round2(((mvCents - costCents) / costCents) * 100)
          : null;

      // Summarize sub-lots cleanly when multiple rows merge (e.g., GOOG unvested RSU + DER)
      const notesSummary =
        rows.length > 1
          ? rows
              .map((r) =>
                r.notes
                  ? `${r.notes}: ${r.quantity ?? 0} 股`
                  : `${r.quantity ?? 0} 股`
              )
              .join(" + ")
          : first.notes;

      return {
        key,
        ticker: first.ticker,
        displaySymbol: first.ticker,
        isCash: false,
        assetClass: first.assetClass,
        vestingStatus: first.vestingStatus,
        accountIds,
        accountLabels,
        asOfDate: first.asOfDate,
        quantity: Number(totalQty.toFixed(6)),
        avgCost,
        unitPrice: first.unitPrice,
        dayChangePct: first.dayChangePct,
        marketValue,
        weightPct,
        costBasisTotal,
        unrealizedPnl,
        unrealizedPnlPct,
        priceSource: first.priceSource,
        quoteUpdatedAt: first.quoteUpdatedAt,
        notesSummary,
        rawRowCount: rows.length,
        lots: rows,
      };
    }
  );

  holdings.sort((a, b) => b.marketValue - a.marketValue);

  const accountAllocations: AccountAllocationItem[] = Array.from(
    acctMap.entries()
  )
    .map(([accountId, info]) => ({
      accountId,
      accountLabel: formatAccountLabel(accountId),
      asOfDate: info.asOfDate,
      marketValue: fromCents(info.mvCents),
      equityValue: fromCents(info.equityCents),
      cashValue: fromCents(info.cashCents),
      weightPct:
        totalMvCents > 0 ? round2((info.mvCents / totalMvCents) * 100) : 0,
    }))
    .sort((a, b) => b.marketValue - a.marketValue);

  const hasTrackedCost = costTrackedMvCents > 0 && totalCostCents > 0;
  const pnlCents = hasTrackedCost ? costTrackedMvCents - totalCostCents : null;

  return {
    scope,
    rawRowCount: scoped.length,
    totalMarketValue: fromCents(totalMvCents),
    equityMarketValue: fromCents(etfMvCents + stockMvCents),
    etfMarketValue: fromCents(etfMvCents),
    stockMarketValue: fromCents(stockMvCents),
    cashMarketValue: fromCents(cashMvCents),
    cashWeightPct:
      totalMvCents > 0 ? round2((cashMvCents / totalMvCents) * 100) : 0,
    etfWeightPct:
      totalMvCents > 0 ? round2((etfMvCents / totalMvCents) * 100) : 0,
    stockWeightPct:
      totalMvCents > 0 ? round2((stockMvCents / totalMvCents) * 100) : 0,
    costTrackedMarketValue: fromCents(costTrackedMvCents),
    totalCostBasis: fromCents(totalCostCents),
    totalUnrealizedPnl: pnlCents !== null ? fromCents(pnlCents) : null,
    totalUnrealizedPnlPct:
      pnlCents !== null && totalCostCents > 0
        ? round2((pnlCents / totalCostCents) * 100)
        : null,
    untrackedCostMarketValue: fromCents(untrackedCostMvCents),
    accountAllocations,
    holdings,
    tradesSummary: computeTradesSummary(allTrades, scope),
  };
}

// ===========================================================================
// Liquid Assets & Safety Cushion Analytics (Overview Layout B)
// ===========================================================================

export interface MonthlySafetyCushionPoint {
  month: string;
  statementDate: string;
  checkingBalance: number;
  savingsBalance: number;
  totalBalance: number;
}

export interface LiquidAllocationSegment {
  id: "safety_cushion" | "etf" | "stock" | "brokerage_cash";
  label: string;
  sublabel: string;
  amount: number;
  weightPct: number;
}

export interface LiquidAssetsAnalytics {
  hasBankBalances: boolean;
  safetyCushionTotal: number;
  checkingTotal: number;
  savingsTotal: number;
  latestBankStatementDate: string | null;
  previousSafetyCushionTotal: number | null;
  safetyCushionDelta: number | null;
  avgMonthlyDailyBaselineSpend: number;
  baselineFullMonthsCount: number;
  safetyCushionCoverageMonths: number | null;
  vestedPortfolioTotal: number;
  vestedEquityTotal: number;
  vestedBrokerageCashTotal: number;
  unvestedEquityTotal: number;
  liquidAssetsTotal: number;
  safetyCushionWeightPct: number;
  vestedPortfolioWeightPct: number;
  segments: LiquidAllocationSegment[];
  monthlyBalanceSeries: MonthlySafetyCushionPoint[];
}

export function computeLiquidAssetsAnalytics(params: {
  balances: BankBalanceRow[];
  positions: PositionRow[];
  trades: TradeRow[];
  cashflow: CashflowRow[];
}): LiquidAssetsAnalytics {
  const { balances, positions, trades, cashflow } = params;

  // Latest bank balance per account
  const latestByAcct = new Map<string, BankBalanceRow>();
  for (const b of balances) {
    const prev = latestByAcct.get(b.accountId);
    if (!prev || b.statementDate >= prev.statementDate) {
      latestByAcct.set(b.accountId, b);
    }
  }

  let safetyCushionCents = 0;
  let checkingCents = 0;
  let savingsCents = 0;
  let latestBankStatementDate: string | null = null;

  for (const b of latestByAcct.values()) {
    safetyCushionCents += toCents(b.endingBalance);
    if (b.checkingBalance !== null) checkingCents += toCents(b.checkingBalance);
    if (b.savingsBalance !== null) savingsCents += toCents(b.savingsBalance);
    if (!latestBankStatementDate || b.statementDate > latestBankStatementDate) {
      latestBankStatementDate = b.statementDate;
    }
  }

  // Monthly aggregated bank balance series (by statementMonth)
  const monthBalMap = new Map<
    string,
    {
      statementDate: string;
      byAccount: Map<string, BankBalanceRow>;
    }
  >();

  for (const b of balances) {
    const m = b.statementMonth;
    if (!monthBalMap.has(m)) {
      monthBalMap.set(m, {
        statementDate: b.statementDate,
        byAccount: new Map(),
      });
    }
    const entry = monthBalMap.get(m)!;
    if (b.statementDate > entry.statementDate) {
      entry.statementDate = b.statementDate;
    }
    const prevRow = entry.byAccount.get(b.accountId);
    if (!prevRow || b.statementDate >= prevRow.statementDate) {
      entry.byAccount.set(b.accountId, b);
    }
  }

  const monthlyBalanceSeries: MonthlySafetyCushionPoint[] = Array.from(
    monthBalMap.entries()
  )
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, info]) => {
      let chk = 0;
      let sav = 0;
      let tot = 0;
      for (const r of info.byAccount.values()) {
        chk += toCents(r.checkingBalance ?? 0);
        sav += toCents(r.savingsBalance ?? 0);
        tot += toCents(r.endingBalance);
      }
      return {
        month,
        statementDate: info.statementDate,
        checkingBalance: fromCents(chk),
        savingsBalance: fromCents(sav),
        totalBalance: fromCents(tot),
      };
    });

  const previousPoint =
    monthlyBalanceSeries.length >= 2
      ? monthlyBalanceSeries[monthlyBalanceSeries.length - 2]
      : null;

  // Daily baseline monthly average net expenditure (excluding outliers)
  const baselineCf = computeCashflowAnalytics(cashflow, {
    baselineMode: "exclude_outlier",
    offsetMode: "net",
  });
  const avgBaseline = baselineCf.avgMonthlySpendFullMonths;
  const safetyCushionTotal = fromCents(safetyCushionCents);
  const safetyCushionCoverageMonths =
    balances.length > 0 && avgBaseline > 0
      ? round2(safetyCushionTotal / avgBaseline)
      : null;

  // Vested vs All portfolio
  const vestedPortfolio = computePortfolioAnalytics(positions, trades, "vested");
  const allPortfolio = computePortfolioAnalytics(positions, trades, "all");

  const vestedCents = toCents(vestedPortfolio.totalMarketValue);
  const liquidCents = safetyCushionCents + vestedCents;
  const unvestedCents = Math.max(
    0,
    toCents(allPortfolio.totalMarketValue) - vestedCents
  );

  const etfCents = toCents(vestedPortfolio.etfMarketValue);
  const stockCents = toCents(vestedPortfolio.stockMarketValue);
  const brokCashCents = toCents(vestedPortfolio.cashMarketValue);

  const pct = (partCents: number) =>
    liquidCents > 0 ? round2((partCents / liquidCents) * 100) : 0;

  const segments: LiquidAllocationSegment[] = [
    {
      id: "safety_cushion",
      label: "安全垫",
      sublabel: "银行 Checking + Savings",
      amount: safetyCushionTotal,
      weightPct: pct(safetyCushionCents),
    },
    {
      id: "etf",
      label: "指数基金",
      sublabel: "已归属 ETF",
      amount: vestedPortfolio.etfMarketValue,
      weightPct: pct(etfCents),
    },
    {
      id: "stock",
      label: "个股持仓",
      sublabel: "已归属个股",
      amount: vestedPortfolio.stockMarketValue,
      weightPct: pct(stockCents),
    },
  ];

  if (brokCashCents > 0) {
    segments.push({
      id: "brokerage_cash",
      label: "券商现金",
      sublabel: "券商待投现金",
      amount: vestedPortfolio.cashMarketValue,
      weightPct: pct(brokCashCents),
    });
  }

  return {
    hasBankBalances: balances.length > 0,
    safetyCushionTotal,
    checkingTotal: fromCents(checkingCents),
    savingsTotal: fromCents(savingsCents),
    latestBankStatementDate,
    previousSafetyCushionTotal: previousPoint ? previousPoint.totalBalance : null,
    safetyCushionDelta:
      previousPoint !== null
        ? fromCents(safetyCushionCents - toCents(previousPoint.totalBalance))
        : null,
    avgMonthlyDailyBaselineSpend: avgBaseline,
    baselineFullMonthsCount: baselineCf.fullMonthsCount,
    safetyCushionCoverageMonths,
    vestedPortfolioTotal: vestedPortfolio.totalMarketValue,
    vestedEquityTotal: vestedPortfolio.equityMarketValue,
    vestedBrokerageCashTotal: vestedPortfolio.cashMarketValue,
    unvestedEquityTotal: fromCents(unvestedCents),
    liquidAssetsTotal: fromCents(liquidCents),
    safetyCushionWeightPct: pct(safetyCushionCents),
    vestedPortfolioWeightPct: pct(vestedCents),
    segments,
    monthlyBalanceSeries,
  };
}
