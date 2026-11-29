// What a person's own app offers (app/build.py, sections 23 and 24), checked in local Chromium with a stand-in
// for the phone. Six things the approved screens show have nothing behind them on a phone yet: the barcode, the
// timetable photo, study together, challenges, the university email and the list of "soon" connections. A
// person's own app leaves them out and types the timetable in; the test link and the artifact still show all of
// it. And the app's page can reach nothing but its own files.
// node dev/ui/scope.cjs        Needs Playwright and dev/server.mjs running. Exits 1 if any line fails.
// ARTIFACT=<folder> also reads the artifact's own build (made with CHART_CDN=1).
const fs = require('fs'), path = require('path');
const { open, WEB } = require('./lib.cjs');
const STEPS = require('./steps.cjs');
const NOW = '2026-11-29T12:30:00+03:00';
let bad = 0;
const ok = (what, pass, more) => { console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || more === undefined ? '' : '  ' + JSON.stringify(more))); if (!pass) bad++; };
// the steps of the shared journey from one name to another (both included)
const walk = async (t, from, to) => { let on = false; for (const [n, js] of STEPS) { if (n === from) on = true; if (on) { await t.run(js); await t.page.waitForTimeout(250); } if (n === to) return; } };
// a word that promises something for later: "قريباً" or "قريب" on its own, not inside "تقريباً"
const SOON = '(?<![\\u0600-\\u06FF])قريبا?ً?(?![\\u0600-\\u06FF])';
// everything the screens offer, tab by tab: which of the six are there, and any word of "soon"
const offered = t => t.page.evaluate(async soon => {
  const has = s => !!document.querySelector(s), re = new RegExp(soon), said = [];
  const read = where => { const m = (document.body.innerText.match(re) || [])[0]; if (m) said.push(where); };
  const o = {};
  if (Q('.sheet.on')) { sheet(false); await W(450); }
  C('nav.tabs [data-v=today]'); await W(600); o.scan = has('#scanBtn'); o.mail = has('#bbSync'); read('today');
  openTasks(); await W(500); read('tasks'); sheet(false); await W(450);
  openSteps(); await W(500); read('steps'); sheet(false); await W(450);
  openSleep(); await W(500); read('sleep'); sheet(false); await W(450);
  C('nav.tabs [data-v=workout]'); await W(600); read('workout');
  C('nav.tabs [data-v=calendar]'); await W(600); o.chip = (Q('#ttBtn') || {}).textContent || null; read('calendar');
  C('nav.tabs [data-v=focus]'); await W(600); o.together = has('#openTg'); o.challenges = has('#openCh'); read('focus');
  C('nav.tabs [data-v=money]'); await W(600); read('money');
  location.hash = '#progress'; await W(600); read('progress');
  openProfile(); await W(600); o.links = has('#openInt'); o.remindInProfile = has('#sheetBody #remindRow'); read('profile'); sheet(false); await W(450);
  o.statement = Q('#stFile').accept; o.soon = said;
  return o;
}, SOON);
// what the app said, without the toast's own "تراجع" button
const said = t => t.page.evaluate(() => ((Q('#toast') || {}).textContent || '').replace(/تراجع$/, ''));
const ALL = o => o.scan && o.mail && o.together && o.challenges && o.links && !o.remindInProfile && /image/.test(o.statement);

