"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FolderClock,
  HardDrive,
  MinusCircle,
  Trash2,
  Upload,
} from "lucide-react";
import { formatTimestampShort } from "@/lib/format";
import { SnapshotMetadata } from "@/lib/snapshotStore";
import {
  CoverageCell,
  CoverageMatrixData,
  formatAccountLabel,
} from "@/lib/types";
import { useWorkbench } from "./WorkbenchContext";

interface CoverageSectionProps {
  coverage: CoverageMatrixData;
  snapshotMeta?: SnapshotMetadata | null;
  onUpdateSnapshotClick?: () => void;
  onClearSnapshot?: () => void;
  isSnapshotBusy?: boolean;
}

function formatShortMonthDay(isoDate?: string): string | null {
  if (!isoDate) return null;
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  return `${Number(match[1])}/${Number(match[2])}`;
}

function renderCoverageCell(cell: CoverageCell | undefined) {
  if (!cell || cell.status === "INACTIVE") {
    return (
      <div
        className="inline-flex items-center justify-center rounded px-2 py-1 text-xs"
        style={{ color: "var(--text-muted)" }}
        title="早于该账户首期已入库账单"
      >
        —
      </div>
    );
  }

  if (cell.status === "OK") {
    const tooltip = [
      `已入库 (${cell.txCount} 笔记录)`,
      cell.statementDates.length > 0
        ? `结账日: ${cell.statementDates.join(", ")}`
        : "",
      cell.sourceFiles.length > 0 ? `文件: ${cell.sourceFiles.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    return (
      <div
        title={tooltip}
        className="inline-flex min-w-[54px] flex-col items-center rounded-md border px-2 py-1"
        style={{
          backgroundColor: "var(--positive-bg)",
          borderColor: "var(--positive-border)",
          color: "var(--positive-text)",
        }}
      >
        <span className="text-[11px] font-semibold">完整</span>
        <span className="tabular-nums text-[10px] opacity-85">
          {cell.txCount} 笔
        </span>
      </div>
    );
  }

  if (cell.status === "EMPTY_CONFIRMED") {
    const tooltip = `已核对当期零交易\n文件: ${cell.sourceFiles.join(", ")}`;
    return (
      <div
        title={tooltip}
        className="inline-flex min-w-[54px] flex-col items-center rounded-md border px-2 py-1"
        style={{
          backgroundColor: "var(--bg-subtle)",
          borderColor: "var(--border-default)",
          color: "var(--text-secondary)",
        }}
      >
        <span className="text-[11px] font-semibold">零交易</span>
        <span
          className="text-[10px]"
          style={{ color: "var(--text-muted)" }}
        >
          已确认
        </span>
      </div>
    );
  }

  if (cell.status === "UNCONVERTED") {
    const tooltip = `检测到已下载原始账单但尚未转换入库:\n${cell.rawFiles.join(
      "\n"
    )}`;
    return (
      <div
        title={tooltip}
        className="inline-flex min-w-[54px] flex-col items-center rounded-md border px-2 py-1"
        style={{
          backgroundColor: "var(--warning-bg)",
          borderColor: "var(--warning-border)",
          color: "var(--warning-text)",
        }}
      >
        <span className="text-[11px] font-semibold">待转换</span>
        <span className="text-[10px] opacity-85">有原件</span>
      </div>
    );
  }

  if (cell.status === "NOT_YET_ISSUED") {
    const shortDate = formatShortMonthDay(cell.expectedIssueDate);
    const tooltip = [
      "该账期尚未到达预计出单日，不计入缺失告警",
      cell.expectedIssueDate ? `预计出单日: ${cell.expectedIssueDate}` : "",
      cell.latestExpectedIssueDate
        ? `顺延缓冲截止: ${cell.latestExpectedIssueDate}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    return (
      <div
        title={tooltip}
        className="inline-flex min-w-[54px] flex-col items-center rounded-md border border-dashed px-2 py-1"
        style={{
          backgroundColor: "var(--bg-subtle)",
          borderColor: "var(--border-default)",
          color: "var(--text-secondary)",
        }}
      >
        <span className="text-[11px] font-semibold">未出账</span>
        <span
          className="tabular-nums text-[10px]"
          style={{ color: "var(--text-muted)" }}
        >
          {shortDate ? `预计 ${shortDate}` : "待出单"}
        </span>
      </div>
    );
  }

  return (
    <div
      title={
        cell.latestExpectedIssueDate
          ? `已超过预计出单日 (${cell.latestExpectedIssueDate}) 仍无账单数据，请检查是否遗漏下载或入库`
          : "连续账期内缺失该月账单（尚未下载原始账单或入库）"
      }
      className="inline-flex min-w-[54px] flex-col items-center rounded-md border px-2 py-1"
      style={{
        backgroundColor: "var(--negative-bg)",
        borderColor: "var(--negative-border)",
        color: "var(--negative-text)",
      }}
    >
      <span className="text-[11px] font-semibold">缺账期</span>
      <span className="text-[10px] opacity-85">待补齐</span>
    </div>
  );
}

function formatSnapshotSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function CoverageSection({
  coverage,
  snapshotMeta,
  onUpdateSnapshotClick,
  onClearSnapshot,
  isSnapshotBusy = false,
}: CoverageSectionProps) {
  const { money } = useWorkbench();
  const [showFilesDetail, setShowFilesDetail] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);

  const latestBalances = Object.values(coverage.latestBalanceByAccount);

  return (
    <div className="space-y-5">
      {/* Static Mode Only: Local IndexedDB Snapshot Management Panel */}
      {snapshotMeta && (
        <div
          className="rounded-xl border p-4"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-default)",
          }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  <HardDrive className="h-3.5 w-3.5 shrink-0" />
                  <span>本机离线快照（IndexedDB）</span>
                </span>
                <span
                  className="rounded-full border px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    backgroundColor: "var(--positive-bg)",
                    borderColor: "var(--positive-border)",
                    color: "var(--positive-text)",
                  }}
                >
                  零数据上云
                </span>
              </div>
              <div
                className="text-xs leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                快照生成时间：
                <span
                  className="font-mono-num font-medium"
                  style={{ color: "var(--text-primary)" }}
                >
                  {formatTimestampShort(snapshotMeta.generatedAt)}
                </span>
                <span
                  className="ml-2 text-[11px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  （导入于 {formatTimestampShort(snapshotMeta.importedAt)}
                  {snapshotMeta.byteSize > 0
                    ? ` · ${formatSnapshotSize(snapshotMeta.byteSize)}`
                    : ""}
                  ）
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onUpdateSnapshotClick && (
                <button
                  type="button"
                  disabled={isSnapshotBusy}
                  onClick={() => {
                    setConfirmingClear(false);
                    onUpdateSnapshotClick();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-opacity hover:opacity-90 disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--accent-primary)",
                    color: "var(--accent-contrast)",
                  }}
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span>更新快照</span>
                </button>
              )}

              {onClearSnapshot && !confirmingClear && (
                <button
                  type="button"
                  disabled={isSnapshotBusy}
                  onClick={() => setConfirmingClear(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-default)",
                    color: "var(--negative-text)",
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>清除本机数据</span>
                </button>
              )}

              {onClearSnapshot && confirmingClear && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isSnapshotBusy}
                    onClick={() => {
                      setConfirmingClear(false);
                      onClearSnapshot();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--negative-bg)",
                      borderColor: "var(--negative-border)",
                      color: "var(--negative-text)",
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span>确认抹除</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSnapshotBusy}
                    onClick={() => setConfirmingClear(false)}
                    className="inline-flex items-center rounded-lg border px-2.5 py-2 text-xs font-medium"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-default)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    取消
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Summary Counters */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div
          className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
          style={{
            backgroundColor: "var(--positive-bg)",
            borderColor: "var(--positive-border)",
            color: "var(--positive-text)",
          }}
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>已入库账期</span>
          </span>
          <strong className="tabular-nums text-sm">{coverage.totalOk}</strong>
        </div>

        <div
          className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-default)",
            color: "var(--text-secondary)",
          }}
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <MinusCircle className="h-3.5 w-3.5 shrink-0" />
            <span>零交易确认</span>
          </span>
          <strong className="tabular-nums text-sm">
            {coverage.totalEmptyConfirmed}
          </strong>
        </div>

        <div
          className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-default)",
            color: "var(--text-secondary)",
          }}
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>未出账</span>
          </span>
          <strong className="tabular-nums text-sm">
            {coverage.totalNotYetIssued}
          </strong>
        </div>

        <div
          className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
          style={
            coverage.totalUnconverted > 0
              ? {
                  backgroundColor: "var(--warning-bg)",
                  borderColor: "var(--warning-border)",
                  color: "var(--warning-text)",
                }
              : {
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-default)",
                  color: "var(--text-secondary)",
                }
          }
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <FolderClock className="h-3.5 w-3.5 shrink-0" />
            <span>待转换原件</span>
          </span>
          <strong className="tabular-nums text-sm">
            {coverage.totalUnconverted}
          </strong>
        </div>

        <div
          className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
          style={
            coverage.totalMissing > 0
              ? {
                  backgroundColor: "var(--negative-bg)",
                  borderColor: "var(--negative-border)",
                  color: "var(--negative-text)",
                }
              : {
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-default)",
                  color: "var(--text-secondary)",
                }
          }
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>缺失账期</span>
          </span>
          <strong className="tabular-nums text-sm">
            {coverage.totalMissing}
          </strong>
        </div>
      </div>

      {/* Account x Statement Month Matrix */}
      <div
        className="overflow-hidden rounded-xl border"
        style={{
          borderColor: "var(--border-default)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-xs"
          style={{
            borderColor: "var(--border-default)",
            backgroundColor: "var(--bg-subtle)",
          }}
        >
          <span
            className="font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            现金流账户 × 账单月覆盖矩阵
          </span>
          <span
            className="tabular-nums"
            style={{ color: "var(--text-secondary)" }}
          >
            共加载 {coverage.cashflowRowsCount} 条有效流水
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr
                className="border-b font-medium"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-muted)",
                }}
              >
                <th
                  className="sticky left-0 z-10 min-w-[140px] border-r py-2.5 pl-4 pr-3"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  账户名称
                </th>
                {coverage.months.map((m) => (
                  <th
                    key={m}
                    className="whitespace-nowrap px-2 py-2.5 text-center font-mono-num font-medium"
                  >
                    {m}
                  </th>
                ))}
                <th className="whitespace-nowrap py-2.5 pl-3 pr-4 text-right">
                  完整性
                </th>
              </tr>
            </thead>
            <tbody className="divide-y stoa-divider">
              {coverage.accounts.map((acct) => (
                <tr key={acct.accountId}>
                  <td
                    className="sticky left-0 z-10 border-r py-2.5 pl-4 pr-3"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <div
                      className="font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {acct.accountLabel}
                    </div>
                    <div
                      className="tabular-nums text-[11px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      累计 {acct.totalRows} 笔
                    </div>
                  </td>
                  {coverage.months.map((m) => (
                    <td
                      key={m}
                      className="whitespace-nowrap px-1.5 py-2 text-center align-middle"
                    >
                      {renderCoverageCell(acct.cells[m])}
                    </td>
                  ))}
                  <td className="whitespace-nowrap py-2.5 pl-3 pr-4 text-right text-[11px]">
                    {acct.missingCount > 0 || acct.unconvertedCount > 0 ? (
                      <span
                        className="font-medium"
                        style={{ color: "var(--negative-text)" }}
                      >
                        {acct.missingCount > 0 && `缺 ${acct.missingCount} 期 `}
                        {acct.unconvertedCount > 0 &&
                          `待转 ${acct.unconvertedCount} 期`}
                      </span>
                    ) : (
                      <span style={{ color: "var(--positive-text)" }}>
                        连续完整 ({acct.okCount + acct.emptyCount} 期
                        {acct.notYetIssuedCount > 0
                          ? ` · ${acct.notYetIssuedCount} 期未出账`
                          : ""}
                        )
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Latest Snapshots Summary (Bank Safety Cushion + Brokerage Positions & Trades) */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {/* Bank Safety Cushion Snapshots */}
        <div
          className="rounded-xl border p-3.5"
          style={{
            borderColor: "var(--border-default)",
            backgroundColor: "var(--bg-elevated)",
          }}
        >
          <div className="flex items-center justify-between text-xs">
            <span
              className="font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              安全垫期末余额快照
            </span>
            <span
              className="tabular-nums"
              style={{ color: "var(--text-muted)" }}
            >
              共 {coverage.balancesRowsCount} 期记录
            </span>
          </div>
          <div className="mt-2.5 space-y-2">
            {latestBalances.map((b) => (
              <div
                key={b.accountId}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div
                    className="font-medium"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {b.accountLabel}
                  </div>
                  <div
                    className="text-[11px] tabular-nums"
                    style={{ color: "var(--text-muted)" }}
                  >
                    最新结账日 {b.statementDate}
                  </div>
                </div>
                <div
                  className="font-mono-num font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  {money(b.endingBalance)}
                </div>
              </div>
            ))}
            {latestBalances.length === 0 && (
              <div
                className="text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                尚未导入银行期末余额快照
              </div>
            )}
          </div>
        </div>

        {/* Investment Positions & Trades Coverage */}
        <div
          className="rounded-xl border p-3.5"
          style={{
            borderColor: "var(--border-default)",
            backgroundColor: "var(--bg-elevated)",
          }}
        >
          <div className="flex items-center justify-between text-xs">
            <span
              className="font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              投资组合快照与交易覆盖
            </span>
            <span
              className="tabular-nums"
              style={{ color: "var(--text-muted)" }}
            >
              持仓 {coverage.positionsLatestRowsCount} 行 · 交易{" "}
              {coverage.tradesRowsCount} 条
            </span>
          </div>
          <div className="mt-2.5 space-y-2 text-xs">
            {Object.entries(coverage.latestAsOfByAccount).map(
              ([acctId, asOf]) => (
                <div
                  key={acctId}
                  className="flex items-center justify-between gap-2"
                >
                  <span style={{ color: "var(--text-primary)" }}>
                    {formatAccountLabel(acctId)} 持仓快照
                  </span>
                  <span
                    className="font-mono-num text-[11px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    截至 {asOf}
                  </span>
                </div>
              )
            )}
            {coverage.tradesFiles.map((tf) => (
              <div
                key={tf.fileName}
                className="flex items-center justify-between gap-2"
              >
                <span style={{ color: "var(--text-primary)" }}>
                  {formatAccountLabel(tf.accountId)} 交易流水
                </span>
                <span
                  className="font-mono-num text-[11px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {tf.dateSpan} ({tf.loadedRowCount} 条)
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Progressive Disclosure: Underlying Local Data Files Inventory */}
      <div
        className="rounded-xl border"
        style={{
          borderColor: "var(--border-default)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        <button
          type="button"
          onClick={() => setShowFilesDetail((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium"
          style={{ color: "var(--text-secondary)" }}
        >
          <span>
            查看底层本地文件清单（{coverage.cashflowFilesCount} 个现金流文件 ·{" "}
            {coverage.balancesFiles.length} 个余额文件 ·{" "}
            {coverage.positionsFiles.length} 个持仓文件 ·{" "}
            {coverage.tradesFiles.length} 个交易文件）
          </span>
          {showFilesDetail ? (
            <ChevronUp className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" />
          )}
        </button>

        {showFilesDetail && (
          <div
            className="space-y-3 border-t px-4 py-3 text-xs"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {coverage.balancesFiles.length > 0 && (
              <div>
                <div
                  className="mb-1 font-medium"
                  style={{ color: "var(--text-primary)" }}
                >
                  银行余额快照文件
                </div>
                <div className="space-y-1">
                  {coverage.balancesFiles.map((bf) => (
                    <div
                      key={bf.fileName}
                      className="flex flex-wrap items-center justify-between gap-2 font-mono-num text-[11px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <span>{bf.fileName}</span>
                      <span>{bf.rowCount} 行</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div
                className="mb-1 font-medium"
                style={{ color: "var(--text-primary)" }}
              >
                持仓快照文件
              </div>
              <div className="space-y-1">
                {coverage.positionsFiles.map((pf) => (
                  <div
                    key={pf.fileName}
                    className="flex flex-wrap items-center justify-between gap-2 font-mono-num text-[11px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <span>{pf.fileName}</span>
                    <span>
                      {pf.asOfDate} · {pf.rowCount} 行{" "}
                      {pf.isLatestForAccount ? "(当前生效)" : "(历史归档)"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div
                className="mb-1 font-medium"
                style={{ color: "var(--text-primary)" }}
              >
                券商交易流水文件
              </div>
              <div className="space-y-1">
                {coverage.tradesFiles.map((tf) => (
                  <div
                    key={tf.fileName}
                    className="flex flex-wrap items-center justify-between gap-2 font-mono-num text-[11px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <span>{tf.fileName}</span>
                    <span>
                      去重后 {tf.loadedRowCount} / 原始 {tf.rawRowCount} 行
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
