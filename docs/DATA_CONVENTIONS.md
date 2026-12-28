# Stoa 数据目录、命名与增量管理规范

本文档定义 Stoa 本地数据层的目录结构、账户标识（`account_id`）、文件命名规则、增量追加策略及账期断档识别机制。

> **隐私约定**：`raw/`、`data/`、`notes/`、`exports/` 均已在 `.gitignore` 中目录级屏蔽，永远不会提交到 Git 仓库。

---

## 1. 目录结构与职责边界

```text
Stoa/
├── raw/                             # 原始只读账单（银行/券商导出的 PDF / CSV）
│   ├── amex_plat/                   # 按 account_id 分目录，保留银行原始文件名
│   ├── apple_card/
│   ├── chase_cfu/
│   ├── chase_csp/
│   ├── chase_checking_savings/
│   ├── robinhood/
│   └── schwab_equity/
├── data/                            # 标准化客观 CSV（供 Stoa 直接解析计算）
│   ├── cashflow/                    # 现金流账单流水（信用卡 + Checking/Savings）
│   ├── balances/                    # 银行账户期末余额快照（Checking + Savings 安全垫）
│   └── investments/
│       ├── trades/                  # 券商活动流水（买卖 / 定投 / 分红 / 预扣税）
│       └── positions/               # 分账户持仓快照（按快照日期存放）
├── notes/                           # 主观复盘、策略纪律与决策笔记（Markdown）
│   └── insights/                    # 投资原则、阶段复盘、止盈/定投锚点
└── exports/                         # Stoa 导出的结构化复盘摘要（MD / JSON）
```

**分层原则**：
- **`raw/` 只读留底**：直接放银行/券商下载的原始文件，**不强求重命名原始文件名**（降低每月下载的摩擦，同时保留原始审计凭证）。
- **`data/` 客观事实**：仅存放按标准 Schema 转换后的客观流水与持仓快照，不包含主观评论或跨账户重复计算的资金项（例如银行待投现金不重复写入券商持仓）。
- **`notes/` 主观决策**：存放复盘心得、资产配置原则、目标价/纪律锚点等 Markdown 文档，与客观数据解耦。

---

## 2. 账户标识规范（`account_id`）

所有目录名（`raw/<account_id>/`）与标准化数据文件前缀均统一使用小写 `snake_case`：

| `account_id` | 账户名称 | 业务域 | 说明 |
|---|---|---|---|
| `amex_plat` | Amex Platinum | `cashflow` | 信用卡（月结单） |
| `apple_card` | Apple Card | `cashflow` | 信用卡（自然月末出账） |
| `chase_cfu` | Chase Freedom Unlimited | `cashflow` | 信用卡（月结单） |
| `chase_csp` | Chase Sapphire Preferred | `cashflow` | 信用卡（月结单） |
| `chase_checking_savings` | Chase Checking & Savings | `cashflow` | 银行合并月结单（主账户 Checking + 关联 Savings） |
| `robinhood` | Robinhood Brokerage | `investments` | 个人主动券商账户（含交易流水与持仓快照） |
| `schwab_equity` | Charles Schwab Equity Awards | `investments` | 公司股权激励账户（Vested / Unvested RSU / DER / Cash） |

新增账户时，只需在 `raw/` 下新建对应的 `<account_id>/` 目录，并在 `data/` 中使用相同前缀即可，无需修改已有文件。

---

## 3. 文件命名规范

`data/` 与 `notes/` 统一采用双下划线 `__` 分隔元数据字段，便于程序确定性解析与按字典序自然排序：

### 3.1 现金流流水（`data/cashflow/`）
- **多账期打包文件**：`<account_id>__cashflow__<YYYY-MM>_to_<YYYY-MM>.csv`
  - 示例：`amex_plat__cashflow__2026-06_to_2026-11.csv`
- **单月增量文件**：`<account_id>__cashflow__<YYYY-MM>.csv`
  - 示例：`amex_plat__cashflow__2026-12.csv`
- **日期口径**：文件名中的 `<YYYY-MM>` 统一对应**账单月（`Statement_Date` 所在月份）**，而非单笔交易发生日，确保每个月度账单与 `raw/` 下的月结单 PDF 一一对应。

### 3.2 银行账户期末余额快照（`data/balances/`）
- **多账期打包文件**：`<account_id>__balances__<YYYY-MM>_to_<YYYY-MM>.csv`
  - 示例：`chase_checking_savings__balances__2026-01_to_2026-12.csv`
