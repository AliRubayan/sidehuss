/* Glue between the app's screens (index.html, built by build.py from public/index.html) and what answers them.
   The same screens run in two places:
   1. The artifact, in a browser: the server's code runs inside the page (api.js) with Claude standing in for
      the server's AI model, voice is the browser's dictation, the viewer saves the backup file, and every load
      starts from the beginning.
   2. The iPhone app (ios/Dabbir/Web, shown by WebAppView.swift): AI calls go through the app to the live
      server, voice is the phone's own on-device dictation, and data stays between launches.
   Also here: the plans, as approved. Free: 10 AI notes in total. Plus: 100 a month. Pro: 300 a month.
   In the app the server is the judge (it counts every note); the count kept here is what the meter shows,
   and it also covers the artifact, which has no server. Buying is a stand-in in the artifact and on the test
   link; in a build for people the App Store sells the plans and the phone says which one the person is on. */
window.DLOGO = '<svg viewBox="40 40 320 320" aria-hidden="true"><path d="M310.9 184.4A112 112 0 1 1 215.6 89.1" fill="none" stroke="var(--logo-ring,#f2e6cc)" stroke-width="24" stroke-linecap="round"/><circle cx="279.2" cy="120.8" r="50" fill="var(--logo-sun,#f5a524)"/><path d="M200 200V126M200 200L235.4 164.6" fill="none" stroke="var(--logo-ring,#f2e6cc)" stroke-width="20" stroke-linecap="round"/></svg>';
/* the iPhone app: window.webkit.messageHandlers.dabbir.postMessage({op, ...}) answers with a promise */
window.__APP = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.dabbir);
if (window.__APP) document.documentElement.classList.add("in-app");
/* the artifact always starts at the beginning of the journey; the app keeps the person's data */
(function () { let ds = "1"; try { ds = new URLSearchParams(location.search).get("ds") || localStorage.getItem("dabbir.ds") || "1"; if (!window.__APP) { localStorage.clear(); } localStorage.setItem("dabbir.ds", ds); } catch (e) {}
  if (!/^[123]$/.test(ds)) ds = "1"; document.documentElement.dataset.ds = ds; })();
