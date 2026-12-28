"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  computeCashflowAnalytics,
  computeLiquidAssetsAnalytics,
  computePortfolioAnalytics,
} from "@/lib/analytics";
import {
  formatMonthsCoverage,
  formatPercent,
  formatTimestampShort,
} from "@/lib/format";
import {
  CashflowCategory,
  DashboardPayload,
  formatAccountLabel,
  LedgerTierFilter,
  TRADE_ACTION_LABELS,
} from "@/lib/types";
import { useWorkbench } from "./WorkbenchContext";
import {
  CHART_TIME_WINDOW_OPTIONS,
  HelpTip,
  SegmentedTabs,
  sliceByChartTimeWindow,
  useChartTimeWindow,
} from "./ui/WorkbenchPrimitives";

interface OverviewSectionProps {
  data: DashboardPayload;
  isRefreshingQuotes: boolean;
  onRefreshQuotes: () => void;
  onDrillToCashflowCategory: (
    category: CashflowCategory,
    tier?: LedgerTierFilter
  ) => void;
  onNavigateCashflow: (subTab?: "overview" | "transactions", openNeedsReview?: boolean) => void;
  onNavigateInvestments: (subTab?: "holdings" | "trades" | "notes") => void;
  onOpenDataHealth: () => void;
}

export function OverviewSection({
  data,
  isRefreshingQuotes,
  onRefreshQuotes,
  onDrillToCashflowCategory,
  onNavigateCashflow,
  onNavigateInvestments,
  onOpenDataHealth,
}: OverviewSectionProps) {
  const { privacyHidden, money, shares, chartPalette } = useWorkbench();
  const [chartScope, setChartScope] = useState<"baseline" | "all">("all");
  const [chartTimeWindow, setChartTimeWindow] = useChartTimeWindow();

  const liquid = useMemo(
    () =>
      computeLiquidAssetsAnalytics({
        balances: data.balances,
        positions: data.positions,
        trades: data.trades,
        cashflow: data.cashflow,
      }),
    [data.balances, data.positions, data.trades, data.cashflow]
  );

  const cfBaseline = useMemo(
    () =>
      computeCashflowAnalytics(data.cashflow, {
        baselineMode: "exclude_outlier",
        offsetMode: "net",
      }),
    [data.cashflow]
  );

  const cfAll = useMemo(
    () =>
      computeCashflowAnalytics(data.cashflow, {
        baselineMode: "all",
        offsetMode: "net",
      }),
    [data.cashflow]
  );

  const vestedPortfolio = useMemo(
    () => computePortfolioAnalytics(data.positions, data.trades, "vested"),
    [data.positions, data.trades]
  );

  const activeCf = chartScope === "baseline" ? cfBaseline : cfAll;

  // Complete-month savings rate for KPI Card 3 ("近 N 月储蓄率")
  const completeMonthsStats = useMemo(() => {
    const completeBaseline = cfBaseline.monthlySeries.filter(
      (m) => !m.isPartialBoundary && m.income > 0
    );
    const completeAll = cfAll.monthlySeries.filter(
      (m) => !m.isPartialBoundary && m.income > 0
    );

    const basisB =
      completeBaseline.length > 0 ? completeBaseline : cfBaseline.monthlySeries;
    const basisA = completeAll.length > 0 ? completeAll : cfAll.monthlySeries;

    const incB = basisB.reduce((s, m) => s + m.income, 0);
    const spdB = basisB.reduce((s, m) => s + m.spend, 0);
    const rateBaseline = incB > 0 ? ((incB - spdB) / incB) * 100 : null;

    const incA = basisA.reduce((s, m) => s + m.income, 0);
    const spdA = basisA.reduce((s, m) => s + m.spend, 0);
    const rateAll = incA > 0 ? ((incA - spdA) / incA) * 100 : null;

    return {
      monthsCount: basisB.length,
      rateBaseline,
      rateAll,
      surplusBaseline: incB - spdB,
      surplusAll: incA - spdA,
    };
  }, [cfBaseline.monthlySeries, cfAll.monthlySeries]);

  const chartData = useMemo(
    () =>
      sliceByChartTimeWindow(activeCf.monthlySeries, chartTimeWindow).map(
        (pt) => ({
          ...pt,
          shortMonth: pt.month.slice(2), // e.g., 26-01
          displayMonth: pt.isPartialBoundary
            ? `${pt.month.slice(5)}月*`
            : `${pt.month.slice(5)}月`,
        })
      ),
    [activeCf.monthlySeries, chartTimeWindow]
  );

  const topCategories = useMemo(
    () => activeCf.categoryBreakdown.filter((c) => c.spend > 0).slice(0, 5),
    [activeCf.categoryBreakdown]
  );
  const maxTopCatSpend = Math.max(
    1,
    ...topCategories.map((c) => Math.max(0, c.spend))
  );

  const recentTrades = useMemo(() => data.trades.slice(0, 5), [data.trades]);

  const baselineShareOfAllPct =
    cfAll.avgMonthlySpendFullMonths > 0
      ? (cfBaseline.avgMonthlySpendFullMonths /
          cfAll.avgMonthlySpendFullMonths) *
        100
      : null;

  const fixedPlusVar = cfBaseline.fixedTotal + cfBaseline.variableTotal;
  const fixedSharePct =
    fixedPlusVar > 0 ? (cfBaseline.fixedTotal / fixedPlusVar) * 100 : 0;

  const gapCount =
    data.coverage.totalMissing + data.coverage.totalUnconverted;
  const needsReviewCount = cfAll.needsReview.count;

  const segmentColor = (
    id: "safety_cushion" | "etf" | "stock" | "brokerage_cash"
  ) => {
    switch (id) {
      case "safety_cushion":
        return chartPalette.cushion;
      case "etf":
        return chartPalette.etf;
      case "stock":
        return chartPalette.stock;
      case "brokerage_cash":
        return chartPalette.cash;
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-xl font-semibold tracking-tight sm:text-2xl"
            style={{ color: "var(--text-primary)" }}
          >
            财务概览
          </h1>
          <p
            className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums"
            style={{ color: "var(--text-muted)" }}
          >
            {data.coverage.minMonth && data.coverage.maxMonth && (
              <span>
                账期 {data.coverage.minMonth} 至 {data.coverage.maxMonth}
              </span>
            )}
            {liquid.latestBankStatementDate && (
              <>
                <span>·</span>
                <span>安全垫截至 {liquid.latestBankStatementDate}</span>
              </>
            )}
            <span>·</span>
            <span>
              行情 {formatTimestampShort(data.quoteStatus.cacheUpdatedAt)}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefreshQuotes}
            disabled={isRefreshingQuotes}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
              color: "var(--text-secondary)",
            }}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                isRefreshingQuotes ? "animate-spin" : ""
              }`}
            />
            <span>{isRefreshingQuotes ? "同步中..." : "刷新行情"}</span>
          </button>
        </div>
      </div>

      {/* Subtle Operational Notice Strip (only if gaps or pending transfers exist) */}
      {(needsReviewCount > 0 || gapCount > 0) && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-default)",
            color: "var(--text-secondary)",
          }}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {needsReviewCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigateCashflow("overview", true)}
                className="inline-flex items-center gap-1.5 text-left transition-opacity hover:opacity-85"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--warning-text)" }}
                />
                <span>
                  有{" "}
                  <strong
                    className="tabular-nums font-semibold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {needsReviewCount} 笔
                  </strong>{" "}
                  待确认转账已从日常支出隔离
                </span>
                <span
                  className="font-medium underline underline-offset-2"
                  style={{ color: "var(--warning-text)" }}
                >
                  查看核对
                </span>
              </button>
            )}

            {gapCount > 0 && (
              <button
                type="button"
                onClick={onOpenDataHealth}
                className="inline-flex items-center gap-1.5 text-left transition-opacity hover:opacity-85"
              >
                <ShieldAlert
                  className="h-3.5 w-3.5"
                  style={{ color: "var(--negative-text)" }}
                />
                <span>
                  检测到{" "}
                  <strong
                    className="tabular-nums font-semibold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {gapCount} 项
                  </strong>{" "}
                  账期缺失或待转换账单
                </span>
                <span
                  className="font-medium underline underline-offset-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  数据健康
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          Layout B: 3 Core KPI Cards
          1. 流动总资产 (+ 安全垫可覆盖月数)
          2. 月均日常支出 (日常基线 vs 含偶发)
          3. 近 N 月储蓄率 (日常基线 vs 含偶发)
         ==================================================================== */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        {/* Card 1: Liquid Assets & Safety Cushion */}
        <div className="stoa-card flex flex-col justify-between p-4 sm:p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span
                  className="text-xs font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  流动总资产
                </span>
                <HelpTip label="流动总资产与安全垫口径说明">
                  <div className="space-y-1.5">
                    <div
                      className="font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      流动总资产 = 安全垫 + 已归属投资组合
                    </div>
                    <p>
                      <strong>安全垫</strong>：银行活期与储蓄账户最新期末余额（不含券商现金），直接对应日常账单兑付能力。
                    </p>
                    <p>
                      <strong>安全垫可覆盖月数</strong>：安全垫 ÷
                      完整月度日常基线月均净支出。
                    </p>
                    <p style={{ color: "var(--text-muted)" }}>
                      边界：未归属公司股权及 401(k) / HSA 等非流动退休账户不计入此项。
                    </p>
                  </div>
                </HelpTip>
              </div>
              <span
                className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 tabular-nums text-[11px] font-medium"
                style={{
                  backgroundColor: "var(--positive-bg)",
                  borderColor: "var(--positive-border)",
                  color: "var(--positive-text)",
                }}
              >
                <ShieldCheck className="h-3 w-3" />
                <span>
                  安全垫{" "}
                  {formatMonthsCoverage(liquid.safetyCushionCoverageMonths)}
                </span>
              </span>
            </div>

            <div
              className="mt-2.5 tabular-nums text-2xl font-semibold tracking-tight sm:text-[28px]"
              style={{ color: "var(--text-primary)" }}
            >
              {money(liquid.liquidAssetsTotal)}
            </div>
          </div>

          <div
            className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs tabular-nums"
            style={{
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            <span>
              安全垫 {money(liquid.safetyCushionTotal)}{" "}
              <span style={{ color: "var(--text-muted)" }}>
                ({formatPercent(liquid.safetyCushionWeightPct)})
              </span>
            </span>
            <span>
              已归属组合{" "}
              <span style={{ color: "var(--text-muted)" }}>
                {formatPercent(liquid.vestedPortfolioWeightPct)}
              </span>
            </span>
          </div>
        </div>

        {/* Card 2: Monthly Average Daily Spend */}
        <div className="stoa-card flex flex-col justify-between p-4 sm:p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span
                  className="text-xs font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  月均日常支出
                </span>
                <HelpTip label="月均日常支出口径说明">
                  <div className="space-y-1.5">
                    <div
                      className="font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      日常基线净支出（剔除偶发项）
                    </div>
                    <p>
                      基于 {cfBaseline.fullMonthsCount}{" "}
                      个完整收入月测算每月固定与日常弹性支出均值，已按到账月扣减信用卡报销、商户退款与朋友分摊回款。
                    </p>
                    <p style={{ color: "var(--text-muted)" }}>
                      旅行专项、信用卡年费、半年/年度保险与单笔一次性大件归为偶发支出，在下方提供对照。
                    </p>
                  </div>
                </HelpTip>
              </div>
              <span
                className="text-[11px] tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                {cfBaseline.fullMonthsCount} 个完整月均值
              </span>
            </div>

            <div className="mt-2.5 flex items-baseline gap-1.5">
              <span
                className="tabular-nums text-2xl font-semibold tracking-tight sm:text-[28px]"
                style={{ color: "var(--text-primary)" }}
              >
                {money(cfBaseline.avgMonthlySpendFullMonths)}
              </span>
              <span
                className="text-xs font-normal"
                style={{ color: "var(--text-muted)" }}
              >
                / 月
              </span>
            </div>
          </div>

          <div
            className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs tabular-nums"
            style={{
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            <span>
              含偶发 {money(cfAll.avgMonthlySpendFullMonths)}/月
              {baselineShareOfAllPct !== null && (
                <span style={{ color: "var(--text-muted)" }}>
                  {" "}
                  (日常占 {formatPercent(baselineShareOfAllPct, { digits: 0 })})
                </span>
              )}
            </span>
            <span style={{ color: "var(--text-muted)" }}>
              固定 {formatPercent(fixedSharePct, { digits: 0 })} · 弹性{" "}
              {formatPercent(100 - fixedSharePct, { digits: 0 })}
            </span>
          </div>
        </div>

        {/* Card 3: Savings Rate */}
        <div className="stoa-card flex flex-col justify-between p-4 sm:p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span
                  className="text-xs font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  近 {completeMonthsStats.monthsCount} 月储蓄率
                </span>
                <HelpTip label="储蓄率计算说明" align="right">
                  <div className="space-y-1.5">
                    <div
                      className="font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      储蓄率 = (税后收入 − 净支出) ÷ 税后收入
                    </div>
                    <p>
                      主数字展示<strong>真实全口径储蓄率</strong>
                      （包含旅行、年费与年度保险等偶发大额消费），反映资金池的实际净留存能力；下方同步列出剔除偶发大额后的<strong>日常基线储蓄率</strong>供对照。
                    </p>
                  </div>
                </HelpTip>
              </div>
              <span
                className="rounded-md px-2 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  color: "var(--text-secondary)",
                }}
              >
                全部消费
              </span>
            </div>

            <div
              className="mt-2.5 tabular-nums text-2xl font-semibold tracking-tight sm:text-[28px]"
              style={{ color: "var(--positive-text)" }}
            >
              {formatPercent(completeMonthsStats.rateAll)}
            </div>
          </div>

          <div
            className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs tabular-nums"
            style={{
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            <span>
              不含偶发基线{" "}
              <strong
                className="font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {formatPercent(completeMonthsStats.rateBaseline)}
              </strong>
            </span>
            <span style={{ color: "var(--text-muted)" }}>
              累计结余 {money(cfAll.totalSurplus, { showPlus: true })}
            </span>
          </div>
        </div>
      </div>

      {/* ====================================================================
          100% Liquid Assets Structure Bar
         ==================================================================== */}
      <div className="stoa-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2
              className="text-sm font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              流动资产结构
            </h2>
            <span
              className="text-xs tabular-nums"
              style={{ color: "var(--text-muted)" }}
            >
              安全垫 + 已归属组合 = 100%
            </span>
          </div>

          <button
            type="button"
            onClick={() => onNavigateInvestments("holdings")}
            className="inline-flex items-center gap-1 text-xs font-medium transition-opacity hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            <span>持仓详情</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* 100% Stacked Horizontal Bar */}
        <div
          className="mt-3 flex h-3 w-full overflow-hidden rounded-full p-0.5"
          style={{ backgroundColor: "var(--bg-subtle)" }}
        >
          {liquid.segments.map((seg) =>
            seg.weightPct > 0 ? (
              <div
                key={seg.id}
                style={{
                  width: `${seg.weightPct}%`,
                  backgroundColor: segmentColor(seg.id),
                }}
                className="h-full first:rounded-l-full last:rounded-r-full transition-all"
                title={`${seg.label}: ${formatPercent(seg.weightPct)}`}
              />
            ) : null
          )}
        </div>

        {/* Segment Legend Grid */}
        <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {liquid.segments.map((seg) => (
            <div
              key={seg.id}
              className="rounded-lg border px-3 py-2"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <div className="flex items-center justify-between gap-1.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: segmentColor(seg.id) }}
                  />
                  <span style={{ color: "var(--text-primary)" }}>
                    {seg.label}
                  </span>
                </span>
                <span
                  className="font-mono-num font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  {formatPercent(seg.weightPct)}
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1 text-[11px] tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>
                  {seg.sublabel}
                </span>
                <span
                  className="font-mono-num"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {money(seg.amount, { compact: true })}
                </span>
              </div>
            </div>
          ))}
        </div>

        {liquid.unvestedEquityTotal > 0 && (
          <div
            className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]"
            style={{ color: "var(--text-muted)" }}
          >
            <span>
              注：另有未归属公司股权{" "}
              <span className="font-mono-num">
                {money(liquid.unvestedEquityTotal)}
              </span>{" "}
              未计入上方流动总资产（可在投资组合切换「全口径」查看）。
            </span>
            {liquid.safetyCushionDelta !== null && (
              <span className="tabular-nums">
                本期安全垫变动{" "}
                <strong
                  style={{
                    color:
                      liquid.safetyCushionDelta >= 0
                        ? "var(--positive-text)"
                        : "var(--negative-text)",
                  }}
                >
                  {money(liquid.safetyCushionDelta, { showPlus: true })}
                </strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* ====================================================================
          Monthly Income vs Spend Dual-Bar Chart + Monthly Savings Rate Strip
         ==================================================================== */}
      <div className="stoa-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <h2
                className="text-sm font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                月度收支趋势
              </h2>
              <HelpTip label="月度收支图说明">
                按实际交易与工资到账月汇总。首尾带{" "}
                <code className="font-mono-num">*</code>{" "}
                的月份受账单跨月结账日影响，可能仅包含半个月流水，计算月均指标时已自动识别。
              </HelpTip>
            </div>
            <p className="mt-0.5 text-xs" style={{ color: "var(--text-muted)" }}>
              松石绿为税后收入，深岩灰为净支出；下方展示当月储蓄率
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedTabs
              size="sm"
              value={chartTimeWindow}
              onChange={setChartTimeWindow}
              options={CHART_TIME_WINDOW_OPTIONS}
            />
            <SegmentedTabs
              size="sm"
              value={chartScope}
              onChange={setChartScope}
              options={[
                { id: "all", label: "全部消费" },
                { id: "baseline", label: "日常基线" },
              ]}
            />
            <button
              type="button"
              onClick={() => onNavigateCashflow("overview")}
              className="hidden items-center gap-1 text-xs font-medium transition-opacity hover:opacity-80 sm:inline-flex"
              style={{ color: "var(--text-secondary)" }}
            >
              <span>深度分析</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-4 h-56 w-full sm:h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{
                top: 8,
                right: 8,
                left: privacyHidden ? 4 : 0,
                bottom: 0,
              }}
              barGap={4}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={chartPalette.grid}
                vertical={false}
              />
              <XAxis
                dataKey="displayMonth"
                tick={{ fontSize: 11, fill: chartPalette.axis }}
                axisLine={{ stroke: chartPalette.grid }}
                tickLine={false}
              />
              <YAxis
                hide={privacyHidden}
                width={46}
                tick={{ fontSize: 11, fill: chartPalette.axis }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
              />
              <Tooltip
                cursor={{ fill: "var(--bg-subtle)", opacity: 0.55 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0].payload as (typeof chartData)[number];
                  const spendRatio =
                    pt.income > 0
                      ? ((pt.spend / pt.income) * 100).toFixed(1)
                      : null;
                  return (
                    <div
                      className="stoa-card-elevated rounded-lg p-3 text-xs tabular-nums"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <div
                        className="mb-1.5 flex items-center justify-between gap-4 border-b pb-1 font-semibold"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <span className="font-mono-num">{pt.month}</span>
                        {pt.isPartialBoundary && (
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-normal"
                            style={{
                              backgroundColor: "var(--bg-subtle)",
                              color: "var(--text-muted)",
                            }}
                          >
                            跨期部分月
                          </span>
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between gap-6">
                          <span style={{ color: "var(--text-secondary)" }}>
                            税后收入
                          </span>
                          <span
                            className="font-mono-num font-medium"
                            style={{ color: "var(--positive-text)" }}
                          >
                            {money(pt.income)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-6">
                          <span style={{ color: "var(--text-secondary)" }}>
                            {chartScope === "baseline"
                              ? "日常基线净支出"
                              : "全口径净支出"}
                          </span>
                          <span className="font-mono-num font-medium">
                            {money(pt.spend)}
                          </span>
                        </div>
                        {!privacyHidden && (
                          <div className="flex justify-between gap-6">
                            <span style={{ color: "var(--text-secondary)" }}>
                              当月结余
                            </span>
                            <span
                              className="font-mono-num font-semibold"
                              style={{
                                color:
                                  pt.surplus >= 0
                                    ? "var(--positive-text)"
                                    : "var(--negative-text)",
                              }}
                            >
                              {money(pt.surplus, { showPlus: true })}
                            </span>
                          </div>
                        )}
                        <div
                          className="flex justify-between gap-6 border-t pt-1"
                          style={{ borderColor: "var(--border-subtle)" }}
                        >
                          <span style={{ color: "var(--text-secondary)" }}>
                            当月储蓄率
                          </span>
                          <span className="font-mono-num font-semibold">
                            {pt.savingsRate !== null
                              ? formatPercent(pt.savingsRate)
                              : "—"}
                          </span>
                        </div>
                        {privacyHidden && spendRatio !== null && (
                          <div className="flex justify-between gap-6">
                            <span style={{ color: "var(--text-muted)" }}>
                              支出占收入比
                            </span>
                            <span
                              className="font-mono-num"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {spendRatio}%
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="income"
                name="税后收入"
                fill={chartPalette.income}
                radius={[3, 3, 0, 0]}
                maxBarSize={22}
              />
              <Bar
                dataKey="spend"
                name="净支出"
                fill={chartPalette.spend}
                radius={[3, 3, 0, 0]}
                maxBarSize={22}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Monthly Savings Rate Strip Below Chart */}
        <div
          className="mt-3 border-t pt-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span style={{ color: "var(--text-muted)" }}>各月储蓄率</span>
            <span style={{ color: "var(--text-muted)" }}>
              {chartScope === "baseline" ? "日常基线口径" : "含偶发全口径"}
            </span>
          </div>
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
            {chartData.map((pt) => {
              const rate = pt.savingsRate;
              const isHigh = rate !== null && rate >= 50;
              const isNeg = rate !== null && rate < 0;
              return (
                <div
                  key={pt.month}
                  className="flex min-w-[54px] flex-1 flex-col items-center rounded-md border px-1.5 py-1 text-center tabular-nums"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <span
                    className="text-[10px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {pt.displayMonth}
                  </span>
                  <span
                    className="mt-0.5 font-mono-num text-[11px] font-semibold"
                    style={{
                      color:
                        rate === null
                          ? "var(--text-muted)"
                          : isNeg
                          ? "var(--negative-text)"
                          : isHigh
                          ? "var(--positive-text)"
                          : "var(--text-primary)",
                    }}
                  >
                    {rate !== null ? formatPercent(rate, { digits: 0 }) : "—"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ====================================================================
          Bottom Dual Drill-Down Panels: Top Spend Categories & Recent Investing
         ==================================================================== */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Top 5 Spend Categories Drill-down */}
        <div className="stoa-card p-4 sm:p-5 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                className="text-sm font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                主要消费去向
              </h2>
              <p
                className="mt-0.5 text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                {chartScope === "baseline" ? "日常基线" : "全口径"}前 5
                大支出分类，点击可直达流水明细
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateCashflow("transactions")}
              className="inline-flex items-center gap-1 text-xs font-medium transition-opacity hover:opacity-80"
              style={{ color: "var(--text-secondary)" }}
            >
              <span>全部流水</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3.5 space-y-2">
            {topCategories.map((cat) => {
              const widthPct = Math.max(
                3,
                Math.min(100, (cat.spend / maxTopCatSpend) * 100)
              );
              return (
                <button
                  key={cat.category}
                  type="button"
                  onClick={() =>
                    onDrillToCashflowCategory(
                      cat.category,
                      chartScope === "baseline" ? "baseline" : "all"
                    )
                  }
                  className="group block w-full rounded-lg border px-3 py-2 text-left transition-colors"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 truncate">
                      <span
                        className="font-medium group-hover:underline"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {cat.label}
                      </span>
                      <span
                        className="tabular-nums text-[11px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {cat.txCount} 笔
                      </span>
                    </div>

                    <div className="shrink-0 tabular-nums">
                      <span
                        className="font-mono-num font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {money(cat.spend)}
                      </span>
                      <span
                        className="ml-2 inline-block w-11 text-right font-mono-num text-[11px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {formatPercent(cat.sharePct)}
                      </span>
                    </div>
                  </div>
                  <div
                    className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: "var(--bg-subtle)" }}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: chartPalette.spend,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Recent Investment Activity & Discipline */}
        <div className="stoa-card p-4 sm:p-5 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                className="text-sm font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                近期投资动态
              </h2>
              <p
                className="mt-0.5 text-xs tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                累计定投 {vestedPortfolio.tradesSummary.recurringBuyCount} 笔 ·
                现金分红 {vestedPortfolio.tradesSummary.dividendCount} 笔
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigateInvestments("trades")}
              className="inline-flex items-center gap-1 text-xs font-medium transition-opacity hover:opacity-80"
              style={{ color: "var(--text-secondary)" }}
            >
              <span>交易与分红</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div
            className="mt-3.5 divide-y rounded-lg border"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            {recentTrades.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="font-mono-num font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {t.ticker || "现金"}
                    </span>
                    <span
                      className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                      style={{
                        backgroundColor: "var(--bg-subtle)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {t.isRecurringBuy
                        ? "自动定投"
                        : TRADE_ACTION_LABELS[t.action] ?? t.action}
                    </span>
                  </div>
                  <div
                    className="mt-0.5 flex items-center gap-1.5 text-[11px] tabular-nums"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <span className="font-mono-num">{t.date}</span>
                    <span>·</span>
                    <span>{formatAccountLabel(t.accountId)}</span>
                    {t.quantity !== null && (
                      <>
                        <span>·</span>
                        <span className="font-mono-num">
                          {shares(t.quantity)} 股
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="shrink-0 text-right font-mono-num">
                  <div
                    className="font-semibold"
                    style={{
                      color:
                        t.totalAmount !== null && t.totalAmount > 0
                          ? "var(--positive-text)"
                          : "var(--text-primary)",
                    }}
                  >
                    {money(t.totalAmount, { showPlus: true })}
                  </div>
                  {t.price !== null && (
                    <div
                      className="text-[10px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      成交 {formatCurrencyPublic(t.price)}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {recentTrades.length === 0 && (
              <div
                className="py-10 text-center text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                暂无近期券商活动记录
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function formatCurrencyPublic(price: number): string {
  return `$${price.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
