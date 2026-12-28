# Stoa 标准 CSV Schema 与外部 LLM 转换规范

本目录定义 Stoa 的四类核心标准 CSV Schema 及配套的外部 LLM 账单转换 Prompt 模板。

> **隐私边界**：本目录纳入 Git 版本控制，**严禁包含任何个人真实财务数据、真实商户流水或账户余额**。文档中的示例行均为脱敏虚构数据。

---

## 目录结构

```text
schemas/
├── README.md                  # 本总览与通用 CSV 格式约束
├── cashflow.md                # 现金流流水 Schema（信用卡 + Checking/Savings）
├── balances.md                # 银行账户期末余额快照 Schema（安全垫 / Checking + Savings）
├── trades.md                  # 券商活动流水 Schema（买卖 / 定投 / 分红 / 预扣税）
├── positions.md               # 分账户持仓快照 Schema
└── prompts/
    ├── cashflow_prompt.md     # 银行/信用卡账单 PDF -> 标准 cashflow CSV Prompt
    ├── balances_prompt.md     # 银行月结单 PDF -> 标准 balances CSV Prompt
    ├── trades_prompt.md       # 券商交易记录 CSV/PDF -> 标准 trades CSV Prompt
    └── positions_prompt.md    # 券商/股权持仓截图或导出 -> 标准 positions CSV Prompt
```

---

## 通用 CSV 格式约束（四类文件共用）

1. **编码与换行符**：
   - 必须使用 **UTF-8（无 BOM）** 编码。
   - 行结束符统一使用 Unix **`\n`（LF）**，禁止 `\r\n`（CRLF）。
   - 文件末尾保留一个换行符。
2. **CSV 转义（RFC 4180）**：
   - 逗号 `,` 分隔；字段值包含逗号、双引号或换行时，必须用双引号 `"` 包裹，内部双引号转义为 `""`。
3. **表头与列序**：
   - 第一行必须为精确表头，列名全部小写 `snake_case`，严格按各 Schema 规定的列顺序输出。
   - **零交易账单**（如信用卡当月无消费无还款）仅输出表头行，文件按 `docs/DATA_CONVENTIONS.md` 命名，供 Stoa 识别为 `EMPTY_CONFIRMED`。
4. **日期格式**：
   - 所有日期字段统一使用 ISO-8601 格式 **`YYYY-MM-DD`**（如 `2026-10-31`）。
5. **数值与符号**：
   - 金额与数量为纯十进制数字，**禁止**货币符号（`$`）、千分位逗号（`,`）或括号负号（`($10.00)`）。
   - 现金流与交易金额采用**单列带符号规则**：资金流出（支出 / 买入 / 预扣税 / 转出）为**负数**，资金流入（收入 / 报销 / 退款 / 卖出 / 分红）为**正数**。
6. **枚举风格**：
   - 所有枚举值统一使用英文小写 **`snake_case`**，与 `account_id` 规范一致，彻底消除跨卡、跨模型的中英文标点与同义词漂移。
   - 股票代码 `ticker` 与币种 `currency` 使用**大写**（如 `GOOG`、`QQQ`、`USD`）。
7. **空值表示**：
   - 可选或条件留空字段直接输出空字符串（相邻两个逗号 `,,`），禁止写入 `N/A`、`null`、`None` 或 `-`。

---

## 本地校验

可使用仓库内的校验脚本对 `data/` 下所有 CSV 进行自动化 Schema 与完整性校验：

```bash
python3 scripts/validate_data.py
```