(async () => {
  // 1. a person's own app, as a build for people runs it: the timetable is typed in at setup
  let t = await open({ real: true, signIn: true, store: true, storeHas: 'pro', now: NOW });
  await walk(t, '00-consent', '08-schedule');
  let s = await t.page.evaluate(() => ({ photo: !!Q('#ob [data-tt="photo"]'), manual: (Q('#ob [data-tt="manual"]') || {}).textContent || null, buttons: document.querySelectorAll('#ob [data-tt]').length }));
  ok('setup offers the timetable one way: typed in', !s.photo && s.manual === 'أدخل جدولك' && s.buttons === 1, s);
  await t.run(`C('#ob [data-tt="manual"]'); await W(400);
    const n = Q('#ob [data-cet="0"]'); n.value = 'فيزياء'; n.dispatchEvent(new Event('input', { bubbles: true }));
    const h = Q('#ob [data-ces="0"]'); h.value = '10:00'; h.dispatchEvent(new Event('input', { bubbles: true })); h.dispatchEvent(new Event('change', { bubbles: true }));
    C('#ob [data-ced="0|0"]'); await W(150); C('#ob [data-ced="0|2"]'); await W(150); C('#ob [data-tt="ok"]'); await W(400);`);
  s = await t.page.evaluate(() => [...document.querySelectorAll('#ob .ochips span')].map(x => x.textContent));
  ok('a lecture typed there is kept by the step', s.length === 1 && s[0] === 'فيزياء', s);
  await walk(t, '09-summary', '11-today');
  const uni = () => t.page.evaluate(() => A.events.filter(e => e.cat === 'uni').map(e => [e.title, e.date || e.dow, e.start, e.dur].join(' ')).sort());
  s = { onboarded: await t.page.evaluate(() => !!(A && A.onboarded) && document.querySelector('#ob').hidden), uni: await uni() };
  ok('and is in the calendar when setup ends: Sunday and Tuesday at 10:00', s.onboarded && s.uni.join(', ') === 'فيزياء 0 10:00 75, فيزياء 2 10:00 75', s);

  // 2. none of the six is offered anywhere, and nothing is promised for later
  let o = await offered(t);
  ok('no barcode button beside the mic', o.scan === false, o);
  ok('no university email under the tasks', o.mail === false, o);
  ok('no study together and no challenges under the focus tab', o.together === false && o.challenges === false, o);
  ok('the profile has the reminders row itself, and no "الربط"', o.links === false && o.remindInProfile === true, o);
  ok('no screen says "soon"', o.soon.length === 0, o.soon);
  ok('a statement is picked from Files: PDF or CSV, no camera', o.statement === '.csv,text/csv,application/pdf', o.statement);

  // 3. the calendar's chip opens the lectures as the calendar holds them
  ok('the chip says the timetable can be changed', o.chip === 'عدّل جدول الجامعة', o.chip);
  // two lectures the editor does not show: one added for a single date, one on a Friday
  await t.page.evaluate(() => { A.events.push({ id: nid(), title: 'محاضرة تعويضية', cat: 'uni', date: addDays(TODAY, 3), start: '13:00', dur: 60 }); A.events.push({ id: nid(), title: 'مختبر', cat: 'uni', dow: 5, start: '09:00', dur: 120 }); save(); });
  await t.run(`C('nav.tabs [data-v=calendar]'); await W(600); C('#ttBtn'); await W(600);`);
  s = await t.page.evaluate(() => ({ title: (Q('#sheetBody h3 span') || {}).textContent, hint: (Q('#sheetBody .hint') || {}).textContent, rows: [...document.querySelectorAll('#sheetBody .cer')].map(r => [r.querySelector('[data-cet]').value, r.querySelector('[data-ces]').value, [...r.querySelectorAll('.ced .on')].map(b => b.getAttribute('aria-label')).join('+')].join(' ')), picker: document.activeElement && document.activeElement.id === 'ttFile' }));
  ok('it opens the editor, not the photo picker', s.title === 'جدول الجامعة' && s.hint === 'اكتب كل مادة، واختر أيامها ووقتها.', s);
  ok('with the lecture from setup on its days', s.rows.length === 1 && s.rows[0] === 'فيزياء 10:00 الأحد+الثلاثاء', s.rows);
  await t.run(`C('#sheetBody [data-ceadd]'); await W(300);
    const n = Q('#sheetBody [data-cet="1"]'); n.value = 'تفاضل'; n.dispatchEvent(new Event('input', { bubbles: true }));
    const h = Q('#sheetBody [data-ces="1"]'); h.value = '08:30'; h.dispatchEvent(new Event('input', { bubbles: true }));
    C('#sheetBody [data-ced="1|1"]'); await W(200); C('#ceSave'); await W(300);`);
  s = { toast: await said(t), uni: await uni(), chip: await t.page.evaluate(() => (Q('#ttBtn') || {}).textContent) };
  ok('a second lecture is saved, and the app says "مادتين"', s.toast === 'حفظنا مادتين' && s.uni.includes('تفاضل 1 08:30 75') && s.uni.includes('فيزياء 0 10:00 75') && s.uni.includes('فيزياء 2 10:00 75'), s);
  ok('the lecture on one date and the Friday one are still there', s.uni.some(x => x.startsWith('محاضرة تعويضية 2026-12-02')) && s.uni.includes('مختبر 5 09:00 120') && s.uni.length === 5, s.uni);
  await t.page.waitForTimeout(2600);
  await t.run(`C('#ttBtn'); await W(600); C('#sheetBody [data-cedel="1"]'); await W(250); C('#sheetBody [data-cedel="0"]'); await W(250); C('#ceSave'); await W(300);`);
  s = { toast: await said(t), uni: await uni(), chip: await t.page.evaluate(() => (Q('#ttBtn') || {}).textContent) };
  ok('with every lecture removed the app says the timetable is empty, and the chip offers to add one', s.toast === 'جدول الجامعة فاضي الحين' && s.uni.length === 2 && s.chip === 'أضف جدول الجامعة', s);
  await t.page.waitForTimeout(2600);
  await t.run(`C('#ttBtn'); await W(600);`);
  s = await t.page.evaluate(() => [...document.querySelectorAll('#sheetBody .cer')].map(r => [r.querySelector('[data-cet]').value, r.querySelector('[data-ces]').value, r.querySelectorAll('.ced .on').length].join('|')));
  ok('and the editor then opens on one empty line', s.length === 1 && s[0] === '|08:00|0', s);
  await t.run(`sheet(false); await W(450);`);

  // 4. a photo handed in as a statement is refused in words that promise nothing
  await t.run(`C('nav.tabs [data-v=money]'); await W(700);`);
  await t.page.setInputFiles('#stFile', { name: 'statement.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') });
  await t.page.waitForTimeout(1500);
  s = await t.page.evaluate(() => document.body.innerText);
  ok('a picture of a statement: "PDF or CSV, not a picture"', s.includes('الكشف يكون ملف PDF من تطبيق البنك أو CSV، مو صورة.') && !new RegExp(SOON).test(s), (s.match(/.{0,40}(PDF|صورة).{0,60}/) || [])[0]);
  // and a statement in a PDF is still read on the phone, with the page's rule in place (the PDF reader runs a worker of its own)
  const paper = await t.page.context().newPage();
  await paper.setContent('<html dir="ltr"><body style="font:14px Arial">' + ['Statement of Account - Saudi National Bank', '2026-11-20 Ref 100000001 POS STARBUCKS RIYADH -18.00 SAR', '2026-11-21 Ref 100000002 POS KUDU -35.50 SAR', '2026-11-25 Ref 100000003 Salary ABC Co +9,000.00 SAR'].map(l => '<p>' + l + '</p>').join('') + '</body></html>');
  const pdf = await paper.pdf({ format: 'A4' }); await paper.close();
  await t.page.setInputFiles('#stFile', { name: 'statement.pdf', mimeType: 'application/pdf', buffer: pdf });
  for (let i = 0; i < 40 && !(await t.page.evaluate(() => !!(A.finance && A.finance.accounts && A.finance.accounts.length))); i++) await t.page.waitForTimeout(250);
  await t.page.waitForTimeout(600);
  s = await t.page.evaluate(() => ({ lines: A.finance ? A.finance.accounts.map(a => a.txs.map(x => x.amount).join(' ')) : null, screen: document.querySelector('#mBody').innerText.replace(/\s+/g, ' ').slice(0, 120) }));
  ok('a PDF statement is read on the phone: its three lines, with their amounts', !!s.lines && s.lines.length === 1 && s.lines[0] === '-18 -35.5 9000', s);
  // The reader has a second way to start its worker: from a few lines it writes itself (a blob) that load its
  // file. It takes that way where the page's address is no origin to it, which a web view's own scheme can be,
  // and a browser's http address never is. So here the page is told its address is no origin, and the worker
  // must still start (the rule's worker-src), from a blob, with nothing refused and nothing run on the page.
  const pdfB64 = require('fs').readFileSync(require('path').join(__dirname, 'statement.pdf')).toString('base64');
  const blob = await t.page.evaluate(async b64 => {
    const refused = []; document.addEventListener('securitypolicyviolation', e => refused.push(e.effectiveDirective + ' ' + e.blockedURI));
    const was = Object.getOwnPropertyDescriptor(URL.prototype, 'origin'), Worker0 = window.Worker, made = [];
    Object.defineProperty(URL.prototype, 'origin', { get() { return 'null'; }, configurable: true });
    window.Worker = function (u, o) { made.push(String(u).slice(0, 5)); return new Worker0(u, o); };
    let text = ''; try { text = await pdfText(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'statement.pdf', { type: 'application/pdf' })); } catch (e) { text = 'could not: ' + (e && e.message); }
    Object.defineProperty(URL.prototype, 'origin', was); window.Worker = Worker0;
    await new Promise(r => setTimeout(r, 300));
    return { amounts: DabbirAPI.parseStatement(text).txs.map(x => x.amount).join(' '), text: text.slice(0, 60), made, refused, onPage: !!document.querySelector('script[src*="pdf.worker"]') };
  }, pdfB64);
  ok('and where the page\'s address is no origin, the reader\'s worker still starts, from a blob, under the rule', blob.amounts === '-18 -35.5 9000' && blob.made.length === 1 && blob.made[0] === 'blob:' && !blob.refused.length && !blob.onPage, blob);
  ok('a person\'s own app: no page errors', t.errs.length === 0, t.errs.slice(0, 4));

  // 5. the page can reach nothing but its own files: the two outside addresses the old page knew are refused
  const outside = page => page.evaluate(async () => {
    const seen = []; document.addEventListener('securitypolicyviolation', e => seen.push(e.effectiveDirective + ' ' + e.blockedURI));
    let food = 'answered'; try { await fetch('https://world.openfoodfacts.org/api/v2/product/6281007035149.json'); } catch (e) { food = 'refused'; }
    let script = 'loaded'; try { await loadScript('https://unpkg.com/@zxing/browser@0.1.5/umd/zxing-browser.min.js'); } catch (e) { script = 'refused'; }
    await W(300); return { food, script, seen };
  });
  s = await outside(t.page);
  ok('a person\'s own app: the food lookup and the script from a CDN are refused by the page\'s own rule', s.food === 'refused' && s.script === 'refused' && s.seen.some(x => /^connect-src https:\/\/world\.openfoodfacts\.org/.test(x)) && s.seen.some(x => /^script-src(-elem)? https:\/\/unpkg\.com/.test(x)), s);
  await t.close();

  // 6. the test link shows everything, as approved
  t = await open({ now: NOW });
  await walk(t, '00-consent', '08-schedule');
  s = await t.page.evaluate(() => ({ photo: (Q('#ob [data-tt="photo"]') || {}).textContent || null, manual: (Q('#ob [data-tt="manual"]') || {}).textContent || null }));
  ok('the test link: setup offers the photo and typing', s.photo === 'صوّر جدولك' && s.manual === 'أدخله بنفسي', s);
  await walk(t, '09-summary', '11-today');
  o = await offered(t);
  ok('the test link: all six are offered', ALL(o) && o.chip === 'صوّر جدول الجامعة', o);
  s = await t.page.evaluate(async () => { openIntegrations(); await W(500); return [...document.querySelectorAll('#sheetBody .cgh')].map(h => [h.textContent, [...h.nextElementSibling.querySelectorAll('b')].map(b => b.textContent)]); });
  ok('the test link: "الربط" holds the reminders, the email and the list of "soon"', s.length === 2 && s[0][1].join('+') === 'التنبيهات+إيميل الجامعة' && s[1][1].join('+') === 'صحة أبل+التقويم+Screen Time+Claude', s);
  // "تقدمك" holds the week's balance, the day's steps, sleep and weight, and the charts. The summary's redesign once
  // left it with no door at all: the row under the rings is the only one.
  s = await t.page.evaluate(async () => { if (Q('.sheet.on')) { sheet(false); await W(450); } C('nav.tabs [data-v=today]'); await W(500);
    const row = Q('#t-rings a.plink'); if (!row) return { row: false }; row.click(); await W(700);
    const there = { view, title: Q('#title').textContent, steps: !!Q('#fitBtn'), sleep: !!Q('#sleepBtn') };
    C('header .hbtn[href="#today"]'); await W(600); return Object.assign({ row: true, back: view }, there); });
  ok('the summary opens "تقدمك", where steps and sleep are, and its arrow comes back', s.row && s.view === 'progress' && s.title === 'تقدمك' && s.steps && s.sleep && s.back === 'today', s);
  ok('the test link: no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  s = await outside(t.page);
  ok('the test link: the page reaches nothing outside either', s.food === 'refused' && s.script === 'refused' && s.seen.length >= 2, s);
  await t.close();

  // 7. the artifact (a page in a browser, no phone) shows everything too
  t = await open({ artifact: true, root: process.env.ARTIFACT || undefined });
  await walk(t, '00-consent', '11-today');
  o = await offered(t);
  s = await t.page.evaluate(() => Object.keys(LATER).length);
  ok('the artifact: all six are offered', ALL(o) && o.chip === 'صوّر جدول الجامعة' && s === 0, o);
  ok('the artifact: no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // 8. the rule is in the app's page and not in the artifact's
  const rule = f => (fs.readFileSync(f, 'utf8').match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/) || [])[1] || null;
  s = rule(path.join(WEB, 'index.html'));
  ok('the app\'s page carries the rule, before any script', !!s && /default-src 'self' dabbir: data: blob:/.test(s) && !/https?:|\*/.test(s) && fs.readFileSync(path.join(WEB, 'index.html'), 'utf8').indexOf('Content-Security-Policy') < fs.readFileSync(path.join(WEB, 'index.html'), 'utf8').indexOf('<script'), s);
  if (process.env.ARTIFACT) ok('the artifact\'s page has no such rule (it loads Chart.js from its CDN)', rule(path.join(process.env.ARTIFACT, 'index.html')) === null);

  console.log(bad ? bad + ' FAILED' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
