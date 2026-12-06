// Prints the JavaScript that the iPhone simulator check runs inside the app (.github/workflows/preview.yml):
//   node dev/ui/sim.cjs | base64 | tr -d '\n'   ->   xcrun simctl launch <device> com.dabbir.app -dabbirEval <that>
// It walks the same journey as ref.cjs. After each step the app waits while CI photographs the simulator
// (WebAppView.swift, DEBUG only). It leaves three files for CI: info.txt (where the page runs), done.txt
// (what each screen showed, what the server answered, every message the app showed, any page error, which of
// the unfinished features the screens offered, whether the page was refused an address outside the app, what the
// phone keeps for its widgets, and what the app's own reader made of a bank statement in a PDF) and, if the
// script itself broke, error.txt.
// walk.cjs runs the same script in local Chromium.
//
// Two more walks, for the app a person downloads (their own data, not the example data: `-dabbirReal YES`):
//   node dev/ui/sim.cjs new    a new person, from the first screen to their first empty day, tab by tab
//   node dev/ui/sim.cjs back   the same person opening the app again: what they entered must still be there
//   node dev/ui/sim.cjs lost   and once more after the web view's storage was emptied: the phone's own copy (Kept.swift) brings it back
//   node dev/ui/sim.cjs health  صحة أبل, linked from the steps sheet with the walk's stand-in for the Health app (a made-up fortnight:
//                               healthStandIn in WebAppView.swift), shown on the day's tiles and in the weight chart, then unlinked
// They leave new-done.txt, back-done.txt, lost-done.txt and health-done.txt.
//
// And one for the App Store's screenshots (store.yml): `-dabbirReal YES -dabbirNow 2026-12-02T09:41:00+03:00`
//   node dev/ui/sim.cjs store   a person's own app, set up from the first screen, given four weeks of sample data,
//                               then photographed screen by screen with no passing message on it
// It leaves store-done.txt. The screen where the AI has sorted a note is photographed only if the AI answered.
const all = require('./steps.cjs');
const mode = process.argv[2] || 'demo';
// a bank statement of four lines (dev/ui/statement.py), handed to the app's reader at the end of the walk
const PDF = require('fs').readFileSync(require('path').join(__dirname, 'statement.pdf')).toString('base64');
// Steps that wait for what they need instead of a fixed time.
const patient = {
  // the "analysing" screen moves on by itself after about three seconds, and a photo of the simulator takes
  // longer than that to arrive: the page's own timers are held from this moment until the photo is taken
  '06-analyzing': `C('#ob [data-ob=next]'); await W(1300); hold = true;`,
  '07-plan': `await until(() => (Q('#ob h2') || {}).textContent === 'خطتك جاهزة', 9000); await W(700);`,
  // the live server's AI answers in seconds, not at once
  '21-review': `smartSubmit('شريت قهوة بـ18 وتغديت شاورما'); await until(() => Q('.sheet.on') || (calls.some(c => c.path === 'note') && !document.body.classList.contains('sorting')), 45000); await W(900);`,
  '22-after-save': `if (Q('.sheet.on') && C('#sheetBody [data-save]')) { await W(900); await until(() => Q('.sheet.on') && !Q('#sheetBody .spin'), 45000); } await W(700);`,
};
// each step: its name, what it does in the page, and whether it is photographed
const say = n => patient[n] || all.find(x => x[0] === n)[1];
const journey = all.slice(0, all.findIndex(x => x[0] === '11-today')).map(x => x[0]);
const steps = mode === 'demo' ? all.map(([n]) => [n, say(n), true])
  : mode === 'new' ? [
    ...journey.map(n => ['n' + n, say(n), false]),
    ...['11-today', '12-today-scrolled', '13-workout', '14-calendar', '15-focus', '16-money-locked', '23-profile', '24-progress'].map(n => ['n' + n, say(n), true]),
    ['n24a-week-plan', `C('#balBtn'); await W(800);`, true],
    // one thing entered, to be found again when the app is opened the second time
    ['n25-water', `sheet(false); await W(450); C('nav.tabs [data-v=today]'); await W(700); C('[data-water="0.5"]'); await W(1000);`, true]]
  : mode === 'store' ? [
    ...journey.map(n => ['x' + n, say(n), false]),
    ['x11-today', say('11-today'), false],
    // four weeks of the example person's days as a person's own (the numbers the test link shows), with the example
    // lectures as if typed in, and without what a person's own app does not have: no challenge with friends.
    // The week so far is a good one, as a shop window shows: the planned gym day the example skips is trained (the
    // session that was due, as it went the time before), protein is reached on as many of the days behind as the
    // week asks for, and there is a study session before today's first lecture
    ['x12-sample', `{ const p = Object.assign({}, A.profile, { name: 'فيصل', tt: 'typed', courses: courseCopy() }), ex = buildDemo(p); ex.challenges = [];
      const dow = D(TODAY).getDay(), behind = [...Array(dow)].map((_, i) => addDays(TODAY, i - dow)), kinds = Object.keys(SPLITS[p.split].sessions);
      behind.filter(d => p.days.includes(D(d).getDay()) && !ex.log.some(r => r.date === d)).forEach(d => {
        const before = ex.log.filter(r => r.date < d), last = before[before.length - 1]; if (!last) return;
        const due = kinds[(kinds.indexOf(last.session) + 1) % kinds.length], was = [...before].reverse().find(r => r.session === due); if (!was) return;
        ex.log = [...before, ...before.filter(r => r.date === was.date).map(r => Object.assign({}, r, { date: d })), ...ex.log.filter(r => r.date > d)]; });
      const need = Math.ceil(goals(p).protein * .9); let short = Math.round((p.foodDays || 5) * behind.length / 7) - behind.filter(d => ex.days[d].protein >= need).length;
      behind.forEach((d, i) => { if (short > 0 && ex.days[d].protein < need) { ex.days[d].protein = need + 3 + i * 4; short--; } });
      ex.focus.push({ date: TODAY, min: 45, ok: true });
      A = Object.assign(ex, { uid: A.uid, _owner: A._owner, createdAt: addDays(TODAY, -27) }); planAll(true); save(); render(); await W(1500); await quiet(); }`, false],
    ['s1-today', `window.scrollTo({ top: 0, behavior: 'instant' }); await W(600); await quiet();`, true],
    // a note sorted by the AI: photographed only if the AI answered with something to review (the live AI may be off)
    ['s2-note', `smartSubmit(NOTE); const review = () => !!(Q('.sheet.on') && Q('#sheetBody [data-save]'));
      await until(() => review() || (calls.some(c => c.path === 'note') && !document.body.classList.contains('sorting')), 45000); await W(900); const got = review(); await quiet();
      store.note = got ? (Q('#sheetBody').innerText || '').replace(/\\s+/g, ' ').slice(0, 300) : 'no review: ' + ((said[said.length - 1] || [])[1] || 'nothing said');
      if (got) await native({ op: 'shot', name: 's2-note' }); sheet(false); await W(500); await quiet();`, false],
    ['s3-workout', `C('nav.tabs [data-v=workout]'); await W(900); await quiet();`, true],
    ['s4-calendar', `C('nav.tabs [data-v=calendar]'); await W(900); await quiet();`, true],
    ['s5-focus', `C('nav.tabs [data-v=focus]'); await W(900); await quiet();`, true],
    ['s6-progress', `location.hash = '#progress'; await W(1200); await quiet();`, true],
    ['s8-helper', `C('nav.tabs [data-v=today]'); await W(600); openSanad(); await W(700); C('#sheetBody [data-ask="week"]'); await W(1500); await quiet();`, true],
    // the money tab comes with a plan: the plan is taken as on the test link (no App Store on a simulator), then a
    // statement of one month is handed to the same reader a picked file goes to
    ['x13-plans', `sheet(false); await W(450); C('nav.tabs [data-v=money]'); await W(800); C('[data-pro]'); await W(700); await quiet();`, false],
    // App Store Connect asks for one photo of where each subscription is sold, for its reviewer: the plans page with each picked
    ['p1-plus', `C('#sheetBody [data-plan=plus]'); await W(500); await quiet();`, true],
    ['p2-pro', `C('#sheetBody [data-plan=pro]'); await W(500); await quiet();`, true],
    ['x14-plan', `C('#sheetBody [data-buy]'); await W(600); C('#sheetBody [data-paid]'); await W(1000); await quiet();`, false],
    ['s7-money', `A.catRules = Object.assign({}, A.catRules, { 'سوبرماركت الحي': 'grocery' }); // a place the person has sorted themselves
      loadStatement(new File(['date,description,amount\\n' + STATEMENT.map(([n, what, amount]) => addDays(TODAY, -n) + ',' + what + ',' + amount).join('\\n') + '\\n'], 'statement.csv', { type: 'text/csv' }));
      await W(2600); const acc = finAccounts()[0]; if (acc) { acc.open = 1850; save(); renderMoney(); } await W(700); await quiet(); window.scrollTo({ top: 0, behavior: 'instant' }); await W(500);
      store.money = ((Q('#mBody') || {}).innerText || '').replace(/\\s+/g, ' ').slice(0, 300);`, true]]
  : mode === 'health' ? [
    ['h1-health-offer', `await until(() => window.__health && window.__health.available, 6000); store.before = healthFacts(); location.hash = '#progress'; await W(900); C('#fitBtn'); await W(900); store.offer = (Q('#sheetBody [data-hk]') || {}).textContent || null;`, true],
    ['h2-health-linked', `C('#sheetBody [data-hk]'); await until(() => window.__health && window.__health.on && !Q('.sheet.on'), 8000); await W(1200); window.scrollTo({ top: 0, behavior: 'instant' }); await W(400); store.linked = healthFacts();`, true],
    ['h3-health-sleep', `C('#sleepBtn'); await W(900); store.sleepSheet = [(Q('#sheetBody .slv b') || {}).textContent || '', (Q('#sheetBody .hint') || {}).textContent || ''];`, true],
    ['h4-health-body', `sheet(false); await W(450); C('[data-tr="body"]'); await W(1200); const c = Q('#pBody'); if (c) c.scrollIntoView({ block: 'start' }); await W(500);`, true],
    ['h5-health-profile', `window.scrollTo({ top: 0, behavior: 'instant' }); openProfile(); await W(800); const r = Q('#healthRow'); if (r) r.scrollIntoView({ block: 'center' }); await W(500); store.row = r ? r.querySelector('.tx').textContent : null;`, true],
    ['h6-health-unlink-ask', `C('#healthRow'); await W(800);`, true],
    ['h7-health-unlinked', `C('#cfOk'); await until(() => window.__health && !window.__health.on, 6000); await W(900); sheet(false); await W(450); C('[data-tr="lifts"]'); window.scrollTo({ top: 0, behavior: 'instant' }); await W(600); store.unlinked = healthFacts();`, true]]
  : mode === 'lost' ? [['n91-storage-emptied', `await W(1200);`, true]]
  : [['n90-opened-again', `await W(1200);`, true]];
