// Sign in with Apple / Google (OpenID Connect, id_token sent back with form_post),
// sessions, and the per-user data document. Uses the D1 binding env.DB.
//
// Flow: the app opens /api/auth/start?p=google&rid=<random>. We set a short cookie with a nonce + state
// and send the browser to the provider. The provider POSTs an id_token to /api/auth/<provider>.
// We verify it against the provider's public keys, create a session, and hand the token back two ways:
// the callback page stores it directly, and it is also parked under rid so the installed app can claim it
// (on iPhone the sign-in may finish in a browser sheet that does not share storage with the app).

const enc = new TextEncoder();
const b64u = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uDec = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
export const randTok = (n = 32) => b64u(crypto.getRandomValues(new Uint8Array(n)));
export async function sha(s) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))].map(x => x.toString(16).padStart(2, "0")).join(""); }

const PROVIDERS = {
  google: { auth: "https://accounts.google.com/o/oauth2/v2/auth", jwks: "https://www.googleapis.com/oauth2/v3/certs", iss: ["https://accounts.google.com", "accounts.google.com"], client: env => env.GOOGLE_CLIENT_ID, rt: "id_token", scope: "openid email profile" },
  // the Dabbir iPhone app signs in natively, so the token's audience is the app's bundle id
  appleApp: { jwks: "https://appleid.apple.com/auth/keys", iss: ["https://appleid.apple.com"], client: env => env.APPLE_BUNDLE_ID || "com.dabbir.app" },
  apple: { auth: "https://appleid.apple.com/auth/authorize", jwks: "https://appleid.apple.com/auth/keys", iss: ["https://appleid.apple.com"], client: env => env.APPLE_SERVICES_ID, rt: "code id_token", scope: "name email" }
};
const jwksCache = {};
async function jwks(url) {
  const c = jwksCache[url]; if (c && c.at > Date.now() - 6 * 3600e3) return c.keys;
  const r = await fetch(url); if (!r.ok) throw new Error("jwks " + r.status);
  const j = await r.json(); jwksCache[url] = { at: Date.now(), keys: j.keys || [] }; return jwksCache[url].keys;
}
export async function verifyIdToken(p, token, env, nonce) {
  const P = PROVIDERS[p], [h, b, s] = String(token || "").split("."); if (!h || !b || !s) throw new Error("bad token");
  const head = JSON.parse(new TextDecoder().decode(b64uDec(h))), body = JSON.parse(new TextDecoder().decode(b64uDec(b)));
  if (head.alg !== "RS256") throw new Error("alg");
  if (!P.iss.includes(body.iss)) throw new Error("iss");
  const aud = P.client(env); if (!aud || (Array.isArray(body.aud) ? !body.aud.includes(aud) : body.aud !== aud)) throw new Error("aud");
  if (!body.exp || body.exp * 1000 < Date.now() - 120000) throw new Error("expired");
  if (nonce && body.nonce !== nonce && body.nonce !== (await sha(nonce))) throw new Error("nonce");
  let keys = await jwks(P.jwks), jwk = keys.find(k => k.kid === head.kid);
  if (!jwk) { delete jwksCache[P.jwks]; keys = await jwks(P.jwks); jwk = keys.find(k => k.kid === head.kid); }
  if (!jwk) throw new Error("kid");
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64uDec(s), enc.encode(h + "." + b)))) throw new Error("signature");
  return body;
}

