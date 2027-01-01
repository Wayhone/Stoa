"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  ShieldCheck,
} from "lucide-react";
import { SegmentedTabs } from "./ui/WorkbenchPrimitives";

interface ExportSectionProps {
  allowSaveToDisk?: boolean;
  saveToDisk: boolean;
  onToggleSaveToDisk: (val: boolean) => void;
  isExporting: boolean;
  lastExportInfo: {
    fileName: string;
    savedRelativePath: string | null;
    format: "md" | "json";
    content: string;
  } | null;
  onTriggerExport: (
    format: "md" | "json",
    options?: { downloadInBrowser?: boolean }
  ) => Promise<string | null>;
}

export function ExportSection({
  allowSaveToDisk = true,
  saveToDisk,
  onToggleSaveToDisk,
  isExporting,
  lastExportInfo,
  onTriggerExport,
}: ExportSectionProps) {
  const [format, setFormat] = useState<"md" | "json">("md");
  const [showPreview, setShowPreview] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const currentMatchesFormat = lastExportInfo?.format === format;

  const handlePreview = async () => {
    await onTriggerExport(format, { downloadInBrowser: false });
    setShowPreview(true);
  };

  const handleCopy = async () => {
    let text = currentMatchesFormat ? lastExportInfo?.content ?? null : null;
    if (!text) {
      text = await onTriggerExport(format, { downloadInBrowser: false });
    }
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFormatChange = async (next: "md" | "json") => {
    setFormat(next);
    if (showPreview && lastExportInfo?.format !== next) {
      await onTriggerExport(next, { downloadInBrowser: false });
    }
  };

  return (
    <div className="space-y-4">
      {/* Privacy Protection Notice */}
      <div
        className="rounded-xl border p-3.5 text-xs leading-relaxed"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-default)",
          color: "var(--text-secondary)",
        }}
      >
        <div
          className="flex items-center gap-1.5 font-semibold"
          style={{ color: "var(--positive-text)" }}
        >
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>默认脱敏保护已启用</span>
        </div>
        <p className="mt-1.5">
          导出摘要包含：流动总资产与安全垫覆盖月数、账期完整性、月度收支储蓄率、消费分类对比、按渠道脱敏的待确认转账统计、三口径持仓估值与策略笔记原文。
        </p>
        <p className="mt-1" style={{ color: "var(--text-muted)" }}>
          自动剔除所有原始刷卡商户流水与个人转账对手方姓名；文件内保留汇总金额与权重供外部 AI 深度复盘。
        </p>
      </div>

      {/* Format Selection & Archive Toggle */}
      <div
        className="space-y-3.5 rounded-xl border p-4"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-default)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className="text-xs font-medium"
            style={{ color: "var(--text-primary)" }}
          >
            导出格式
          </span>
          <SegmentedTabs
            size="sm"
            value={format}
            onChange={handleFormatChange}
            options={[
              { id: "md", label: "Markdown 文本 (推荐)" },
              { id: "json", label: "JSON 结构化" },
            ]}
          />
        </div>

        {allowSaveToDisk && (
          <label
            className="flex cursor-pointer items-center gap-2.5 border-t pt-3 text-xs select-none"
            style={{
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            <input
              type="checkbox"
              checked={saveToDisk}
              onChange={(e) => onToggleSaveToDisk(e.target.checked)}
              className="h-3.5 w-3.5 rounded"
            />
            <span>下载时同步在本地归档备份（自动受隐私忽略保护）</span>
          </label>
        )}

        {/* Primary Action Buttons */}
        <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
          <button
            type="button"
            disabled={isExporting}
            onClick={() => onTriggerExport(format, { downloadInBrowser: true })}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2.5 text-xs font-medium transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{
              backgroundColor: "var(--accent-primary)",
              color: "var(--accent-contrast)",
            }}
          >
            {format === "md" ? (
              <FileText className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <FileCode2 className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>下载 {format === "md" ? "Markdown" : "JSON"}</span>
            <Download className="h-3.5 w-3.5 opacity-80" />
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium transition-colors disabled:opacity-50"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
              color: "var(--text-primary)",
            }}
          >
            {copied ? (
              <>
                <Check
                  className="h-3.5 w-3.5"
                  style={{ color: "var(--positive-text)" }}
                />
                <span style={{ color: "var(--positive-text)" }}>
                  已复制到剪贴板
                </span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>复制摘要全文</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => {
              if (showPreview && currentMatchesFormat) {
                setShowPreview(false);
              } else {
                handlePreview();
              }
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium transition-colors disabled:opacity-50"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
              color: "var(--text-secondary)",
            }}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>
              {showPreview && currentMatchesFormat ? "收起预览" : "脱敏预览"}
            </span>
          </button>
        </div>
      </div>

      {/* Latest Export Status & Scrollable Preview */}
      {lastExportInfo && (
        <div
          className="rounded-xl border p-3.5 text-xs"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-default)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div style={{ color: "var(--text-secondary)" }}>
              最近生成：
              <span
                className="font-mono-num font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {lastExportInfo.fileName}
              </span>
              {lastExportInfo.savedRelativePath && (
                <span
                  className="ml-2"
                  style={{ color: "var(--positive-text)" }}
                >
                  （已本地归档）
                </span>
              )}
            </div>
          </div>

          {showPreview && (
            <pre
              className="mt-3 max-h-[52vh] overflow-auto rounded-lg border p-3 font-mono-num text-[11px] leading-relaxed"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              {lastExportInfo.content}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