(function () {
  "use strict";
  const realFetch = window.fetch.bind(window);
  const ENV = { DEEPSEEK_API_KEY: "claude-stand-in", DEMO_OPEN: "1", VAPID_PUBLIC: "" };
  const PLANS = { free: { name: "", notes: 10 }, plus: { name: "Plus", notes: 100, price: "9.99" }, pro: { name: "Pro", notes: 300, price: "14.99" } };
  const QK = "dabbir.plan.v1";
  const month = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 7);
  let mem = {};
  // { tier, free: notes used on Free (ever), n: notes used this paid month, m: that month, srv: the server's last answer }
  // A paid month is the calendar month where buying is a stand-in. Where the App Store sells the plans it starts
  // when Apple takes the payment (setPlan), which is also when the server starts a new count.
  const Q = () => { let q = mem; try { q = JSON.parse(localStorage.getItem(QK)) || {}; } catch (e) {}
    q = { tier: PLANS[q.tier] ? q.tier : "free", free: q.free | 0, n: q.n | 0, m: q.m || month(), srv: q.srv || null };
    if (!window.__phoneStore && q.m !== month()) { q.m = month(); q.n = 0; }
    if (q.srv && q.srv.until && Date.now() > q.srv.until) q.srv = null; /* the server counted a paid month that has ended */
    return q; };
  const setQ = q => { mem = q; try { localStorage.setItem(QK, JSON.stringify(q)); } catch (e) {} };
  /* what the screens show: { tier, paid, name, limit, left } */
  const plan = () => { const q = Q(), limit = PLANS[q.tier].notes; let left = Math.max(0, limit - (q.tier === "free" ? q.free : q.n));
    if (q.srv && q.srv.tier === q.tier && q.srv.left < left) left = Math.max(0, q.srv.left);
    return { tier: q.tier, paid: q.tier !== "free", name: PLANS[q.tier].name, limit, left }; };
  const used = () => { const q = Q(); if (q.tier === "free") q.free++; else q.n++; setQ(q); window.__meter && window.__meter(); };
  const usedUp = () => new Response(JSON.stringify({ error: plan().paid ? "خلصت ملاحظاتك لهالشهر" : "خلصت ملاحظاتك المجانية", code: "limit" }), { status: 429, headers: { "content-type": "application/json" } });
  window.__dabbir = { PLANS, quota: plan,
    setTier(t) { const q = Q(); q.tier = PLANS[t] ? t : "free"; q.n = 0; q.m = month(); q.srv = null; setQ(q); },
    /* the phone's word on the plan, where the App Store sells it: the plan, and when Apple last took the payment.
       True when that is news: another plan, or the same plan paid for again (a new month of notes). */
    setPlan(t, since) { const q = Q(), tier = PLANS[t] && t !== "free" ? t : "free", m = tier === "free" ? q.m : "s" + (+since || 0);
      if (q.tier === tier && q.m === m) return false;
      if (q.tier !== tier || tier !== "free") { q.n = 0; q.srv = null; }
      q.tier = tier; q.m = m; setQ(q); return true; },
    resetNotes() { const q = Q(); q.free = 0; q.n = 0; q.srv = null; setQ(q); },
    setPro(on) { this.setTier(on ? "pro" : "free"); } /* the older name, still used by the calculation gate (loops/calc) */ };

  let SAMPLE = null, SAMPLE_IMG = false, sampleReady = Promise.resolve();
  window.__dict = null;
  // what the page does with dictation, wherever it comes from
  const wireDictation = d => { window.__dict = d;
    d.onPartial(({ text }) => { const i = document.getElementById("smartIn"); if (i && window.__listening) i.value = (window.__heard + " " + text).trim(); });
    d.onFinal(({ text }) => { window.__heard = (window.__heard + " " + text).trim(); const i = document.getElementById("smartIn"); if (i) i.value = window.__heard; });
    d.onState(({ state }) => { if (state !== "idle" || !window.__listening) return; window.__listening = false;
      const b = document.getElementById("micBtn"); if (b) b.classList.remove("rec");
      if (window.__heard && typeof smartSubmit === "function") smartSubmit(window.__heard); }); };
  const native = (op, data) => window.webkit.messageHandlers.dabbir.postMessage(Object.assign({ op }, data));
  /* a light tap from the phone itself where a native app gives one: "select" (a switch, a choice), "ok" (saved), "warn" (refused) */
  window.__haptic = kind => { if (window.__APP) { try { native("haptic", { kind }); } catch (e) {} } };
  /* the app's own page in the phone's Settings (where the mic is switched back on) */
  if (window.__APP) window.__settings = () => { try { native("settings"); } catch (e) {} };
  /* the screen stays on during a focus session (a page can't promise that; the phone can) */
  if (window.__APP) window.__awake = on => { try { native("awake", { on: !!on }); } catch (e) {} };
  /* reminders: the page plans them and the phone rings (proto.js, section 8). ask: the phone's own question, once.
     set: what the phone holds is replaced by this list, { state, count } comes back; open names the ones with
     buttons that are still unanswered. state: "on", "off" or "ask".
     answers: what was pressed or typed on a notification since the page last took them (ask.js),
     [{ key, id, a, at, ask, text }]; answered: the page has them, the phone can forget those. */
  if (window.__APP) window.__phoneRemind = { ask: () => native("remindAsk"), set: (list, open) => native("remind", { list, open: open || [] }), state: () => native("remindState"),
    answers: () => native("remindAnswers"), answered: keys => native("remindAnswered", { keys }) };
  /* The Health app («صحة أبل» on the screens), in a person's own app: the phone reads steps, sleep and weight, and the page shows them
     without keeping them (health.js). state and ask answer { available, on }; read answers { on, days: { "2026-11-29":
     { steps, sleep, weight } } } for that many days back; off switches the link off. */
  if (window.__APP && window.__REAL) window.__phoneHealth = { state: () => native("healthState"), ask: () => native("healthAsk"), read: days => native("healthRead", { days }), off: () => native("healthOff") };
  /* the widgets: the page hands over what they show (widget.js), and the phone keeps it where its widgets read it */
  if (window.__APP) window.__phoneWidget = { set: snap => native("widget", { snap }) };
  /* the account: Sign in with Apple is asked by the phone, and the session stays with the phone (proto.js, section 9).
     Only where the phone says so (window.__SIGNIN, a build for people): the test link keeps the screens' stand-in, as
     a simulator has no Apple account. signIn answers { ok: true, name } or { ok: false, code }; state { signedIn }. */
  if (window.__APP && window.__SIGNIN) window.__phoneAccount = { signIn: () => native("signIn"), state: () => native("account") };
  /* the plans: Plus and Pro are bought from the App Store and kept by the phone (proto.js, section 3). Only where
     the phone says so (window.__STORE, a build for people): the test link keeps the screens' stand-in sheet.
     buy answers { ok: true, tier, since } or { ok: false, code }; restore and plan answer { tier, since }. */
  if (window.__APP && window.__STORE) window.__phoneStore = { buy: plan => native("buy", { plan }), restore: () => native("restore"), plan: () => native("plan") };
  if (window.__APP) {
    // the phone listens and writes the words itself (on the device); it tells us what it has heard so far
    const on = {}; let live = false;
    const finish = text => { if (!live) return; live = false; on.final && on.final({ text: text || "" }); on.state && on.state({ state: "idle" }); };
    window.__native = (event, data) => { if (event === "go") { if (window.__go) window.__go(data && data.to, data && data.ask); return; }
      if (event === "answers") { if (window.__answers) window.__answers(); return; }
      if (event === "plan") { if (window.__plan) window.__plan(data); return; } if (!live) return; if (event === "voice") on.partial && on.partial({ text: (data && data.text) || "" }); else if (event === "voiceEnd") finish(data && data.text); };
    wireDictation({
      start: async () => { const r = await native("voiceStart"); if (r !== "listening") throw Object.assign(new Error(r), { code: r === "denied" ? "not_granted" : r }); live = true; },
      stop: async () => { finish(await native("voiceStop")); },
      onPartial: f => { on.partial = f; }, onFinal: f => { on.final = f; }, onState: f => { on.state = f; } });
  } else if (window.claude && window.claude.use) {
    sampleReady = Promise.race([new Promise(r => setTimeout(r, 4000)), window.claude.use("sample").then(async s => { SAMPLE = s; if (s) { try { SAMPLE_IMG = !!(await s.limits()).images; } catch (e) {} } }).catch(() => {})]);
    window.claude.use("dictation").then(d => { if (d) wireDictation(d); }).catch(() => {});
    /* a file the page makes (the backup) can only be saved by the viewer around the artifact: __save.save({ filename, data }) */
    window.claude.use("downloads").then(d => { window.__save = d; }).catch(() => {});
  }

  // the server's call to its AI model -> Claude in this page
  const dataUrlBlob = u => { const [h, b] = u.split(","), bin = atob(b), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: (h.match(/data:([^;]+)/) || [])[1] || "image/jpeg" }); };
  async function askModel(req) {
    if (!SAMPLE) throw new Error("no ai");
    const j = JSON.parse(req.body), imgs = [];
    const text = j.messages.map(m => { const c = m.content; if (typeof c === "string") return (m.role === "system" ? "INSTRUCTIONS:\n" : "INPUT:\n") + c;
      return c.map(p => { if (p.type === "image_url") { imgs.push(dataUrlBlob(p.image_url.url)); return "(image attached)"; } return p.text; }).join("\n"); }).join("\n\n") + "\n\nAnswer with the JSON object only.";
    const opts = { modelTier: "quick" }; if (imgs.length && SAMPLE_IMG) opts.images = imgs.slice(0, 4);
    const r = await SAMPLE([{ role: "user", content: text }], opts);
    const t = r.text || "", s = t.indexOf("{"), e = t.lastIndexOf("}");
    return new Response(JSON.stringify({ choices: [{ message: { content: s >= 0 ? t.slice(s, e + 1) : "{}" } }], usage: {} }), { headers: { "content-type": "application/json" } });
  }

  const AI_NOTES = /^\/api\/(ai\/parse|ai\/food|note)$/;
  window.fetch = async function (input, init) {
    const url = typeof input === "string" ? input : input.url;
    if (/api\.deepseek\.com/.test(url)) {
      if (/\/models/.test(url)) return new Response('{"data":[]}', { headers: { "content-type": "application/json" } });
      try { return await askModel({ body: init.body }); } catch (e) { return new Response('{"error":"ai"}', { status: 503 }); }
    }
    const u = new URL(url, location.href);
    if (u.host !== location.host || !u.pathname.startsWith("/api/")) return realFetch(input, init);
    const path = u.pathname.slice(5);
    if (window.__APP && path === "health") return new Response(JSON.stringify({ ok: true, ai: true, db: false, login: { apple: true } }), { headers: { "content-type": "application/json" } });
    if (path === "health") await sampleReady;
    if (path === "health") return new Response(JSON.stringify({ ok: true, ai: !!SAMPLE, db: false, login: { apple: true } }), { headers: { "content-type": "application/json" } });
    /* what has an answer behind it: the AI paths in both places, and in the app also a note the person writes to us */
    if (!/^(ai\/|note|merchants)/.test(path) && !(window.__APP && path === "feedback") && !(window.__phoneAccount && path === "account")) return new Response(JSON.stringify({ error: "مو متوفر في النموذج التجريبي" }), { status: 503, headers: { "content-type": "application/json" } });
    if (AI_NOTES.test(u.pathname) && plan().left <= 0) { setTimeout(() => window.__usedUp && window.__usedUp(), 50); return usedUp(); }
    if (window.__APP) {
      // the app sends it to the live server (the same code as api.js, with the real AI model) and hands back the answer
      const send = async () => { try { return await native("api", { path, method: (init && init.method) || "GET", body: init && typeof init.body === "string" ? init.body : null }); } catch (e) { return null; } };
      let r = await send();
      /* the server no longer knows the phone's session (they last six months): the phone asks Apple again, and
         the same call is sent once more */
      if (r && r.status === 401 && window.__appleSignIn && await window.__appleSignIn("again")) r = await send();
      if (!r || !r.status) r = { status: 503, body: JSON.stringify({ error: "ما فيه نت. جرّب بعد شوي" }) };
      const res = new Response(r.body || "{}", { status: r.status, headers: { "content-type": "application/json" } });
      if (res.ok && AI_NOTES.test(u.pathname)) used();
      // the server's own count of this person's notes comes back with every note: remember it
      if (path === "note") { try { const j = JSON.parse(r.body); if (j && j.quota) { const q = Q(); q.srv = { tier: j.quota.tier, left: j.quota.left | 0, until: +j.quota.resets || 0 }; setQ(q); window.__meter && window.__meter();
        if (r.status === 429) setTimeout(() => window.__usedUp && window.__usedUp(j.quota.tier), 50); } } catch (e) {} }
      return res;
    }
    const hd = new Headers((init && init.headers) || {}); hd.set("x-dabbir-demo", "prototype");
    const req = new Request(u.href, { method: (init && init.method) || "GET", headers: hd, body: init && init.body });
    const res = await DabbirAPI.onRequest({ request: req, env: ENV, params: { path: path.split("/") } });
    if (res.ok && AI_NOTES.test(u.pathname)) used();
    return res;
  };
})();