const cookie = (req, name) => { const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)")); return m ? decodeURIComponent(m[1]) : null; };
const html = (body, status = 200, headers = {}) => new Response(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>روتين</title><style>body{font-family:-apple-system,system-ui,sans-serif;background:#F4F4F8;color:#0B0B12;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;text-align:center;padding:24px}b{font-size:22px}p{color:#666}a{display:inline-block;margin-top:16px;background:#5856D6;color:#fff;border-radius:14px;padding:12px 26px;text-decoration:none;font-weight:600}</style></head><body><div>${body}</div></body></html>`, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...headers } });

export async function authRoutes(path, request, env, ctx) {
  const url = new URL(request.url), origin = url.origin, db = env.DB;
  if (path === "auth/start" && request.method === "GET") {
    const p = url.searchParams.get("p"), P = PROVIDERS[p], rid = (url.searchParams.get("rid") || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
    if (!P || !P.client(env) || !db) return html("<b>الدخول مو مفعّل بعد</b>", 503);
    const nonce = randTok(16), state = randTok(16) + "." + rid;
    const q = new URLSearchParams({ client_id: P.client(env), redirect_uri: `${origin}/api/auth/${p}`, response_type: P.rt, response_mode: "form_post", scope: P.scope, nonce, state });
    if (p === "google") q.set("prompt", "select_account");
    return new Response(null, { status: 302, headers: { location: `${P.auth}?${q}`, "set-cookie": `rt_auth=${encodeURIComponent(nonce + "|" + state)}; Path=/api/auth; Max-Age=900; HttpOnly; Secure; SameSite=None`, "cache-control": "no-store" } });
  }
  if ((path === "auth/google" || path === "auth/apple") && request.method === "POST") {
    const p = path.slice(5), form = await request.formData().catch(() => null);
    const fail = msg => html(`<b>ما قدرنا ندخلك</b><p>${msg}</p><a href="/">رجوع للتطبيق</a>`, 400);
    if (!form || !db) return fail("صار خطأ، جرّب مرة ثانية");
    if (form.get("error")) return fail("ألغيت الدخول");
    const ck = cookie(request, "rt_auth") || "", [nonce, state] = ck.split("|");
    if (!nonce || !state || form.get("state") !== state) return fail("انتهت مهلة الدخول، جرّب مرة ثانية");
    let claims; try { claims = await verifyIdToken(p, form.get("id_token"), env, nonce); } catch (e) { console.log("auth verify", p, e.message); return fail("ما قدرنا نتأكد من حسابك"); }
    let name = claims.name || "";
    if (p === "apple" && form.get("user")) { try { const u = JSON.parse(form.get("user")); name = [u.name && u.name.firstName, u.name && u.name.lastName].filter(Boolean).join(" "); } catch {} }
    const now = Date.now(), email = claims.email || null;
    let user = await db.prepare("SELECT id, name FROM users WHERE provider = ? AND sub = ?").bind(p, String(claims.sub)).first();
    if (!user) { user = { id: "u" + randTok(9), name }; await db.prepare("INSERT INTO users (id, provider, sub, email, name, created, last_seen) VALUES (?,?,?,?,?,?,?)").bind(user.id, p, String(claims.sub), email, name || null, now, now).run(); }
    else await db.prepare("UPDATE users SET last_seen = ?, email = COALESCE(?, email), name = COALESCE(NULLIF(name, ''), ?) WHERE id = ?").bind(now, email, name || null, user.id).run();
    const token = randTok(32), rid = state.split(".")[1] || "";
    // a session keeps no description of the browser or phone it was made on (the column stays, empty: nothing ever read it)
    await db.batch([
      db.prepare("INSERT INTO sessions (hash, user_id, created, expires, ua) VALUES (?,?,?,?,?)").bind(await sha(token), user.id, now, now + 180 * 864e5, ""),
      ...(rid ? [db.prepare("INSERT OR REPLACE INTO login_req (rid, token, exp) VALUES (?,?,?)").bind(rid, token, now + 10 * 60000)] : [])
    ]);
    return html(`<b>دخلت ✓</b><p>نرجعك للتطبيق…</p><a href="/?signedin=1">افتح روتين</a><script>try{localStorage.setItem("routine.token",${JSON.stringify(token)});localStorage.removeItem("routine.rid")}catch(e){}setTimeout(function(){location.replace("/?signedin=1")},400)</script>`, 200, { "set-cookie": "rt_auth=; Path=/api/auth; Max-Age=0; Secure; SameSite=None" });
  }
  // Dabbir iPhone app: Sign in with Apple happens on the phone; the app sends Apple's identity token here.
  // Same "apple" account as the web sign-in (Apple gives the same user id to apps of one team).
  if (path === "auth/apple-app" && request.method === "POST") {
    if (!db) return Response.json({ error: "الدخول مو مفعّل بعد" }, { status: 503 });
    const b = await request.json().catch(() => ({}));
    let claims; try { claims = await verifyIdToken("appleApp", b.token, env, String(b.nonce || "") || null); } catch (e) { console.log("auth verify app", e.message); return Response.json({ error: "ما قدرنا نتأكد من حسابك", code: "auth" }, { status: 401 }); }
    if (!b.nonce) return Response.json({ error: "ما قدرنا نتأكد من حسابك", code: "nonce" }, { status: 401 });
    // The app asks Apple for no email, and the name Apple offers stays on the phone. Whatever a token or a caller
    // carries, this route writes neither: an account made here is Apple's id for the person and two dates.
    const now = Date.now();
    let user = await db.prepare("SELECT id FROM users WHERE provider = 'apple' AND sub = ?").bind(String(claims.sub)).first();
    if (!user) { user = { id: "u" + randTok(9) }; await db.prepare("INSERT INTO users (id, provider, sub, email, name, created, last_seen) VALUES (?,?,?,?,?,?,?)").bind(user.id, "apple", String(claims.sub), null, null, now, now).run(); }
    else await db.prepare("UPDATE users SET last_seen = ? WHERE id = ?").bind(now, user.id).run();
    const token = randTok(32);
    await db.prepare("INSERT INTO sessions (hash, user_id, created, expires, ua) VALUES (?,?,?,?,?)").bind(await sha(token), user.id, now, now + 180 * 864e5, "").run();
    return Response.json({ token, user: { id: user.id } });
  }
  if (path === "auth/claim" && request.method === "POST") {
    if (!db) return null;
    const b = await request.json().catch(() => ({})), rid = String(b.rid || "").slice(0, 40); if (!rid) return Response.json({ token: null });
    const row = await db.prepare("SELECT token, exp FROM login_req WHERE rid = ?").bind(rid).first();
    if (!row || row.exp < Date.now()) return Response.json({ token: null });
    await db.prepare("DELETE FROM login_req WHERE rid = ?").bind(rid).run();
    return Response.json({ token: row.token });
  }
  return null;
}

/* who is calling (Authorization: Bearer <token>) */
export async function currentUser(request, env) {
  const m = (request.headers.get("authorization") || "").match(/^Bearer\s+([A-Za-z0-9_-]{20,})$/); if (!m || !env.DB) return null;
  const row = await env.DB.prepare("SELECT u.id, u.email, u.name, u.provider, u.sub, s.expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ?").bind(await sha(m[1])).first();
  if (!row || row.expires < Date.now()) return null;
  return { ...row, tokenHash: await sha(m[1]) };
}

/* gzip helpers for the stored document */
export async function gz(str) { const cs = new CompressionStream("gzip"), w = cs.writable.getWriter(); w.write(enc.encode(str)); w.close(); return new Uint8Array(await new Response(cs.readable).arrayBuffer()); }
export async function gunz(data) { const u8 = data instanceof Uint8Array ? data : new Uint8Array(data); const ds = new DecompressionStream("gzip"), w = ds.writable.getWriter(); w.write(u8); w.close(); return await new Response(ds.readable).text(); }
