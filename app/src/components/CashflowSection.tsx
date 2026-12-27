"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Filter,
  Info,
  RotateCcw,
  Search,
  ShieldAlert,
} from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { computeCashflowAnalytics } from "@/lib/analytics";
import { formatCurrency, formatPercent } from "@/lib/format";
import {
  BaselineMode,
  CashflowCategory,
  CashflowRow,
  CATEGORY_LABELS,
  formatAccountLabel,
  OffsetMode,
  SPEND_TIER_LABELS,
  TX_TYPE_LABELS,
} from "@/lib/types";

interface CashflowSectionProps {
  rows: CashflowRow[];
}

const PAGE_SIZE = 50;

export function CashflowSection({ rows }: CashflowSectionProps) {
  const [baselineMode, setBaselineMode] = useState<BaselineMode>("all");
  const [offsetMode, setOffsetMode] = useState<OffsetMode>("net");
  const [showNeedsReviewDetail, setShowNeedsReviewDetail] = useState(false);

  // Table filter states
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [flowScopeFilter, setFlowScopeFilter] = useState<
    "consumption_income" | "spending_only" | "all_confirmed"
  >("consumption_income");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [currentPage, setCurrentPage] = useState<number>(1);

  const analytics = useMemo(
    () =>
      computeCashflowAnalytics(rows, {
        baselineMode,
        offsetMode,
        filterMonth: monthFilter,
      }),
    [rows, baselineMode, offsetMode, monthFilter]
  );

  // Always keep full multi-month series for the trend chart even if table/category filters a month
  const fullTrendAnalytics = useMemo(
    () =>
      computeCashflowAnalytics(rows, {
        baselineMode,
        offsetMode,
      }),
    [rows, baselineMode, offsetMode]
  );

  const chartData = useMemo(
    () =>
      fullTrendAnalytics.monthlySeries.map((pt) => ({
        ...pt,
        monthLabel: pt.isPartialBoundary ? `${pt.month}*` : pt.month,
      })),
    [fullTrendAnalytics.monthlySeries]
  );

  const filteredTableRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      // Strictly isolate needs_review into the top alert panel by default
      if (r.status === "needs_review") return false;

      if (flowScopeFilter === "consumption_income") {
        if (r.txType === "cc_payment" || r.txType === "investment_transfer" || r.txType === "transfer") {
          return false;
        }
      } else if (flowScopeFilter === "spending_only") {
        if (
          r.txType !== "expense" &&
          r.txType !== "credit" &&
          r.txType !== "refund" &&
          r.txType !== "reimbursement"
        ) {
          return false;
        }
      }

      if (baselineMode === "exclude_outlier" && r.spendTier === "outlier") {
        return false;
      }
      if (baselineMode === "only_outlier" && r.spendTier !== "outlier") {
        return false;
      }
      if (
        offsetMode === "gross" &&
        (r.txType === "credit" ||
          r.txType === "refund" ||
          r.txType === "reimbursement")
      ) {
        return false;
      }

      if (accountFilter !== "all" && r.accountId !== accountFilter) return false;
      if (monthFilter !== "all" && r.txMonth !== monthFilter) return false;
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;
      if (tierFilter !== "all" && r.spendTier !== tierFilter) return false;

      if (q) {
        const hay = `${r.merchant} ${r.notes} ${r.tripOrEvent} ${r.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    rows,
    flowScopeFilter,
    baselineMode,
    offsetMode,
    accountFilter,
    monthFilter,
    categoryFilter,
    tierFilter,
    searchQuery,
  ]);

  const filteredNetSum = useMemo(
    () =>
      Math.round(
        filteredTableRows.reduce((acc, r) => acc + r.amount * 100, 0)
      ) / 100,
    [filteredTableRows]
  );

  // Reset to page 1 whenever any filter or switch changes
  useEffect(() => {
    setCurrentPage(1);
  }, [
    rows,
    baselineMode,
    offsetMode,
    accountFilter,
    monthFilter,
    categoryFilter,
    tierFilter,
    flowScopeFilter,
    searchQuery,
  ]);

  const totalFilteredRows = filteredTableRows.length;
  const totalPages = Math.max(1, Math.ceil(totalFilteredRows / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const pageStartIndex = (safePage - 1) * PAGE_SIZE;
  const pageEndIndex = Math.min(pageStartIndex + PAGE_SIZE, totalFilteredRows);
  const paginatedRows = useMemo(
    () => filteredTableRows.slice(pageStartIndex, pageEndIndex),
    [filteredTableRows, pageStartIndex, pageEndIndex]
  );

  const hasActiveTableFilters =
    accountFilter !== "all" ||
    monthFilter !== "all" ||
    categoryFilter !== "all" ||
    tierFilter !== "all" ||
    flowScopeFilter !== "consumption_income" ||
    searchQuery.trim() !== "";

  const resetTableFilters = () => {
    setAccountFilter("all");
    setMonthFilter("all");
    setCategoryFilter("all");
    setTierFilter("all");
    setFlowScopeFilter("consumption_income");
    setSearchQuery("");
  };

  const maxCategorySpend = useMemo(
    () =>
      Math.max(
        1,
        ...analytics.categoryBreakdown.map((c) => Math.max(0, c.spend))
      ),
    [analytics.categoryBreakdown]
  );

  return (
    <section className="space-y-4">
      {/* Header & Dual Core Switches */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            02 · Cashflow & Savings Discipline
          </span>
          <h2 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">
            现金流核心看板
          </h2>
          <p className="text-xs text-slate-500">
            已自动排除信用卡还款（{analytics.excludedCcPaymentCount} 笔 /{" "}
            {formatCurrency(analytics.excludedCcPaymentTotal)}）与投资划转（
            {analytics.excludedInvestmentTransferCount} 笔 / 净额{" "}
            {formatCurrency(analytics.excludedInvestmentTransferNet)}），防重复计入消费。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Baseline Switch: 3-way (All | Daily Baseline | Only Outlier) */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setBaselineMode("all")}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                baselineMode === "all"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              全部消费
            </button>
            <button
              type="button"
              onClick={() => setBaselineMode("exclude_outlier")}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                baselineMode === "exclude_outlier"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              日常基线（不含 Outlier）
            </button>
            <button
              type="button"
              onClick={() => setBaselineMode("only_outlier")}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                baselineMode === "only_outlier"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              仅看 Outlier
            </button>
          </div>

          {/* Offset Switch: Net (deducting credits/refunds/AA) vs Gross */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setOffsetMode("net")}
              className={`rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                offsetMode === "net"
                  ? "bg-slate-800 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="已扣减信用卡报销（credit）、商户退款（refund）与朋友 AA/话费回款（reimbursement）"
            >
              净支出（扣报销/退款/AA）
            </button>
            <button
              type="button"
              onClick={() => setOffsetMode("gross")}
              className={`rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                offsetMode === "gross"
                  ? "bg-slate-800 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="仅汇总原始刷卡与账单支出（expense），不扣减报销、退款与 AA 回款"
            >
              原始支出
            </button>
            <span
              className="group relative inline-flex cursor-help items-center px-1.5 text-slate-400 hover:text-slate-600"
              title="净支出会自动扣减同月同分类的信用卡报销、商户退款和朋友 AA/话费回款；原始支出仅统计原始刷卡消费。"
              aria-label="净支出与原始支出说明"
            >
              <Info className="h-3.5 w-3.5" />
              <span className="pointer-events-none absolute right-0 top-full z-20 mt-1.5 hidden w-64 rounded-md border border-slate-200 bg-slate-900 px-2.5 py-2 text-[11px] font-normal leading-relaxed text-slate-100 shadow-lg group-hover:block">
                「净支出」已扣减信用卡报销、商户退款和朋友 AA/话费回款；「原始支出」仅统计未扣减的原始消费金额。
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Isolated needs_review Alert Banner */}
      {analytics.needsReview.count > 0 && (
        <div className="rounded-lg border border-amber-300/80 bg-amber-50/75">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div className="text-xs text-amber-950">
                <div className="font-semibold">
                  待确认转账隔离面板（status = needs_review · 共{" "}
                  <span className="tabular-nums">{analytics.needsReview.count}</span>{" "}
                  笔）
                </div>
                <div className="mt-0.5 text-amber-800/90">
                  已从消费图表中严格隔离，不污染日常支出基线：总转出{" "}
                  <strong className="tabular-nums font-semibold">
                    {formatCurrency(analytics.needsReview.outflowTotal)}
                  </strong>
                  ，总转入{" "}
                  <strong className="tabular-nums font-semibold">
                    {formatCurrency(analytics.needsReview.inflowTotal, {
                      showPlus: true,
                    })}
                  </strong>
                  ，净变动{" "}
                  <strong className="tabular-nums font-semibold">
                    {formatCurrency(analytics.needsReview.netTotal)}
                  </strong>
                  。
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowNeedsReviewDetail((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100/50"
            >
              <span>
                {showNeedsReviewDetail ? "收起待确认明细" : "展开查看明细"}
              </span>
              {showNeedsReviewDetail ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {showNeedsReviewDetail && (
            <div className="border-t border-amber-200/80 bg-white/90 px-4 py-2.5">
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-amber-200/60 text-[11px] font-medium text-slate-500">
                      <th className="py-1.5 pr-3">发生日期</th>
                      <th className="py-1.5 pr-3">账户</th>
                      <th className="py-1.5 pr-3">交易对手 / 描述</th>
                      <th className="py-1.5 pr-3 text-right">金额</th>
                      <th className="py-1.5">备注</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analytics.needsReview.rows.map((nr) => (
                      <tr key={nr.id} className="hover:bg-amber-50/30">
                        <td className="py-1.5 pr-3 font-mono-num text-slate-600">
                          {nr.date}
                        </td>
                        <td className="py-1.5 pr-3 text-slate-600">
                          {formatAccountLabel(nr.accountId)}
                        </td>
                        <td className="py-1.5 pr-3 font-medium text-slate-800">
                          {nr.merchant}
                        </td>
                        <td
                          className={`py-1.5 pr-3 text-right font-mono-num font-semibold ${
                            nr.amount < 0 ? "text-slate-900" : "text-emerald-700"
                          }`}
                        >
                          {formatCurrency(nr.amount, { showPlus: true })}
                        </td>
                        <td className="py-1.5 text-slate-500">{nr.notes || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200/90 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            {monthFilter === "all" ? "累计税后收入 (Income)" : `${monthFilter} 税后收入`}
          </div>
          <div className="mt-1.5 tabular-nums text-2xl font-semibold tracking-tight text-slate-900">
            {formatCurrency(analytics.totalIncome)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            仅统计已确认工资、奖金与利息流入
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/90 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>
              {offsetMode === "net" ? "净支出（扣报销/退款/AA）" : "原始支出"}
              {baselineMode === "exclude_outlier"
                ? " · 日常基线"
                : baselineMode === "only_outlier"
                ? " · 仅看 Outlier"
                : " · 全部消费"}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-2xl font-semibold tracking-tight text-slate-900">
            {formatCurrency(analytics.totalSpend)}
          </div>
          <div className="mt-1 tabular-nums text-xs text-slate-500">
            {offsetMode === "net" ? (
              <>
                原始支出 {formatCurrency(analytics.totalGrossSpend)} · 已扣减{" "}
                <span className="font-medium text-emerald-700">
                  -{formatCurrency(analytics.totalOffsets)}
                </span>
              </>
            ) : (
              <>未扣除报销/退款/AA回款 {formatCurrency(analytics.totalOffsets)}</>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/90 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            净结余与储蓄率
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`tabular-nums text-2xl font-semibold tracking-tight ${
                analytics.totalSurplus >= 0 ? "text-emerald-800" : "text-rose-700"
              }`}
            >
              {formatCurrency(analytics.totalSurplus, { showPlus: true })}
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 tabular-nums text-xs font-semibold text-slate-700">
              储蓄率 {formatPercent(analytics.overallSavingsRate)}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            结余 = 税后收入 − 当前口径消费支出
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/90 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            完整月度月均支出 ({analytics.fullMonthsCount} 个完整收入月)
          </div>
          <div className="mt-1.5 tabular-nums text-2xl font-semibold tracking-tight text-slate-900">
            {formatCurrency(analytics.avgMonthlySpendFullMonths)}
            <span className="text-sm font-normal text-slate-400"> / 月</span>
          </div>
          <div className="mt-1 tabular-nums text-[11px] text-slate-500">
            {baselineMode === "only_outlier" ? (
              <>
                仅统计偶发/大额 (Outlier) · 累计{" "}
                {formatCurrency(analytics.outlierTotal, { compact: true })}
              </>
            ) : (
              <>
                固定 {formatCurrency(analytics.fixedTotal, { compact: true })} · 弹性{" "}
                {formatCurrency(analytics.variableTotal, { compact: true })}
                {baselineMode === "all" && (
                  <>
                    {" "}
                    · 偶发 {formatCurrency(analytics.outlierTotal, { compact: true })}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Charts Row: Monthly Trend + Category Breakdown */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Monthly Income vs Spend vs Surplus/Savings Rate */}
        <div className="rounded-lg border border-slate-200/90 bg-white p-4 xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                月度收入 vs {offsetMode === "net" ? "净支出" : "原始支出"} vs 储蓄率趋势
              </h3>
              <p className="text-xs text-slate-500">
                按交易/现金到账月（<code className="text-[11px]">YYYY-MM</code>）汇总；带{" "}
                <code className="text-[11px]">*</code> 月份受账单结账日跨月影响为非完整自然月。
              </p>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                <XAxis
                  dataKey="monthLabel"
                  tick={{ fontSize: 12, fill: "#64748b" }}
                  axisLine={{ stroke: "#cbd5e1" }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) =>
                    `$${Math.round(v / 1000)}k`
                  }
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[-40, 100]}
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const pt = payload[0].payload as (typeof chartData)[number];
                    return (
                      <div className="rounded-md border border-slate-200 bg-white p-3 text-xs shadow-md">
                        <div className="mb-1.5 flex items-center justify-between gap-4 border-b border-slate-100 pb-1 font-semibold text-slate-900">
                          <span className="font-mono-num">{pt.month}</span>
                          {pt.isPartialBoundary && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-normal text-slate-500">
                              跨期部分月
                            </span>
                          )}
                        </div>
                        <div className="space-y-1 tabular-nums">
                          <div className="flex justify-between gap-6">
                            <span className="text-slate-500">税后收入:</span>
                            <span className="font-medium text-emerald-700">
                              {formatCurrency(pt.income)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-6">
                            <span className="text-slate-500">
                              当前口径支出:
                            </span>
                            <span className="font-medium text-slate-900">
                              {formatCurrency(pt.spend)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-6">
                            <span className="text-slate-500">当月净结余:</span>
                            <span
                              className={`font-semibold ${
                                pt.surplus >= 0 ? "text-emerald-700" : "text-rose-700"
                              }`}
                            >
                              {formatCurrency(pt.surplus, { showPlus: true })}
                            </span>
                          </div>
                          <div className="flex justify-between gap-6">
                            <span className="text-slate-500">当月储蓄率:</span>
                            <span className="font-semibold text-slate-800">
                              {pt.savingsRate !== null
                                ? formatPercent(pt.savingsRate)
                                : "— (无当月收入)"}
                            </span>
                          </div>
                          <div className="mt-1 border-t border-slate-100 pt-1 text-[11px] text-slate-400">
                            固定 {formatCurrency(pt.fixedSpend)} · 弹性{" "}
                            {formatCurrency(pt.variableSpend)} · Outlier{" "}
                            {formatCurrency(pt.outlierSpend)}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: "12px", paddingTop: "6px" }}
                />
                <Bar
                  yAxisId="left"
                  dataKey="income"
                  name="收入 (Income)"
                  fill="#0f766e"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={26}
                />
                <Bar
                  yAxisId="left"
                  dataKey="spend"
                  name={
                    baselineMode === "only_outlier"
                      ? offsetMode === "net"
                        ? "Outlier 净支出"
                        : "Outlier 原始支出"
                      : baselineMode === "exclude_outlier"
                      ? offsetMode === "net"
                        ? "日常基线净支出"
                        : "日常基线原始支出"
                      : offsetMode === "net"
                      ? "净支出"
                      : "原始支出"
                  }
                  fill="#334155"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={26}
                />
                <Bar
                  yAxisId="left"
                  dataKey="surplus"
                  name="月度结余 (Surplus)"
                  fill="#94a3b8"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={22}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="savingsRate"
                  name="储蓄率 (%)"
                  stroke="#b45309"
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: "#b45309" }}
                  connectNulls={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Breakdown Bar List (Click to Filter) */}
        <div className="rounded-lg border border-slate-200/90 bg-white p-4 xl:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                消费分类占比（{monthFilter === "all" ? "全周期" : monthFilter}）
              </h3>
              <p className="text-xs text-slate-500">
                点击任意分类可联动筛选下方流水明细
              </p>
            </div>
            {categoryFilter !== "all" && (
              <button
                type="button"
                onClick={() => setCategoryFilter("all")}
                className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                清除分类筛选
              </button>
            )}
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {analytics.categoryBreakdown.map((cat) => {
              const barWidth =
                cat.spend > 0
                  ? Math.max(2, Math.min(100, (cat.spend / maxCategorySpend) * 100))
                  : 0;
              const isSelected = categoryFilter === cat.category;

              return (
                <button
                  key={cat.category}
                  type="button"
                  onClick={() =>
                    setCategoryFilter(
                      isSelected ? "all" : (cat.category as CashflowCategory)
                    )
                  }
                  className={`block w-full rounded-md border px-2.5 py-1.5 text-left transition-colors ${
                    isSelected
                      ? "border-slate-900 bg-slate-50"
                      : "border-transparent hover:border-slate-200 hover:bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="font-medium text-slate-800">
                        {cat.label}
                      </span>
                      <span className="tabular-nums text-[11px] text-slate-400">
                        ({cat.txCount})
                      </span>
                      {offsetMode === "net" && cat.offsetAmount > 0 && (
                        <span className="rounded bg-emerald-50 px-1 py-0.2 text-[10px] font-medium text-emerald-700">
                          已扣 -{formatCurrency(cat.offsetAmount)}
                        </span>
                      )}
                    </div>
                    <div className="shrink-0 tabular-nums">
                      <span className="font-semibold text-slate-900">
                        {formatCurrency(cat.spend)}
                      </span>
                      <span className="ml-1.5 inline-block w-11 text-right text-[11px] text-slate-500">
                        {formatPercent(cat.sharePct)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-slate-700"
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </button>
              );
            })}

            {analytics.categoryBreakdown.length === 0 && (
              <div className="py-12 text-center text-xs text-slate-400">
                当前筛选条件下暂无消费分类记录
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filterable Cashflow Transactions Table */}
      <div className="rounded-lg border border-slate-200/90 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <Filter className="h-3.5 w-3.5 text-slate-500" />
            <span>现金流明细表</span>
            <span className="tabular-nums text-slate-500">
              （匹配{" "}
              <strong className="font-semibold text-slate-900">
                {filteredTableRows.length}
              </strong>{" "}
              条 · 合计净额{" "}
              <strong
                className={`font-semibold ${
                  filteredNetSum >= 0 ? "text-emerald-700" : "text-slate-900"
                }`}
              >
                {formatCurrency(filteredNetSum, { showPlus: true })}
              </strong>
              ）
            </span>
          </div>

          {hasActiveTableFilters && (
            <button
              type="button"
              onClick={resetTableFilters}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3 w-3" />
              <span>重置筛选</span>
            </button>
          )}
        </div>

        {/* Filter Controls Strip */}
        <div className="grid grid-cols-1 gap-2.5 border-b border-slate-100 px-4 py-3 sm:grid-cols-2 lg:grid-cols-6">
          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-slate-400 focus:outline-none"
          >
            <option value="all">全部账户</option>
            {analytics.availableAccounts.map((acct) => (
              <option key={acct} value={acct}>
                {formatAccountLabel(acct)}
              </option>
            ))}
          </select>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-slate-400 focus:outline-none"
          >
            <option value="all">全部交易月份</option>
            {analytics.availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-slate-400 focus:outline-none"
          >
            <option value="all">全部分类</option>
            {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label} ({key})
              </option>
            ))}
          </select>

          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-slate-400 focus:outline-none"
          >
            <option value="all">全部支出层级 (spend_tier)</option>
            <option value="fixed">{SPEND_TIER_LABELS.fixed}</option>
            <option value="variable">{SPEND_TIER_LABELS.variable}</option>
            <option value="outlier">{SPEND_TIER_LABELS.outlier}</option>
          </select>

          <select
            value={flowScopeFilter}
            onChange={(e) =>
              setFlowScopeFilter(
                e.target.value as
                  | "consumption_income"
                  | "spending_only"
                  | "all_confirmed"
              )
            }
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-slate-400 focus:outline-none"
          >
            <option value="consumption_income">消费 + 收入 (默认过滤还款/划转)</option>
            <option value="spending_only">仅消费与冲减项</option>
            <option value="all_confirmed">全部已确认流水 (含还款/投资划转)</option>
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索商户 / 事件 / 备注..."
              className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-700 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Table Body */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/40 font-medium text-slate-500">
                <th className="py-2.5 pl-4 pr-3">交易日</th>
                <th className="px-3 py-2.5">账户</th>
                <th className="px-3 py-2.5">商户 / 描述</th>
                <th className="px-3 py-2.5">分类</th>
                <th className="px-3 py-2.5">类型 / 层级</th>
                <th className="py-2.5 pl-3 pr-4 text-right">金额 (USD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedRows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap py-2.5 pl-4 pr-3 font-mono-num text-slate-600">
                    <div>{r.date}</div>
                    <div className="text-[10px] text-slate-400">
                      账单 {r.statementMonth}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                    {formatAccountLabel(r.accountId)}
                  </td>
                  <td className="max-w-xs px-3 py-2.5">
                    <div className="truncate font-medium text-slate-900" title={r.merchant}>
                      {r.merchant}
                    </div>
                    {(r.tripOrEvent || r.notes) && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        {r.tripOrEvent && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.2 font-mono-num text-[10px] text-slate-600">
                            {r.tripOrEvent}
                          </span>
                        )}
                        {r.notes && <span className="truncate">{r.notes}</span>}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700">
                      {CATEGORY_LABELS[r.category] ?? r.category}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-600">
                        {TX_TYPE_LABELS[r.txType] ?? r.txType}
                      </span>
                      {r.spendTier && (
                        <span
                          className={`rounded px-1.5 py-0.2 text-[10px] font-medium ${
                            r.spendTier === "outlier"
                              ? "bg-amber-50 text-amber-800 border border-amber-200"
                              : r.spendTier === "fixed"
                              ? "bg-slate-100 text-slate-700"
                              : "bg-slate-50 text-slate-500 border border-slate-200"
                          }`}
                        >
                          {r.spendTier}
                        </span>
                      )}
                    </div>
                  </td>
                  <td
                    className={`whitespace-nowrap py-2.5 pl-3 pr-4 text-right font-mono-num font-semibold ${
                      r.amount > 0 ? "text-emerald-700" : "text-slate-900"
                    }`}
                  >
                    {formatCurrency(r.amount, { showPlus: true })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filteredTableRows.length === 0 && (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
              <AlertCircle className="h-4 w-4" />
              <span>无匹配的流水记录</span>
            </div>
          )}
        </div>

        {/* Standard Pagination Controls (50 rows per page) */}
        {totalFilteredRows > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
            <span className="tabular-nums">
              共{" "}
              <strong className="font-semibold text-slate-800">
                {totalFilteredRows}
              </strong>{" "}
              条 · 显示第 {pageStartIndex + 1}–{pageEndIndex} 条 · 第{" "}
              <strong className="font-semibold text-slate-800">
                {safePage}
              </strong>{" "}
              / {totalPages} 页
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage(1)}
                className="rounded border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                首页
              </button>
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="rounded border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                上一页
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="rounded border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                下一页
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage(totalPages)}
                className="rounded border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                末页
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
