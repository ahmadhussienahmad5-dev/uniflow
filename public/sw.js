const CACHE_PREFIX = "uniflow-pwa-";
const SHELL_CACHE = `${CACHE_PREFIX}shell-v3`;
const RUNTIME_CACHE = `${CACHE_PREFIX}runtime-v3`;
const NAVIGATE_FALLBACK = "/";

const CORE_ROUTES = [
  "/",
  "/courses",
  "/assignments",
  "/lectures",
  "/schedule",
  "/resources",
  "/grades",
  "/assistant",
  "/settings",
  "/admin",
  "/login",
];

const CORE_ASSETS = [
  "/",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon.svg",
];

async function precacheLightweightCore() {
  const shellCache = await caches.open(SHELL_CACHE);
  await Promise.all(
    CORE_ASSETS.map(async (url) => {
      try {
        const res = await fetch(url, { credentials: "same-origin" });
        if (res && res.ok) await shellCache.put(url, res);
      } catch {
        // تجاهل إذا تعذّر مورد عند التثبيت
      }
    })
  );
}

async function precacheAppRoutesAndAssetsInBackground() {
  const shellCache = await caches.open(SHELL_CACHE);
  let urlsToCache = [...CORE_ASSETS, ...CORE_ROUTES];
  try {
    const manifestRes = await fetch("/sw-precache.json", { cache: "no-store" });
    if (manifestRes.ok) {
      const data = await manifestRes.json();
      const assets = Array.isArray(data.assets) ? data.assets : [];
      const routes = Array.isArray(data.routes) ? data.routes : [];
      urlsToCache = Array.from(new Set([...CORE_ASSETS, ...routes, ...assets]));
    }
  } catch {
    // استخدام المسارات الأساسية عند عدم توفر ملف الجرد
  }

  for (const url of urlsToCache) {
    try {
      const existing = await shellCache.match(url);
      if (existing) continue;
      const res = await fetch(url, { credentials: "same-origin" });
      if (res && res.ok) {
        await shellCache.put(url, res);
      }
    } catch {
      // تجاهل الأخطاء العابرة حتى لا يحجب الخلفية
    }
  }
}

// التثبيت الفوري بدون حجب الإقلاع الأول
self.addEventListener("install", (event) => {
  event.waitUntil(precacheLightweightCore().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (!event.data) return;
  if (event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
  if (event.data.type === "PRECACHE_ROUTES") {
    event.waitUntil(precacheAppRoutesAndAssetsInBackground());
  }
});

function isStaticAsset(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/icons/") ||
    pathname === "/manifest.json" ||
    /\.(?:js|css|woff2?|ttf|png|jpg|jpeg|webp|svg|ico)$/i.test(pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/auth/") ||
    url.pathname === "/sw.js" ||
    url.pathname === "/sw-precache.json"
  ) {
    return;
  }

  // 1. الملاحة: الشبكة مع تراجع فوري إلى الكاش وnavigateFallback
  if (request.mode === "navigate" || request.destination === "document") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(async () => {
          const cachedExact = await caches.match(request, { ignoreSearch: true });
          if (cachedExact) return cachedExact;
          const cachedPath = await caches.match(url.pathname);
          if (cachedPath) return cachedPath;
          const fallback = await caches.match(NAVIGATE_FALLBACK);
          return (
            fallback ||
            new Response(
              "<!doctype html><html lang='ar' dir='rtl'><meta charset='utf-8'><title>UniFlow</title><body><p style='font-family:sans-serif;text-align:center;margin-top:3rem'>أنت في وضع عدم الاتصال.</p></body></html>",
              { headers: { "Content-Type": "text/html; charset=utf-8" } }
            )
          );
        })
    );
    return;
  }

  // 2. الخطوط والملفات الثابتة: CacheFirst لتسريع الإقلاع الفوري
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // 3. طلبات التنقل الداخلي Next.js RSC وغيرها: Network-First مع كاش احتياطي
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const clone = response.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        return new Response("", { status: 504, statusText: "Offline" });
      })
  );
});
