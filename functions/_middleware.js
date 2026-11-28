// Kill switch. While CLOSED = "1" in wrangler.toml, the app and API are offline; data in D1/KV is untouched.
// To reopen: set CLOSED = "0" (and restore the cron schedule in cron-worker/wrangler.toml), then push.
const PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>روتين</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F4F4F8;color:#0B0B12;font-family:-apple-system,system-ui,sans-serif;text-align:center}
img{width:96px;height:96px;border-radius:22px}h1{font-size:28px;margin:18px 0 8px}p{color:#55556A;margin:4px 0}</style></head>
<body><main><img src="/icons/icon-192.png" alt=""><h1>روتين متوقف مؤقتاً</h1><p>نرجع قريب، وبياناتك محفوظة.</p><p dir="ltr">Routine is paused for now. Your data is safe.</p></main></body></html>`;
const KILL_SW = `self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.map(k=>caches.delete(k)))).then(()=>self.registration.unregister()).then(()=>self.clients.matchAll()).then(cs=>cs.forEach(c=>c.navigate(c.url)))));`;
export async function onRequest({ request, env, next }) {
  if (env.CLOSED !== "1") return next();
  const p = new URL(request.url).pathname;
  if (p === "/privacy.html" || p === "/terms.html" || p.startsWith("/icons/")) return next();
  // the Dabbir iPhone app's voice-note API stays reachable while the old web app is closed
  if (p === "/api/note" || p === "/api/merchants" || p === "/api/auth/apple-app" || p === "/api/health") return next();
  if (p === "/sw.js") return new Response(KILL_SW, { headers: { "content-type": "text/javascript", "cache-control": "no-store" } });
  if (p.startsWith("/api/")) return new Response(JSON.stringify({ error: "closed" }), { status: 503, headers: { "content-type": "application/json", "retry-after": "86400" } });
  return new Response(PAGE, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "86400" } });
}
