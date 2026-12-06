// Shared by ref.cjs, audit.cjs and states.cjs: serves the built screens (ios/Dabbir/Web) and opens them in
// Chromium the way the iPhone app runs them, with a stand-in for the phone's bridge that talks to dev/server.mjs.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const WEB = path.join(__dirname, '../../ios/Dabbir/Web');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };

// The phones the app runs on, in points: [width, height, top inset (clock, island), bottom inset (home bar)]
const PHONES = { se: [375, 667, 20, 0], mini: [375, 812, 50, 34], 14: [390, 844, 47, 34], 15: [393, 852, 59, 34], '16pro': [402, 874, 62, 34], max: [430, 932, 59, 34] };

// The app's version, as the App Store will show it (MARKETING_VERSION in ios/project.yml)
const VERSION = (fs.readFileSync(path.join(__dirname, '../../ios/project.yml'), 'utf8').match(/MARKETING_VERSION:\s*"?([\d.]+)/) || [])[1] || '';

// The only server calls the phone lets through: the same list as serverPaths in ios/Dabbir/Views/WebAppView.swift
const SERVER_PATHS = ['note', 'merchants', 'ai/parse', 'ai/food', 'ai/chat', 'ai/coach', 'feedback'];

// What the phone keeps a second copy of: the same list as Kept.keys in ios/Dabbir/Support/Kept.swift
const KEPT_KEYS = JSON.parse((fs.readFileSync(path.join(__dirname, '../../ios/Dabbir/Support/Kept.swift'), 'utf8').match(/static let keys = (\[[^\]]*\])/) || [0, '[]'])[1]);

// opt: root, width, height, dpr, reducedMotion, artifact (no bridge), api(m) -> {status, body} to answer API calls yourself, voice: 'listening' | 'denied' | 'unavailable',
//      phone: a name from PHONES (sets the size and the safe areas), safe: [top, bottom] in px, op(m, page) -> answer a bridge call yourself,
//      now: the moment the page believes it is opened at ('2026-11-29T08:17:00+03:00'); its clock runs on from there.
//      real: true -> a new person's own data instead of the example data (window.__REAL, which the app sets outside test mode).
//      kept: { key: { at, text } | null } -> the phone's own copy of what the page saved, to start from (a person's own app only).
//      remind: 'ask' (default: the phone has not asked about notifications yet) | 'on' | 'off', and remindAnswer: what the person
//      answers when asked ('on' by default). t.remind = { state, asked, sets, list, open, answers }: what the phone was asked to
//      ring for, which of those with buttons are still unanswered, and the answers it holds for the page. t.press(id, a, text,
//      { quiet }) presses a button of the reminder `id` as the person would on the notification ('same', 'write' with text,
//      'trained', 'rest', 'done', 'later', 'none', 'amount' with text): the phone keeps the answer and tells a page that is
//      open (quiet: it does not, as when the app is closed).
//      signIn: true -> the phone asks Apple itself (window.__SIGNIN, a build for people; without it the screens' own button stands
//      in, as on the test link). The stand-in phone then signs in at the local server as a made-up Apple person and keeps the
//      session, as PhoneAccount.swift does, and sends no test-build header. signInAnswer(n) -> answer the n-th question yourself
//      ({ ok: false, code: 'canceled' }); appleName: the name Apple offers ('علي'). t.account = { signedIn, asked, session,
//      expire() }: expire() makes the server forget the session while the phone still holds it.
//      store: true -> the App Store sells the plans (window.__STORE, a build for people; without it the screens' own sheet stands
//      in, as on the test link). The stand-in phone then holds the plan and Apple's signed record of it, made by the local server
//      (/__mintsub), and sends that record with every note, as PhoneStore.swift does. storeHas: the plan the person's Apple account
//      already holds as the app opens ('pro'); buyAnswer(n, plan) -> answer the n-th purchase yourself ({ ok: false, code:
//      'canceled' }); restoreFinds: the plan a restore finds, or restoreFinds(n) to say so each time. t.store = { tier, since, proof, bought, restored, renew(), end(),
//      set(tier), quietly(tier) }: renew(), end() and set() are Apple changing the plan while the app is open, and the page is
//      told as the phone tells it; quietly() changes it without a word, as when the phone has not heard yet.
//      health: { available, on, days, answer } -> the stand-in for the Health app (HealthLink.swift), in a person's own app only:
//      available (true by default: the device has a Health app), on (the person linked it on an earlier launch), days ({ '2026-11-29':
//      { steps, sleep, weight } }: what Health holds; change t.health.days to make it hold something else), answer: 'fail' -> the
//      phone could not ask. t.health = { available, on, days, asked, reads }.
//      t.widget = { handed, last }: what the page handed the phone for its widgets (app/widget.js), and how many times.
// Returns { page, errs, calls, kept, remind, account, store, health, widget, run, goto, again, close }. again({ lost }) closes the app and opens it again: a new page
// that is given what the phone has kept by then. lost: the page's storage was emptied in between. Read the page from the
// returned object afterwards (t.page), not from a copy taken before.
// Chromium has no notch, so the safe areas are written into the page as it is served: env(safe-area-inset-top) -> 59px.
async function open(opt = {}) {
  const root = opt.root || WEB;
  if (!opt.phone && !opt.width && !opt.artifact) opt = { ...opt, phone: '15' }; // the app is checked as an iPhone 15 shows it, unless told otherwise
  if (opt.phone) { const p = PHONES[opt.phone]; if (!p) throw new Error('unknown phone ' + opt.phone); opt = { ...opt, width: p[0], height: p[1], safe: [p[2], p[3]] }; }
  const safe = d => opt.safe ? Buffer.from(String(d).replace(/env\(\s*safe-area-inset-(top|bottom|left|right)\s*(,[^)]*)?\)/g, (m, side) => (side === 'top' ? opt.safe[0] : side === 'bottom' ? opt.safe[1] : 0) + 'px')) : d;
  const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } const ext = path.extname(f); r.writeHead(200, { 'content-type': types[ext] || 'application/octet-stream' }); r.end(/\.(html|js|css)$/.test(ext) ? safe(d) : d); }); });
  await new Promise(r => srv.listen(0, r));
  const b = await chromium.launch();
  const look = { viewport: { width: opt.width || 393, height: opt.height || 852 }, deviceScaleFactor: opt.dpr || 1, locale: 'ar-SA', timezoneId: 'Asia/Riyadh', hasTouch: true, isMobile: true, reducedMotion: opt.reducedMotion ? 'reduce' : 'no-preference' };
  let ctx = await b.newContext(look), page;
  const errs = [], calls = [];
  const kept = Object.assign(Object.fromEntries(KEPT_KEYS.map(k => [k, null])), opt.kept);
  const remind = { state: opt.remind || 'ask', asked: 0, sets: 0, list: [], open: [], answers: [], pressed: 0 };
  let askedNow = 0;
  // the Health app (HealthLink.swift): the phone remembers whether the link is on, reads when asked, and keeps nothing
  const health = Object.assign({ available: true, on: false, days: {}, asked: 0, reads: 0 }, opt.health);
  // the widgets' file (WidgetStore in Swift): the phone keeps what it is handed, and nothing more
  const widget = { handed: 0, last: null };
  // the account (PhoneAccount.swift): the phone signs in and holds the session; the page never sees it
  const SERVER = 'http://localhost:8788';
  const account = { signedIn: false, asked: 0, deleteAsked: 0, deleteCode: null, session: null, sub: 'apple-ui-' + crypto.randomBytes(6).toString('hex'),
    expire: async () => { if (account.session) await fetch(SERVER + '/api/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + account.session }, body: '{}' }); } };
  const appleSignIn = async () => {
    const raw = crypto.randomBytes(16).toString('hex'), hashed = crypto.createHash('sha256').update(raw).digest('hex'); // Apple signs the hash, the server is given the value
    const token = await (await fetch(SERVER + '/__mint?apple=1&sub=' + account.sub + '&nonce=' + hashed)).text();
    const r = await fetch(SERVER + '/api/auth/apple-app', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, nonce: raw }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.token) return { ok: false, code: 'server' };
    account.session = j.token; account.signedIn = true;
    return { ok: true, name: opt.appleName === undefined ? 'علي' : opt.appleName };
  };
  // the plans (PhoneStore.swift): the phone holds the plan and Apple's signed record of it; the page is only told the plan
  const store = { tier: 'free', since: 0, proof: null, bought: 0, restored: 0, orig: 'ui' + crypto.randomBytes(5).toString('hex') };
  const hold = async (tier, tell) => {
    store.tier = tier === 'plus' || tier === 'pro' ? tier : 'free';
    store.since = store.tier === 'free' ? 0 : Math.max(Date.now(), store.since + 1); // when Apple took the payment: a renewal is a new one
    store.proof = store.tier === 'free' ? null : await (await fetch(SERVER + '/__mintsub?product=dabbir.' + store.tier + '.monthly&orig=' + store.orig + '&start=' + store.since)).text();
    const plan = { tier: store.tier, since: store.since };
    if (tell && page && !page.isClosed()) await page.evaluate(p => { window.__native && window.__native('plan', p); }, plan);
    return plan;
  };
  Object.assign(store, { renew: () => hold(store.tier, true), end: () => hold('free', true), set: tier => hold(tier, true), quietly: tier => hold(tier, false) });
  if (opt.store && opt.storeHas) await hold(opt.storeHas, false);
  const start = async () => {
  askedNow = 0;
  page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.exposeFunction('__nativeCall', async m => {
    calls.push(m.op + (m.path ? ' ' + m.path : m.op === 'keep' ? ' ' + m.key + (m.text === null ? ' removed' : '') : m.op === 'buy' ? ' ' + m.plan : ''));
    if (opt.op) { const r = await opt.op(m, page); if (r !== undefined) return r; } // answer any op yourself (walk.cjs: 'shot', 'write')
    if (m.op === 'keep') { if (opt.real && KEPT_KEYS.includes(m.key) && typeof m.at === 'number') kept[m.key] = m.text === null ? null : { at: m.at, text: String(m.text) }; return null; }
    if (m.op === 'api') {
      if (opt.api) { const r = await opt.api(m); if (r) return r; }
      const method = String(m.method || 'GET').toUpperCase(), deleting = !!opt.signIn && m.path === 'account' && method === 'DELETE';
      if (!deleting && !SERVER_PATHS.includes(m.path)) return { status: 404, body: '{"error":"مو متوفر"}' };
      // who is asking: a test build says which install it is; a build for people sends the session it was given at sign-in
      const headers = { 'content-type': 'application/json' }, session = account.session;
      if (!opt.signIn) headers['x-dabbir-demo'] = opt.install || 'ui-check';
      if (session) headers.authorization = 'Bearer ' + session;
      // a note from a person on Plus or Pro carries Apple's signed record of the purchase, added by the phone
      let body = method === 'POST' && m.body ? m.body : undefined;
      if (opt.store && store.proof && m.path === 'note' && body) { try { body = JSON.stringify({ ...JSON.parse(body), sub: store.proof }); } catch (e) {} }
      // deleting the account: the phone asks Apple once more, for a one-time code that goes with the request
      // (PhoneAccount.codeForDeleting). opt.deleteCode: the code Apple gives, or null when the person closes its sheet.
      const said = v => typeof v === 'function' ? v() : v; // an answer can be a function, for a check that changes it as it goes
      if (deleting && session) { account.deleteAsked++; const code = said(opt.deleteCode) === undefined ? 'c0de.from.apple-0123456789' : said(opt.deleteCode); if (code) headers['x-apple-code'] = code; account.deleteCode = code || null; }
      try { const r = await fetch(SERVER + '/api/' + m.path, { method: deleting ? 'DELETE' : method === 'POST' ? 'POST' : 'GET', headers, body });
        if (session && account.session === session && (r.status === 401 || (deleting && r.status === 200))) { account.session = null; account.signedIn = false; } // the server no longer knows it, or the account is gone
        let text = await r.text();
        // The server's branch answers whether Apple confirmed that it forgot the sign-in (`revoked`, lib/applerevoke.js
        // there). opt.revoked stands in for that answer: true, or false (no key on the server yet, no code, Apple refused).
        if (deleting && r.status === 200 && said(opt.revoked) !== undefined) { try { text = JSON.stringify({ ...JSON.parse(text), revoked: !!said(opt.revoked) }); } catch (e) {} }
        return { status: r.status, body: text }; }
      catch (e) { return { status: 503, body: '{"error":"ما فيه نت. جرّب بعد شوي"}' }; }
    }
    if (m.op === 'signIn') { if (!opt.signIn) return { ok: false, code: 'off' }; account.asked++;
      const said = opt.signInAnswer ? await opt.signInAnswer(account.asked) : undefined; if (said) return said;
      try { return await appleSignIn(); } catch (e) { return { ok: false, code: 'offline' }; } }
    if (m.op === 'account') return { signedIn: account.signedIn };
    if (m.op === 'buy' || m.op === 'restore' || m.op === 'plan') {
      if (!opt.store) return { ok: false, code: 'off' };
      if (m.op === 'plan') return { tier: store.tier, since: store.since };
      if (m.op === 'restore') { store.restored++; const found = store.tier === 'free' && (typeof opt.restoreFinds === 'function' ? opt.restoreFinds(store.restored) : opt.restoreFinds);
        return found ? hold(found, true) : { tier: store.tier, since: store.since }; }
      store.bought++;
      const said = opt.buyAnswer ? await opt.buyAnswer(store.bought, m.plan) : undefined; if (said) return said;
      if (m.plan !== 'plus' && m.plan !== 'pro') return { ok: false, code: 'failed' };
      return { ok: true, ...(await hold(m.plan, true)) }; // the page hears of the new plan, then the purchase is answered
    }
    if (m.op === 'widget') { widget.handed++; widget.last = JSON.parse(JSON.stringify(m.snap)); return null; }
    if (m.op === 'widgetFile') { const w = widget.last, r = w && w.rings; // as the test build answers (WebAppView.swift): what the widgets would read now
      const next = w && (w.prayers || []).find(p => p.at > Date.now());
      const clock = at => { const d = new Date(at), h = d.getHours(); return ((h % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (h < 12 ? 'ص' : 'م'); };
      return { shared: true, read: !!w, ready: !!(w && w.set), day: (w && w.day) || '', prayers: w && w.prayers ? w.prayers.length : 0, lines: w && w.now ? w.now.length : 0,
        next: next ? next.n + ' ' + clock(next.at) : '', now: w && w.now && w.now[0] ? w.now[0].t : '', percent: r ? Math.round((r.gym + r.study + r.food) / 3 * 100) : -1 }; }
    if (/^health(State|Ask|Read|Off)$/.test(m.op)) {
      if (!opt.real || !health.available) return m.op === 'healthRead' ? { on: false, days: {} } : { available: false, on: false }; // the example data has its own numbers
      if (m.op === 'healthAsk') { health.asked++; health.on = health.answer !== 'fail'; }
      if (m.op === 'healthOff') health.on = false;
      if (m.op === 'healthRead') { health.reads++; return health.on ? { on: true, days: JSON.parse(JSON.stringify(health.days)) } : { on: false, days: {} }; }
      return { available: true, on: health.on };
    }
    // reminders (PageReminders.swift): the phone asks once, and holds the list only while it is allowed to ring
    if (m.op === 'remindState') return remind.state;
    if (m.op === 'remindAsk') { if (remind.state === 'ask') { remind.asked++; askedNow++; remind.state = opt.remindAnswer || 'on'; } return remind.state; }
    if (m.op === 'remind') { if (remind.state !== 'on') return { state: remind.state, count: 0 }; remind.sets++; remind.list = Array.isArray(m.list) ? m.list : []; remind.open = Array.isArray(m.open) ? m.open : []; return { state: 'on', count: remind.list.length }; }
    // the answers pressed or typed on a notification (PageReminders.swift): held until the page says it has them
    if (m.op === 'remindAnswers') return JSON.parse(JSON.stringify(remind.answers));
    if (m.op === 'remindAnswered') { const keys = new Set(m.keys || []); remind.answers = keys.has('*') ? [] : remind.answers.filter(a => !keys.has(a.key)); return null; }
    if (m.op === 'reminders') return { real: false, state: remind.state, asked: askedNow, count: remind.list.length, ids: remind.list.map(r => r.id) }; // test builds: what the phone holds, and how often it asked since this launch
    if (m.op === 'voiceStart') return opt.voice || 'unavailable';
    if (m.op === 'voiceStop') return opt.heard || '';
    return '';
  });
  if (opt.now) await page.addInitScript(at => { const Real = Date, off = at - Real.now();
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } }; }, new Date(opt.now).getTime());
  // what the phone tells the page before its first line runs (WebBridge.facts in WebAppView.swift)
  if (!opt.artifact) await page.addInitScript(f => { window.__REAL = f.real; window.__VER = f.ver; window.__SIGNIN = f.signIn; window.__STORE = f.store; }, { real: !!opt.real, ver: VERSION, signIn: !!opt.signIn, store: !!opt.store });
  if (!opt.artifact) await page.addInitScript(() => { window.webkit = { messageHandlers: { dabbir: { postMessage: m => window.__nativeCall(m) } } }; });
  // a person's own app: the phone's copy as it is at this launch, then the page's side of it (Kept.script)
  if (!opt.artifact && opt.real) await page.addInitScript('window.__KEPT = ' + JSON.stringify(kept) + ';\n' + fs.readFileSync(path.join(root, 'keep.js'), 'utf8'));
  await page.addInitScript(() => { window.W = ms => new Promise(r => setTimeout(r, ms)); window.Q = s => document.querySelector(s); window.C = s => { const e = document.querySelector(s); if (e) e.click(); return !!e; }; });
  await page.goto('http://localhost:' + srv.address().port + '/index.html'); await page.waitForTimeout(1500);
  return page;
  };
  await start();
  const run = async js => { try { await page.evaluate('(async()=>{' + js + '})()'); } catch (e) { errs.push(e.message.split('\n')[0]); } };
  // the journey up to a named step of steps.cjs (inclusive), without screenshots
  const goto = async name => { for (const [n, js] of require('./steps.cjs')) { await run(js); await page.waitForTimeout(250); if (n === name) return; } };
  const press = async (id, a, text, o = {}) => { const r = typeof id === 'string' ? remind.list.find(x => x.id === id) : id; if (!r) throw new Error('the phone holds no reminder ' + id);
    remind.answers.push({ key: 'k' + (++remind.pressed), id: r.id, a, at: await page.evaluate(() => Date.now()), ask: r.ask || {}, ...(text ? { text } : {}) });
    if (!o.quiet) await page.evaluate(() => { window.__native && window.__native('answers'); }); };
  const t = { page, errs, calls, kept, remind, account, store, health, widget, run, goto, press, close: async () => { await b.close(); srv.close(); },
    again: async (o = {}) => { await page.close(); if (o.lost) { await ctx.close(); ctx = await b.newContext(look); } t.page = await start(); return t.page; } };
  return t;
}
module.exports = { open, WEB, PHONES };
