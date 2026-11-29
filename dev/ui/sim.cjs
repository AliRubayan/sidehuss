// Prints the JavaScript that the iPhone simulator check runs inside the app (.github/workflows/preview.yml):
//   node dev/ui/sim.cjs | base64 | tr -d '\n'   ->   xcrun simctl launch <device> com.dabbir.app -dabbirEval <that>
// It walks the same journey as ref.cjs. After each step the app waits while CI photographs the simulator
// (WebAppView.swift, DEBUG only). It leaves three files for CI: info.txt (where the page runs), done.txt
// (what each screen showed, what the server answered, every message the app showed, any page error, which of
// the unfinished features the screens offered, whether the page was refused an address outside the app, and
// what the app's own reader made of a bank statement in a PDF) and, if the script itself broke, error.txt.
// walk.cjs runs the same script in local Chromium.
//
// Two more walks, for the app a person downloads (their own data, not the example data: `-dabbirReal YES`):
//   node dev/ui/sim.cjs new    a new person, from the first screen to their first empty day, tab by tab
//   node dev/ui/sim.cjs back   the same person opening the app again: what they entered must still be there
//   node dev/ui/sim.cjs lost   and once more after the web view's storage was emptied: the phone's own copy (Kept.swift) brings it back
// They leave new-done.txt, back-done.txt and lost-done.txt.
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
  : mode === 'lost' ? [['n91-storage-emptied', `await W(1200);`, true]]
  : [['n90-opened-again', `await W(1200);`, true]];
const body = `
const MODE = ${JSON.stringify(mode)};
const native = m => window.webkit.messageHandlers.dabbir.postMessage(m);
// The page's timers can be held still (hold = true) while a photo is taken; the walk's own waits never are.
const realTimeout = window.setTimeout.bind(window), held = []; let hold = false;
window.setTimeout = (f, ms, ...a) => realTimeout(() => { if (typeof f !== 'function') return; if (hold) held.push(() => f(...a)); else f(...a); }, ms);
const release = () => { hold = false; for (const f of held.splice(0)) { try { f(); } catch (e) { errs.push('held timer: ' + (e && e.message)); } } };
const W = ms => new Promise(r => realTimeout(r, ms)), Q = s => document.querySelector(s), C = s => { const e = Q(s); if (e) e.click(); return !!e; };
const until = async (f, ms) => { for (let t = 0; t < ms && !f(); t += 200) await W(200); return !!f(); };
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
await native({ op: 'write', name: MODE === 'demo' ? 'done' : MODE + '-done', text: JSON.stringify({ steps: steps.filter(s => s[2]).length, errs, seen, calls, said, safe: safeNow(), person: MODE === 'demo' ? null : person(), reminders, offer, outside, pdf }) });
`;
process.stdout.write(body);
