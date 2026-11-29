// Prints the JavaScript that the iPhone simulator check runs inside the app (.github/workflows/preview.yml):
//   node dev/ui/sim.cjs | base64 | tr -d '\n'   ->   xcrun simctl launch <device> com.dabbir.app -dabbirEval <that>
// It walks the same journey as ref.cjs. After each step the app waits while CI photographs the simulator
// (WebAppView.swift, DEBUG only). It leaves three files for CI: info.txt (where the page runs), done.txt
// (what each screen showed, and any page error) and, if the script itself broke, error.txt.
const steps = require('./steps.cjs');
// The live server's AI answers in seconds, not at once: these steps wait for what they need instead of a fixed time.
const patient = {
  '21-review': `smartSubmit('شريت قهوة بـ18 وتغديت شاورما'); await until(() => Q('.sheet.on'), 25000); await W(700);`,
  '22-after-save': `C('#sheetBody [data-save]'); await W(900); await until(() => Q('.sheet.on') && !Q('#sheetBody .spin'), 25000); await W(700);`,
};
const body = `
const native = m => window.webkit.messageHandlers.dabbir.postMessage(m);
const W = ms => new Promise(r => setTimeout(r, ms)), Q = s => document.querySelector(s), C = s => { const e = Q(s); if (e) e.click(); return !!e; };
const until = async (f, ms) => { for (let t = 0; t < ms && !f(); t += 200) await W(200); return !!f(); };
const errs = [];
window.addEventListener('error', e => errs.push(String(e.message)));
window.addEventListener('unhandledrejection', e => errs.push('rejection: ' + String(e.reason && e.reason.message || e.reason)));
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
document.body.appendChild(probe);
const pad = getComputedStyle(probe), safe = [pad.paddingTop, pad.paddingRight, pad.paddingBottom, pad.paddingLeft];
probe.remove();
await native({ op: 'write', name: 'info', text: JSON.stringify({
  app: !!window.__APP, origin: location.origin, secure: isSecureContext, size: [innerWidth, innerHeight, devicePixelRatio], safe,
  store: (() => { try { localStorage.setItem('dabbir.t', '1'); return localStorage.getItem('dabbir.t') === '1'; } catch (e) { return String(e); } })(),
  fonts: document.fonts ? [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family + ' ' + f.weight).join(', ') : '',
  chart: typeof Chart, api: typeof DabbirAPI, share: 'share' in navigator, wakeLock: 'wakeLock' in navigator, ua: navigator.userAgent }) });
await W(1200);
const seen = {};
const steps = [${steps.map(([name, js]) => `[${JSON.stringify(name)}, async () => { ${patient[name] || js} }]`).join(',\n')}];
for (const [name, run] of steps) {
  try { await run(); } catch (e) { errs.push(name + ': ' + (e && e.message)); }
  await W(350);
  seen[name] = { ob: Q('#ob') && !Q('#ob').hidden ? ((Q('#ob h2') || {}).textContent || '') : null, sheet: Q('.sheet.on') ? ((Q('#sheetBody h3 span') || {}).textContent || '') : null,
    view: location.hash, toast: Q('#toast.show') ? Q('#toastMsg').textContent : null };
  if (name === '21-review' || name === '22-after-save') seen[name].text = Q('.sheet.on') ? Q('#sheetBody').innerText.replace(/\\s+/g, ' ').slice(0, 260) : '';
  await native({ op: 'shot', name });
}
await native({ op: 'write', name: 'done', text: JSON.stringify({ steps: steps.length, errs, seen }) });
`;
process.stdout.write(body);
