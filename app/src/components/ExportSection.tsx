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

interface ExportSectionProps {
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
  ) => Promise<void>;
}

export function ExportSection({
  saveToDisk,
  onToggleSaveToDisk,
  isExporting,
  lastExportInfo,
  onTriggerExport,
}: ExportSectionProps) {
  const [showPreview, setShowPreview] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const handlePreview = async (format: "md" | "json") => {
    await onTriggerExport(format, { downloadInBrowser: false });
    setShowPreview(true);
  };

  const handleCopy = async () => {
    if (!lastExportInfo?.content) return;
    await navigator.clipboard.writeText(lastExportInfo.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            04 · External AI Review Digest
          </span>
          <h2 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">
            一键导出结构化复盘摘要（默认脱敏）
          </h2>
          <p className="text-xs text-slate-500">
            将客观财务汇总与主观策略纪律一键打包为干净的 Markdown 或 JSON，直接发送给外部 AI 进行深度资产配置与现金流诊断。
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/90 bg-white p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              <span>默认隐私脱敏保护已开启</span>
            </div>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-600">
              导出内容包含：① 账期覆盖矩阵状态 · ② 月度收支储蓄率与「全口径 vs 剔除 Outlier 日常基线」分类汇总 · ③ 待确认转账按渠道脱敏统计（<strong>不含任何个人姓名、Zelle 对手方或几百行原始刷卡流水</strong>） · ④ 三口径持仓估值与分红/预扣税汇总 · ⑤{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">
                notes/insights/
              </code>{" "}
              策略笔记原文。
            </p>

            <label className="inline-flex cursor-pointer items-center gap-2 pt-1 text-xs font-medium text-slate-700 select-none">
              <input
                type="checkbox"
                checked={saveToDisk}
                onChange={(e) => onToggleSaveToDisk(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
              />
              <span>
                下载时同步写入本地{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono-num text-[11px]">
                  exports/stoa_review__&lt;timestamp&gt;
                </code>{" "}
                归档（受 .gitignore 保护）
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => onTriggerExport("md", { downloadInBrowser: true })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>导出 Markdown</span>
              <Download className="h-3.5 w-3.5 opacity-80" />
            </button>

            <button
              type="button"
              disabled={isExporting}
              onClick={() => onTriggerExport("json", { downloadInBrowser: true })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              <span>导出 JSON</span>
              <Download className="h-3.5 w-3.5 opacity-70" />
            </button>

            <button
              type="button"
              disabled={isExporting}
              onClick={() => handlePreview("md")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>在线预览摘要</span>
            </button>
          </div>
        </div>

        {lastExportInfo && (
          <div className="mt-4 rounded-md border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-slate-700">
                最近生成:{" "}
                <code className="font-mono-num font-semibold text-slate-900">
                  {lastExportInfo.fileName}
                </code>
                {lastExportInfo.savedRelativePath && (
                  <span className="ml-2 text-emerald-700">
                    (已落盘至{" "}
                    <code className="font-mono-num">
                      {lastExportInfo.savedRelativePath}
                    </code>
                    )
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" />
                      <span className="text-emerald-700">已复制全文</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>复制到剪贴板</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPreview((v) => !v)}
                  className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  {showPreview ? "隐藏预览" : "展开预览"}
                </button>
              </div>
            </div>

            {showPreview && (
              <pre className="mt-3 max-h-96 overflow-auto rounded border border-slate-200 bg-white p-3 font-mono-num text-[11px] leading-relaxed text-slate-700">
                {lastExportInfo.content}
              </pre>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
