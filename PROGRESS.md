# Stoa 项目进度与需求备忘录

## 核心定位
- **形态**：本地优先（Local-first）桌面 Web App，纯本地存储与确定性计算，不内置 LLM。
- **数据流**：制定标准 Schema + 转换 Prompt -> 外部 LLM 将原始银行/券商账单转为标准 CSV -> 导入 Stoa 可视化复盘 -> 一键导出结构化 MD / JSON 摘要给外部 AI 深度分析。

---

## 当前主线进度（按顺序一件一件推进）

- [x] **0. 仓库初始化与隐私保护**
  - Git 初始化，`.gitignore` 目录级屏蔽 `raw/`、`data/`、`notes/`、`exports/` 及敏感后缀。
  - 完成初始现金流、投资流水、持仓快照与复盘笔记的摸底。
- [x] **1. 目录结构与文件命名规范化**（规范见 `docs/DATA_CONVENTIONS.md`）
  - 拆分客观数据（`data/`）、原始账单（`raw/`）与主观笔记（`notes/`），清理根目录旧总表及 `raw/` 误放的重复账单。
  - 统一 `account_id`（`snake_case`）与双下划线命名规范（`<account_id>__<type>__<date_span_or_as_of>.csv`）。
  - 清理持仓快照：拆分 `robinhood` 与 `schwab_equity`，移除冗余的 `External_Cash_To_Invest`。
  - 确定 append-only 增量追加策略与「账期缺失/断档」覆盖矩阵识别机制。
- [x] **2. 敲定标准 Schema 与 LLM 账单转换 Prompt**（规范与 Prompt 见 `schemas/`，脚本见 `scripts/`）
  - 产出 `schemas/` 正式规范文档（`cashflow.md`、`trades.md`、`positions.md`）与三套可直接复制给外部 LLM 的转换 Prompt（`schemas/prompts/`）；全部枚举统一为英文 `snake_case`。
  - 现金流 Schema：11 列单列带符号金额、严格 `tx_type`（8 项）与 `category`（19 项）枚举、三层 `spend_tier`（旅行/事件、年费与半年/年度车险统一归入 `outlier`）、`trip_or_event` 标签、`status`（`confirmed` / `needs_review`）隔离未确认转账、按到账月同分类冲减与免息分期防重复记账规则。
  - 投资 Schema：`trades`（9 列，规范 `buy`/`sell`/`dividend`/`foreign_tax`/`share_receive` 等 11 项枚举，统一 `account_id`）与 `positions`（10 列，拆出纯大写 `ticker`、`asset_class`、`vesting_status` 并在 `notes` 保留 RSU/DER 区分，移除冗余权重列）。
  - 产出可复用迁移与校验脚本（`scripts/migrate_data.py`、`scripts/validate_data.py`），已将现有 `data/` 下 8 个 CSV（共 773 行）1:1 无损迁移至正式 Schema，统一 UTF-8 无 BOM 与 `\n` 换行符并通过全量校验（0 errors）。
- [x] **3. Phase 1 最小闭环 Web UI**（技术栈：`app/` 下 Next.js App Router + TypeScript + Tailwind CSS + Recharts，单命令本地启动，直读硬盘 `data/`、`notes/` 与 `raw/`）
  - 已清理一次性迁移脚本 `scripts/migrate_data.py`（保留 `scripts/validate_data.py`）。
  - 账期覆盖度检查：自动扫描 `data/cashflow/` 与 `raw/<account_id>/`，按账单结账月输出 `OK` / `EMPTY_CONFIRMED` / `UNCONVERTED` / `MISSING` 覆盖矩阵（如识别 `apple_card` 缺失 `2026-11`），并展示 `trades` 与 `positions` 最新生效快照。
  - 现金流核心看板：默认排除 `cc_payment` 与 `investment_transfer`、独立琥珀色面板隔离 `needs_review` 待确认转账、「包含全部消费 vs 剔除 `outlier` 日常基线」与「按到账月冲减净支出 vs 原始毛支出」双开关切换、月度收支结余/储蓄率趋势图、分类支出联动筛选与多维流水明细表。
  - 投资全景看板：支持「落袋已归属 `vested`（默认）/ 全口径含 `unvested` / 个人主动账户 `robinhood`」三口径一键切换；本地服务端通过 Yahoo Finance 批量公开接口仅传去重 `ticker` 拉取最新收盘价并缓存于 `data/.quote_cache.json`，支持手动刷新与离线缓存/快照/成本多级回退；集成 `notes/insights/` 只读可折叠策略纪律卡片与去重后交易/定投/分红/预扣税汇总。
  - 一键导出结构化复盘摘要：支持浏览器直接下载 Markdown / JSON 并可选同步归档至 `exports/stoa_review__<timestamp>.{md,json}`，默认脱敏隐藏原始刷卡商户与个人转账对手姓名。
  - **本地启动方式**：
    ```bash
    cd app && npm run dev
    # 浏览器打开 http://localhost:3000（生产构建校验：cd app && npm run build）
    ```