// for the store's screenshots: the note of the listing's first line, and one month of a made-up statement as
// [days ago, what, amount] (plain descriptions, no shop's or bank's own name)
const NOTE = 'تغديت كبسة دجاج وعندي واجب فيزياء الخميس';
const STATEMENT = [[29, 'سوبرماركت الحي', -212.5], [28, 'مطعم مندي الديرة', -48], [27, 'محطة وقود', -90], [26, 'قهوة مختصة', -19], [25, 'اشتراك النادي الرياضي', -249], [24, 'مطعم شاورما', -27],
  [23, 'تاكسي المطار', -64.75], [22, 'سوبرماركت الحي', -178.2], [21, 'فاتورة الجوال', -115], [20, 'مكتبة', -86], [19, 'قهوة مختصة', -17], [18, 'مطعم برقر', -39], [17, 'بقالة', -55], [16, 'محطة وقود', -85],
  [15, 'سوبرماركت الحي', -143.6], [14, 'توصيل مطعم', -52], [13, 'فاتورة الكهرباء', -160], [12, 'قهوة مختصة', -21], [11, 'ملابس رياضية', -189], [10, 'مطعم كبسة', -44], [9, 'محطة وقود', -80],
  [8, 'سوبرماركت الحي', -196.4], [7, 'اشتراك تطبيق', -29.99], [6, 'مطعم فطور', -23], [5, 'راتب الشهر', 4800], [4, 'قهوة مختصة', -18], [2, 'سوبرماركت الحي', -164.3], [1, 'مطعم مشويات', -58]];
