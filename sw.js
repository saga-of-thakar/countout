// CountOut service worker: serves the pose tracker files (pinned versions) from Cache Storage so repeat visits
// start without downloading ~8 MB. The app's own files always come from the network. Nothing is sent anywhere.
const CACHE = "countout-tracker-v1";
const TRACKER = /^https:\/\/(cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@0\.10\.14\/|storage\.googleapis\.com\/mediapipe-models\/)/;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("countout-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !TRACKER.test(e.request.url)) return;
  e.respondWith(caches.open(CACHE).then(async c => (await c.match(e.request.url)) || fetch(e.request)));
});
