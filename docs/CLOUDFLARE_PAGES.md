# Stoa 手机端离线版部署与 iCloud 快照同步指南（Cloudflare Pages 静态 PWA）

Stoa 采用 **「一套代码、双运行模式、零个人财务数据上云」** 架构：

- **Mac 本地工作台（`cd app && npm run dev`）**：直读本地硬盘 `data/`、`notes/`、`raw/`，支持本地归档 `exports/` 与 `.quote_cache.json`。
- **手机端静态离线 PWA（`cd app && npm run build:static`）**：构建产物 `app/out/` 是一个**不含任何个人财务数据的纯静态空壳应用**。个人账本通过单文件快照 `stoa_snapshot.json` 经由你自己的 **iCloud Drive** 传至 iPhone，并在手机本地浏览器 **IndexedDB** 中离线存储；首次打开后，飞行模式/断网环境均可秒开查看与导出脱敏复盘包。

---

## 一、部署到 Cloudflare（Workers Static Assets / Pages 均兼容）

1. 将本仓库推送至你的 GitHub / GitLab 仓库（`.gitignore` 已严格屏蔽 `raw/`、`data/`、`notes/`、`exports/` 与 `.env.local`，不会上传任何个人账单数据）。
2. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → 连接你的 `Stoa` Git 仓库：

### 方式 A：Cloudflare 新版默认流程（Workers + Static Assets，推荐）

仓库根目录已内置 [`wrangler.jsonc`](../wrangler.jsonc)（指向静态目录 `./app/out`，并将 `/api/*` 路由至无状态行情入口 `app/worker.ts`）：

| 配置项 | 填写值 |
| --- | --- |
| **Root directory** | `/`（默认仓库根目录） |
| **Build command** | `cd app && npm ci && npm run build:static` |
| **Deploy command** | `npx wrangler deploy` |

### 方式 B：传统 Cloudflare Pages 流程

如果你在创建时选择了传统 **Pages → Connect to Git**，在 **Set up builds and deployments** 中按如下参数配置：

| 配置项 | 填写值 |
| --- | --- |
| **Framework preset** | `None` |
| **Root directory** | `/`（保持默认仓库根目录） |
| **Build command** | `cd app && npm ci && npm run build:static` |
| **Build output directory** | `app/out` |
| **Environment variables（可选）** | `NODE_VERSION` = `22` |

> **附注**：
> - 仓库根目录内置了**唯一一份**无状态公开行情转发函数 [`functions/api/quotes.ts`](../functions/api/quotes.ts)（同时供 Workers 入口 `app/worker.ts` 与传统 Cloudflare Pages Root directory `/` 直接复用）。线上仅启用 `GET /api/quotes?tickers=...` 转发去重后的公开股票代码向 Yahoo Finance 查询最新收盘价，不绑定任何数据库（KV/D1），也不记录任何持仓数量或用户信息。
> - 使用传统 Cloudflare Pages 部署时请保持 **Root directory** 为默认的仓库根目录 `/`（**Build output directory** 填 `app/out`），以便自动识别根目录下的 `functions/api/quotes.ts`。

---

## 二、Mac 端配置 `.env.local` 自动同步 iCloud Drive

在仓库根目录创建本机专属的 `.env.local`（已被 `.gitignore` 忽略，不会进入 Git）：

```bash
cp .env.example .env.local
```

编辑 `.env.local`，启用 `STOA_ICLOUD_DIR` 指向 Mac 的 iCloud Drive 目录：

```dotenv
STOA_ICLOUD_DIR="~/Library/Mobile Documents/com~apple~CloudDocs/Stoa"
```

每次完成月度账单入库（或通过 `stoa-ingest` 批处理校验通过）后，在终端运行一键快照打包命令：

```bash
cd app && npm run snapshot

# 若希望打包前顺便拉取最新 Yahoo Finance 收盘价写入快照：
cd app && npm run snapshot -- --refresh-quotes
```

脚本会自动完成两件事：
1. 生成 `exports/stoa_snapshot.json`（本地留底，受 `.gitignore` 保护）。
2. 自动创建并同步复制一份最新 `stoa_snapshot.json` 到 `iCloud Drive/Stoa/stoa_snapshot.json`，由 macOS 系统后台自动同步至你的 iPhone iCloud 云盘。

---

## 三、iPhone 添加主屏幕 PWA 与日常离线使用

1. **添加到主屏幕**：使用 iPhone **Safari** 访问你的 Cloudflare Pages 域名（首次联网打开时 Service Worker 会自动缓存全部静态外壳与图表脚本），点击底部分享图标 → **「添加到主屏幕」**。
2. **首次导入快照**：从主屏幕打开 **Stoa**，点击 **「从 iCloud / 文件导入 `stoa_snapshot.json`」**，在 iOS 文件选择器中进入 `iCloud 云盘 → Stoa` 选择 `stoa_snapshot.json`。
3. **全月离线秒开**：快照写入本机 IndexedDB 后，后续整个月无论在地铁无网还是飞行模式下打开 Stoa 均可直接秒开；「复盘导出」抽屉在离线态下同样纯本地生成并下载/复制脱敏 Markdown 或 JSON。
4. **更新快照与抹除缓存**：打开右上角（或桌面端左下角）**「数据健康」** 抽屉，顶部面板可查看当前快照生成时间，随时点击 **「更新快照」** 导入新月度文件，或在临时借用/更换设备时点击 **「清除本机数据」** 一键彻底清空 IndexedDB。
