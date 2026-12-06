// Every minute: read the notification buckets for the last few minutes from KV and send them.
// Pushes carry no payload (no encryption needed); the app's service worker fetches the text from /api/push/msg.
export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(Promise.all([run(env), tidy(env, event && event.scheduledTime)])); },
  async fetch() { return new Response("routine-cron ok"); }
};

// Once a day (00:07 UTC): counters whose time has passed are deleted. Each one has an end the privacy policy names:
// a deleted account's free-notes count after 12 months, a paid month's count after the month, a daily count in a day.
// (The API also clears them now and then as it counts, which depends on people calling it; this does not.)
async function tidy(env, at) {
  const d = new Date(at || Date.now());
  if (!env.DB || d.getUTCHours() !== 0 || d.getUTCMinutes() !== 7) return;
  try { await env.DB.prepare("DELETE FROM rate WHERE exp < ?").bind(Date.now()).run(); } catch (e) { console.log("tidy", e.message); }
}

async function run(env) {
  const v = await env.KV.get("vapid", "json"); if (!v) return;
  if (env.DB) {
    // Free plan: 50 subrequests + 50 D1 queries per run, so send at most 40 per minute, all D1 work batched.
    const now = Date.now(), jobs = (await env.DB.prepare("SELECT id, ep, msg FROM push_jobs WHERE at <= ? AND cancelled = 0 ORDER BY at LIMIT 40").bind(now + 20000).all()).results || [];
    if (!jobs.length) { if (Math.random() < .05) await env.DB.prepare("DELETE FROM push_jobs WHERE cancelled = 1 OR at < ?").bind(now - 864e5).run(); return; }
    const hs = await Promise.all(jobs.map(j => hashEp(j.ep)));
    await env.DB.batch([env.DB.prepare(`DELETE FROM push_jobs WHERE id IN (${jobs.map(() => "?").join(",")})`).bind(...jobs.map(j => j.id)),
      ...jobs.map((j, i) => env.DB.prepare("INSERT OR REPLACE INTO push_msgs (eph, msg, at) VALUES (?,?,?)").bind(hs[i], j.msg, now))]);
    const jwt = {};
    await Promise.allSettled(jobs.map(async j => { try { const r = await sendPush(v, j.ep, jwt); if (r.status === 404 || r.status === 410) console.log("subscription gone"); } catch (e) { console.log("push failed", e.message); } }));
    return;
  }
  const now = Math.floor(Date.now() / 60000);
  for (let b = now - 3; b <= now; b++) {
    const list = await env.KV.get(`pq:${b}`, "json"); if (!list || !list.length) continue;
    await env.KV.delete(`pq:${b}`);
    for (const job of list) {
      if (await env.KV.get(`px:${job.id}`)) continue;
      await env.KV.put(`pm:${await hashEp(job.ep)}`, JSON.stringify(job.msg), { expirationTtl: 3 * 86400 });
      try {
        const r = await sendPush(v, job.ep);
        if (r.status === 404 || r.status === 410) console.log("subscription gone", job.ep.slice(0, 60));
      } catch (e) { console.log("push failed", e.message); }
    }
  }
}

async function sendPush(v, ep, cache = {}) {
  const enc = s => new TextEncoder().encode(s), aud = new URL(ep).origin, exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const h = b64u(enc(JSON.stringify({ typ: "JWT", alg: "ES256" }))), p = b64u(enc(JSON.stringify({ aud, exp, sub: "mailto:hello@routine-app.dev" })));
  if (cache[aud]) return fetch(ep, { method: "POST", headers: { TTL: "600", Urgency: "high", Authorization: cache[aud] } });
  const key = await crypto.subtle.importKey("jwk", { ...v.priv, key_ops: ["sign"] }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc(h + "." + p)));
  cache[aud] = `vapid t=${h}.${p}.${b64u(sig)}, k=${v.pub}`;
  return fetch(ep, { method: "POST", headers: { TTL: "600", Urgency: "high", Authorization: cache[aud] } });
}
async function hashEp(ep) { const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ep))); return [...h.slice(0, 12)].map(x => x.toString(16).padStart(2, "0")).join(""); }
const b64u = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
