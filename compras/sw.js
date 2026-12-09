/* Service worker de Compras Tecnosmart: permite instalar la app y abrirla rápido.
 * Solo guarda en caché la interfaz (HTML, CSS, JS, íconos). Nunca guarda respuestas de las APIs
 * de proveedores; los inventarios cifrados se piden siempre a la red (con copia de respaldo si no hay internet). */
const VERSION = "ts-compras-v12";
const SHELL = ["./", "index.html", "styles.css", "app.js", "cartimex-logo.png", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "logo-tecnosmart.png", "install.js", "auth-config.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // APIs de proveedores: directo a la red
  const isData = url.pathname.includes("/data/");
  // Red primero (siempre lo más nuevo); la caché solo se usa sin conexión
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && !isData) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    if (r.ok && isData) { const copy = r.clone(); caches.open(VERSION + "-data").then((c) => c.put(url.pathname, copy)); }
    return r;
  }).catch(() => caches.match(isData ? url.pathname : e.request, { ignoreSearch: true })
    .then((m) => m || caches.match("index.html"))));
});
