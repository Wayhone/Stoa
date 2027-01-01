# Stoa

**Local-first personal finance & investment review workbench** — 本地优先的个人现金流与投资复盘工作台。

纯本地文件系统存储 + 确定性指标计算，不内置 LLM、不依赖外部数据库；通过标准 CSV Schema 与外部 AI 协作完成账单解析与深度复盘。

---

## 核心特性

1. **三主视图工作台与双主题视觉（Stoic Stone & Soft Dark Mode）**
   - 采用 **「概览 / 现金流 / 投资组合」** 三主视图与次级运维抽屉（数据健康、复盘导出）架构，支持手机 PWA、折叠屏/平板窄图标栏（`64px` Icon Rail）与桌面完整侧边栏三档自适应布局。
   - 内置低饱和暖灰石材纸感浅色主题（**Stoic Stone**）与柔和护眼深色模式（**Soft Dark Mode**），支持自动跟随系统与手动一键切换。
2. **流动总资产、安全垫与全局隐私模式（Privacy Mode）**
   - 通过 `data/balances/` 银行期末余额快照与已归属投资组合汇总 **「流动总资产」**，自动测算 **「安全垫」（银行 Checking + Savings）可覆盖月数** 与 100% 流动资产结构条。
   - 默认开启**全局隐私模式（「隐金额、留比例」）**，支持眼睛按钮与快捷键 `H` 秒切：隐藏所有个人绝对金额、持有股数与图表金额轴，保留储蓄率、安全垫覆盖月数、资产权重、分类占比、当日涨跌与公开现价。
3. **现金流渐进式看板（Cashflow & Savings Discipline）**
   - 拆分为 `分析概览 | 流水明细` 子视图；自动排除信用卡还款（`cc_payment`）与投资划转（`investment_transfer`），并通过轻量提示条 + 抽屉隔离未确认转账（`needs_review`）。
   - 支持 **「日常基线 | 全部消费 | 仅看偶发」** 与 **「净支出 | 原始支出」** 口径联动、干净双柱月度收支图 + 独立月度储蓄率条带、50 条/页分页以及点击行滑出交易凭证详情抽屉。
4. **投资组合全景与双栏策略阅读器（Investments & Strategy）**
   - 拆分为 `持仓配置 | 交易与分红 | 策略笔记` 子视图；支持 **落袋已归属（默认）/ 全口径（含未归属）/ 个人主动账户** 三口径切换。
   - 5 列精简持仓主表配合滑出式持仓详情抽屉（查看账户、归属状态、股数成本、批次拆分与关联交易）；本地仅传去重公开 `ticker` 拉取最新收盘价并支持多级离线回退；策略笔记采用独立双栏沉浸阅读视图。
5. **数据健康矩阵与一键脱敏复盘导出（Data Health & Export Drawers）**
   - 自动扫描本地 `data/` 与 `raw/` 生成账户 × 账单月覆盖矩阵及安全垫/持仓快照核对面板。
   - 统一导出抽屉支持 Markdown / JSON 切换、在线脱敏预览、一键复制与下载归档，默认剔除原始商户流水与个人转账对手姓名。
6. **手机端「极简零上云」离线版（iCloud 单文件快照 + Cloudflare Pages 静态 PWA）**
   - 一套代码支持双运行模式：Mac 本地 `npm run dev` 直读硬盘；`npm run build:static` 产出**无任何个人财务数据的纯静态空壳 PWA**（`app/out/`）。
   - Mac 端运行 `cd app && npm run snapshot` 一键打包 `exports/stoa_snapshot.json`（支持在 `.env.local` 配置 `STOA_ICLOUD_DIR` 自动同步至 iCloud Drive）；iPhone 端导入快照写入本机 **IndexedDB** 后，全月飞行模式/断网亦可秒开查看并纯前端导出脱敏 MD/JSON。
   - 详见 [docs/CLOUDFLARE_PAGES.md](docs/CLOUDFLARE_PAGES.md)。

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

生产构建、静态导出与单文件快照打包：

```bash
cd app
npm run typecheck
npm run build          # 本地动态模式构建
npm run build:static   # Cloudflare Pages 纯静态离线 PWA 导出 (产出 app/out/)
npm run snapshot       # 打包 exports/stoa_snapshot.json (支持 -- --refresh-quotes)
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
