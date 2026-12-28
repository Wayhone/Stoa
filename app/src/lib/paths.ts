import fs from "node:fs";
import path from "node:path";

export interface RepoPaths {
  repoRoot: string;
  dataDir: string;
  cashflowDir: string;
  balancesDir: string;
  tradesDir: string;
  positionsDir: string;
  rawDir: string;
  notesDir: string;
  insightsDir: string;
  exportsDir: string;
  quoteCachePath: string;
}

export function resolveRepoRoot(): string {
  if (process.env.STOA_ROOT) {
    return path.resolve(process.env.STOA_ROOT);
  }
  const cwd = process.cwd();
  // When running from app/, parent directory is the Stoa repo root
  if (
    fs.existsSync(path.join(cwd, "schemas")) &&
    fs.existsSync(path.join(cwd, "PROGRESS.md"))
  ) {
    return cwd;
  }
  const parent = path.resolve(cwd, "..");
  if (
    fs.existsSync(path.join(parent, "schemas")) ||
    fs.existsSync(path.join(parent, "data"))
  ) {
    return parent;
  }
  return parent;
}

export function getRepoPaths(): RepoPaths {
  const repoRoot = resolveRepoRoot();
  const dataDir = path.join(repoRoot, "data");
  return {
    repoRoot,
    dataDir,
    cashflowDir: path.join(dataDir, "cashflow"),
    balancesDir: path.join(dataDir, "balances"),
    tradesDir: path.join(dataDir, "investments", "trades"),
    positionsDir: path.join(dataDir, "investments", "positions"),
    rawDir: path.join(repoRoot, "raw"),
    notesDir: path.join(repoRoot, "notes"),
    insightsDir: path.join(repoRoot, "notes", "insights"),
    exportsDir: path.join(repoRoot, "exports"),
    quoteCachePath: path.join(dataDir, ".quote_cache.json"),
  };
}
