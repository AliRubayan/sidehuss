// Routine API — runs on Cloudflare Pages Functions (same origin as the app).
// Holds the DeepSeek key so it never ships inside the app. Stores only small things in KV:
// feedback, challenge scores, and tasks pulled out of forwarded university emails.
// Nobody's workout, food, or money data is stored here.

const VER = "0.9.0";
const LIMITS = { ai: 80, feedback: 20, ch: 400, mail: 30 }; // per IP per day (soft)
const MAX_BODY = 7 * 1024 * 1024;

export async function onRequest(ctx) {
  const { request, env, params } = ctx;
  const path = (params.path || []).join("/");
  const method = request.method;
  if (method === "OPTIONS") return new Response(null, { status: 204 });
  try {
    if (method === "GET" && path === "health")
      return json({ ok: true, ver: VER, ai: !!env.DEEPSEEK_API_KEY, mail: env.MAIL_DOMAIN || null });

    if (method === "POST") {
      const len = +request.headers.get("content-length") || 0;
      if (len > MAX_BODY) return err(413, "too_big", "الملف كبير، جرّب صورة أصغر");
    }
    const body = method === "POST" ? await request.json().catch(() => ({})) : null;
    const ip = request.headers.get("cf-connecting-ip") || "local";

    // ---------- AI ----------
    if (method === "POST" && path.startsWith("ai/")) {
      if (!env.DEEPSEEK_API_KEY) return err(503, "ai_off", "الذكاء الاصطناعي مو مفعّل بعد");
      if (!(await limit(env, ip, "ai"))) return err(429, "limit", "وصلت حد اليوم، جرّب بكرة");
      const kind = path.slice(3);
      if (kind === "timetable") return json(await aiTimetable(env, body));
      if (kind === "statement") return json(await aiStatement(env, body));
      if (kind === "food") return json(await aiFood(env, body));
      if (kind === "chat") return json(await aiChat(env, body));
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
        for (const [d, v] of Object.entries(vals).slice(0, 70)) if (dateOk(d)) m.log[d] = Math.max(0, Math.min(100000, +v || 0));
        await putCh(env, ch); return json(view(ch));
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
  const out = await deepseek(env, [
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
  const out = await deepseek(env, [
    { role: "system", content: `You read Saudi bank statements (Arabic or English). Return JSON only:
{"bank":"name if shown","opening":number|null,"closing":number|null,"txs":[{"date":"YYYY-MM-DD","desc":"merchant or description","amount":number}]}
amount is negative for money out (purchases, transfers out, fees) and positive for money in (salary, transfers in, refunds). Use SAR numbers without currency text. Keep the merchant name as written. Never invent rows; skip unreadable rows.` },
    { role: "user", content }
  ], 6000);
  const txs = (Array.isArray(out.txs) ? out.txs : []).slice(0, 800).map(t => ({ date: dateOk(t.date), desc: clip(t.desc, 80) || "عملية", amount: Math.round((+t.amount || 0) * 100) / 100 })).filter(t => t.date && t.amount);
  const num = v => (v === null || v === undefined || isNaN(+v)) ? null : +v;
  return { bank: clip(out.bank, 30), opening: num(out.opening), closing: num(out.closing), txs };
}

async function aiFood(env, b) {
  const text = clip(b.text, 200); if (!text) throw pub(400, "empty", "اكتب وش أكلت");
  const out = await deepseek(env, [
    { role: "system", content: `You estimate nutrition for food described in Arabic (often Saudi/Gulf dishes and restaurant meals). Assume one typical Saudi restaurant portion unless a size or count is given. Return JSON only:
{"name":"short Arabic name","kcal":int,"protein":int,"carbs":int,"fat":int,"parts":[{"n":"item","kcal":int,"protein":int}],"note":"one short Arabic sentence on what you assumed"}` },
    { role: "user", content: text }
  ], 500);
  const n = v => Math.max(0, Math.min(5000, Math.round(+v || 0)));
  return { name: clip(out.name, 40) || text.slice(0, 28), kcal: n(out.kcal), protein: n(out.protein), carbs: n(out.carbs), fat: n(out.fat),
    parts: (Array.isArray(out.parts) ? out.parts : []).slice(0, 6).map(p => ({ n: clip(p.n, 30), kcal: n(p.kcal), protein: n(p.protein) })), note: clip(out.note, 140) };
}

async function aiChat(env, b) {
  const msgs = (Array.isArray(b.messages) ? b.messages : []).slice(-10).map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: clip(m.content, 1200) })).filter(m => m.content);
  if (!msgs.length) throw pub(400, "empty");
  const out = await deepseek(env, [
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

// ---------------- helpers ----------------
async function deepseek(env, messages, maxTokens) {
  const base = (env.DEEPSEEK_BASE || "https://api.deepseek.com").replace(/\/$/, "");
  const r = await fetch(base + "/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + env.DEEPSEEK_API_KEY },
    body: JSON.stringify({ model: env.DEEPSEEK_MODEL || "deepseek-flash", messages, temperature: 0.1, max_tokens: maxTokens, response_format: { type: "json_object" } })
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    console.log("deepseek error", r.status, t.slice(0, 300));
    if (r.status === 402) throw pub(503, "ai_balance", "رصيد الذكاء الاصطناعي خلص");
    throw pub(502, "ai_error", "الذكاء الاصطناعي ما رد، جرّب بعد شوي");
  }
  const j = await r.json();
  const txt = j.choices?.[0]?.message?.content || "{}";
  try { return JSON.parse(txt.replace(/^```(json)?|```$/g, "").trim()); } catch { throw pub(502, "ai_parse", "ما قدرنا نقرأ الرد، جرّب مرة ثانية"); }
}
const kv = env => { if (!env.KV) throw pub(503, "kv_off", "التخزين مو مفعّل"); return env.KV; };
async function limit(env, ip, bucket) {
  if (!env.KV) return true;
  const k = `rl:${bucket}:${today()}:${ip}`, n = +(await env.KV.get(k)) || 0;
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
function rand(n) { const a = "abcdefghjkmnpqrstuvwxyz23456789", b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map(x => a[x % a.length]).join(""); }
