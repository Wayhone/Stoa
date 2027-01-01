import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadDashboardData } from "../src/lib/loader";
import { getRepoPaths } from "../src/lib/paths";
import {
  STOA_SNAPSHOT_SCHEMA_VERSION,
  StoaSnapshotFile,
} from "../src/lib/types";

function parseDotEnvFile(filePath: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!fs.existsSync(filePath)) return result;

  const raw = fs.readFileSync(filePath, "utf-8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const cleaned = trimmed.startsWith("export ")
      ? trimmed.slice("export ".length).trim()
      : trimmed;
    const eqIdx = cleaned.indexOf("=");
    if (eqIdx <= 0) continue;

    const key = cleaned.slice(0, eqIdx).trim();
    let val = cleaned.slice(eqIdx + 1).trim();

    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    } else {
      const commentIdx = val.indexOf(" #");
      if (commentIdx >= 0) {
        val = val.slice(0, commentIdx).trim();
      }
    }

    result[key] = val;
  }
  return result;
}

function expandHomeDir(inputPath: string): string {
  if (inputPath === "~") return os.homedir();
  if (inputPath.startsWith("~/") || inputPath.startsWith("~\\")) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

function resolveConfiguredIcloudDir(repoRoot: string): {
  dirPath: string | null;
  sourceLabel: string | null;
} {
  if (process.env.STOA_ICLOUD_DIR && process.env.STOA_ICLOUD_DIR.trim()) {
    return {
      dirPath: path.resolve(expandHomeDir(process.env.STOA_ICLOUD_DIR.trim())),
      sourceLabel: "环境变量 STOA_ICLOUD_DIR",
    };
  }

  const candidateEnvFiles = [
    {
      fullPath: path.join(repoRoot, ".env.local"),
      label: ".env.local",
    },
    {
      fullPath: path.join(repoRoot, "app", ".env.local"),
      label: "app/.env.local",
    },
  ];

  for (const candidate of candidateEnvFiles) {
    const parsed = parseDotEnvFile(candidate.fullPath);
    const rawVal = parsed.STOA_ICLOUD_DIR?.trim();
    if (rawVal) {
      return {
        dirPath: path.resolve(repoRoot, expandHomeDir(rawVal)),
        sourceLabel: candidate.label,
      };
    }
  }

  return { dirPath: null, sourceLabel: null };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(
      [
        "Usage: npm run snapshot [-- --refresh-quotes] [-- --out <path>]",
        "",
        "Options:",
        "  --refresh-quotes   拉取最新 Yahoo Finance 公开收盘价后再打包快照",
        "  --out <path>       自定义输出路径（默认：<repo>/exports/stoa_snapshot.json）",
      ].join("\n")
    );
    return;
  }

  const forceRefreshQuotes = args.includes("--refresh-quotes");
  const outFlagIdx = args.indexOf("--out");
  const customOutArg =
    outFlagIdx >= 0 && args[outFlagIdx + 1] ? args[outFlagIdx + 1] : null;

  const paths = getRepoPaths();
  const outputPath = customOutArg
    ? path.resolve(process.cwd(), expandHomeDir(customOutArg))
    : path.join(paths.exportsDir, "stoa_snapshot.json");

  console.log(
    `[Stoa Snapshot] 正在加载本地账本数据${
      forceRefreshQuotes ? "（含实时收盘价刷新）" : "（使用本地行情缓存）"
    }...`
  );

  const payload = await loadDashboardData({ forceRefreshQuotes });
  const generatedAt = new Date().toISOString();

  const snapshot: StoaSnapshotFile = {
    snapshotSchemaVersion: STOA_SNAPSHOT_SCHEMA_VERSION,
    generatedAt,
    payload: {
      ...payload,
      generatedAt,
    },
  };

  const serialized = JSON.stringify(snapshot, null, 2) + "\n";
  const byteSize = Buffer.byteLength(serialized, "utf-8");

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, serialized, "utf-8");

  const relOut = path.relative(paths.repoRoot, outputPath) || outputPath;
  console.log(
    `[Stoa Snapshot] 快照生成成功 -> ${relOut} (${formatBytes(byteSize)})`
  );
  console.log(
    `  · Schema: ${snapshot.snapshotSchemaVersion} | 生成时间: ${generatedAt}`
  );
  console.log(
    `  · 数据规模: 现金流 ${payload.cashflow.length} 条 | 银行余额 ${payload.balances.length} 期 | 持仓 ${payload.positions.length} 行 | 交易 ${payload.trades.length} 条 | 策略笔记 ${payload.insights.length} 篇`
  );
  console.log(
    `  · 行情状态: ${payload.quoteStatus.mode} (缓存时间: ${
      payload.quoteStatus.cacheUpdatedAt ?? "无"
    })`
  );

  const { dirPath: icloudDir, sourceLabel } = resolveConfiguredIcloudDir(
    paths.repoRoot
  );
  if (icloudDir) {
    try {
      fs.mkdirSync(icloudDir, { recursive: true });
      const icloudTarget = path.join(icloudDir, "stoa_snapshot.json");
      fs.copyFileSync(outputPath, icloudTarget);
      console.log(
        `[Stoa Snapshot] 已同步复制至 iCloud 目录 (${sourceLabel}):\n  -> ${icloudTarget}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(
        `[Stoa Snapshot] 同步写入 STOA_ICLOUD_DIR (${icloudDir}) 失败: ${msg}`
      );
      process.exitCode = 1;
    }
  } else {
    console.log(
      `[Stoa Snapshot] 提示: 可在仓库根目录 .env.local 配置 STOA_ICLOUD_DIR="~/Library/Mobile Documents/com~apple~CloudDocs/Stoa" 实现打包后自动同步到 iCloud Drive。`
    );
  }
}

main().catch((err) => {
  console.error("[Stoa Snapshot] 打包失败:", err);
  process.exit(1);
});
