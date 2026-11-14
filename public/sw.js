// Offline support. Pages: network first (so updates arrive), then cache.
// Static files: cache first. The API is never cached.
const VER = "routine-0.10.0";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(VER).then(x => x.put("./index.html", c)); return r; })
      .catch(() => caches.match("./index.html")));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok && (url.origin === location.origin || /cdnjs|unpkg|fonts\.(googleapis|gstatic)/.test(url.host))) { const c = r.clone(); caches.open(VER).then(x => x.put(req, c)); }
    return r;
  }).catch(() => hit)));
});

// Notifications: pushes have no payload, so we ask the server for the text that goes with them.
self.addEventListener("push", e => {
  e.waitUntil((async () => {
    let m = { t: "روتين", b: "" };
    try { const sub = await self.registration.pushManager.getSubscription(); if (sub) { const r = await fetch("/api/push/msg?ep=" + encodeURIComponent(sub.endpoint)); if (r.ok) m = await r.json(); } } catch (_) {}
    await self.registration.showNotification(m.t || "روتين", { body: m.b || "", icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: m.tag || "routine", data: { url: m.url || "./" } });
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => { const c = cs[0]; if (c) { c.focus(); return c.navigate ? c.navigate(url) : null; } return self.clients.openWindow(url); }));
});
