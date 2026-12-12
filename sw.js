const CACHE_NAME = "safefolio-v2.1.1";

const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/favicon.svg",
  "./assets/icons/apple-touch-icon.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/fonts/instrument-sans-400.woff2",
  "./assets/fonts/instrument-sans-500.woff2",
  "./assets/fonts/instrument-sans-600.woff2",
  "./assets/fonts/instrument-sans-700.woff2",
  "./assets/fonts/ibm-plex-mono-400.woff2",
  "./assets/fonts/ibm-plex-mono-500.woff2",
  "./vendor/pdf-lib.min.js",
  "./vendor/jszip.min.js",
  "./vendor/pdf.min.js",
  "./vendor/pdf.worker.min.js",
  "./src/css/tokens.css",
  "./src/css/layout.css",
  "./src/css/components.css",
  "./src/js/main.js",
  "./src/js/utils/i18n.js",
  "./src/js/utils/format.js",
  "./src/js/utils/download.js",
  "./src/js/utils/dom.js",
  "./src/js/utils/exif.js",
  "./src/js/tools/compress.js",
  "./src/js/tools/redactCrop.js",
  "./src/js/tools/exifTool.js",
  "./src/js/tools/watermark.js",
  "./src/js/tools/pdfMerge.js",
  "./src/js/tools/pdfSplit.js",
  "./src/js/tools/pdfCompress.js",
  "./src/js/tools/pdfStamp.js",
  "./src/js/tools/pdfMeta.js",
  "./src/js/tools/imgToPdf.js",
  "./src/js/tools/pdfToImg.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Heavy vendored engines & self-hosted fonts: Cache-First (instant load, works offline)
  const isImmutableAsset =
    url.pathname.includes("/vendor/") || url.pathname.includes("/assets/fonts/");

  if (isImmutableAsset) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // App shell (HTML/CSS/JS): Network-First with seamless offline cache fallback
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match("./index.html")))
  );
});
