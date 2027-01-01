# Stoa 项目进度与需求备忘录

## 核心定位
- **形态**：本地优先（Local-first）+ 彻底解耦（确定性账本 vs 外部 AI/Agent），不内置 LLM。
- **数据流**：外部 Agent（`stoa-ingest`）按标准 Schema 将原始账单转为本地 CSV → Mac 本地工作台直读 `data/`；移动端通过 **iCloud 单文件快照（`stoa_snapshot.json`）+ 静态 PWA（手机本地 IndexedDB 离线存储）** 实现零上云、脱离 Mac 随时查看 → 一键导出/复制场景化复盘包给外部 AI（Gemini / Claude / GPT）深度分析。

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
- [x] **6. Phase 1.2 UI/UX 降噪与工作台重构（Antigravity 产品评估 & 方案对齐）**
  - **背景与气质定位**：解决 Phase 1 首页“全量拼接”、信息密度过高与工程术语裸露带来的阅读压迫感；呼应 *Stoa Poikile* 理念，定位为**克制有序的现代金融工作台**（偏 Linear / Stripe Dashboard 风格，既不走空洞极简风，也为 Phase 2 进阶分析模块预留清晰的子 Tab 扩展位）。
  - **双主题视觉体系（Stoic Stone & Soft Dark Mode）**：
    - 告别刺眼纯白背景，浅色主题升级为低饱和暖灰/石材纸感（**Stoic Stone**，`#EFECE6` 画布 + `#F8F6F1` 温润纸感卡片）；配套柔和护眼的玄武岩深色模式（**Soft Dark Mode**），支持「自动跟随系统 / 暖石浅色 / 深色模式」三态无闪烁切换。
  - **信息架构重构（三主视图 + 次级运维抽屉）**：
    - 取消默认“全景拼接（All）”视图，改为 **「概览（Overview）/ 现金流（Cashflow）/ 投资组合（Investments）」** 三个主视图。
    - **数据健康（Coverage Matrix、银行余额快照与文件清单）** 退居次级入口（状态小圆点 + 滑出抽屉），不再占据首屏黄金位置。
    - **复盘导出（Export）** 合并顶部快捷按钮与底部大卡片，收进统一抽屉（MD/JSON 切换、脱敏预览、一键复制、下载、本地归档开关）。
  - **三档响应式布局（适配手机 PWA / 折叠屏展开态 / 桌面宽屏）**：
    - `< 640px`（普通手机 / 折叠屏外屏）：顶部精简品牌与工具图标（隐私/主题/数据/导出）+ 底部三主视图切换栏（保留 PWA 独立窗口单手可达性）。
    - `640px – 1023px`（折叠屏内屏展开 / iPad 竖屏 / 半屏窗口）：**左侧窄图标栏（`64px` Icon Rail）**，保留侧边切换效率同时最大化图表与表格横向空间。
    - `≥ 1024px`（桌面宽屏）：完整左侧栏（`240px`，含列柱 Brand 标识、三主视图与底部运维/隐私/主题入口）。
  - **核心指标升级：「流动总资产（Liquid Assets）」、「安全垫」与概览排法 B**：
    - 新增极轻的**银行账户期末余额快照**（`data/balances/` Schema、Prompt、校验器与 `stoa-ingest` 联动，已从现有 Chase Checking & Savings 月结单提取全年 Ending Balance 落盘；保持与券商 `positions` 独立、不混账）。
    - 概览首屏采用**排法 B**（3 张主 KPI 卡）：**「流动总资产」**（银行安全垫 + 已归属投资组合，附 `?` 口径边界说明与 **安全垫可覆盖月数** `银行安全垫 ÷ 月均日常基线支出`）、**「月均日常支出」**（日常基线 vs 含偶发）、**「近 N 月储蓄率」**；下方配 100% 流动资产结构条 + 月度收支双柱图（附各月储蓄率条带）+ 主要消费分类钻取与近期投资动态。
  - **全局隐私模式（Privacy Mode —「隐金额、留比例」）**：
    - 默认开启隐私模式（打开即隐金额、留比例，并可切换是否每次默认开启或记忆上次状态）；支持一键切换（眼睛图标 + 全局快捷键 `H`）。
    - 隐藏所有绝对美元金额、持有股数（防倒推市值）及图表 Y 轴金额刻度；**保留**储蓄率、安全垫覆盖月数、资产占比、持仓权重、消费分类占比、当日涨跌幅、公开现价与柱状图相对走势。
  - **各主视图渐进式披露与文案去工程腔**：
    - **现金流**：拆为 `分析概览 | 流水明细` 子 Tab；月度图摘除冗余第三柱与储蓄率双 Y 轴（改为悬停浮窗 + 图表下方独立月度储蓄率交互条带）；「净支出 / 原始支出」口径与说明收进下拉 Popover；流水明细默认保留搜索 + 月份 + 分类，其余收进「更多筛选」，点击行滑出详情抽屉；待确认转账改为轻量提示条 + 抽屉核对。
    - **投资组合**：拆为 `持仓配置 | 交易与分红 | 策略笔记` 子 Tab；持仓主表瘦身至 5 列（标的 / 市值 / 占比 / 浮盈亏 / 现价与今日涨跌），点击行滑出详情抽屉（账户、归属状态、股数、成本、行情来源、快照日、批次拆分与关联历史交易）；策略笔记升级为独立双栏阅读视图；明确标注不含银行安全垫余额。
    - **视觉与文案降噪**：移除 UI 正文中的模块编号、`Phase 1`、目录路径及 Schema 英文枚举名（口径说明统一收进 `?` 提示）；收敛彩色 Badge 数量，提升留白与主次字号对比。
