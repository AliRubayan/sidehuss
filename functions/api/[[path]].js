// Routine API — runs on Cloudflare Pages Functions (same origin as the app).
// Holds the DeepSeek key so it never ships inside the app. Stores only small things in KV:
// feedback, challenge scores, and tasks pulled out of forwarded university emails.
// Nobody's workout, food, or money data is stored here.

import { FOODS, PORTIONS } from "../../lib/foods.js";
import { authRoutes, currentUser, gz, gunz } from "../../lib/auth.js";
import { planFor, quota, useNote, usedUpText, keepFreeCount } from "../../lib/plan.js";
import { appleRevoke } from "../../lib/applerevoke.js";
import { routePrompt, normalizeRouted, guessCat, EXPENSE_CATS } from "../../lib/route.js";
import { CAT_PROMPT, merchantCat } from "../../lib/statement.js";
import { gramsFromWords, nutritionRaw, nutritionFor, mealTotal } from "../../lib/portion.js";
const VER = "0.12.3";
const LIMITS = { statement: 10, note: 80, demo: 300, demoDev: 40, ai: 150, feedback: 20, ch: 600, mail: 30, push: 300, auth: 120, log: 60 }; // per IP per day (soft)
const MAX_BODY = 7 * 1024 * 1024;

export async function onRequest(ctx) {
  const { request, env, params } = ctx;
  const path = (params.path || []).join("/");
  const method = request.method;
  if (method === "OPTIONS") return new Response(null, { status: 204 });
  try {
    if (method === "GET" && path === "health")
      return json({ ok: true, ver: VER, ai: !!(env.DEEPSEEK_API_KEY || env.AI_KEY), mail: env.MAIL_DOMAIN && env.MAIL_DOMAIN !== "__MAIL_DOMAIN__" ? env.MAIL_DOMAIN : null, db: !!env.DB,
        login: { google: !!(env.DB && env.GOOGLE_CLIENT_ID), apple: !!(env.DB && env.APPLE_SERVICES_ID) } });

    // ---------- sign in ----------
    if (path.startsWith("auth/")) {
      if (path === "auth/claim" && !(await limit(env, request.headers.get("cf-connecting-ip") || "local", "auth"))) return err(429, "limit");
      const r = await authRoutes(path, request, env); if (r) return r;
    }

    if (method === "POST" || method === "PUT") {
      const len = +request.headers.get("content-length") || 0;
      if (len > MAX_BODY) return err(413, "too_big", "الملف كبير، جرّب صورة أصغر");
    }
    const ip = request.headers.get("cf-connecting-ip") || "local";
    const body = (method === "POST" || method === "PUT") && !path.startsWith("auth/") ? await request.json().catch(() => ({})) : null;

    // ---------- your account and data (needs sign in) ----------
    if (path === "me" || path.startsWith("sync") || path === "account" || path === "auth/logout") {
      const me = await currentUser(request, env); if (!me) return err(401, "auth", "سجّل دخولك مرة ثانية");
      const db = env.DB, uid = me.id;
      if (path === "me" && method === "GET") { const d = await db.prepare("SELECT rev, updated, size FROM docs WHERE user_id = ?").bind(uid).first(); return json({ user: { id: uid, email: me.email, name: me.name, provider: me.provider }, doc: d || null }); }
      if (path === "auth/logout" && method === "POST") { await db.prepare("DELETE FROM sessions WHERE hash = ?").bind(me.tokenHash).run(); return json({ ok: true }); }
      if (path === "account" && method === "DELETE") {
        // Everything of the person's goes now. One thing stays, for 12 months: the count of free notes, under a hash of
        // the sign-in with no name, so that deleting the account and making it again does not give the free notes twice.
        await db.batch([...["DELETE FROM docs WHERE user_id = ?", "DELETE FROM doc_snapshots WHERE user_id = ?", "DELETE FROM sessions WHERE user_id = ?", "DELETE FROM users WHERE id = ?"].map(q => db.prepare(q).bind(uid)),
          await keepFreeCount(env, me)]);
        // Sign in with Apple: Apple is told to forget the sign-in as the account goes (lib/applerevoke.js). The phone
        // sends a code Apple gave it a moment ago; nothing of Apple's is kept here, before or after. The account is
        // gone by now whatever Apple answers, and `revoked` tells the app whether to show the by-hand way.
        const code = me.provider === "apple" ? (request.headers.get("x-apple-code") || "").trim() : "";
        const revoked = /^[A-Za-z0-9._-]{10,1024}$/.test(code) ? await appleRevoke(env, code, me.sub) : false;
        return json({ ok: true, revoked });
      }
      if (path === "sync" && method === "GET") {
        const have = +new URL(request.url).searchParams.get("rev") || 0, d = await db.prepare("SELECT rev, data, updated FROM docs WHERE user_id = ?").bind(uid).first();
        if (!d) return json({ rev: 0, doc: null });
        if (d.rev === have) return json({ rev: d.rev, same: true });
        return json({ rev: d.rev, updated: d.updated, doc: JSON.parse(await gunz(d.data)) });
      }
      if (path === "sync" && method === "PUT") {
        if (!body || typeof body.doc !== "object" || !body.doc) return err(400, "doc");
        // money stays on the phone: drop it even if an old app version sends it
        for (const k of ["finance", "catRules"]) delete body.doc[k];
        const base = +body.base || 0, cur = await db.prepare("SELECT rev FROM docs WHERE user_id = ?").bind(uid).first();
        if (cur && cur.rev !== base) { const d = await db.prepare("SELECT rev, data FROM docs WHERE user_id = ?").bind(uid).first(); return json({ conflict: true, rev: d.rev, doc: JSON.parse(await gunz(d.data)) }, 409); }
        const txt = JSON.stringify(body.doc); if (txt.length > 8e6) return err(413, "too_big", "بياناتك كبيرة، تواصل معنا");
        const data = await gz(txt), rev = (cur ? cur.rev : 0) + 1, now = Date.now(), day = new Date(now + 3 * 3600e3).toISOString().slice(0, 10);
        const ok = await db.prepare(cur ? "UPDATE docs SET rev = ?, data = ?, size = ?, updated = ?, device = ? WHERE user_id = ? AND rev = ?" : "INSERT INTO docs (rev, data, size, updated, device, user_id) VALUES (?,?,?,?,?,?)")
          .bind(...(cur ? [rev, data, txt.length, now, clip(body.device, 40), uid, base] : [rev, data, txt.length, now, clip(body.device, 40), uid])).run();
        if (cur && !(ok.meta && ok.meta.changes)) return err(409, "race", "حاول مرة ثانية");
        await db.batch([db.prepare("INSERT OR REPLACE INTO doc_snapshots (user_id, day, rev, data) VALUES (?,?,?,?)").bind(uid, day, rev, data),
          db.prepare("DELETE FROM doc_snapshots WHERE user_id = ? AND day < ?").bind(uid, new Date(now - 7 * 864e5).toISOString().slice(0, 10))]);
        return json({ rev, updated: now });
      }
      if (path === "sync/snapshots" && method === "GET") { const r = await db.prepare("SELECT day, rev FROM doc_snapshots WHERE user_id = ? ORDER BY day DESC").bind(uid).all(); return json({ days: r.results || [] }); }
      if (path === "sync/snapshot" && method === "POST") { const r = await db.prepare("SELECT data FROM doc_snapshots WHERE user_id = ? AND day = ?").bind(uid, clip(body.day, 10)).first(); if (!r) return err(404, "none"); return json({ doc: JSON.parse(await gunz(r.data)) }); }
      return err(404, "not_found");
    }

    // ---------- app errors (so we can fix them) ----------
    if (method === "POST" && path === "log") {
      if (!env.DB || !(await limit(env, ip, "log"))) return json({ ok: false });
      await env.DB.prepare("INSERT INTO errors (at, uid, ver, msg, stack, ua, view) VALUES (?,?,?,?,?,?,?)").bind(Date.now(), clip(body.uid, 40), clip(body.ver, 12), clip(body.msg, 400), clip(body.stack, 2000), clip(body.ua, 200), clip(body.view, 20)).run();
      return json({ ok: true });
    }
    if (method === "GET" && path === "admin/stats") {
      const key = new URL(request.url).searchParams.get("key"); if (!env.ADMIN_KEY || key !== env.ADMIN_KEY || !env.DB) return err(403, "forbidden");
      const day = Date.now() - 864e5, q = (sql, ...a) => env.DB.prepare(sql).bind(...a).first();
      return json({ users: (await q("SELECT COUNT(*) n FROM users")).n, active24h: (await q("SELECT COUNT(*) n FROM users WHERE last_seen > ?", day)).n, synced24h: (await q("SELECT COUNT(*) n FROM docs WHERE updated > ?", day)).n,
        errors24h: (await q("SELECT COUNT(*) n FROM errors WHERE at > ?", day)).n, lastErrors: (await env.DB.prepare("SELECT at, ver, view, msg FROM errors ORDER BY id DESC LIMIT 30").all()).results });
    }

    // ---------- Dabbir iPhone app: one voice note -> food / gym / task / expense ----------
    // The phone does speech-to-text on the device; only the note's text arrives here. Needs sign-in; the daily limit is per account.
    if (method === "POST" && path === "note") {
      if (!env.DEEPSEEK_API_KEY && !env.AI_KEY) return err(503, "ai_off", "الذكاء الاصطناعي مو مفعّل بعد");
      if (!agreedTo(env, body, ["aiNote", "aiFoodFresh"])) return err(503, "ai_vendor", AI_VENDOR_MSG);
      const me = await currentUser(request, env);
      if (!me) {
        // Test builds before launch (DEMO_OPEN = "1" in wrangler.toml): no sign-in, a small shared daily cap
        // plus a per-install cap, so a leaked test build can only spend cents. Turn off before launch.
        const dev = clip(request.headers.get("x-dabbir-demo"), 64).replace(/[^\w-]/g, "");
        if (env.DEMO_OPEN !== "1" || !dev) return err(401, "auth", "سجّل دخولك مرة ثانية");
        if (!(await limit(env, "all", "demo")) || !(await limit(env, "d:" + dev, "demoDev"))) return err(429, "limit", "وصلت حد التجربة اليوم");
        return json(await aiNote(env, body));
      }
      // plan limits (lib/plan.js): Free 10 in total, Plus 100 and Pro 300 a month, proven by the App Store purchase
      const plan = await planFor(env, me, typeof (body && body.sub) === "string" ? body.sub.slice(0, 20000) : null);
      const q = await quota(env, plan);
      if (q.left <= 0) return json({ error: usedUpText(q), code: "quota", quota: q }, 429);
      if (!(await limit(env, "u:" + me.id, "note"))) return err(429, "limit", "وصلت حد اليوم، جرّب بكرة");
      const out = await aiNote(env, body);
      await useNote(env, plan);
      return json({ ...out, quota: { ...q, used: q.used + 1, left: q.left - 1 } });
    }

    // ---------- Dabbir: categories for shop names (Pro). The phone reads the bank statement itself, in code, and
    // the file never leaves it. Only shop names our list on the phone does not know come here: no amounts, dates,
    // account or card numbers (digits are stripped), no customer name. Nothing is stored.
    if (method === "POST" && path === "merchants") {
      if (!env.DEEPSEEK_API_KEY && !env.AI_KEY) return err(503, "ai_off", "الذكاء الاصطناعي مو مفعّل بعد");
      if (!agreedTo(env, body, ["aiMerchants"])) return err(503, "ai_vendor", AI_VENDOR_MSG);
      const me = await currentUser(request, env), dev = clip(request.headers.get("x-dabbir-demo"), 64).replace(/[^\w-]/g, "");
      if (!me && !(env.DEMO_OPEN === "1" && dev)) return err(401, "auth", "سجّل دخولك مرة ثانية");
      if (!(await limit(env, me ? "u:" + me.id : "d:" + dev, "statement"))) return err(429, "limit", "وصلت حد اليوم، جرّب بكرة");
      const names = [...new Set((Array.isArray(body && body.names) ? body.names : []).map(n => clip(n, 40).replace(/[\d٠-٩*#]+/g, " ").replace(/\s+/g, " ").trim()).filter(n => n.length >= 2))].slice(0, 40);
      if (!names.length) return err(400, "empty", "ما وصلت أسماء");
      const out = await aiFor("aiMerchants", env, [{ role: "system", content: CAT_PROMPT(names) }, { role: "user", content: "Return the JSON." }], 900);
      const cats = {}; for (const n of names) { const c = out && out.cats && out.cats[n]; cats[n] = EXPENSE_CATS.includes(c) ? c : (merchantCat(n) || "other"); }
      return json({ cats });
    }

    // ---------- AI ----------
    if (method === "POST" && path.startsWith("ai/")) {
      if (!env.DEEPSEEK_API_KEY && !env.AI_KEY) return err(503, "ai_off", "الذكاء الاصطناعي مو مفعّل بعد");
      const kind = path.slice(3);
      if (!agreedTo(env, body, AI_TASKS[kind] || [])) return err(503, "ai_vendor", AI_VENDOR_MSG);
      if (!(await limit(env, ip, "ai"))) return err(429, "limit", "وصلت حد اليوم، جرّب بكرة");
      if (kind === "timetable") return json(await aiTimetable(env, body));
      if (kind === "statement") return json(await aiStatement(env, body));
      if (kind === "food") return json(await aiFood(env, body));
      if (kind === "chat") return json(await aiChat(env, body));
      if (kind === "coach") return json(await aiCoach(env, body));
      if (kind === "parse") return json(await aiParse(env, body));
      return err(404, "not_found");
    }

    // ---------- feedback ----------
    if (method === "POST" && path === "feedback") {
      if (!(await limit(env, ip, "feedback"))) return err(429, "limit", "وصلت حد اليوم");
      const text = clip(body.text, 3000);
      if (!text || text.length < 3) return err(400, "empty", "اكتب ملاحظتك");
      const rec = { at: new Date().toISOString(), kind: clip(body.kind, 10), text, name: clip(body.name, 40), uid: clip(body.uid, 40), ver: clip(body.ver, 12), ua: clip(body.ua, 200), view: clip(body.view, 20) };
      await kv(env).put(`fb:${Date.now()}:${rand(4)}`, JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * 365 });
      return json({ ok: true });
    }
    if (method === "GET" && path === "admin/feedback") {
      const key = new URL(request.url).searchParams.get("key");
      if (!env.ADMIN_KEY || key !== env.ADMIN_KEY) return err(403, "forbidden");
      const list = await kv(env).list({ prefix: "fb:" });
      const items = await Promise.all(list.keys.slice(-200).map(k => kv(env).get(k.name, "json")));
      return json({ count: items.length, items: items.reverse() });
    }

    // ---------- university email → tasks ----------
    if (method === "POST" && path === "mail/register") {
      if (!env.MAIL_DOMAIN) return err(503, "mail_off", "ربط الإيميل مو مفعّل بعد");
      if (!(await limit(env, ip, "mail"))) return err(429, "limit");
      const uid = clip(body.uid, 40); if (!uid) return err(400, "uid");
      const code = rand(10).toLowerCase();
      await kv(env).put(`mail:${code}`, JSON.stringify({ uid, at: Date.now() }));
      return json({ code, address: `t-${code}@${env.MAIL_DOMAIN}` });
    }
    if (method === "GET" && path === "inbox") {
      const code = new URL(request.url).searchParams.get("code") || "";
      if (!/^[a-z0-9]{10}$/.test(code) || !(await kv(env).get(`mail:${code}`))) return err(404, "no_code");
      const items = (await kv(env).get(`inbox:${code}`, "json")) || [];
      return json({ items });
    }
    if (method === "POST" && path === "inbox/ack") {
      const code = clip(body.code, 12); const ids = Array.isArray(body.ids) ? body.ids : [];
      if (!(await kv(env).get(`mail:${code}`))) return err(404, "no_code");
      const items = ((await kv(env).get(`inbox:${code}`, "json")) || []).filter(x => !ids.includes(x.id));
      await kv(env).put(`inbox:${code}`, JSON.stringify(items));
      return json({ ok: true, left: items.length });
    }

    // ---------- shared barcodes: one person types a product label, everyone gets it ----------
    if (path === "bc/add" && method === "POST") {
      if (!(await limit(env, ip, "mail"))) return err(429, "limit");
      const code = clip(body.code, 20).replace(/\D/g, ""); if (code.length < 6) return err(400, "code");
      const n = v => Math.max(0, Math.min(5000, Math.round(+v || 0)));
      const rec = { name: clip(body.name, 60), kcal: n(body.kcal), protein: n(body.protein), carbs: n(body.carbs), fat: n(body.fat), by: clip(body.uid, 40), at: Date.now() };
      if (!rec.name) return err(400, "name");
      const old = await kv(env).get(`bc:${code}`, "json");
      if (old && old.by !== rec.by) { old.votes = (old.votes || 1) + 1; await kv(env).put(`bc:${code}`, JSON.stringify(old)); return json({ ok: true, kept: true }); }
      await kv(env).put(`bc:${code}`, JSON.stringify({ ...rec, votes: 1 }));
      return json({ ok: true });
    }
    if (path.startsWith("bc/") && method === "GET") {
      const code = path.slice(3).replace(/\D/g, "");
      const rec = await kv(env).get(`bc:${code}`, "json"); if (!rec) return err(404, "none");
      const { by, ...pub2 } = rec; return json(pub2);
    }

    // ---------- friends focusing right now (only a name and an end time, kept for the length of the session) ----------
    if (method === "POST" && path === "presence") {
      if (!(await limit(env, ip, "ch"))) return err(429, "limit");
      const uid = clip(body.uid, 40), until = Math.min(+body.until || 0, Date.now() + 4 * 3600e3), name = clip(body.name, 24) || "صاحبك";
      for (const code of (Array.isArray(body.codes) ? body.codes : []).slice(0, 10).map(c => clip(c, 12).toUpperCase())) {
        if (!/^RTN-[A-Z0-9]{4}$/.test(code)) continue;
        const m = (await kv(env).get(`pr:${code}`, "json")) || {};
        for (const k of Object.keys(m)) if (m[k].until < Date.now()) delete m[k];
        if (until > Date.now()) m[uid] = { name, until }; else delete m[uid];
        await kv(env).put(`pr:${code}`, JSON.stringify(m), { expirationTtl: 60 * 60 * 6 });
      }
      return json({ ok: true });
    }
    if (method === "POST" && path === "presence/get") {
      const uid = clip(body.uid, 40), seen = {};
      for (const code of (Array.isArray(body.codes) ? body.codes : []).slice(0, 10).map(c => clip(c, 12).toUpperCase())) {
        const m = (await kv(env).get(`pr:${code}`, "json")) || {};
        for (const [k, v] of Object.entries(m)) if (k !== uid && v.until > Date.now()) seen[k] = v;
      }
      return json({ people: Object.values(seen).map(v => ({ name: v.name, until: v.until })) });
    }

    // ---------- plant together: one timer for a group ----------
    if (path.startsWith("tg")) {
      if (!(await limit(env, ip, "ch"))) return err(429, "limit");
      const put = g => kv(env).put(`tg:${g.code}`, JSON.stringify(g), { expirationTtl: 60 * 60 * 24 });
      const tgView = g => ({ code: g.code, min: g.min, host: g.host.slice(-6), startAt: g.startAt || null, endAt: g.endAt || null, members: Object.entries(g.members).map(([k, m]) => ({ id: k.slice(-6), name: m.name, state: m.state })) });
      if (method === "POST" && path === "tg/create") {
        const uid = clip(body.uid, 40); if (!uid) return err(400, "uid");
        const g = { code: "NKH-" + rand(4).toUpperCase(), min: [25, 45, 60, 90].includes(+body.min) ? +body.min : 25, host: uid, members: { [uid]: { name: clip(body.name, 24) || "أنا", state: "wait" } } };
        await put(g); return json(tgView(g));
      }
      const code = (path.split("/")[1] && !["join", "start", "state"].includes(path.split("/")[1]) ? path.split("/")[1] : clip(body && body.code, 12)).toUpperCase();
      const g = await kv(env).get(`tg:${code}`, "json"); if (!g) return err(404, "no_tg", "ما لقينا جلسة بهالكود");
      const uid = clip(body && body.uid, 40);
      if (method === "POST" && path === "tg/join") {
        if (Object.keys(g.members).length >= 12 && !g.members[uid]) return err(400, "full", "الجلسة مليانة");
        if (g.startAt && !g.members[uid]) return err(400, "started", "الجلسة بدأت");
        g.members[uid] = g.members[uid] || { name: clip(body.name, 24) || "صاحبك", state: "wait" }; await put(g); return json(tgView(g));
      }
      if (method === "POST" && path === "tg/start") {
        if (uid !== g.host) return err(403, "host", "صاحب الجلسة بس يقدر يبدأ");
        if (!g.startAt) { g.startAt = Date.now() + 4000; g.endAt = g.startAt + g.min * 60000; for (const m of Object.values(g.members)) m.state = "on"; await put(g); }
        return json(tgView(g));
      }
      if (method === "POST" && path === "tg/state") {
        if (g.members[uid] && ["on", "dead", "done"].includes(body.state)) { g.members[uid].state = body.state; await put(g); }
        return json(tgView(g));
      }
      if (method === "GET") return json(tgView(g));
    }

    // ---------- notifications (Web Push without payload: the service worker fetches the text) ----------
    if (path.startsWith("push")) {
      if (method === "GET" && path === "push/key") return json({ key: (await vapid(env)).pub });
      if (method === "GET" && path === "push/msg") {
        const ep = new URL(request.url).searchParams.get("ep") || "", h = await hashEp(ep);
        if (env.DB) { const r = await env.DB.prepare("SELECT msg FROM push_msgs WHERE eph = ?").bind(h).first(); return json(r ? JSON.parse(r.msg) : { t: "روتين", b: "" }); }
        return json((await kv(env).get(`pm:${h}`, "json")) || { t: "روتين", b: "" });
      }
      if (!(await limit(env, ip, "push"))) return err(429, "limit");
      if (method === "POST" && path === "push/at") {
        const ep = clip(body.sub && body.sub.endpoint, 600); if (!/^https:\/\//.test(ep)) return err(400, "sub");
        const at = +body.at || 0; if (at < Date.now() - 60000 || at > Date.now() + 7 * 864e5) return err(400, "at");
        const m = body.msg || {}, id = rand(10), msg = { t: clip(m.t, 60), b: clip(m.b, 140), url: clip(m.url, 80) || "./", tag: clip(m.tag, 30) };
        if (env.DB) { await env.DB.prepare("INSERT INTO push_jobs (id, at, ep, msg) VALUES (?,?,?,?)").bind(id, at, ep, JSON.stringify(msg)).run(); return json({ id }); }
        const bucket = Math.floor(at / 60000), list = (await kv(env).get(`pq:${bucket}`, "json")) || [];
        list.push({ id, ep, msg }); await kv(env).put(`pq:${bucket}`, JSON.stringify(list), { expirationTtl: 8 * 86400 });
        return json({ id });
      }
      if (method === "POST" && path === "push/cancel") {
        const id = clip(body.id, 12); if (!id) return json({ ok: true });
        if (env.DB) await env.DB.prepare("UPDATE push_jobs SET cancelled = 1 WHERE id = ?").bind(id).run(); else await kv(env).put(`px:${id}`, "1", { expirationTtl: 8 * 86400 });
        return json({ ok: true });
      }
    }

    // ---------- challenges with friends ----------
    if (path.startsWith("ch")) {
      if (!(await limit(env, ip, "ch"))) return err(429, "limit");
      if (method === "POST" && path === "ch/create") {
        const code = "RTN-" + rand(4).toUpperCase();
        const ch = { code, title: clip(body.title, 40) || "تحدي", type: ["focus", "gym", "steps", "water", "protein"].includes(body.type) ? body.type : "focus",
          days: Math.min(60, Math.max(3, +body.days || 14)), start: dateOk(body.start) || today(), members: {} };
        ch.members[clip(body.uid, 40)] = { name: clip(body.name, 24) || "أنا", log: {} };
        await putCh(env, ch); return json(view(ch));
      }
      const code = (path.split("/")[1] === "join" || path.split("/")[1] === "report") ? clip(body.code, 12).toUpperCase() : (path.split("/")[1] || "").toUpperCase();
      const ch = await kv(env).get(`ch:${code}`, "json");
      if (!ch) return err(404, "no_challenge", "ما لقينا تحدي بهالكود");
      if (method === "POST" && path === "ch/join") {
        if (Object.keys(ch.members).length >= 30) return err(400, "full", "التحدي مليان");
        const uid = clip(body.uid, 40); ch.members[uid] = ch.members[uid] || { name: clip(body.name, 24) || "صاحبك", log: {} };
        await putCh(env, ch); return json(view(ch));
      }
      if (method === "POST" && path === "ch/report") {
        const m = ch.members[clip(body.uid, 40)]; if (!m) return err(403, "not_member");
        const vals = body.log && typeof body.log === "object" ? body.log : {};
        let dirty = false;
        for (const [d, v] of Object.entries(vals).slice(0, 70)) if (dateOk(d)) { const n = Math.max(0, Math.min(100000, +v || 0)); if (m.log[d] !== n) { m.log[d] = n; dirty = true; } }
        if (dirty) await putCh(env, ch); return json(view(ch)); // KV free tier = 1,000 writes/day: only write real changes
      }
      if (method === "GET") return json(view(ch));
    }
    return err(404, "not_found");
  } catch (e) {
    return err(e.status || 500, e.code || "server", e.publicMsg || "صار خطأ، جرّب مرة ثانية");
  }
}

// ---------------- AI tasks ----------------
async function aiTimetable(env, b) {
  const img = imageOk(b.image); if (!img) throw pub(400, "image", "الصورة ما وصلت");
  const out = await aiFor("aiTimetable", env, [
    { role: "system", content: `You read university timetables (Arabic or English) from photos. Return JSON only:
{"courses":[{"t":"course name as written","days":[0..6],"start":"HH:MM","dur":minutes,"room":"optional"}]}
Days: Sunday=0, Monday=1, Tuesday=2, Wednesday=3, Thursday=4, Friday=5, Saturday=6. Arabic: الأحد=0 الاثنين=1 الثلاثاء=2 الأربعاء=3 الخميس=4. Letters ح ن ث ر خ mean Sun Mon Tue Wed Thu.
Use 24h time. If a course meets on several days at the same time, put all the days in one item. If something is unreadable, skip it. Never invent courses.` },
    { role: "user", content: [{ type: "text", text: "Extract every class session from this timetable." }, { type: "image_url", image_url: { url: img } }] }
  ], 1800);
  const courses = (Array.isArray(out.courses) ? out.courses : []).slice(0, 30).map(c => ({
    t: clip(c.t, 60), ds: [...new Set((Array.isArray(c.days) ? c.days : []).map(Number).filter(d => d >= 0 && d <= 6))].sort(),
    st: /^\d{1,2}:\d{2}$/.test(c.start || "") ? c.start.padStart(5, "0") : "08:00", du: Math.min(300, Math.max(30, +c.dur || 75)), room: clip(c.room, 30)
  })).filter(c => c.t && c.ds.length);
  return { courses };
}

async function aiStatement(env, b) {
  const imgs = (Array.isArray(b.images) ? b.images : []).map(imageOk).filter(Boolean).slice(0, 6);
  const text = clip(b.text, 60000);
  if (!imgs.length && !text) throw pub(400, "empty", "الكشف ما وصل");
  const content = [{ type: "text", text: `Extract every transaction from this bank statement${text ? " text" : " (pages are images)"}.` + (text ? "\n\n" + text : "") }, ...imgs.map(u => ({ type: "image_url", image_url: { url: u } }))];
  const out = await aiFor("aiStatement", env, [
    { role: "system", content: `You read Saudi bank statements (Arabic or English). Return JSON only:
{"bank":"name if shown","opening":number|null,"closing":number|null,"txs":[{"date":"YYYY-MM-DD","desc":"merchant or description","amount":number}]}
amount is negative for money out (purchases, transfers out, fees) and positive for money in (salary, transfers in, refunds). Use SAR numbers without currency text. Keep the merchant name as written. Never invent rows; skip unreadable rows.` },
    { role: "user", content }
  ], 6000);
  const txs = (Array.isArray(out.txs) ? out.txs : []).slice(0, 800).map(t => ({ date: dateOk(t.date), desc: clip(t.desc, 80) || "عملية", amount: Math.round((+t.amount || 0) * 100) / 100 })).filter(t => t.date && t.amount);
  const num = v => (v === null || v === undefined || isNaN(+v)) ? null : +v;
  return { bank: clip(out.bank, 30), opening: num(out.opening), closing: num(out.closing), txs };
}

/* food: the AI may only PICK from our checked list (and convert portions to grams); it writes numbers itself only when nothing fits, and those are marked as estimates */
const normAr = t => String(t || "").toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ًٌٍَُِّْـ]/g, "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const FOOD_IDX = FOODS.map(f => ({ f, names: f.ar.map(normAr).concat(normAr(f.en)) }));
function foodCandidates(text) {
  const q = normAr(text), words = q.split(/[\s,،+و]+/).filter(w => w.length >= 3);
  return FOOD_IDX.map(({ f, names }) => {
    let sc = 0;
    for (const n of names) { if (n && q.includes(n)) sc = Math.max(sc, 10 + n.length); else { const nw = n.split(/\s+/); const hit = nw.filter(w => w.length >= 3 && words.some(x => x === w || (x.length >= 4 && (x.startsWith(w) || w.startsWith(x))))).length; if (hit) sc = Math.max(sc, hit * 4); } }
    return { f, sc };
  }).filter(x => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, 30).map(x => x.f);
}
async function aiFood(env, b) {
  const text = clip(b.text, 200); if (!text) throw pub(400, "empty", "اكتب وش أكلت");
  const ck = "food:" + VER + ":" + normAr(text).replace(/\s+/g, " ").trim();
  if (env.DB) { try { const hit = await env.DB.prepare("SELECT v FROM ai_cache WHERE k = ? AND at > ?").bind(ck, Date.now() - 30 * 864e5).first(); if (hit) return { ...JSON.parse(hit.v), cached: true }; } catch (e) {} }
  const res = await aiFoodFresh(env, text);
  if (env.DB) { try { await env.DB.prepare("INSERT OR REPLACE INTO ai_cache (k, v, at) VALUES (?,?,?)").bind(ck, JSON.stringify(res), Date.now()).run(); } catch (e) {} }
  return res;
}
async function aiFoodFresh(env, text) {
  const cands = foodCandidates(text);
  const out = await aiFor("aiFoodFresh", env, [
    { role: "system", content: `You log food described in Saudi Arabic. Split the text into separate food items. For each item:
- If one of the CANDIDATES is the same food, return its "id" and the amount: either "units" (how many of its "unit") or "grams". Use the PORTIONS dictionary to turn words like صحن، ربع دجاج، رغيف، حبة into grams. If no amount is said, return "units":1 (one of the candidate's own "unit", e.g. one sandwich, one plate) and grams null. Only when the unit is grams (like "100 غ") and no amount is said, give grams for one normal portion (a restaurant plate of rice dish ≈ 400 g, a plate of ful ≈ 250 g).
- Only if NO candidate is the same food, set "id":null and give your best estimate for the whole item in "est":{"kcal","p","c","f"} (shown to the user as an estimate).
Never change the numbers of a candidate. Return JSON only:
{"items":[{"said":"words for this item","id":"candidate id or null","units":number|null,"grams":number|null,"est":null|{"kcal":int,"p":int,"c":int,"f":int}}],"note":"one short Arabic sentence about what you assumed"}
- If the user names a household measure that appears in a candidate's "pp" list (e.g. ملعقة كبيرة، كوب، حبة وسط), use that entry's grams × the count.
CANDIDATES: ${JSON.stringify(cands.map(f => ({ id: f.id, name: f.ar[0], unit: f.unit, g: f.g, kcal: f.kcal, ...(f.pp ? { pp: f.pp } : {}) })))}
PORTIONS: ${JSON.stringify(Object.fromEntries(Object.entries(PORTIONS).map(([k, v]) => [k, v.g ?? ("x" + v.x)])))}` },
    { role: "user", content: text }
  ], 700);
  // The AI only says WHICH food. Every number is code: the food's checked values × grams.
  // Grams come from the user's own words (gramsFromWords); only when the words say no amount do we use the
  // AI's reading of a portion word, and failing that one unit. Not in our list → the AI's estimate, marked ai + est.
  const byId = Object.fromEntries(FOODS.map(f => [f.id, f]));
  const parts = (Array.isArray(out.items) ? out.items : []).slice(0, 8).map(it => {
    const f = (it.id && byId[it.id]) || (!it.est && it.said ? foodCandidates(it.said)[0] : null);
    if (!f) {
      // not in our table: ali chose to keep the AI's estimate here, always marked as an estimate (تقديري)
      const e = it.est || {}, v = x => Math.max(0, Math.min(5000, +x || 0));
      const raw = { kcal: v(e.kcal), protein: v(e.p), carbs: v(e.c), fat: v(e.f) };
      if (!raw.kcal && !raw.protein) return null;
      return { n: clip(it.said, 30) || "أكلة", kcal: Math.round(raw.kcal), protein: Math.round(raw.protein), carbs: Math.round(raw.carbs), fat: Math.round(raw.fat), raw, src: null, est: true, ai: true };
    }
    const said = clip(it.said, 120) || text;
    let grams = gramsFromWords(said, f), how = "words";
    if (grams == null) { const ai = +it.grams || (+it.units ? +it.units * f.g : 0); grams = ai >= 0.1 && ai <= 5000 ? ai : null; how = "ai_portion"; }
    if (grams == null) { grams = f.g; how = "default"; } // one unit of the food, as before
    return { n: f.ar[0], ...nutritionFor(f, grams), raw: nutritionRaw(f, grams), grams, how, src: f.src, est: !!f.est || how !== "words", amt: Math.round(grams) + " غ" };
  }).filter(Boolean);
  if (!parts.length) throw pub(422, "food_none", "ما فهمنا الأكل، جرّب تكتبه بطريقة ثانية");
  const tot = mealTotal(parts.map(p => p.raw)); parts.forEach(p => delete p.raw);
  const sum = k => tot[k];
  return { name: clip(text, 40), kcal: sum("kcal"), protein: sum("protein"), carbs: sum("carbs"), fat: sum("fat"), parts, note: clip(out.note, 140), grounded: parts.filter(p => !p.ai).length / parts.length };
}

async function aiNote(env, b) {
  const text = clip(b && b.text, 600); if (!text) throw pub(400, "empty", "ما وصلنا كلام");
  const out = await aiFor("aiNote", env, [{ role: "system", content: routePrompt({ today: dateOk(b.today) || today(), weekday: clip(b.weekday, 12) }) }, { role: "user", content: text }], 700);
  const items = normalizeRouted(out, text, dateOk(b.today) || today());
  // food is grounded in our checked food list (same as the web app), one cached lookup per dish
  await Promise.all(items.filter(i => i.kind === "food").slice(0, 4).map(async it => {
    try { const f = await aiFood(env, { text: it.what }); Object.assign(it, { kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, est: f.parts.some(p => p.est), src: (f.parts[0] || {}).src || null }); }
    catch (e) { Object.assign(it, { kcal: null, est: true }); }
  }));
  return { items, ver: VER };
}

async function aiChat(env, b) {
  const msgs = (Array.isArray(b.messages) ? b.messages : []).slice(-10).map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: clip(m.content, 1200) })).filter(m => m.content);
  if (!msgs.length) throw pub(400, "empty");
  const out = await aiFor("aiChat", env, [
    { role: "system", content: `أنت «سند»، مساعد داخل تطبيق «روتين» لطالب جامعي سعودي ينظم النادي والمذاكرة والأكل والصلاة والفلوس.
تكلم باللهجة السعودية، ردود قصيرة (٤ أسطر بالكثير)، عملية ومحددة بالأرقام من بياناته.
اعتمد فقط على البيانات تحت. إذا شي مو موجود قل إنك ما تعرفه. لا تعطي نصايح طبية أو مالية حاسمة.
رجّع JSON: {"reply":"..."}

بيانات المستخدم:
${clip(b.context, 6000)}` },
    ...msgs
  ], 600);
  return { reply: clip(out.reply, 1500) || "ما قدرت أرد الحين، جرّب مرة ثانية." };
}

async function aiParse(env, b) {
  const text = clip(b.text, 1500); if (!text) throw pub(400, "empty", "اكتب شي");
  const out = await aiFor("aiParse", env, [
    { role: "system", content: `You turn what a Saudi university student typed (Saudi dialect Arabic or English, may be several things) into app actions.
Today is ${clip(b.today, 10)} (${clip(b.weekday, 10)}). Week starts Sunday. Weekday words mean the next such day (today if it is that day). Default date for tasks with no date: ${clip(b.defDate, 10) || "today"}.
Their courses: ${clip(JSON.stringify(b.courses || []), 600)}.
Return JSON only: {"actions":[...]} where each action is one of:
{"kind":"task","title":"short Arabic title without the date words","cat":"uni|study|life","due":"YYYY-MM-DD","time":"HH:MM or null","est":minutes,"type":"assignment|quiz|task","repeat":null|{"every":"day"}|{"dows":[0-6]}|{"after":days}}
{"kind":"exam","course":"course name","date":"YYYY-MM-DD","time":"HH:MM or null"}
{"kind":"food","text":"the food words exactly as typed, one item per action"}
{"kind":"water","liters":number}
{"kind":"weight","kg":number}
Estimate "est" realistically for a student (assignment 60-180, project/report 180-480, reading 30-60, errands 15-30). Never invent things that were not typed.` },
    { role: "user", content: text }
  ], 900);
  const okD = d => dateOk(d), okT = t => /^\d{2}:\d{2}$/.test(t || "") ? t : null, n = (v, a, z) => Math.max(a, Math.min(z, +v || 0));
  const actions = (Array.isArray(out.actions) ? out.actions : []).slice(0, 15).map(a => {
    if (a.kind === "task" && a.title) return { kind: "task", title: clip(a.title, 80), cat: ["uni", "study", "life"].includes(a.cat) ? a.cat : "study", due: okD(a.due), time: okT(a.time), est: Math.round(n(a.est, 5, 600) / 5) * 5 || 30, type: ["assignment", "quiz", "task"].includes(a.type) ? a.type : "task",
      repeat: a.repeat && (a.repeat.every === "day" ? { every: "day" } : Array.isArray(a.repeat.dows) ? { dows: a.repeat.dows.map(Number).filter(x => x >= 0 && x <= 6) } : +a.repeat.after ? { after: n(a.repeat.after, 1, 60) } : null) || null };
    if (a.kind === "exam" && a.course && okD(a.date)) return { kind: "exam", course: clip(a.course, 60), date: okD(a.date), time: okT(a.time) };
    if (a.kind === "food" && a.text) return { kind: "food", text: clip(a.text, 120) };
    if (a.kind === "water" && +a.liters) return { kind: "water", liters: n(a.liters, .05, 3) };
    if (a.kind === "weight" && +a.kg) return { kind: "weight", kg: n(a.kg, 30, 300) };
    return null;
  }).filter(Boolean);
  return { actions };
}

async function aiCoach(env, b) {
  const data = clip(JSON.stringify(b.data || {}), 14000);
  const out = await aiFor("aiCoach", env, [
    { role: "system", content: `You are an evidence-based hypertrophy coach (RP volume landmarks, Pelland 2024 volume meta-regression, ACSM 2026). You review one lifter's last 2-3 weeks inside the app «روتين» and propose AT MOST 3 small changes for next week.
Rules:
- Volume is weekly fractional sets per muscle (direct set = 1, helper = 0.5). Keep each muscle between its target and cap. Change by 1-2 sets at a time.
- Raise volume only if feedback is "light" and lifts are progressing; lower it if feedback is "hard", soreness persists, or reps/loads are dropping.
- Swap an exercise only for a clear reason (stalled 3+ sessions, injury listed, home training). "to" must be an exact name from "library"; "from" must be an exact name from that session in "sessions".
- If everything is fine, return one "note" item saying so.
Write each "text" in short Saudi Arabic (max 14 words), concrete, with the number.
Return JSON only: {"items":[{"type":"vol","m":"chest|back|sdelt|rdelt|biceps|triceps|quads|hams|glutes","d":-2..2,"text":"..."},{"type":"swap","session":"...","from":"...","to":"...","text":"..."},{"type":"note","text":"..."}]}` },
    { role: "user", content: data }
  ], 700);
  const M = ["chest", "back", "sdelt", "rdelt", "biceps", "triceps", "quads", "hams", "glutes"];
  const items = (Array.isArray(out.items) ? out.items : []).slice(0, 3).map(x => {
    const text = clip(x.text, 120); if (!text) return null;
    if (x.type === "vol" && M.includes(x.m) && +x.d) return { type: "vol", m: x.m, d: Math.max(-2, Math.min(2, Math.round(+x.d))), text };
    if (x.type === "swap" && x.from && x.to) return { type: "swap", session: clip(x.session, 40), from: clip(x.from, 40), to: clip(x.to, 40), text };
    return { type: "note", text };
  }).filter(Boolean);
  return { items };
}

// ---------------- helpers ----------------
let MODEL_CACHE = null;
async function pickModel(env, want) {
  const base = (env.DEEPSEEK_BASE || "https://api.deepseek.com").replace(/\/$/, "");
  try { const r = await fetch(base + "/models", { headers: { authorization: "Bearer " + env.DEEPSEEK_API_KEY } }); const ids = ((await r.json()).data || []).map(x => x.id);
    const pick = (want === "vision" ? ids.find(i => /vision/.test(i)) : null) || ids.find(i => /flash/.test(i) && !/vision/.test(i)) || ids.find(i => /flash/.test(i)) || ids[0];
    if (pick && want !== "vision") { MODEL_CACHE = pick; if (env.KV) await env.KV.put("ds_model", pick, { expirationTtl: 86400 }); } return pick; } catch (e) { return null; }
}
// Which model answers: set AI_KEY (+ AI_BASE, AI_MODEL) to use any OpenAI-compatible provider, e.g. the
// Saudi-partnered GroqCloud: AI_BASE=https://api.groq.com/openai/v1, AI_MODEL=openai/gpt-oss-120b. Otherwise DeepSeek.
// Each task can use its own model without code changes: AI_NOTE_*, AI_FOOD_*, AI_MERCHANTS_*, AI_STATEMENT_*, AI_CHAT_* (KEY, BASE, MODEL).
// A task setting falls back to AI_*, then DeepSeek. Example: cheap fast model for notes, a stronger one for statements.
const TASK_OF = { aiMerchants: "MERCHANTS", aiNote: "NOTE", aiFoodFresh: "FOOD", aiStatement: "STATEMENT", aiTimetable: "TIMETABLE", aiChat: "CHAT", aiParse: "PARSE", aiCoach: "COACH" };
function aiProvider(env, task) {
  const T = task && TASK_OF[task], k = n => (T && env[`AI_${T}_${n}`]) || null;
  if (k("KEY") || k("MODEL")) return { base: (k("BASE") || env.AI_BASE || "https://api.groq.com/openai/v1").replace(/\/$/, ""), key: k("KEY") || env.AI_KEY || env.DEEPSEEK_API_KEY, model: k("MODEL") || env.AI_MODEL || "openai/gpt-oss-120b", fixed: true };
  if (env.AI_KEY) return { base: (env.AI_BASE || "https://api.groq.com/openai/v1").replace(/\/$/, ""), key: env.AI_KEY, model: env.AI_MODEL || "openai/gpt-oss-120b", fixed: true };
  return { base: (env.DEEPSEEK_BASE || "https://api.deepseek.com").replace(/\/$/, ""), key: env.DEEPSEEK_API_KEY, model: null, fixed: false };
}
/* The Dabbir app sends, with every text meant for the AI, the name of the provider its person agreed to on the
   first screen (`ai`: "groq"). The text goes to that provider or to no one: a server that is set up to use another
   one for the task answers 503 and calls nothing. A caller that names no provider (the older web app, whose own
   privacy page names the provider it uses) is served as before. */
const AI_TASKS = { food: ["aiFoodFresh"], chat: ["aiChat"], coach: ["aiCoach"], parse: ["aiParse"], timetable: ["aiTimetable"], statement: ["aiStatement"] };
const AI_VENDOR_MSG = "الذكاء الاصطناعي مو متوفر الحين";
// Who gets the text for a task: by the host it is sent to. A host this cannot name by itself (a provider's regional
// address, a test stand-in) is whose the server is told it is (AI_VENDOR: "groq"), and nobody's without that.
function aiVendor(env, task) {
  let h = ""; try { h = new URL(aiProvider(env, task).base).hostname.toLowerCase(); } catch (e) {}
  return /(^|\.)groq\.com$/.test(h) ? "groq" : /(^|\.)deepseek\.com$/.test(h) ? "deepseek" : String(env.AI_VENDOR || h || "unknown").trim().toLowerCase();
}
function agreedTo(env, body, tasks) {
  const want = body && typeof body.ai === "string" ? body.ai.trim().toLowerCase() : "";
  return !want || tasks.every(t => aiVendor(env, t) === want);
}
const aiFor = (task, env, messages, maxTokens) => deepseek(env, messages, maxTokens, undefined, task);
async function deepseek(env, messages, maxTokens, retry, task) {
  const P = aiProvider(env, task);
  if (P.fixed) return chatJSON(P, messages, maxTokens);
  const base = P.base;
  if (!retry && !MODEL_CACHE && env.KV) MODEL_CACHE = await env.KV.get("ds_model").catch(() => null);
  const r = await fetch(base + "/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + env.DEEPSEEK_API_KEY },
    body: JSON.stringify({ model: retry || MODEL_CACHE || env.DEEPSEEK_MODEL || "deepseek-flash", messages, temperature: 0, max_tokens: maxTokens, response_format: { type: "json_object" } })
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    console.log("deepseek error", r.status, t.slice(0, 300));
    if (r.status === 400 && !retry && /model|image/i.test(t)) {
      // the model name changed or this model can't read images: ask DeepSeek which models exist and retry once
      const want = /image/i.test(t) ? "vision" : "flash", m = await pickModel(env, want);
      if (m) return deepseek(env, messages, maxTokens, m, task);
    }
    if (r.status === 402) throw pub(503, "ai_balance", "رصيد الذكاء الاصطناعي خلص");
    throw pub(502, "ai_error", "الذكاء الاصطناعي ما رد، جرّب بعد شوي");
  }
  const j = await r.json();
  const txt = j.choices?.[0]?.message?.content || "{}";
  try { return JSON.parse(txt.replace(/^```(json)?|```$/g, "").trim()); } catch { throw pub(502, "ai_parse", "ما قدرنا نقرأ الرد، جرّب مرة ثانية"); }
}
async function chatJSON(P, messages, maxTokens) {
  const r = await fetch(P.base + "/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + P.key },
    body: JSON.stringify({ model: P.model, messages, temperature: 0, max_tokens: maxTokens + 600, ...(/gpt-oss/.test(P.model) ? { reasoning_effort: "low" } : {}), response_format: { type: "json_object" } }) });
  if (!r.ok) { console.log("ai error", r.status, (await r.text().catch(() => "")).slice(0, 300)); throw pub(502, "ai_error", "الذكاء الاصطناعي ما رد، جرّب بعد شوي"); }
  const txt = (await r.json()).choices?.[0]?.message?.content || "{}";
  try { return JSON.parse(txt.replace(/^```(json)?|```$/g, "").trim()); } catch { throw pub(502, "ai_parse", "ما قدرنا نقرأ الرد، جرّب مرة ثانية"); }
}
const kv = env => { if (!env.KV) throw pub(503, "kv_off", "التخزين مو مفعّل"); return env.KV; };
/* A count is kept under a keyed hash of who is counted, never under the address or the id itself: the table then
   says nothing about who called, even to someone who reads it, and a row empties itself after 26 hours. The key is
   a server secret (RATE_KEY if set, or ADMIN_KEY), so an address cannot be found again by trying them all. */
