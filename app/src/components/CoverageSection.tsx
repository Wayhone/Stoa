"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FolderClock,
  MinusCircle,
} from "lucide-react";
import {
  CoverageCell,
  CoverageMatrixData,
  formatAccountLabel,
} from "@/lib/types";

interface CoverageSectionProps {
  coverage: CoverageMatrixData;
}

function renderCoverageCell(cell: CoverageCell | undefined) {
  if (!cell || cell.status === "INACTIVE") {
    return (
      <div
        className="inline-flex items-center justify-center rounded px-2 py-1 text-xs text-slate-400"
        title="早于该账户首期已入库账单"
      >
        —
      </div>
    );
  }

  if (cell.status === "OK") {
    const tooltip = [
      `状态: OK (${cell.txCount} 笔记录)`,
      cell.statementDates.length > 0
        ? `结账日: ${cell.statementDates.join(", ")}`
        : "",
      cell.sourceFiles.length > 0
        ? `CSV: ${cell.sourceFiles.join(", ")}`
        : "",
      cell.rawFiles.length > 0 ? `原始账单: ${cell.rawFiles.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    return (
      <div
        title={tooltip}
        className="inline-flex flex-col items-center rounded border border-emerald-200/80 bg-emerald-50/70 px-2.5 py-1 text-emerald-800"
      >
        <span className="text-[11px] font-semibold tracking-wide">OK</span>
        <span className="tabular-nums text-[10px] text-emerald-700/90">
          {cell.txCount} 笔
        </span>
      </div>
    );
  }

  if (cell.status === "EMPTY_CONFIRMED") {
    const tooltip = `已确认零交易空账单\nCSV: ${cell.sourceFiles.join(", ")}`;
    return (
      <div
        title={tooltip}
        className="inline-flex flex-col items-center rounded border border-slate-300 bg-slate-100 px-2 py-1 text-slate-700"
      >
        <span className="text-[11px] font-semibold">EMPTY</span>
        <span className="text-[10px] text-slate-500">零交易</span>
      </div>
    );
  }

  if (cell.status === "UNCONVERTED") {
    const tooltip = `raw/ 已存在原始账单但尚未转换为 data/cashflow CSV:\n${cell.rawFiles.join(
      "\n"
    )}`;
    return (
      <div
        title={tooltip}
        className="inline-flex flex-col items-center rounded border border-amber-300 bg-amber-50 px-2 py-1 text-amber-900"
      >
        <span className="text-[11px] font-semibold">UNCONVERTED</span>
        <span className="text-[10px] text-amber-700">待转换</span>
      </div>
    );
  }

  return (
    <div
      title="期望连续账期内缺失该月账单（data/ 与 raw/ 均未检测到）"
      className="inline-flex flex-col items-center rounded border border-rose-300 bg-rose-50 px-2.5 py-1 text-rose-800"
    >
      <span className="text-[11px] font-semibold">MISSING</span>
      <span className="text-[10px] text-rose-700">缺账期</span>
    </div>
  );
}

export function CoverageSection({ coverage }: CoverageSectionProps) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-widest text-slate-400">
              01 · Data Hygiene
            </span>
          </div>
          <h2 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">
            账期覆盖度与数据源检查
          </h2>
          <p className="text-xs text-slate-500">
            按账单结账月（<code className="rounded bg-slate-200/70 px-1 py-0.5 text-[11px]">statement_date</code>）交叉核对{" "}
            <code className="rounded bg-slate-200/70 px-1 py-0.5 text-[11px]">data/cashflow/</code> 与{" "}
            <code className="rounded bg-slate-200/70 px-1 py-0.5 text-[11px]">raw/</code>，识别断档与未转换账单。
          </p>
        </div>

        {/* Status Legend & Counts */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 font-medium text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>OK 已入库</span>
            <strong className="tabular-nums">{coverage.totalOk}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-600">
            <MinusCircle className="h-3.5 w-3.5 text-slate-400" />
            <span>EMPTY_CONFIRMED</span>
            <strong className="tabular-nums">{coverage.totalEmptyConfirmed}</strong>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium ${
              coverage.totalUnconverted > 0
                ? "border-amber-300 bg-amber-50 text-amber-900"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            <FolderClock className="h-3.5 w-3.5" />
            <span>UNCONVERTED</span>
            <strong className="tabular-nums">{coverage.totalUnconverted}</strong>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium ${
              coverage.totalMissing > 0
                ? "border-rose-300 bg-rose-50 text-rose-800"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>MISSING 缺失</span>
            <strong className="tabular-nums">{coverage.totalMissing}</strong>
          </span>
        </div>
      </div>

      {/* Cashflow Account x Statement Month Matrix */}
      <div className="overflow-hidden rounded-lg border border-slate-200/90 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/70 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <Database className="h-3.5 w-3.5 text-slate-500" />
            <span>现金流账户 × 账单月覆盖矩阵</span>
            {coverage.minMonth && coverage.maxMonth && (
              <span className="tabular-nums text-slate-400">
                ({coverage.minMonth} → {coverage.maxMonth})
              </span>
            )}
          </div>
          <div className="tabular-nums text-xs text-slate-500">
            已加载 {coverage.cashflowFilesCount} 个 CSV · 共{" "}
            <strong className="font-semibold text-slate-800">
              {coverage.cashflowRowsCount}
            </strong>{" "}
            条流水
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/40 text-xs font-medium text-slate-500">
                <th className="py-2.5 pl-4 pr-3">账户 (Account)</th>
                {coverage.months.map((m) => (
                  <th
                    key={m}
                    className="px-2.5 py-2.5 text-center font-mono-num font-medium"
                  >
                    {m}
                  </th>
                ))}
                <th className="py-2.5 pl-3 pr-4 text-right">累计条数 / 完整性</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {coverage.accounts.map((acct) => (
                <tr key={acct.accountId} className="hover:bg-slate-50/60">
                  <td className="py-3 pl-4 pr-3">
                    <div className="font-medium text-slate-900">
                      {acct.accountLabel}
                    </div>
                    <div className="font-mono-num text-xs text-slate-400">
                      {acct.accountId}
                    </div>
                  </td>
                  {coverage.months.map((m) => (
                    <td key={m} className="px-2 py-2.5 text-center align-middle">
                      {renderCoverageCell(acct.cells[m])}
                    </td>
                  ))}
                  <td className="py-3 pl-3 pr-4 text-right">
                    <div className="tabular-nums text-xs font-medium text-slate-800">
                      {acct.totalRows} 条
                    </div>
                    <div className="mt-0.5 text-[11px]">
                      {acct.missingCount > 0 || acct.unconvertedCount > 0 ? (
                        <span className="font-medium text-rose-700">
                          {acct.missingCount > 0 && `缺 ${acct.missingCount} 期 `}
                          {acct.unconvertedCount > 0 &&
                            `待转 ${acct.unconvertedCount} 期`}
                        </span>
                      ) : (
                        <span className="text-emerald-700">
                          连续完整 ({acct.okCount + acct.emptyCount} 期)
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Investment Files & Snapshot Dates */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Positions Snapshots */}
        <div className="rounded-lg border border-slate-200/90 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/70 px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <FileSpreadsheet className="h-3.5 w-3.5 text-slate-500" />
              <span>持仓快照文件 (data/investments/positions/)</span>
            </div>
            <span className="tabular-nums text-xs text-slate-500">
              生效持仓行:{" "}
              <strong className="font-semibold text-slate-800">
                {coverage.positionsLatestRowsCount}
              </strong>
            </span>
          </div>
          <div className="divide-y divide-slate-100 px-4 py-1">
            {coverage.positionsFiles.map((pf) => (
              <div
                key={pf.fileName}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-800">
                      {formatAccountLabel(pf.accountId)}
                    </span>
                    {pf.isLatestForAccount ? (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                        最新生效快照
                      </span>
                    ) : (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                        历史归档
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono-num text-[11px] text-slate-400">
                    {pf.fileName}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-medium text-slate-800">
                    快照日 {pf.asOfDate}
                  </div>
                  <div className="text-[11px] text-slate-500">{pf.rowCount} 行记录</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Trades Files */}
        <div className="rounded-lg border border-slate-200/90 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/70 px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <FileSpreadsheet className="h-3.5 w-3.5 text-slate-500" />
              <span>券商活动流水 (data/investments/trades/)</span>
            </div>
            <span className="tabular-nums text-xs text-slate-500">
              指纹去重后:{" "}
              <strong className="font-semibold text-slate-800">
                {coverage.tradesRowsCount}
              </strong>{" "}
              条
            </span>
          </div>
          <div className="divide-y divide-slate-100 px-4 py-1">
            {coverage.tradesFiles.map((tf) => (
              <div
                key={tf.fileName}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-800">
                      {formatAccountLabel(tf.accountId)}
                    </span>
                    <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono-num text-[10px] text-slate-600">
                      {tf.dateSpan}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono-num text-[11px] text-slate-400">
                    {tf.fileName}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-medium text-slate-800">
                    加载 {tf.loadedRowCount} 条
                  </div>
                  <div className="text-[11px] text-slate-500">
                    原始 {tf.rawRowCount} 行
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
