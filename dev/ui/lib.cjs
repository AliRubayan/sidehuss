// Shared by ref.cjs, audit.cjs and states.cjs: serves the built screens (ios/Dabbir/Web) and opens them in
// Chromium the way the iPhone app runs them, with a stand-in for the phone's bridge that talks to dev/server.mjs.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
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
//      answers when asked ('on' by default). t.remind = { state, asked, sets, list }: what the phone was asked to ring for.
// Returns { page, errs, calls, kept, remind, run, goto, again, close }. again({ lost }) closes the app and opens it again: a new page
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
  const remind = { state: opt.remind || 'ask', asked: 0, sets: 0, list: [] };
  let askedNow = 0;
  const start = async () => {
  askedNow = 0;
  page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.exposeFunction('__nativeCall', async m => {
    calls.push(m.op + (m.path ? ' ' + m.path : m.op === 'keep' ? ' ' + m.key + (m.text === null ? ' removed' : '') : ''));
    if (opt.op) { const r = await opt.op(m, page); if (r !== undefined) return r; } // answer any op yourself (walk.cjs: 'shot', 'write')
    if (m.op === 'keep') { if (opt.real && KEPT_KEYS.includes(m.key) && typeof m.at === 'number') kept[m.key] = m.text === null ? null : { at: m.at, text: String(m.text) }; return null; }
    if (m.op === 'api') {
      if (opt.api) { const r = await opt.api(m); if (r) return r; }
      if (!SERVER_PATHS.includes(m.path)) return { status: 404, body: '{"error":"مو متوفر"}' };
      try { const r = await fetch('http://localhost:8788/api/' + m.path, { method: m.method || 'GET', headers: { 'content-type': 'application/json', 'x-dabbir-demo': opt.install || 'ui-check' }, body: m.body || undefined }); return { status: r.status, body: await r.text() }; }
      catch (e) { return { status: 503, body: '{"error":"ما فيه نت. جرّب بعد شوي"}' }; }
    }
    // reminders (PageReminders.swift): the phone asks once, and holds the list only while it is allowed to ring
    if (m.op === 'remindState') return remind.state;
    if (m.op === 'remindAsk') { if (remind.state === 'ask') { remind.asked++; askedNow++; remind.state = opt.remindAnswer || 'on'; } return remind.state; }
    if (m.op === 'remind') { if (remind.state !== 'on') return { state: remind.state, count: 0 }; remind.sets++; remind.list = Array.isArray(m.list) ? m.list : []; return { state: 'on', count: remind.list.length }; }
    if (m.op === 'reminders') return { real: false, state: remind.state, asked: askedNow, count: remind.list.length, ids: remind.list.map(r => r.id) }; // test builds: what the phone holds, and how often it asked since this launch
    if (m.op === 'voiceStart') return opt.voice || 'unavailable';
    if (m.op === 'voiceStop') return opt.heard || '';
    return '';
  });
  if (opt.now) await page.addInitScript(at => { const Real = Date, off = at - Real.now();
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } }; }, new Date(opt.now).getTime());
  // what the phone tells the page before its first line runs (WebBridge.facts in WebAppView.swift)
  if (!opt.artifact) await page.addInitScript(f => { window.__REAL = f.real; window.__VER = f.ver; }, { real: !!opt.real, ver: VERSION });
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
  const t = { page, errs, calls, kept, remind, run, goto, close: async () => { await b.close(); srv.close(); },
    again: async (o = {}) => { await page.close(); if (o.lost) { await ctx.close(); ctx = await b.newContext(look); } t.page = await start(); return t.page; } };
  return t;
}
module.exports = { open, WEB, PHONES };