async function rateKey(env, who, bucket) {
  const enc = new TextEncoder(), day = today();
  const key = await crypto.subtle.importKey("raw", enc.encode(env.RATE_KEY || env.ADMIN_KEY || "dabbir-rate"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${bucket}:${day}:${who}`)));
  return `${bucket}:${day}:` + [...mac.slice(0, 16)].map(b => b.toString(16).padStart(2, "0")).join("");
}
async function limit(env, ip, bucket) {
  const hashed = await rateKey(env, ip, bucket);
  if (env.DB) {
    const k = hashed;
    try {
      const r = await env.DB.prepare("INSERT INTO rate (k, n, exp) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n").bind(k, Date.now() + 26 * 3600e3).first();
      if (Math.random() < .01) await env.DB.prepare("DELETE FROM rate WHERE exp < ?").bind(Date.now()).run();
      return (r ? r.n : 1) <= LIMITS[bucket];
    } catch (e) { console.log("rate", e.message); return true; }
  }
  if (!env.KV) return true;
  const k = `rl:${hashed}`, n = +(await env.KV.get(k)) || 0;
  if (n >= LIMITS[bucket]) return false;
  await env.KV.put(k, String(n + 1), { expirationTtl: 60 * 60 * 26 });
  return true;
}
async function putCh(env, ch) { await kv(env).put(`ch:${ch.code}`, JSON.stringify(ch), { expirationTtl: 60 * 60 * 24 * 120 }); }
function view(ch) {
  return { code: ch.code, title: ch.title, type: ch.type, days: ch.days, start: ch.start,
    members: Object.entries(ch.members).map(([uid, m]) => ({ id: uid.slice(-6), name: m.name, total: Object.values(m.log).reduce((a, b) => a + b, 0), log: m.log })) };
}
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const err = (s, code, msg) => json({ error: msg || code, code }, s);
const pub = (status, code, publicMsg) => Object.assign(new Error(code), { status, code, publicMsg });
const clip = (v, n) => (typeof v === "string" ? v : v == null ? "" : String(v)).trim().slice(0, n);
const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const dateOk = d => (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) ? d : null;
const imageOk = u => (typeof u === "string" && /^data:image\/(jpeg|png|webp|gif);base64,/.test(u) && u.length < 5.5e6) ? u : null;
async function vapid(env) {
  let v = await kv(env).get("vapid", "json"); if (v) return v;
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  v = { priv: await crypto.subtle.exportKey("jwk", k.privateKey), pub: b64u(new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey))) };
  await kv(env).put("vapid", JSON.stringify(v)); return v;
}
async function hashEp(ep) { const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ep))); return [...h.slice(0, 12)].map(x => x.toString(16).padStart(2, "0")).join(""); }
const b64u = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function rand(n) { const a = "abcdefghjkmnpqrstuvwxyz23456789", b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map(x => a[x % a.length]).join(""); }
