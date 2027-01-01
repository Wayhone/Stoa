// Stoa Offline-Ready PWA Service Worker
// Caches the static App Shell (HTML, hashed /_next/static/* JS & CSS, manifest, icons)
// so the Cloudflare Pages static PWA launches instantly in Airplane Mode and reads
// user data locally from IndexedDB. API routes (/api/*) are never cached here.

const CACHE_NAME = "stoa-shell-v2";
const CORE_SHELL_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/apple-touch-icon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/icon.svg",
];

const NAV_NETWORK_TIMEOUT_MS = 2500;

async function warmShellFromRootHtml(cache) {
  try {
    const rootRes = await fetch("/", { cache: "no-cache" });
    if (!rootRes.ok) return;
    await cache.put("/", rootRes.clone());

    const html = await rootRes.text();
    const assetMatches = html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g);
    const urls = new Set();
    for (const match of assetMatches) {
      if (match[1]) {
        urls.add(match[1]);
      }
    }

    await Promise.all(
      Array.from(urls).map(async (assetPath) => {
        try {
          const existing = await cache.match(assetPath);
          if (existing) return;
          const res = await fetch(assetPath);
          if (res.ok) {
            await cache.put(assetPath, res);
          }
        } catch {
          // Ignore individual chunk prefetch errors
        }
      })
    );
  } catch {
    // Non-fatal during install if offline
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await Promise.all(
          CORE_SHELL_ASSETS.map((url) =>
            cache.add(url).catch(() => undefined)
          )
        );
        await warmShellFromRootHtml(cache);
      })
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

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "WARM_URLS" || !Array.isArray(data.urls)) {
    return;
  }

  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        data.urls.map(async (rawUrl) => {
          try {
            const url = new URL(rawUrl, self.location.origin);
            if (url.origin !== self.location.origin) return;
            if (url.pathname.startsWith("/api/")) return;
            const existing = await cache.match(url.pathname + url.search);
            if (existing) return;
            const res = await fetch(url.href);
            if (res.ok) {
              await cache.put(url.pathname + url.search, res);
            }
          } catch {
            // Ignore warm failures when offline
          }
        })
      );
    })
  );
});

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("network-timeout"));
    }, timeoutMs);

    fetch(request)
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function buildOfflineFallbackResponse() {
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
    <h1>当前处于离线状态且尚未缓存应用外壳</h1>
    <p>请先在联网状态下打开一次 Stoa 完成离线外壳缓存，之后即可在飞行模式下直接秒开。</p>
    <button onclick="location.reload()">重试</button>
  </div>
</body>
</html>`,
    {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API endpoints or Next.js dev HMR streams
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/webpack-hmr")
  ) {
    return;
  }

  // Immutable content-hashed Next.js build assets: Cache-First
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        if (res.ok) {
          cache.put(request, res.clone());
        }
        return res;
      })
    );
    return;
  }

  // Icons & Web App Manifest: Cache-First with network fallback
  if (
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/apple-touch-icon.png" ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        if (res.ok) {
          cache.put(request, res.clone());
        }
        return res;
      })
    );
    return;
  }

  // Document navigation: Network-First (with fast timeout) -> Cached Shell "/" fallback
  if (request.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cachedExact = await cache.match(request);
        const cachedRoot = await cache.match("/");
        const hasCachedShell = Boolean(cachedExact || cachedRoot);

        try {
          const networkRes = hasCachedShell
            ? await fetchWithTimeout(request, NAV_NETWORK_TIMEOUT_MS)
            : await fetch(request);

          if (networkRes && networkRes.ok) {
            cache.put(request, networkRes.clone());
            if (url.pathname === "/" || url.pathname === "/index.html") {
              cache.put("/", networkRes.clone());
            }
            return networkRes;
          }
          if (cachedExact) return cachedExact;
          if (cachedRoot) return cachedRoot;
          return networkRes;
        } catch {
          if (cachedExact) return cachedExact;
          if (cachedRoot) return cachedRoot;
          return buildOfflineFallbackResponse();
        }
      })
    );
    return;
  }

  // Other same-origin GET requests (e.g. static RSC payloads): Network-First with cache fallback
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      try {
        const res = await fetch(request);
        if (res.ok) {
          cache.put(request, res.clone());
        }
        return res;
      } catch {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw new Error("offline");
      }
    })
  );
});
