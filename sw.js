/* Readdy offline-first service worker */
const VERSION = "readdy-offline-v44";
const SHELL = [
  "./",
  "./index.html",
  "./content/french-books.json",
  "./manifest.webmanifest",
  "./icon-192.webp",
  "./icon-512.webp",
  "./icon-maskable.svg",
  "./icons.woff2"
];
const REMOTE = [
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js",
  "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
  "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js",
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.0.0/tesseract-core.wasm.js",
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.0.0/tesseract-core-simd.wasm.js",
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.0.0/tesseract-core-lstm.wasm.js",
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.0.0/tesseract-core-simd-lstm.wasm.js",
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.0.0/tesseract-core.wasm",
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.0.0/tesseract-core-simd.wasm",
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.0.0/tesseract-core-lstm.wasm",
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.0.0/tesseract-core-simd-lstm.wasm",
  "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz",
  "https://cdn.jsdelivr.net/npm/@tesseract.js-data/fra@1.0.0/4.0.0_best_int/fra.traineddata.gz",
  "https://cdn.jsdelivr.net/npm/@tesseract.js-data/spa@1.0.0/4.0.0_best_int/spa.traineddata.gz",
  "https://tessdata.projectnaptha.com/4.0.0_best/eng.traineddata.gz",
  "https://tessdata.projectnaptha.com/4.0.0_best/fra.traineddata.gz",
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2",
  "https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800;900&family=Inter:wght@400;500;600;700&family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;1,7..72,400&family=Noto+Naskh+Arabic:wght@400;500;600;700&family=Noto+Sans+Arabic:wght@400;500;600;700&family=Outfit:wght@600;700&family=Plus+Jakarta+Sans:wght@600;700&display=swap"
];
const CACHE = VERSION + "-assets";
const RUNTIME = VERSION + "-runtime";
// This cache is populated by the app's explicit offline-resource installer.
// Preserve it when the service-worker shell version changes.
const PRESERVED_APP_CACHES = new Set(["readdy-offline-v13-assets"]);
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    await Promise.allSettled(REMOTE.map(async url => {
      try {
        // Prefer CORS-readable responses: ES modules (including Transformers.js)
        // cannot be imported from opaque no-cors cache entries.
        let response;
        // A stalled CDN must never hold the service-worker install event forever.
        const fetchWithTimeout = async mode => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 15000);
          try {
            return await fetch(url, { mode, cache: "reload", signal: controller.signal });
          } finally {
            clearTimeout(timer);
          }
        };
        try {
          response = await fetchWithTimeout("cors");
        } catch (_) {
          // ES modules must be cached as CORS-readable responses. An opaque
          // no-cors response breaks dynamic import when the app is offline.
          if (url.includes("@huggingface/transformers")) return;
          response = await fetchWithTimeout("no-cors");
        }
        if (response && (response.ok || (response.type === "opaque" && !url.includes("@huggingface/transformers")))) {
          await cache.put(url, response);
        }
      } catch (_) {}
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("readdy-offline-") && k !== CACHE && k !== RUNTIME && !PRESERVED_APP_CACHES.has(k)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
function cacheableRemote(url) {
  return ["cdnjs.cloudflare.com", "cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com", "tessdata.projectnaptha.com"].includes(url.hostname);
}
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  // The thematic reading library is intentionally online-only: never precache or runtime-cache its text catalogue.
  if (sameOrigin && url.pathname.endsWith("/content/topic-texts.json")) {
    event.respondWith(fetch(req, { cache: "no-store" }));
    return;
  }
  if (!sameOrigin && !cacheableRemote(url)) return;
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: false });

    // Keep navigations fresh after GitHub Pages deployments, while retaining
    // a cached shell as the offline fallback. This avoids stale index.html
    // responses when the service-worker version itself has not changed.
    if (sameOrigin && (req.mode === "navigate" || url.pathname.endsWith("/index.html"))) {
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          const shellCache = await caches.open(CACHE);
          shellCache.put(req, fresh.clone()).catch(() => {});
          shellCache.put(new URL("./index.html", self.location).href, fresh.clone()).catch(() => {});
          return fresh;
        }
        // A server-side error is not a useful "online" result for the app shell.
        // Prefer the last known-good cached page, but preserve the HTTP response
        // when no cached copy exists.
        return cached || fresh || Response.error();
      } catch (_) {
        return cached || await caches.match("./index.html") || Response.error();
      }
    }

    if (cached) return cached;
    try {
      const response = await fetch(req);
      // Never persist opaque responses for CORS/module requests.
      // Dynamic imports require readable CORS responses.
      if (response && (response.ok || (response.type === "opaque" && req.mode !== "cors"))) {
        const cache = await caches.open(RUNTIME);
        cache.put(req, response.clone()).catch(() => {});
      }
      return response;
    } catch (error) {
      if (req.mode === "navigate") {
        return (await caches.match("./index.html")) || new Response("Readdy is not available offline yet. Open it once while connected to prepare offline files.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
      return cached || Response.error();
    }
  })());
});
