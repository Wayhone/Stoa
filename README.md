# Stoa

**Local-first personal finance & investment review workbench** — 本地优先的个人现金流与投资复盘工作台。

纯本地文件系统存储 + 确定性指标计算，不内置 LLM、不依赖外部数据库；通过标准 CSV Schema 与外部 AI 协作完成账单解析与深度复盘。

---

## 核心特性

1. **账期覆盖度矩阵（Coverage Matrix）**
   - 自动扫描本地 `data/cashflow/` 与 `raw/<account_id>/`，按账户 × 账单月输出 `OK` / `EMPTY_CONFIRMED` / `UNCONVERTED` / `MISSING` 状态，一眼定位漏导或待转换的月结单。
   - 自动识别 `trades` 区间流水与各账户最新生效的 `positions` 持仓快照。
2. **现金流核心看板（Cashflow & Savings Discipline）**
   - 自动排除信用卡还款（`cc_payment`）与投资划转（`investment_transfer`），防重复计入消费；独立面板隔离未确认转账（`status = needs_review`）。
   - 三段式基线切换：**「全部消费 | 日常基线（不含 Outlier）| 仅看 Outlier」**。
   - 支出统计口径切换：**「净支出（扣报销/退款/AA）」vs「原始支出」**。
   - 月度收支/结余/储蓄率趋势图、可联动筛选的分类支出条形图、以及支持多维过滤与 50 条/页标准分页的流水明细表。
3. **投资全景看板（Investments Overview）**
   - 三口径一键切换：**落袋已归属（`vested`，默认）/ 全口径含未归属（`all`）/ 个人主动账户（`robinhood`）**。
   - 通过 Yahoo Finance 批量公开接口仅传去重 `ticker` 拉取最新收盘价并缓存至本地 `data/.quote_cache.json`，支持手动刷新与多级离线回退。
   - 汇总去重后的买卖、定投、分红与股息预扣税，并只读展示 `notes/insights/` 中的策略纪律笔记。
4. **一键脱敏复盘导出（Structured Export）**
   - 支持一键下载或同步归档 Markdown / JSON 结构化摘要至 `exports/`，默认隐藏原始商户描述与个人转账对手姓名，便于安全投喂给外部 LLM 做深度复盘。

---

## 目录结构

```text
Stoa/
├── app/                         # Next.js (App Router) + TypeScript + Tailwind + Recharts 本地 Web App
├── schemas/                     # 标准 CSV Schema 规范与外部 LLM 转换 Prompt
│   └── prompts/                 # cashflow / trades / positions 转换 Prompt
├── scripts/
│   └── validate_data.py         # 本地数据 Schema 与完整性校验脚本
├── docs/
│   └── DATA_CONVENTIONS.md      # 目录、account_id、文件命名与增量追加规范
├── .agents/skills/stoa-ingest/  # Coding Agent 批量账单入库 Skill
├── PROGRESS.md                  # 项目进度与后续规划备忘录
│
│   # 以下目录已通过 .gitignore 严格屏蔽，仅存于本地，永不入库：
├── raw/                         # 原始银行/券商账单 PDF / CSV（只读留底）
├── data/                        # 标准化客观 CSV 与本地行情缓存 (.quote_cache.json)
├── notes/                       # 主观复盘与投资策略笔记 (Markdown)
└── exports/                     # 导出的结构化复盘摘要 (MD / JSON)
```

---

## 快速开始

### 1. 启动本地 Web UI

```bash
cd app
npm install
npm run dev
```

浏览器打开 <http://localhost:3000> 即可访问。

生产构建与类型检查：

```bash
cd app
npm run typecheck
npm run build
```

### 2. 日常账单入库流程

1. 将银行/券商下载的原始账单放入 `raw/<account_id>/`（保留原文件名即可）。
2. 使用 `schemas/prompts/` 中的对应 Prompt（或调用本地 Agent 的 `stoa-ingest` Skill）将其转换为标准 CSV 并写入 `data/`。
3. 运行校验脚本确保 0 报错：

```bash
python3 scripts/validate_data.py
```

4. 刷新浏览器即可在看板中查看最新账期覆盖度、现金流与持仓分析。

---

## 隐私与安全约定

- `.gitignore` 已目录级屏蔽 `raw/`、`data/`、`notes/`、`exports/` 及 `*.csv`、`*.pdf`、`*.xlsx` 等敏感后缀。
- 行情刷新仅向公开行情接口发送去重后的股票代码（`ticker`），不上传任何持仓数量、成本或账户信息。
- 导出给外部 AI 分析的摘要默认脱敏，不包含原始商户流水与个人转账对手姓名。