const body = `
const MODE = ${JSON.stringify(mode)};
const native = m => window.webkit.messageHandlers.dabbir.postMessage(m);
// The page's timers can be held still (hold = true) while a photo is taken; the walk's own waits never are.
const realTimeout = window.setTimeout.bind(window), held = []; let hold = false;
window.setTimeout = (f, ms, ...a) => realTimeout(() => { if (typeof f !== 'function') return; if (hold) held.push(() => f(...a)); else f(...a); }, ms);
const release = () => { hold = false; for (const f of held.splice(0)) { try { f(); } catch (e) { errs.push('held timer: ' + (e && e.message)); } } };
const W = ms => new Promise(r => realTimeout(r, ms)), Q = s => document.querySelector(s), C = s => { const e = Q(s); if (e) e.click(); return !!e; };
const until = async (f, ms) => { for (let t = 0; t < ms && !f(); t += 200) await W(200); return !!f(); };
// صحة أبل: what the day's tiles show, what the page reads for today, whether a number is the person's own, and which
// of the three the document as it is written down holds in any of its days (none of Health's may be there)
const healthFacts = () => { try { const H = window.__health || {}, t = (A && A.days && A.days[TODAY]) || {}, F = ['steps', 'sleep', 'weight'];
  const tile = sel => { const b = Q(sel); return b ? [b.querySelector('.mk').textContent.trim(), b.querySelector('.mv').textContent.trim()] : null; };
  const w = [...document.querySelectorAll('#p-day .m')].find(m => /الوزن/.test(m.textContent));
  const saved = (JSON.parse(localStorage.getItem(KEY) || '{}').days) || {};
  return { available: !!H.available, on: !!H.on, behind: Object.keys(H.behind || {}).length, tiles: { steps: tile('#fitBtn'), sleep: tile('#sleepBtn'), weight: w ? [w.querySelector('.mk').textContent.trim(), w.querySelector('.mv').textContent.trim()] : null },
    read: F.map(f => t[f] == null ? null : t[f]), own: F.map(f => Object.prototype.hasOwnProperty.call(t, f)), written: F.filter(f => Object.values(saved).some(d => d && f in d)),
    writtenDays: Object.keys(saved).length, pageDays: Object.keys((A && A.days) || {}).length }; } catch (e) { return { error: String(e && e.message || e) }; } };
// a passing message is put away before a photo that is meant for the App Store
const quiet = async () => { const t = Q('#toast'); if (t && t.classList.contains('show')) { t.classList.remove('show'); await W(450); } };
const NOTE = ${JSON.stringify(NOTE)}, STATEMENT = ${JSON.stringify(STATEMENT)}, store = {};
const errs = [];
window.addEventListener('error', e => errs.push(String(e.message)));
window.addEventListener('unhandledrejection', e => errs.push('rejection: ' + String(e.reason && e.reason.message || e.reason)));
let step = 'start';
// what the page was refused: in the app it can reach nothing but its own files (build.py, section 24)
const refused = [];
document.addEventListener('securitypolicyviolation', e => refused.push(e.effectiveDirective + ' ' + e.blockedURI));
// which of the six things a person's own app leaves out (build.py, section 23) the screens offered on the way
const offer = { scan: false, mail: false, together: false, challenges: false, links: false, photo: false, chip: null };
const offered = () => { for (const [k, sel] of [['scan', '#scanBtn'], ['mail', '#bbSync'], ['together', '#openTg'], ['challenges', '#openCh'], ['links', '#openInt'], ['photo', '#ob [data-tt="photo"]']]) if (Q(sel)) offer[k] = true;
  if (Q('#ttBtn')) offer.chip = Q('#ttBtn').textContent; };
// what the server answered, as the page got it
const calls = [], pageFetch = window.fetch;
window.fetch = async function (input, init) {
  const url = typeof input === 'string' ? input : (input && input.url) || '', at = url.indexOf('/api/'), t0 = Date.now();
  const res = await pageFetch.apply(this, arguments);
  if (at >= 0 && url.slice(at + 5) !== 'health') { let text = ''; try { text = await res.clone().text(); } catch (e) {} calls.push({ step, path: url.slice(at + 5), status: res.status, ms: Date.now() - t0, body: text.slice(0, 240) }); }
  return res;
};
// every message the app showed, even one that was gone before its photo
const said = [], toastEl = Q('#toast');
if (toastEl) new MutationObserver(() => { if (!toastEl.classList.contains('show')) return; const m = (Q('#toastMsg') || {}).textContent || '', last = said[said.length - 1]; if (!last || last[0] !== step || last[1] !== m) said.push([step, m]); })
  .observe(toastEl, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true, characterData: true });
// where the notch and the home bar are, as the page's own styles see them
const safeNow = () => { const p = document.createElement('div');
  p.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(p); const c = getComputedStyle(p), v = [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(x => Math.round(parseFloat(x) || 0)); p.remove(); return v; };
await until(() => safeNow()[0] > 0, 3000); // the phone tells the page a moment after it loads
if (MODE === 'demo') await native({ op: 'write', name: 'info', text: JSON.stringify({
  app: !!window.__APP, origin: location.origin, secure: isSecureContext, size: [innerWidth, innerHeight, devicePixelRatio], safe: safeNow(),
  zone: Intl.DateTimeFormat().resolvedOptions().timeZone, utcOffsetMin: -new Date().getTimezoneOffset(), lang: navigator.language, digits: new Intl.NumberFormat().format(1234.5),
  store: (() => { try { localStorage.setItem('dabbir.t', '1'); return localStorage.getItem('dabbir.t') === '1'; } catch (e) { return String(e); } })(),
  fonts: document.fonts ? [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family + ' ' + f.weight).join(', ') : '',
  chart: typeof Chart, api: typeof DabbirAPI, share: 'share' in navigator, wakeLock: 'wakeLock' in navigator, ua: navigator.userAgent,
  // the calendar and digits the phone's own pickers will use, on this first launch (test builds answer; nothing else does)
  phone: await native({ op: 'phone' }).catch(() => null) }) });
await W(1200);
const seen = {};
const steps = [${steps.map(([name, js, photo]) => `[${JSON.stringify(name)}, async () => { ${js} }, ${!!photo}]`).join(',\n')}];
for (const [name, run, photo] of steps) {
  step = name;
  try { await run(); } catch (e) { errs.push(name + ': ' + (e && e.message)); }
  await W(350);
  seen[name] = { ob: Q('#ob') && !Q('#ob').hidden ? ((Q('#ob h2') || {}).textContent || '') : null, sheet: Q('.sheet.on') ? ((Q('#sheetBody h3 span') || {}).textContent || '') : null,
    view: location.hash, y: Math.round(scrollY), toast: Q('#toast.show') ? Q('#toastMsg').textContent : null };
  if (name === '21-review' || name === '22-after-save') seen[name].text = Q('.sheet.on') ? Q('#sheetBody').innerText.replace(/\\s+/g, ' ').slice(0, 260) : '';
  // the money tab's number boxes, as this web view lays them out: where each starts and how wide it is
  if (name === '19a-money-accounts' || name === '19c-money-bank') { seen[name].boxes = [...document.querySelectorAll('#mBody .mrow .stat')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width)]; });
    seen[name].text = ((Q('#mBody') || {}).innerText || '').replace(/\\s+/g, ' ').slice(0, 200); }
  // how far the first tab scrolls: the page's height, where its last card ends, and what reaches lowest on the page
  if (name === '12-today-scrolled') { const de = document.documentElement, pinned = e => { for (; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return true; return false; };
    const low = [...document.querySelectorAll('body *')].filter(e => !pinned(e)).map(e => [e, e.getBoundingClientRect()]).filter(x => x[1].height > 0).sort((a, b) => b[1].bottom - a[1].bottom).slice(0, 4)
      .map(x => (x[0].id ? '#' + x[0].id : x[0].tagName + '.' + String(x[0].className).slice(0, 24)) + ' ' + Math.round(x[1].bottom + scrollY));
    const a = document.activeElement;
    seen[name].page = { docH: de.scrollHeight, bodyH: document.body.scrollHeight, innerH: innerHeight, vvH: Math.round(visualViewport.height), plan: Math.round(Q('#t-plan').getBoundingClientRect().bottom + scrollY), low, focus: a === document.body ? 'body' : a.id || a.tagName }; }
  offered();
  if (photo) await native({ op: 'shot', name });
  if (hold) release();
}
if (Q('#fov') && !Q('#fov').hidden) C('#fov [data-fov=close]');
// whose data the page holds, for the two walks of a person's own app
const person = () => { const has = k => { try { return localStorage.getItem(k) !== null; } catch (e) { return null; } };
  try { return { real: !IS_DEMO, key: KEY, ver: APP_VER, own: has('dabbir.v1'), example: has('dabbir.proto.v1'), onboarded: !!(A && A.onboarded), setupShown: !Q('#ob').hidden,
    joined: A ? A.createdAt || null : null, today: TODAY, name: A && A.profile ? A.profile.name : null, sets: A ? A.log.length : null, daysWithData: A ? Object.keys(A.days).length : null,
    water: A && A.days[TODAY] ? A.days[TODAY].water || 0 : null, week: (Q('#t-bal') || {}).innerText || null, meter: (Q('#aiMeter') || {}).textContent || '',
    kept: typeof window.__keepNow === 'function', restored: window.__restored || null, consent: has('dabbir.proto.consent') }; } catch (e) { return { error: String(e && e.message || e) }; } };
// what the phone was asked to ring for (test builds answer { op: 'reminders' }; the page hands its week over a moment after it opens)
let reminders = null;
try { await until(() => window.__remindState, 3000); for (let i = 0; i < 12; i++) { reminders = await native({ op: 'reminders' }); if (!reminders || reminders.state !== 'on' || reminders.count > 0) break; await W(500); } } catch (e) { reminders = { error: String(e && e.message || e) }; }
// what the widgets would read now (test builds answer { op: 'widgetFile' }): the page hands its day over as it opens, after
// a save and as the app is left (app/widget.js), and the phone keeps it in the folder it shares with its widgets
let widgets = null;
try { if (window.__widget) { window.__widget.hand(); await W(500); const s = window.__widget.snap(); widgets = (await native({ op: 'widgetFile' })) || {};
    widgets.page = { set: !!s.set, day: s.day || '', prayers: (s.prayers || []).length, lines: (s.now || []).length, first: s.now && s.now[0] ? s.now[0].t : '' }; } } catch (e) { widgets = { error: String(e && e.message || e) }; }
// the rule is alive: an address outside the app (one that exists nowhere) must be refused by the page itself
const during = refused.splice(0); let probe = 'answered';
try { await pageFetch('https://outside.invalid/probe'); } catch (e) { probe = 'failed'; }
await W(300);
const outside = { during, probe, refused: refused.splice(0) };
// A bank statement in a PDF is read on the phone itself (proto.js, section 6): the reader, the worker it starts
// and the page's rule have to agree with one another in a web view, not only in a browser. The same function a
// picked file goes to, and then the code that finds the lines with a date and an amount.
let pdf = null;
if (MODE === 'demo') {
  const t1 = Date.now();
  try { const file = new File([Uint8Array.from(atob(${JSON.stringify(PDF)}), c => c.charCodeAt(0))], 'statement.pdf', { type: 'application/pdf' });
    const text = await Promise.race([pdfText(file), W(25000).then(() => { throw new Error('not read after 25 seconds'); })]), st = DabbirAPI.parseStatement(text);
    pdf = { amounts: st.txs.map(x => x.amount).join(' '), bank: st.bank || '' }; }
  catch (e) { pdf = { error: String(e && e.message || e) }; }
  pdf.ms = Date.now() - t1; await W(300);
  // where the reader ran: in a worker of its own, or, when the web view gives it none, on the page itself
  // (it then loads its second file as a script of the page). And how the web view names the page's address.
  pdf.onPage = !!Q('script[src*="pdf.worker"]'); pdf.refused = refused.splice(0);
  try { pdf.origin = new URL(location.href).origin; } catch (e) { pdf.origin = 'unknown'; }
}
await native({ op: 'write', name: MODE === 'demo' ? 'done' : MODE + '-done', text: JSON.stringify({ steps: steps.filter(s => s[2]).length, errs, seen, calls, said, safe: safeNow(), person: MODE === 'demo' ? null : person(), reminders, widgets, offer, outside, pdf, store: MODE === 'store' ? store : undefined, health: MODE === 'health' ? store : undefined }) });
`;
process.stdout.write(body);