- **单月增量文件**：`<account_id>__balances__<YYYY-MM>.csv`
  - 示例：`chase_checking_savings__balances__2027-01.csv`
- **职责边界**：随每月银行 Checking/Savings 账单顺手提取当期 `Ending Balance`，与券商 `positions` 保持独立，用于计算「安全垫」与「流动总资产」。

### 3.3 券商活动流水（`data/investments/trades/`）
- **区间流水文件**：`<account_id>__trades__<YYYY-MM-DD>_to_<YYYY-MM-DD>.csv`
  - 示例：`robinhood__trades__2025-09-02_to_2026-12-23.csv`
- **日期口径**：对应文件内实际覆盖的起止日期（或券商导出的查询起止日期）。

### 3.4 分账户持仓快照（`data/investments/positions/`）
- **快照文件**：`<account_id>__positions__<YYYY-MM-DD>.csv`
  - 示例：`robinhood__positions__2026-12-26.csv`、`schwab_equity__positions__2026-12-26.csv`
- **分账户原则**：每个券商/股权账户独立存放快照文件，便于看板按「落袋已归属 / 全口径 / 个人主动账户」自由组合切换。

### 3.5 主观笔记（`notes/insights/`）
- **命名格式**：`<YYYY-MM-DD>__<topic_slug>.md`
  - 示例：`2026-12-26__investment_strategy_and_review.md`

---

## 4. 增量文件追加策略

核心原则：**只追加新文件（Append-only），不手工编辑合并旧 CSV**。

1. **现金流与银行余额月度增量**：
   - 将新下载的银行 PDF 放入 `raw/<account_id>/`。
   - 用标准转换 Prompt（`schemas/prompts/`）转为标准 CSV，直接保存为 `data/cashflow/<account_id>__cashflow__<YYYY-MM>.csv`。
   - 若为银行活期/储蓄账户（如 `chase_checking_savings`），同步将账单汇总页的期末余额保存为 `data/balances/<account_id>__balances__<YYYY-MM>.csv`。
   - 若某个月一次补齐多期账单，保存为 `<account_id>__cashflow__<YYYY-MM>_to_<YYYY-MM>.csv`（及对应的 `balances` 范围文件）。
2. **券商交易增量**：
   - 推荐按增量日期区间导出并保存为新的 `<account_id>__trades__<start>_to_<end>.csv`；若券商只支持全量/年度导出，也可用覆盖区间的新文件替换旧文件。
   - Stoa 加载同一账户的多个流水文件时，按确定性行指纹去重（`account_id + date + ticker + action + quantity + total_amount`），防止边界日重叠造成重复计入。
3. **持仓快照增量**：
   - 每次更新持仓时**不覆盖旧日期快照**，而是新增 `<account_id>__positions__<YYYY-MM-DD>.csv`。
   - Stoa 默认取各账户最新 `as_of_date` 作为当前持仓，同时自然保留历史快照轨迹。

---

## 5. 「账期缺失 / 断档」识别机制

Stoa 在加载 `data/cashflow/` 时，自动生成**账户 × 账单月（`YYYY-MM`）覆盖矩阵**，实现一眼可见的断档检查：

1. **主数据源（已入库覆盖）**：
   - 扫描 `data/cashflow/*.csv`，按 `account_id` 提取所有出现过的 `Statement_Date` 月份（`YYYY-MM`）。
   - 对每个活跃现金流账户，取全局 `[min_month, max_month]`（或该账户首次出现月到当前最新月）作为期望连续月份序列。
   - 凡是落在期望区间内但缺失的 `(account_id, YYYY-MM)`，标记为 **`MISSING`（账期断档）**。
2. **零消费账单处理（防误报）**：
   - 若某张信用卡当月无任何消费与还款（0 笔交易），只需放入一个**仅含表头的空 CSV**（如 `apple_card__cashflow__2026-12.csv`）。
   - 解析器识别到文件名中的 `<YYYY-MM>` 且表头合法，将其标记为 **`EMPTY_CONFIRMED`（已核对零交易）**，而非断档。
3. **跨层核对（`raw/` vs `data/`，可选增强）**：
   - 对比 `raw/<account_id>/` 中已下载的 PDF 账单数量/月份与 `data/cashflow/` 中已入库的账单月，若 `raw/` 有文件但 `data/` 无对应月份，标记为 **`UNCONVERTED`（已下载待转换）**。
