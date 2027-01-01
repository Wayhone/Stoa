import {
  computeCashflowAnalytics,
  computeLiquidAssetsAnalytics,
  computePortfolioAnalytics,
} from "./analytics";
import { fromCents, round2, toCents } from "./csv";
import {
  CashflowRow,
  CATEGORY_LABELS,
  DashboardPayload,
  PortfolioScope,
} from "./types";

function fmtUsd(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  const sign = val < 0 ? "-" : "";
  const abs = Math.abs(val);
  return `${sign}$${abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtPct(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  return `${val.toFixed(2)}%`;
}

/**
 * Classify pending transfers by generic channel type WITHOUT exposing any personal counterparty names,
 * account numbers, or raw merchant strings.
 */
function classifyRedactedTransferChannel(merchant: string): string {
  const lower = merchant.toLowerCase();
  if (lower.includes("zelle")) return "p2p_zelle";
  if (lower.includes("venmo")) return "p2p_venmo";
  if (
    lower.includes("wise") ||
    lower.includes("remitly") ||
    lower.includes("wire")
  ) {
    return "cross_border_or_wire";
  }
  if (lower.includes("ach") || lower.includes("transfer")) {
    return "bank_transfer";
  }
  return "other_unclassified_transfer";
}

function buildRedactedNeedsReviewBreakdown(rows: CashflowRow[]) {
  const byChannel = new Map<
    string,
    { count: number; inflowCents: number; outflowCents: number; netCents: number }
  >();
  const byMonth = new Map<
    string,
    { count: number; inflowCents: number; outflowCents: number; netCents: number }
  >();

  for (const r of rows) {
    const ch = classifyRedactedTransferChannel(r.merchant);
    const c = toCents(r.amount);

    const chAcc = byChannel.get(ch) ?? {
      count: 0,
      inflowCents: 0,
      outflowCents: 0,
      netCents: 0,
    };
    chAcc.count += 1;
    chAcc.netCents += c;
    if (c < 0) chAcc.outflowCents += c;
    else chAcc.inflowCents += c;
    byChannel.set(ch, chAcc);

    const mAcc = byMonth.get(r.txMonth) ?? {
      count: 0,
      inflowCents: 0,
      outflowCents: 0,
      netCents: 0,
    };
    mAcc.count += 1;
    mAcc.netCents += c;
    if (c < 0) mAcc.outflowCents += c;
    else mAcc.inflowCents += c;
    byMonth.set(r.txMonth, mAcc);
  }

  return {
    byChannel: Array.from(byChannel.entries())
      .map(([channel, v]) => ({
        channel,
        count: v.count,
        outflow: fromCents(v.outflowCents),
        inflow: fromCents(v.inflowCents),
        netTotal: fromCents(v.netCents),
      }))
      .sort((a, b) => a.netTotal - b.netTotal),
    byMonth: Array.from(byMonth.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({
        month,
        count: v.count,
        outflow: fromCents(v.outflowCents),
        inflow: fromCents(v.inflowCents),
        netTotal: fromCents(v.netCents),
      })),
  };
}

function buildTradesByTickerRollup(payload: DashboardPayload) {
  const map = new Map<
    string,
    {
      ticker: string;
      buyCount: number;
      recurringBuyCount: number;
      buyShares: number;
      buyOutflowCents: number;
      sellCount: number;
      sellShares: number;
      sellProceedsCents: number;
      dividendCents: number;
      foreignTaxCents: number;
      shareReceiveShares: number;
    }
  >();

  for (const t of payload.trades) {
    const key = t.ticker || "ACCOUNT_CASH";
    const acc = map.get(key) ?? {
      ticker: key,
      buyCount: 0,
      recurringBuyCount: 0,
      buyShares: 0,
      buyOutflowCents: 0,
      sellCount: 0,
      sellShares: 0,
      sellProceedsCents: 0,
      dividendCents: 0,
      foreignTaxCents: 0,
      shareReceiveShares: 0,
    };

    const amtCents = t.totalAmount !== null ? toCents(t.totalAmount) : 0;
    if (t.action === "buy") {
      acc.buyCount += 1;
      if (t.isRecurringBuy) acc.recurringBuyCount += 1;
      acc.buyShares = Number((acc.buyShares + (t.quantity ?? 0)).toFixed(6));
      acc.buyOutflowCents += Math.abs(amtCents);
    } else if (t.action === "sell") {
      acc.sellCount += 1;
      acc.sellShares = Number((acc.sellShares + (t.quantity ?? 0)).toFixed(6));
      acc.sellProceedsCents += Math.abs(amtCents);
    } else if (t.action === "dividend") {
      acc.dividendCents += amtCents;
    } else if (t.action === "foreign_tax") {
      acc.foreignTaxCents += amtCents;
    } else if (t.action === "share_receive") {
      acc.shareReceiveShares = Number(
        (acc.shareReceiveShares + (t.quantity ?? 0)).toFixed(6)
      );
    }
    map.set(key, acc);
  }

  return Array.from(map.values())
    .map((v) => ({
      ticker: v.ticker,
      buyCount: v.buyCount,
      recurringBuyCount: v.recurringBuyCount,
      buyShares: v.buyShares,
      buyOutflow: fromCents(v.buyOutflowCents),
      sellCount: v.sellCount,
      sellShares: v.sellShares,
      sellProceeds: fromCents(v.sellProceedsCents),
      grossDividends: fromCents(v.dividendCents),
      foreignTax: fromCents(v.foreignTaxCents),
      netDividends: fromCents(v.dividendCents + v.foreignTaxCents),
      shareReceiveShares: v.shareReceiveShares,
    }))
    .sort((a, b) => b.buyOutflow + b.sellProceeds - (a.buyOutflow + a.sellProceeds));
}

export function buildStructuredExportJson(payload: DashboardPayload) {
  const cfAllNet = computeCashflowAnalytics(payload.cashflow, {
    baselineMode: "all",
    offsetMode: "net",
  });
  const cfBaselineNet = computeCashflowAnalytics(payload.cashflow, {
    baselineMode: "exclude_outlier",
    offsetMode: "net",
  });

  const baselineCatLookup = new Map(
    cfBaselineNet.categoryBreakdown.map((c) => [c.category, c])
  );

  const scopes: PortfolioScope[] = ["vested", "all", "robinhood"];
  const portfolios = Object.fromEntries(
    scopes.map((s) => [
      s,
      computePortfolioAnalytics(payload.positions, payload.trades, s),
    ])
  ) as Record<PortfolioScope, ReturnType<typeof computePortfolioAnalytics>>;

  const redactedNeedsReview = buildRedactedNeedsReviewBreakdown(
    cfAllNet.needsReview.rows
  );
  const tradesByTicker = buildTradesByTickerRollup(payload);
  const liquidAssets = computeLiquidAssetsAnalytics({
    balances: payload.balances,
    positions: payload.positions,
    trades: payload.trades,
    cashflow: payload.cashflow,
  });

  return {
    schemaVersion: "stoa.export.v1.2",
    generatedAt: new Date().toISOString(),
    privacyPolicy: {
      redacted: true,
      note: "Raw merchant descriptions and personal P2P counterparty names are omitted by default.",
    },
    liquidAssetsSummary: {
      liquidAssetsTotal: liquidAssets.liquidAssetsTotal,
      safetyCushionBankTotal: liquidAssets.safetyCushionTotal,
      checkingTotal: liquidAssets.checkingTotal,
      savingsTotal: liquidAssets.savingsTotal,
      latestBankStatementDate: liquidAssets.latestBankStatementDate,
      safetyCushionDeltaVsPrevMonth: liquidAssets.safetyCushionDelta,
      avgMonthlyDailyBaselineNetSpend: liquidAssets.avgMonthlyDailyBaselineSpend,
      safetyCushionCoverageMonths: liquidAssets.safetyCushionCoverageMonths,
      vestedPortfolioTotal: liquidAssets.vestedPortfolioTotal,
      unvestedEquityExcludedFromLiquid: liquidAssets.unvestedEquityTotal,
      allocationSegments: liquidAssets.segments,
      monthlyBankSafetyCushionSeries: liquidAssets.monthlyBalanceSeries,
    },
    dataCoverage: {
      statementMonthRange: {
        minMonth: payload.coverage.minMonth,
        maxMonth: payload.coverage.maxMonth,
      },
      summaryCounts: {
        cashflowFiles: payload.coverage.cashflowFilesCount,
        cashflowRows: payload.coverage.cashflowRowsCount,
        balancesFiles: payload.coverage.balancesFiles.length,
        balancesRows: payload.coverage.balancesRowsCount,
        tradesFiles: payload.coverage.tradesFiles.length,
        tradesRows: payload.coverage.tradesRowsCount,
        positionsFiles: payload.coverage.positionsFiles.length,
        latestPositionsRows: payload.coverage.positionsLatestRowsCount,
        okCells: payload.coverage.totalOk,
        emptyConfirmedCells: payload.coverage.totalEmptyConfirmed,
        unconvertedCells: payload.coverage.totalUnconverted,
        missingCells: payload.coverage.totalMissing,
        notYetIssuedCells: payload.coverage.totalNotYetIssued,
      },
      accountMatrix: payload.coverage.accounts.map((acct) => ({
        accountId: acct.accountId,
        accountLabel: acct.accountLabel,
        firstMonth: acct.firstMonth,
        latestMonth: acct.latestMonth,
        totalRows: acct.totalRows,
        months: Object.fromEntries(
          payload.coverage.months.map((m) => [m, acct.cells[m]?.status ?? "INACTIVE"])
        ),
      })),
      investmentSnapshots: {
        latestAsOfByAccount: payload.coverage.latestAsOfByAccount,
        tradesFiles: payload.coverage.tradesFiles,
        positionsFiles: payload.coverage.positionsFiles,
      },
    },
    cashflowSummary: {
      totals: {
        totalIncome: cfAllNet.totalIncome,
        netSpendAll: cfAllNet.totalSpend,
        grossSpendAll: cfAllNet.totalGrossSpend,
        offsetsAll: cfAllNet.totalOffsets,
        surplusAll: cfAllNet.totalSurplus,
        savingsRateAllPct: cfAllNet.overallSavingsRate,
        netSpendDailyBaselineExOutlier: cfBaselineNet.totalSpend,
        surplusDailyBaselineExOutlier: cfBaselineNet.totalSurplus,
        savingsRateDailyBaselinePct: cfBaselineNet.overallSavingsRate,
        avgMonthlyNetSpendAllCompleteMonths: cfAllNet.avgMonthlySpendFullMonths,
        avgMonthlyNetSpendBaselineCompleteMonths:
          cfBaselineNet.avgMonthlySpendFullMonths,
        completeMonthsCount: cfAllNet.fullMonthsCount,
        tierBreakdownNet: {
          fixed: cfAllNet.fixedTotal,
          variable: cfAllNet.variableTotal,
          outlier: cfAllNet.outlierTotal,
        },
        excludedNonConsumptionFlows: {
          ccPaymentCount: cfAllNet.excludedCcPaymentCount,
          ccPaymentTotal: cfAllNet.excludedCcPaymentTotal,
          investmentTransferCount: cfAllNet.excludedInvestmentTransferCount,
          investmentTransferNet: cfAllNet.excludedInvestmentTransferNet,
        },
      },
      monthlySeries: cfAllNet.monthlySeries.map((pt) => {
        const baseSurplus = round2(pt.income - pt.netSpendBaseline);
        const baseSavingsRate =
          pt.income > 0 ? round2((baseSurplus / pt.income) * 100) : null;
        return {
          month: pt.month,
          isPartialBoundary: pt.isPartialBoundary,
          income: pt.income,
          netSpendAll: pt.netSpendAll,
          grossSpendAll: pt.grossSpend,
          offsetsAll: pt.offsetAmount,
          surplusAll: pt.surplus,
          savingsRateAllPct: pt.savingsRate,
          netSpendDailyBaseline: pt.netSpendBaseline,
          surplusDailyBaseline: baseSurplus,
          savingsRateDailyBaselinePct: baseSavingsRate,
          fixedNet: pt.fixedSpend,
          variableNet: pt.variableSpend,
          outlierNet: pt.outlierSpend,
        };
      }),
      categoryComparison: cfAllNet.categoryBreakdown.map((c) => {
        const baseItem = baselineCatLookup.get(c.category);
        return {
          category: c.category,
          label: CATEGORY_LABELS[c.category] ?? c.category,
          netSpendAll: c.spend,
          grossSpendAll: c.grossSpend,
          offsetsAll: c.offsetAmount,
          shareAllPct: c.sharePct,
          netSpendDailyBaseline: baseItem?.spend ?? 0,
          shareDailyBaselinePct: baseItem?.sharePct ?? 0,
          outlierComponent: c.outlierSpend,
          txCountAll: c.txCount,
        };
      }),
      tripsAndEventsOutliers: cfAllNet.tripEvents,
      pendingTransfersNeedsReviewRedacted: {
        count: cfAllNet.needsReview.count,
        outflowTotal: cfAllNet.needsReview.outflowTotal,
        inflowTotal: cfAllNet.needsReview.inflowTotal,
        netTotal: cfAllNet.needsReview.netTotal,
        byChannel: redactedNeedsReview.byChannel,
        byMonth: redactedNeedsReview.byMonth,
      },
    },
    investmentsSummary: {
      quoteStatus: {
        mode: payload.quoteStatus.mode,
        cacheUpdatedAt: payload.quoteStatus.cacheUpdatedAt,
        liveCount: payload.quoteStatus.liveTickers.length,
        cachedCount: payload.quoteStatus.cachedTickers.length,
        fallbackCount: payload.quoteStatus.fallbackTickers.length,
      },
      scopes: {
        vestedDefault: {
          label: "落袋已归属 (Vested Only - Default)",
          totalMarketValue: portfolios.vested.totalMarketValue,
          equityMarketValue: portfolios.vested.equityMarketValue,
          cashMarketValue: portfolios.vested.cashMarketValue,
          cashWeightPct: portfolios.vested.cashWeightPct,
          etfWeightPct: portfolios.vested.etfWeightPct,
          stockWeightPct: portfolios.vested.stockWeightPct,
          costTrackedBasis: portfolios.vested.totalCostBasis,
          costTrackedUnrealizedPnl: portfolios.vested.totalUnrealizedPnl,
          costTrackedUnrealizedPnlPct: portfolios.vested.totalUnrealizedPnlPct,
          accountAllocations: portfolios.vested.accountAllocations,
        },
        allAssets: {
          label: "全口径资产 (Vested + Unvested)",
          totalMarketValue: portfolios.all.totalMarketValue,
          equityMarketValue: portfolios.all.equityMarketValue,
          cashMarketValue: portfolios.all.cashMarketValue,
          cashWeightPct: portfolios.all.cashWeightPct,
          etfWeightPct: portfolios.all.etfWeightPct,
          stockWeightPct: portfolios.all.stockWeightPct,
          accountAllocations: portfolios.all.accountAllocations,
        },
        robinhoodActive: {
          label: "个人主动账户 (Robinhood Only)",
          totalMarketValue: portfolios.robinhood.totalMarketValue,
          equityMarketValue: portfolios.robinhood.equityMarketValue,
          cashMarketValue: portfolios.robinhood.cashMarketValue,
          cashWeightPct: portfolios.robinhood.cashWeightPct,
          totalCostBasis: portfolios.robinhood.totalCostBasis,
          totalUnrealizedPnl: portfolios.robinhood.totalUnrealizedPnl,
          totalUnrealizedPnlPct: portfolios.robinhood.totalUnrealizedPnlPct,
        },
      },
      holdingsAllScopes: portfolios.all.holdings.map((h) => {
        const vestedMatch = portfolios.vested.holdings.find(
          (vh) => vh.key === h.key
        );
        const rhMatch = portfolios.robinhood.holdings.find(
          (rh) => rh.key === h.key
        );
        return {
          symbol: h.displaySymbol,
          assetClass: h.assetClass,
          accounts: h.accountIds,
          vestingStatus: h.vestingStatus,
          quantity: h.quantity,
          avgCost: h.avgCost,
          unitPrice: h.unitPrice,
          priceSource: h.priceSource,
          marketValue: h.marketValue,
          weightVestedPct: vestedMatch?.weightPct ?? 0,
          weightAllPct: h.weightPct,
          weightRobinhoodPct: rhMatch?.weightPct ?? 0,
          unrealizedPnl: h.unrealizedPnl,
          unrealizedPnlPct: h.unrealizedPnlPct,
          notes: h.notesSummary,
        };
      }),
      tradesAndDividends: {
        overall: portfolios.all.tradesSummary,
        byTicker: tradesByTicker,
      },
    },
    strategyNotesInsights: payload.insights.map((n) => ({
      fileName: n.fileName,
      date: n.date,
      title: n.title,
      markdown: n.content,
    })),
  };
}

export function buildStructuredExportMarkdown(payload: DashboardPayload): string {
  const data = buildStructuredExportJson(payload);
  const lines: string[] = [];

  lines.push("# Stoa 个人财务与投资结构化复盘摘要（AI 深度分析专用 · 默认脱敏）");
  lines.push("");
  lines.push(`- **生成时间**：\`${data.generatedAt}\``);
  lines.push(
    `- **隐私脱敏声明**：已隐藏原始商户流水明细与待确认个人转账（Zelle/汇款）交易对手姓名，仅输出确定性汇总指标与策略笔记原文。`
  );
  lines.push(
    `- **加载数据规模**：现金流 \`${data.dataCoverage.summaryCounts.cashflowRows}\` 条（\`${data.dataCoverage.summaryCounts.cashflowFiles}\` 个文件） · 银行余额快照 \`${data.dataCoverage.summaryCounts.balancesRows}\` 期 · 券商交易 \`${data.dataCoverage.summaryCounts.tradesRows}\` 条 · 最新持仓快照 \`${data.dataCoverage.summaryCounts.latestPositionsRows}\` 行`
  );
  lines.push("");

  // 0. Liquid Assets & Safety Cushion Overview
  const liq = data.liquidAssetsSummary;
  lines.push("## 0. 流动总资产与安全垫概览（Liquid Assets & Safety Cushion）");
  lines.push("");
  lines.push(
    `- **流动总资产（银行安全垫 + 已归属投资组合）**：**${fmtUsd(liq.liquidAssetsTotal)}**（未归属股权 ${fmtUsd(
      liq.unvestedEquityExcludedFromLiquid
    )} 与 401(k)/HSA 退休账户不计入流动资产）`
  );
  lines.push(
    `- **安全垫（银行活期 + 储蓄期末余额，截至 \`${liq.latestBankStatementDate ?? "—"}\`）**：**${fmtUsd(
      liq.safetyCushionBankTotal
    )}**（Checking ${fmtUsd(liq.checkingTotal)} + Savings ${fmtUsd(liq.savingsTotal)}${
      liq.safetyCushionDeltaVsPrevMonth !== null
        ? `，较上期 ${liq.safetyCushionDeltaVsPrevMonth >= 0 ? "+" : ""}${fmtUsd(
            liq.safetyCushionDeltaVsPrevMonth
          )}`
        : ""
    }）`
  );
  lines.push(
    `- **安全垫可覆盖月数**：**${
      liq.safetyCushionCoverageMonths !== null
        ? `${liq.safetyCushionCoverageMonths.toFixed(1)} 个月`
        : "—"
    }**（按完整月度日常基线月均净支出 ${fmtUsd(liq.avgMonthlyDailyBaselineNetSpend)} 测算）`
  );
  lines.push(
    `- **流动资产结构**：${liq.allocationSegments
      .map((s) => `${s.label} ${fmtUsd(s.amount)} (${fmtPct(s.weightPct)})`)
      .join(" · ")}`
  );
  lines.push("");

  // 1. Coverage Matrix
  lines.push("## 1. 账期覆盖度与数据完整性（Coverage Matrix）");
  lines.push("");
  const months = payload.coverage.months;
  if (months.length > 0) {
    lines.push(`| 账户 | ${months.join(" | ")} | 状态统计 |`);
    lines.push(`|---|${months.map(() => ":---:").join("|")}|---|`);
    for (const acct of payload.coverage.accounts) {
      const cells = months.map((m) => {
        const cell = acct.cells[m];
        const st = cell?.status ?? "INACTIVE";
        if (st === "OK") return "OK";
        if (st === "EMPTY_CONFIRMED") return "EMPTY";
        if (st === "NOT_YET_ISSUED") return "NOT_YET_ISSUED";
        if (st === "UNCONVERTED") return "**UNCONVERTED**";
        if (st === "MISSING") return "**MISSING**";
        return "—";
      });
      const issues = [
        acct.missingCount > 0 ? `缺 ${acct.missingCount} 期` : "",
        acct.unconvertedCount > 0 ? `待转 ${acct.unconvertedCount} 期` : "",
      ]
        .filter(Boolean)
        .join(", ");
      const completeLabel =
        acct.notYetIssuedCount > 0
          ? `完整 (${acct.okCount + acct.emptyCount} 期, ${acct.notYetIssuedCount} 期未出账)`
          : `完整 (${acct.okCount + acct.emptyCount} 期)`;
      lines.push(
        `| ${acct.accountLabel} (\`${acct.accountId}\`) | ${cells.join(" | ")} | ${
          issues || completeLabel
        } |`
      );
    }
  }
  lines.push("");
  lines.push("- **投资快照与流水覆盖**：");
  for (const pf of payload.coverage.positionsFiles) {
    lines.push(
      `  - 持仓快照 \`${pf.fileName}\`：快照日 \`${pf.asOfDate}\`（${pf.rowCount} 行${
        pf.isLatestForAccount ? "，当前生效" : "，历史快照"
      }）`
    );
  }
  for (const tf of payload.coverage.tradesFiles) {
    lines.push(
      `  - 交易流水 \`${tf.fileName}\`：区间 \`${tf.dateSpan}\`（去重后加载 ${tf.loadedRowCount} 条）`
    );
  }
  lines.push("");

  // 2. Cashflow Summary
  const cf = data.cashflowSummary;
  lines.push("## 2. 现金流核心摘要（已过滤信用卡还款与投资划转，隔离待确认转账）");
  lines.push("");
  lines.push("### 2.1 全周期核心指标对比");
  lines.push("");
  lines.push("| 指标口径 | 包含全部消费 (All Spend) | 日常基线 (剔除 Outlier: Fixed + Variable) |");
  lines.push("|---|---:|---:|");
  lines.push(`| 累计税后收入 (\`income\`) | ${fmtUsd(cf.totals.totalIncome)} | ${fmtUsd(cf.totals.totalIncome)} |`);
  lines.push(
    `| 累计净支出（按到账月冲减报销/退款/回款） | ${fmtUsd(cf.totals.netSpendAll)} | ${fmtUsd(
      cf.totals.netSpendDailyBaselineExOutlier
    )} |`
  );
  lines.push(`| 累计净结余 | ${fmtUsd(cf.totals.surplusAll)} | ${fmtUsd(cf.totals.surplusDailyBaselineExOutlier)} |`);
  lines.push(
    `| 整体储蓄率 | ${fmtPct(cf.totals.savingsRateAllPct)} | ${fmtPct(
      cf.totals.savingsRateDailyBaselinePct
    )} |`
  );
  lines.push(
    `| 完整月度月均净支出（共 ${cf.totals.completeMonthsCount} 个完整收入月） | ${fmtUsd(
      cf.totals.avgMonthlyNetSpendAllCompleteMonths
    )} | ${fmtUsd(cf.totals.avgMonthlyNetSpendBaselineCompleteMonths)} |`
  );
  lines.push("");
  lines.push(
    `- **毛支出与冲减拆解（全消费口径）**：毛支出 ${fmtUsd(
      cf.totals.grossSpendAll
    )}，信用卡报销/退款/AA 回款合计冲减 **-${fmtUsd(cf.totals.offsetsAll)}**，净支出 ${fmtUsd(
      cf.totals.netSpendAll
    )}。`
  );
  lines.push(
    `- **三层支出结构（净额）**：固定支出 (\`fixed\`) ${fmtUsd(
      cf.totals.tierBreakdownNet.fixed
    )} · 日常弹性 (\`variable\`) ${fmtUsd(
      cf.totals.tierBreakdownNet.variable
    )} · 偶发/旅行/年费大额 (\`outlier\`) ${fmtUsd(cf.totals.tierBreakdownNet.outlier)}。`
  );
  lines.push(
    `- **已自动排除的非消费资金流**：信用卡还款 (\`cc_payment\`) ${cf.totals.excludedNonConsumptionFlows.ccPaymentCount} 笔共 ${fmtUsd(
      cf.totals.excludedNonConsumptionFlows.ccPaymentTotal
    )}；投资资金净划转 (\`investment_transfer\`) ${cf.totals.excludedNonConsumptionFlows.investmentTransferCount} 笔净额 ${fmtUsd(
      cf.totals.excludedNonConsumptionFlows.investmentTransferNet
    )}。`
  );
  lines.push("");

  lines.push("### 2.2 月度收支与储蓄率趋势（按交易/到账月 `YYYY-MM`）");
  lines.push("");
  lines.push(
    "| 月份 | 收入 (`income`) | 全口径净支出 | 全口径结余 | 全口径储蓄率 | 日常基线净支出 (剔除 Outlier) | 日常基线储蓄率 | 备注 |"
  );
  lines.push("|---|---:|---:|---:|---:|---:|---:|---|");
  for (const m of cf.monthlySeries) {
    lines.push(
      `| \`${m.month}\` | ${fmtUsd(m.income)} | ${fmtUsd(m.netSpendAll)} | ${fmtUsd(
        m.surplusAll
      )} | ${fmtPct(m.savingsRateAllPct)} | ${fmtUsd(m.netSpendDailyBaseline)} | ${fmtPct(
        m.savingsRateDailyBaselinePct
      )} | ${m.isPartialBoundary ? "账期首尾跨月（非完整自然月）" : "完整月"} |`
    );
  }
  lines.push("");

  lines.push("### 2.3 消费分类汇总（全口径 vs 剔除 Outlier 日常基线，均按到账月净额冲减）");
  lines.push("");
  lines.push(
    "| 分类 | 全口径净支出 | 全口径占比 | 毛支出 | 报销/退款/回款冲减 | 日常基线净支出 | 日常基线占比 | Outlier 部分 |"
  );
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|");
  for (const c of cf.categoryComparison) {
    lines.push(
      `| ${c.label} (\`${c.category}\`) | ${fmtUsd(c.netSpendAll)} | ${fmtPct(
        c.shareAllPct
      )} | ${fmtUsd(c.grossSpendAll)} | ${fmtUsd(c.offsetsAll)} | ${fmtUsd(
        c.netSpendDailyBaseline
      )} | ${fmtPct(c.shareDailyBaselinePct)} | ${fmtUsd(c.outlierComponent)} |`
    );
  }
  lines.push("");

  if (cf.tripsAndEventsOutliers.length > 0) {
    lines.push("### 2.4 旅行与专项事件支出汇总（`trip_or_event`）");
    lines.push("");
    lines.push("| 事件标签 | 净支出 | 毛支出 | 笔数 |");
    lines.push("|---|---:|---:|---:|");
    for (const t of cf.tripsAndEventsOutliers) {
      lines.push(
        `| \`${t.tripOrEvent}\` | ${fmtUsd(t.netSpend)} | ${fmtUsd(t.grossSpend)} | ${t.txCount} |`
      );
    }
    lines.push("");
  }

  const nr = cf.pendingTransfersNeedsReviewRedacted;
  lines.push("### 2.5 待确认转账隔离池摘要（`status = needs_review`，已脱敏）");
  lines.push("");
  lines.push(
    `- **隔离笔数与金额**：共 **${nr.count} 笔**（总转出 ${fmtUsd(
      nr.outflowTotal
    )}，总转入 ${fmtUsd(nr.inflowTotal)}，净变动 ${fmtUsd(
      nr.netTotal
    )}），未计入上方消费支出。`
  );
  for (const ch of nr.byChannel) {
    lines.push(
      `  - 渠道类型 \`${ch.channel}\`：${ch.count} 笔，转出 ${fmtUsd(
        ch.outflow
      )}，转入 ${fmtUsd(ch.inflow)}，净额 ${fmtUsd(ch.netTotal)}`
    );
  }
  lines.push("");

  // 3. Investments Summary
  const inv = data.investmentsSummary;
  lines.push("## 3. 投资组合全景摘要（三口径估值与交易统计）");
  lines.push("");
  lines.push(
    `- **行情估值状态**：模式 \`${inv.quoteStatus.mode}\`，缓存更新时间 \`${
      inv.quoteStatus.cacheUpdatedAt ?? "N/A"
    }\`（实时拉取 ${inv.quoteStatus.liveCount} · 本地缓存 ${inv.quoteStatus.cachedCount} · 快照/成本回退 ${
      inv.quoteStatus.fallbackCount
    }）。`
  );
  lines.push("");
  lines.push("### 3.1 三口径总览对比");
  lines.push("");
  lines.push("| 资产口径 | 总市值 | 权益市值 (Stock+ETF) | 现金余额 | 现金占比 | ETF 占比 | 个股占比 | 含成本持仓浮盈亏 |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|");
  const vScope = inv.scopes.vestedDefault;
  const aScope = inv.scopes.allAssets;
  const rScope = inv.scopes.robinhoodActive;
  lines.push(
    `| **1. 落袋已归属 (默认 Vested)** | **${fmtUsd(vScope.totalMarketValue)}** | ${fmtUsd(
      vScope.equityMarketValue
    )} | ${fmtUsd(vScope.cashMarketValue)} | ${fmtPct(vScope.cashWeightPct)} | ${fmtPct(
      vScope.etfWeightPct
    )} | ${fmtPct(vScope.stockWeightPct)} | ${fmtUsd(
      vScope.costTrackedUnrealizedPnl
    )} (${fmtPct(vScope.costTrackedUnrealizedPnlPct)}) |`
  );
  lines.push(
    `| 2. 全口径资产 (含 Unvested) | ${fmtUsd(aScope.totalMarketValue)} | ${fmtUsd(
      aScope.equityMarketValue
    )} | ${fmtUsd(aScope.cashMarketValue)} | ${fmtPct(aScope.cashWeightPct)} | ${fmtPct(
      aScope.etfWeightPct
    )} | ${fmtPct(aScope.stockWeightPct)} | — |`
  );
  lines.push(
    `| 3. 个人主动账户 (Robinhood) | ${fmtUsd(rScope.totalMarketValue)} | ${fmtUsd(
      rScope.equityMarketValue
    )} | ${fmtUsd(rScope.cashMarketValue)} | ${fmtPct(rScope.cashWeightPct)} | — | — | ${fmtUsd(
      rScope.totalUnrealizedPnl
    )} (${fmtPct(rScope.totalUnrealizedPnlPct)}) |`
  );
  lines.push("");

  lines.push("### 3.2 持仓明细与三口径权重表");
  lines.push("");
  lines.push(
    "| 标的 | 类别 | 账户 | 归属状态 | 数量 | 均价成本 | 现价/估值价 | 价格来源 | 市值 | 落袋权重 | 全口径权重 | 主动账户权重 | 浮盈亏 | 备注 |"
  );
  lines.push("|---|---|---|---|---:|---:|---:|---|---:|---:|---:|---:|---:|---|");
  for (const h of inv.holdingsAllScopes) {
    const pnlText =
      h.unrealizedPnl !== null
        ? `${fmtUsd(h.unrealizedPnl)} (${fmtPct(h.unrealizedPnlPct)})`
        : "—";
    lines.push(
      `| **${h.symbol}** | \`${h.assetClass}\` | \`${h.accounts.join(",")}\` | \`${
        h.vestingStatus
      }\` | ${h.quantity ?? "—"} | ${fmtUsd(h.avgCost)} | ${fmtUsd(
        h.unitPrice
      )} | \`${h.priceSource}\` | ${fmtUsd(h.marketValue)} | ${fmtPct(
        h.weightVestedPct
      )} | ${fmtPct(h.weightAllPct)} | ${fmtPct(
        h.weightRobinhoodPct
      )} | ${pnlText} | ${h.notes || "—"} |`
    );
  }
  lines.push("");

  const tr = inv.tradesAndDividends.overall;
  lines.push("### 3.3 交易活动与分红/预扣税汇总");
  lines.push("");
  lines.push(
    `- **统计区间**：\`${tr.minDate ?? "—"}\` 至 \`${tr.maxDate ?? "—"}\`（共 ${tr.totalRows} 条去重后记录）`
  );
  lines.push(
    `- **买入累计**：${tr.buyCount} 笔共投入 **${fmtUsd(
      tr.buyTotalOutflow
    )}**（其中自动定投 \`Recurring Buy\` ${tr.recurringBuyCount} 笔共 ${fmtUsd(
      tr.recurringBuyOutflow
    )}）`
  );
  lines.push(
    `- **卖出累计**：${tr.sellCount} 笔共回笼 **${fmtUsd(tr.sellTotalProceeds)}**`
  );
  lines.push(
    `- **分红与税务**：毛分红 ${tr.dividendCount} 笔共 ${fmtUsd(
      tr.grossDividends
    )}，海外股息预扣税 (\`foreign_tax\`) ${tr.foreignTaxCount} 笔 ${fmtUsd(
      tr.foreignTaxTotal
    )}，**税后净分红 ${fmtUsd(tr.netDividends)}**`
  );
  lines.push("");
  lines.push("| 标的 | 买入笔数 (含定投) | 买入股数 | 买入总额 | 卖出股数 | 卖出回笼 | 税前分红 | 预扣税 | 净分红 |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|---:|---:|");
  for (const item of inv.tradesAndDividends.byTicker) {
    lines.push(
      `| **${item.ticker}** | ${item.buyCount} (${item.recurringBuyCount}) | ${
        item.buyShares || "—"
      } | ${fmtUsd(item.buyOutflow)} | ${item.sellShares || "—"} | ${fmtUsd(
        item.sellProceeds
      )} | ${fmtUsd(item.grossDividends)} | ${fmtUsd(item.foreignTax)} | ${fmtUsd(
        item.netDividends
      )} |`
    );
  }
  lines.push("");

  // 4. Strategy Notes Verbatim
  lines.push("## 4. 投资策略与主观复盘笔记原文（`notes/insights/`）");
  lines.push("");
  if (data.strategyNotesInsights.length === 0) {
    lines.push("_暂无策略笔记。_");
  } else {
    for (const note of data.strategyNotesInsights) {
      lines.push(`### 📄 \`${note.fileName}\``);
      lines.push("");
      lines.push(note.markdown);
      lines.push("");
    }
  }

  return lines.join("\n") + "\n";
}

export function formatExportTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export interface ExportArtifact {
  fileName: string;
  mimeType: string;
  content: string;
}

/**
 * Pure browser-compatible export generator (zero node:fs dependency).
 */
export function generateExportArtifact(
  payload: DashboardPayload,
  options: { format: "md" | "json"; now?: Date }
): ExportArtifact {
  const ts = formatExportTimestamp(options.now);
  const ext = options.format === "json" ? "json" : "md";
  const fileName = `stoa_review__${ts}.${ext}`;
  const mimeType =
    options.format === "json"
      ? "application/json;charset=utf-8"
      : "text/markdown;charset=utf-8";

  const content =
    options.format === "json"
      ? JSON.stringify(buildStructuredExportJson(payload), null, 2) + "\n"
      : buildStructuredExportMarkdown(payload);

  return {
    fileName,
    mimeType,
    content,
  };
}

/**
 * Triggers a local file download in desktop or mobile (iOS Safari / PWA) browsers.
 */
export function triggerBrowserDownload(artifact: ExportArtifact): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const blob = new Blob([artifact.content], { type: artifact.mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = artifact.fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