- [x] **4. 方案 A：Agent 一键批处理账单 Skill**（`.agents/skills/stoa-ingest/SKILL.md`）
  - 已完成实测：11 月 Apple Card 与 12 月新账单已批量入库并通过校验（现金流总计 714 条）。
- [x] **5. Phase 1.1 体验微调 & 首次 Git 提交**
  - 现金流文案直白化：「冲减净支出」改为「净支出（扣报销/退款/AA）」vs「原始支出」，并附简短 tooltip 说明。
  - 基线切换升级为三段式：**「全部消费 | 日常基线（不含 Outlier）| 仅看 Outlier」**，KPI 卡片、月度趋势图、分类支出条形图与明细表全量联动。
  - 现金流明细表将「加载更多（+100）」改为**每页 50 条的标准分页**（显示筛选总条数、第 X / Y 页与首页/上一页/下一页/末页按钮，筛选或开关变动自动回到第 1 页）。
  - 核查 `git status` 与 `git check-ignore` 确认无隐私文件后完成首次 Git 提交。
- [ ] **6. Phase 1.2 UI/UX 降噪与工作台重构（Antigravity 产品评估 & 方案对齐）**
  - **背景与气质定位**：解决 Phase 1 首页“全量拼接”、信息密度过高与工程术语裸露带来的阅读压迫感；呼应 *Stoa Poikile* 理念，定位为**克制有序的现代金融工作台**（偏 Linear / Stripe Dashboard 风格，既不走空洞极简风，也为 Phase 2 进阶分析模块预留清晰的子 Tab 扩展位）。
  - **信息架构重构（三主视图 + 次级运维抽屉）**：
    - 取消默认“全景拼接（All）”视图，改为 **「概览（Overview）/ 现金流（Cashflow）/ 投资组合（Investments）」** 三个主视图。
    - **数据健康（Coverage Matrix 与文件清单）** 退居次级入口（状态小圆点 + 抽屉/运维视图），不再占据首屏黄金位置。
    - **复盘导出（Export）** 合并顶部快捷按钮与底部大卡片，收进统一抽屉（MD/JSON 切换、脱敏预览、复制、下载、本地归档开关）。
  - **三档响应式布局（适配手机 / 折叠屏展开态 / 桌面宽屏）**：
    - `< 640px`（普通手机 / 折叠屏外屏）：顶部精简导航 + 右上角隐私/数据/导出快捷入口。
    - `640px – 1023px`（折叠屏内屏展开 / iPad 竖屏 / 半屏窗口）：**左侧窄图标栏（`64px` Icon Rail）**，保留侧边切换效率同时最大化图表与表格横向空间。
    - `≥ 1024px`（桌面宽屏）：完整左侧栏（`240px`，含列柱 Brand 标识、三主视图与底部视图/运维入口）。
  - **核心指标升级：「流动总资产（Liquid Assets）」与概览排法 B**：
    - 新增极轻的**银行账户期末余额快照**（随每月 Chase Checking & Savings 账单 PDF 顺手提取 Ending Balance，保持与券商 `positions` 独立、不混账；401(k)/HSA 等非流动退休账户暂不纳入月度主流程）。
    - 概览首屏采用**排法 B**（3 张主 KPI 卡）：**「流动总资产」**（银行活期储蓄 + 已归属投资组合，附 `?` 口径边界说明与 **活期备用金可覆盖月数** `银行活期储蓄 ÷ 月均日常基线支出`）、**「月均日常支出」**（日常基线 vs 含偶发）、**「近 N 月储蓄率」**；下方配月度收支双柱图 + 流动资产 100% 结构条 + Top 消费钻取与近期投资动态。
  - **全局隐私模式（Privacy Mode —「隐金额、留比例」）**：
    - 消除打开瞬间大号美元数字直给带来的心理/隐私刺眼感；支持一键切换（眼睛图标 + 快捷键 `H`，记忆偏好并支持默认开启）。
    - 隐藏所有绝对美元金额、持有股数（防倒推市值）及图表 Y 轴金额刻度；**保留**储蓄率、活期备用金覆盖月数、资产占比、持仓权重、消费分类占比、当日涨跌幅、公开现价与柱状图相对走势。
  - **各主视图渐进式披露与文案去工程腔**：
    - **现金流**：拆为 `分析概览 | 流水明细` 子 Tab；月度图摘除冗余第三柱与储蓄率双 Y 轴（改为悬停浮窗 + 图表下方独立月度储蓄率行）；「净支出 / 原始支出」口径与说明收进下拉 Popover；流水明细默认保留搜索 + 月份 + 分类，其余收进「更多筛选」，点击行滑出详情抽屉；待确认转账改为轻量提示条 + 抽屉核对。
    - **投资组合**：拆为 `持仓配置 | 交易与分红 | 策略笔记` 子 Tab；持仓主表瘦身至 5 列（标的 / 市值 / 占比 / 浮盈亏 / 现价与今日涨跌），点击行滑出详情抽屉（账户、归属状态、股数、成本、行情来源、快照日与关联交易）；策略笔记升级为独立双栏阅读视图；明确标注不含银行 Checking 余额。
    - **视觉与文案降噪**：移除 UI 正文中的模块编号、`Phase 1`、目录路径及 Schema 英文枚举名（口径说明统一收进 `?` 提示）；收敛彩色 Badge 数量，提升留白与主次字号对比。