- [x] **7. Phase 1.3 现金流交互优化 & 智能账单出单日（防缺失误报）**
  - **月度趋势图时间范围选择**：为「概览」与「现金流」的月度收支柱状图增加时间窗切换（`近 6 个月 | 近 12 个月 | 全部`），手机竖屏默认 `近 6 个月`、桌面默认 `近 12 个月`，彻底解决 13+ 个月在竖屏下拥挤的问题。
  - **现金流默认口径调整**：现金流页默认改为「全部消费」，将「日常基线（不含偶发）」与「仅看偶发」作为对比视角（概览页「安全垫可覆盖月数」继续使用日常基线口径，保持严谨）。
  - **消除明细表筛选重叠**：将顶部「全部 / 日常基线 / 仅看偶发」三段开关限定在「分析概览」子 Tab；「流水明细」子 Tab 统一收口为单一的「支出层级」筛选器（含 `全部层级 | 固定支出 | 日常弹性 | 日常基线（固定+弹性）| 偶发大额`），钻取跳转时自动映射，杜绝双筛选器冲突出 0 条记录。
  - **按账户出单日消除「缺账期」误报**：为 5 个现金流账户配置出单日规则（含跨月次月 1 日出单的 Apple Card 及周末顺延缓冲），覆盖矩阵新增中性状态 **`NOT_YET_ISSUED`（未出账，显示预计出单日）**，不再把尚未出单的月份标红为 `MISSING`。
- [x] **8. Phase 1.4 移动端触控与口径热修 & Git 提交**
  - **根治 iOS / 折叠屏内屏竖屏触控热区纵向错位**：移除 `globals.css` 与 `StoaDashboard` 外层固定视口假滚动锁定，改为原生文档流滚动（移动顶栏 `sticky top-0`、底栏 `fixed bottom-0`、侧栏 `sticky top-0 h-[100dvh]`、`SlideOverDrawer` 通过 `document.body` Portal 定位），并在 `< 1024px` 下确保表单控件字号 `≥ 16px` 防止 iOS 隐式缩放。
  - **修复 `HelpTip` 气泡横向溢出屏幕**：改为 `document.body` Portal + `fixed` 定位，动态根据按钮位置将气泡严格钳制在视口左右 `12px` 安全边距内并在底部空间不足时自动向上翻转。
  - **校准概览储蓄率与趋势图默认口径**：「近 N 月储蓄率」主数字改为真实全口径储蓄率（含偶发消费），日常基线作为副注对比；概览月度趋势图默认视角改为「全部消费」（安全垫可覆盖月数与月均日常支出保持日常基线口径）。
