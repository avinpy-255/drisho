const CACHE_NAME = "drisho-v4";
const APP_SHELL = [
  "/",
  "/script",
  "/story",
  "/dictionary",
  "/settings",
  "/privacy",
  "/login",
  "/icon.svg",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
  "/icons/mode-script.svg",
  "/icons/mode-story.svg",
  "/brand/drisho-wordmark.svg",
  "/brand/drisho-mark.svg",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {}),
  );
  // Do not force skipWaiting() mid-edit; wait for explicit user reload prompt.
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

const FONT_ORIGINS = new Set(["fonts.googleapis.com", "fonts.gstatic.com"]);
const STATIC_EXT_RE = /\.(?:js|mjs|css|woff2?|ttf|otf|svg|png|jpe?g|webp|ico|webmanifest)$/i;

function isCacheableStaticRequest(req, url) {
  if (FONT_ORIGINS.has(url.hostname)) return true;
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith("/api/")) return false;
  if (url.pathname.startsWith("/_next/static/")) return true;
  if (url.pathname.startsWith("/icons/") || url.pathname.startsWith("/brand/")) return true;
  if (url.pathname === "/icon.svg" || url.pathname === "/manifest.webmanifest") return true;
  return STATIC_EXT_RE.test(url.pathname);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.hostname.includes("supabase.co")) return;
  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          return (await caches.match("/")) || Response.error();
        }),
    );
    return;
  }

  // Only cache same-origin static assets and Google Fonts; leave dynamic/API responses uncached.
  if (!isCacheableStaticRequest(req, url)) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res.ok || res.type === "opaque") {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    }),
  );
});
