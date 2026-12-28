// Stoa Local-First PWA Service Worker
// Network-first strategy: financial data & API responses are never served stale.
const CACHE_NAME = "stoa-static-v1";
const STATIC_ASSETS = [
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept API or Next.js dev HMR / internal chunks
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/")
  ) {
    return;
  }

  // Static icons: cache-first
  if (
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/apple-touch-icon.png"
  ) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request))
    );
    return;
  }

  // Navigation requests: network-first with clean offline fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => {
        return new Response(
          `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>Stoa · 离线</title>
  <style>
    :root { --bg: #efece6; --card: #f8f6f1; --border: #dcd7cc; --fg: #1c1b18; --sub: #57534c; --btn: #262521; --btn-fg: #f8f6f1; }
    @media (prefers-color-scheme: dark) {
      :root { --bg: #141412; --card: #1c1b18; --border: #2e2c27; --fg: #eae6df; --sub: #a6a096; --btn: #e6e1d8; --btn-fg: #171614; }
    }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, sans-serif; background: var(--bg); color: var(--fg); display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; box-sizing: border-box; }
    .card { max-width: 360px; width: 100%; background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 24px; text-align: center; }
    .logo { width: 44px; height: 44px; border-radius: 10px; background: var(--btn); color: var(--btn-fg); font-weight: 700; font-size: 18px; letter-spacing: 0.06em; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 12px; }
    h1 { margin: 0 0 8px; font-size: 16px; }
    p { margin: 0 0 18px; font-size: 13px; color: var(--sub); line-height: 1.5; }
    button { background: var(--btn); color: var(--btn-fg); border: 0; border-radius: 8px; padding: 10px 18px; font-size: 13px; font-weight: 500; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <div class="logo">S</div>
    <h1>暂时无法连接 Mac 上的 Stoa 服务</h1>
    <p>请确认 Mac 端的 Stoa 服务正在运行，且手机已连接同一局域网 Wi-Fi 或 Tailscale 内网。</p>
    <button onclick="location.reload()">重新连接</button>
  </div>
</body>
</html>`,
          {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          }
        );
      })
    );
  }
});
