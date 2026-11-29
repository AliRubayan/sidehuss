// The states a happy-path walk never shows: waiting, no network, notes used up, the mic, a long name,
// a small phone, reduced motion, and pulling a sheet down. One screenshot each, plus checks that must hold.
// node dev/ui/states.cjs [outDir]    (needs dev/server.mjs; Playwright via NODE_PATH=$(npm root -g))
const fs = require('fs'), path = require('path'), { open, PHONES } = require('./lib.cjs');
const out = process.argv[2] || path.join(__dirname, '../out/states');
const only = process.argv[3];
const results = [];
const check = (name, ok, note) => results.push((ok ? 'ok   ' : 'FAIL ') + name + (note ? '  ' + note : ''));
const shot = (t, name) => t.page.screenshot({ path: path.join(out, name + '.png') });
const say = `document.querySelector('#smartIn').value = 'شريت قهوة بـ18 وتغديت شاورما'; smartSubmit('شريت قهوة بـ18 وتغديت شاورما');`;

const cases = {
  async waiting() {
    const t = await open({ api: async m => { if (m.path === 'note') { await new Promise(r => setTimeout(r, 4000)); return { status: 200, body: '{"items":[]}' }; } } });
    await t.goto('11-today'); await t.run(say + ' await W(900);'); await shot(t, 'waiting');
    check('waiting: says it is working', await t.page.evaluate(() => document.querySelector('#toast').classList.contains('show') && /نرتبها/.test(document.querySelector('#toastMsg').textContent)));
    const busy = () => t.page.evaluate(() => document.body.classList.contains('sorting') && getComputedStyle(document.querySelector('#micBtn'), '::before').animationName === 'ds-spin');
    check('waiting: the box itself shows it (spinner in place of the mic)', await busy());
    // the toast leaves after three seconds; the box must still show that the note is with the AI, and a second send is ignored
    await t.run(say + ' await W(2400);'); await shot(t, 'waiting-late');
    check('waiting: still shown after the toast is gone', await busy() && await t.page.evaluate(() => !document.querySelector('#toast').classList.contains('show')));
    check('waiting: a second send is ignored', t.calls.filter(c => c === 'api note').length === 1, t.calls.join(','));
    await t.page.waitForTimeout(1500);
    check('waiting: it ends when the answer comes', await t.page.evaluate(() => !document.body.classList.contains('sorting')));
    await t.close(); return t;
  },
  async offline() {
    const t = await open({ api: async m => m.path === 'note' ? { status: 503, body: '{"error":"ما فيه نت. جرّب بعد شوي"}' } : null });
    await t.goto('11-today'); await t.run(say + ' await W(900);'); await shot(t, 'offline');
    check('offline: says so, keeps the words', await t.page.evaluate(() => /نت/.test(document.querySelector('#toastMsg').textContent) && document.querySelector('#smartIn').value.length > 5), await t.page.evaluate(() => document.querySelector('#toastMsg').textContent));
    await t.close(); return t;
  },
  async usedUp() {
    const t = await open({ api: async m => m.path === 'note' ? { status: 429, body: JSON.stringify({ error: 'خلصت ملاحظاتك المجانية', code: 'quota', quota: { tier: 'free', limit: 10, used: 10, left: 0, resets: null } }) } : null });
    await t.goto('11-today'); await t.run(say + ' await W(1200);'); await shot(t, 'used-up');
    check('used up: the plans open, with the reason', await t.page.evaluate(() => document.querySelector('.sheet.on') && /خلصت ملاحظاتك الذكية المجانية/.test(document.querySelector('#sheetBody').textContent)));
    await t.run(`sheet(false); await W(500);`);
    check('used up: the meter shows 0 left', await t.page.evaluate(() => /باقي لك 0 من 10/.test(document.querySelector('#aiMeter').textContent)), await t.page.evaluate(() => document.querySelector('#aiMeter').textContent));
    await t.close(); return t;
  },
  async mic() {
    const t = await open({ voice: 'listening', heard: 'شريت قهوة بـ18' });
    await t.goto('11-today'); await t.run(`C('#micBtn'); await W(400); window.__native('voice', { text: 'شريت قهوة' }); await W(300);`); await shot(t, 'mic-listening');
    check('mic: shows it is listening, words appear as said', await t.page.evaluate(() => document.querySelector('#micBtn').classList.contains('rec') && document.querySelector('#smartIn').value === 'شريت قهوة'));
    await t.run(`C('#micBtn'); await W(2500);`); await shot(t, 'mic-done');
    check('mic: stopping sends the note', t.calls.includes('voiceStop') && t.calls.includes('api note'), t.calls.join(','));
    await t.close(); return t;
  },
  async micDenied() {
    const t = await open({ voice: 'denied' });
    await t.goto('11-today'); await t.run(`C('#micBtn'); await W(700);`); await shot(t, 'mic-denied');
    check('mic denied: says how to fix it', await t.page.evaluate(() => /المايك مقفل/.test(document.querySelector('#toastMsg').textContent) && !document.querySelector('#micBtn').classList.contains('rec')));
    check('mic denied: the message is not cut', await t.page.evaluate(() => { const m = document.querySelector('#toastMsg'); return m.scrollHeight <= m.clientHeight + 1 && m.scrollWidth <= m.clientWidth + 1; }));
    check('mic denied: a button opens the phone Settings', await t.page.evaluate(() => { const b = document.querySelector('#toastUndo'); if (b.hidden || b.textContent !== 'الإعدادات') return false; b.click(); return true; }) && await t.page.waitForTimeout(200).then(() => t.calls.includes('settings')), t.calls.join(','));
    await t.close(); return t;
  },
  async longName() {
    const t = await open({});
    const steps = require('./steps.cjs');
    for (const [n, js] of steps) { await t.run(n === '03-about' ? js.replace("'علي'", "'عبدالرحمن بن عبدالعزيز'") + ` Q('#obName').dispatchEvent(new Event('input', { bubbles: true })); Q('#obName').dispatchEvent(new Event('change', { bubbles: true }));` : js); await t.page.waitForTimeout(250); if (n === '09-summary') await shot(t, 'long-name-summary'); if (n === '11-today') break; }
    await t.page.waitForTimeout(3200); await shot(t, 'long-name-today');
    check('long name: nothing leaves the screen', await t.page.evaluate(() => [...document.querySelectorAll('header.top *, #t-head *')].every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; })));
    await t.close(); return t;
  },
  // the first page: both ticks, the two links and the button are on screen on every iPhone, with nothing to scroll
  async firstPage() {
    for (const phone of Object.keys(PHONES)) {
      const t = await open({ phone });
      const r = await t.page.evaluate(() => { const b = document.querySelector('#ob .ob-body'), l = document.querySelector('#ob .olinks').getBoundingClientRect(), f = document.querySelector('#ob .foot').getBoundingClientRect(), n = document.querySelector('[data-consok]').getBoundingClientRect(), g = document.querySelector('#ob .opalm').getBoundingClientRect();
        return { over: b.scrollHeight - b.clientHeight, links: l.bottom <= f.top, button: n.bottom <= innerHeight && n.top > 0, logo: Math.round(g.height) }; });
      check('first page fits: ' + phone, r.over <= 0 && r.links && r.button && r.logo >= 72, 'logo ' + r.logo + 'px');
      if (t.errs.length) check('first page ' + phone + ': no page errors', false, t.errs[0]);
      await t.close();
    }
    return { errs: [] };
  },
  async small() {
    const t = await open({ phone: 'se' });
    await shot(t, 'small-consent');
    check('small phone: the consent button is on screen', await t.page.evaluate(() => { const r = document.querySelector('[data-consok]').getBoundingClientRect(); return r.bottom <= innerHeight && r.top > 0; }));
    await t.goto('11-today'); await t.page.waitForTimeout(3200); await shot(t, 'small-today');
    await t.goto('17-paywall'); await shot(t, 'small-paywall');
    check('small phone: no sideways scroll', await t.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await t.close(); return t;
  },
  async reducedMotion() {
    const t = await open({ reducedMotion: true });
    await t.goto('06-analyzing'); await t.page.waitForTimeout(1200); await shot(t, 'reduced-analyzing');
    check('reduced motion: the steps still get their ticks', await t.page.evaluate(() => { const li = document.querySelector('.oan li'); return !!li && +getComputedStyle(li).opacity > .9; }));
    await t.goto('17-paywall');
    check('reduced motion: the sheet is shown', await t.page.evaluate(() => { const s = document.querySelector('.sheet.on'); return !!s && +getComputedStyle(s).opacity === 1 && s.getBoundingClientRect().top < innerHeight - 100; }));
    await t.close(); return t;
  },
  async pullDown() {
    const t = await open({});
    await t.goto('17-paywall');
    const box = await t.page.evaluate(() => { const r = document.querySelector('#sheetBody > h3 > span').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    // a short pull settles back
    await t.page.mouse.move(box.x, box.y); await t.page.mouse.down(); await t.page.mouse.move(box.x, box.y + 40, { steps: 6 }); await t.page.waitForTimeout(400); await shot(t, 'pull-mid'); await t.page.mouse.up(); await t.page.waitForTimeout(600);
    check('pull: a short pull settles back', await t.page.evaluate(() => document.querySelector('.sheet').classList.contains('on') && !document.querySelector('.sheet').style.transform));
    // a long pull closes
    await t.page.mouse.move(box.x, box.y); await t.page.mouse.down(); await t.page.mouse.move(box.x, box.y + 160, { steps: 8 }); await t.page.mouse.up(); await t.page.waitForTimeout(600);
    check('pull: a long pull closes the sheet', await t.page.evaluate(() => !document.querySelector('.sheet').classList.contains('on') && !document.querySelector('.scrim').classList.contains('on')));
    // a tap on the close button still works after a drag
    await t.run(`C('[data-pro]'); await W(600); C('#sheetBody [data-close]'); await W(500);`);
    check('pull: the close button still works', await t.page.evaluate(() => !document.querySelector('.sheet').classList.contains('on')));
    await t.close(); return t;
  },
};
(async () => {
  fs.mkdirSync(out, { recursive: true });
  for (const [name, fn] of Object.entries(cases)) { if (only && only !== name) continue; try { const t = await fn(); if (t.errs.length) check(name + ': no page errors', false, [...new Set(t.errs)].slice(0, 3).join(' | ')); } catch (e) { check(name, false, e.message.split('\n')[0]); } }
  console.log(results.join('\n')); process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
})();