---

## 需求暂挂池（Phase 2 及以后，先记下来防忘，暂不展开）

### 数据与行情
- [x] 公开免费股票行情拉取策略已敲定并纳入 Phase 1（仅用公开 Ticker 拉收盘价补齐市值，支持离线缓存/手填回退）
- [ ] **各账户账单出单日提醒（Statement Closing Reminder）**：按每张信用卡/银行账户的出单日配置，在「数据健康」面板展示下期出单预告与待更新账单提醒，降低漏更数据的阻力
- [ ] **产品化 PDF 自动解析（方案 C）**：Stoa 本地后端可选接入 BYOK LLM API（如个人 Gemini API Key），实现纯网页端拖入 PDF 一键解析落盘（无需依赖本地 Coding Agent）
- [ ] **网页粘贴导入助手（方案 B，可选）**：在覆盖矩阵点击 `UNCONVERTED` 格子一键复制 Prompt、粘贴外部 AI 输出的 CSV 自动校验并按 `account_id` 自动命名落盘
- [ ] Schwab 股权账户补充更完整的归属批次/交易数据（按需抓取）
- [ ] 跨账户还款金额精确对账校验（Checking Autopay vs 信用卡账单应还额）

### 现金流进阶诊断与模拟
- [ ] 「待确认转账」（大额 P2P / 跨境汇款）的 UI 快捷确认与归类流
- [ ] 餐饮 6 类细拆（本地堂食 / 外卖平台 / 快餐简餐 / 超市买菜 / 咖啡甜品 / 旅行餐饮）
- [ ] 用卡与订阅优化（积分点值 cpp 估值、年费回本进度、重叠订阅高亮）
- [ ] 减支与储蓄率滑块模拟器（实时重算月均净消费与储蓄率）

### 投资进阶复盘与税务
- [ ] 科技/AI 真实集中度穿透（拆解 QQQ 等 ETF 底层权重 vs 非科技防御层）
- [ ] 增量资金调仓 What-if 模拟
- [ ] Tax Lots 持有天数追踪（距离满 365 天 Long-term 倒计时）与已实现盈亏汇总
- [ ] 年底 Tax-Loss Harvesting（亏损抵税）测算与前后 30 天 Wash Sale（洗售规则）预警
- [ ] `notes/insights` 策略纪律锚点联动（如目标止盈价提醒、定投不断档检查）

### 移动端与部署演进（远期）
- [ ] 手机端自适应网页（Responsive + PWA 添加到主屏幕，配合局域网/Tailscale 访问本地 Mac 服务）
- [ ] 脱离 Mac 随时访问的云端/iCloud 同步方案（架构级升级，桌面端完全稳定后再评估）