- [x] **9. Phase 2.1：手机端「极简零上云」离线版（iCloud 单文件快照 + Cloudflare Pages 静态 PWA）**（部署指南见 `docs/CLOUDFLARE_PAGES.md`）
  - **Mac 端一键快照打包（`cd app && npm run snapshot`）**：新增 `app/scripts/build-snapshot.ts`，复用 `loadDashboardData`（支持 `-- --refresh-quotes` 打包前刷新收盘价）输出带 `snapshotSchemaVersion`（`stoa.snapshot.v1`）与 `generatedAt` 的 `exports/stoa_snapshot.json`；支持在 `.env.local` 配置 `STOA_ICLOUD_DIR` 自动同步复制至 Mac 的 iCloud Drive 目录，并已联动更新 `.agents/skills/stoa-ingest/SKILL.md`。
  - **Next.js 双模式与离线外壳缓存**：`app/next.config.ts` 在 `STOA_STATIC_EXPORT=1`（`npm run build:static`）下启用 `output: "export"`、`images: { unoptimized: true }` 并自动跳过依赖 `node:fs` 的本地动态 API 路由，0 报错产出不含任何个人数据的纯静态 `app/out/`；拆分无 `node:fs` 依赖的纯浏览器端 `exporter.ts` 与本地服务端 `exporter.server.ts`；升级 `app/public/sw.js` 支持首次访问自动缓存 App Shell 与 `/_next/static/*` 资源，飞行模式/断网亦可秒开。
  - **IndexedDB 快照管理与无状态公开行情转发**：新增 `app/src/lib/snapshotStore.ts` 完成快照格式/版本校验与 IndexedDB 读写；静态态无快照时展示空状态导入引导页（兼容 iOS 文件选择器与桌面拖拽），「数据健康」抽屉顶部提供快照时间、**「更新快照」**与**「清除本机数据」**（二次确认彻底抹除 IndexedDB）；新增无状态公开行情转发函数 `functions/api/quotes.ts`，仅转发去重公开 `ticker` 拉取收盘价并在断网时优雅回退至快照内置缓存价。
- [x] **10. Phase 2.1.1：快照联动与工程/真机体验集中收口**
  - 将 `.agents/skills/stoa-ingest/SKILL.md` 第 5 步（`npm run snapshot`）从 Optional 升级为 **Mandatory**，每次入库校验通过后自动刷新 `exports/stoa_snapshot.json`（及已配置的 `STOA_ICLOUD_DIR`）并汇报生成时间与体积。
  - 修复真机空状态页与抽屉的安全区贴边问题：`app/src/app/layout.tsx` 补齐 `viewportFit: "cover"`，`app/src/app/globals.css` 将 `.safe-top` / `.safe-bottom` 纳入 `@layer utilities`，并在空状态容器与 `SlideOverDrawer` 中采用 `calc(env(safe-area-inset-*, 0px) + 基础间距)` 兼顾有/无刘海设备的舒适留白。
  - 在 `app/package.json`（及 `app/package-lock.json`）的 `devDependencies` 中显式声明 `jiti`（`^2.7.0`），消除隐式传递依赖风险。
  - 清理重复的 `app/functions/api/quotes.ts`，仅保留与 `docs/CLOUDFLARE_PAGES.md` 根目录配置一致的唯一权威 `functions/api/quotes.ts`（同时供 `app/worker.ts` 与 Cloudflare Pages 复用）。

---

## 真机试用待集中打磨记录（暂不改动代码，攒一批统一修）

- [x] **空状态引导页（及安全区容器）上下顶底间距几乎为 0** *(已在 Step 10 修复)*：
  - **现象**：手机/折叠屏真机打开静态空状态页时，顶部 `STOA / 自动外观` 栏与底部 `Local-first Deterministic Finance Workbench` 紧贴视口上下边缘，几乎无留白。
  - **已定位根因**：`globals.css` 中的 `.safe-top` / `.safe-bottom`（`padding-top/bottom: env(safe-area-inset-*, 0px)`）属于未分层（unlayered）CSS，在 Tailwind v4 级联优先级中覆盖了 `@layer utilities` 里的 `py-5 sm:py-8`；且 `layout.tsx` 的 `viewport` 未声明 `viewportFit: "cover"` 时 `env(...)` 取值为 `0px`，导致上下内边距被归零。后续统一改为 `max(1.25rem, env(safe-area-inset-top))` 或叠加快捷安全区间距即可根治。

---

## 需求暂挂池（Phase 2 及以后，先记下来防忘，暂不展开）

### 数据与行情
- [x] 公开免费股票行情拉取策略已敲定并纳入 Phase 1（仅用公开 Ticker 拉收盘价补齐市值，支持离线缓存/手填回退）
- [ ] **各账户账单出单日提醒（Statement Closing Reminder）**：*(基础出单日配置与「未出账」状态已提上 Step 7，后续可扩展下期出单倒计时预告)*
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
- [x] 手机端自适应网页（Responsive + PWA 添加到主屏幕 + 三档响应式布局，已在 Phase 1.2–1.4 落地）
- [ ] 未来若上架 App Store：原生 iOS App（SwiftUI + 本地 SQLite + Apple CloudKit 私有同步）+ 可选无状态云端 PDF 解析代理（Pro 订阅覆盖 API 成本）
