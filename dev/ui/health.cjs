// صحة أبل (the Health app) in a person's own app: app/health.js with a stand-in for the phone (HealthLink.swift),
// checked in local Chromium. What it has to hold: the link is offered where a number is asked for and never asked
// before; Health's numbers are shown wherever the person typed none; nothing of Health's is ever written down (the
// page's storage, the phone's copy, a backup file) or sent to the AI; a number the person types wins and stays.
// node dev/ui/health.cjs        Needs Playwright and dev/server.mjs. Exits 1 if any line fails.
const { open } = require('./lib.cjs');
const DOC = 'dabbir.v1', NOW = '2026-11-29T08:17:00+03:00', TODAY = '2026-11-29';
let bad = 0;
const ok = (what, pass, more) => { console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || more === undefined ? '' : '  ' + JSON.stringify(more))); if (!pass) bad++; };
const back = n => { const d = new Date(TODAY + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
// what Health holds: ten days of steps and nights, a weight today and every third day back. No number here is one the page would make up.
const HELD = () => Object.fromEntries([...Array(10)].map((_, i) => [back(i), Object.assign({ steps: 6213 + i * 311, sleep: 7.3 - (i % 3) * 0.4 }, i % 3 ? {} : { weight: 81.3 + i / 10 })]));
// the day's tiles on "تقدمك", the page's own reading of today, and what is written down
const look = (t, key = DOC) => t.page.evaluate(async k => {
  if (Q('.sheet.on')) { sheet(false); await W(450); } location.hash = '#progress'; await W(600);
  const tile = id => { const b = Q(id); return b ? [b.querySelector('.mk').textContent.trim(), b.querySelector('.mv').textContent.trim()] : null; };
  const w = [...document.querySelectorAll('#p-day .m')].find(m => /الوزن/.test(m.textContent)), t = A.days[TODAY] || {};
  const saved = JSON.parse(localStorage.getItem(k) || '{}'), sd = (saved.days || {})[TODAY] || {};
  return { steps: tile('#fitBtn'), sleep: tile('#sleepBtn'), weight: w ? [w.querySelector('.mk').textContent.trim(), w.querySelector('.mv').textContent.trim()] : null,
    read: [t.steps, t.sleep, t.weight], own: ['steps', 'sleep', 'weight'].map(f => Object.prototype.hasOwnProperty.call(t, f)),
    saved: [sd.steps, sd.sleep, sd.weight], savedDays: Object.keys(saved.days || {}).sort(), days: Object.keys(A.days).sort(), text: localStorage.getItem(k) || '' };
}, key);
const numbers = text => (String(text).match(/\d[\d,.]*/g) || []).map(x => x.replace(/,/g, ''));

(async () => {
  // 1. a new person, a phone whose Health app holds ten days: nothing is asked and nothing is read until they say so
  let chats = [];
  let t = await open({ real: true, now: NOW, health: { days: HELD() }, api: m => { if (m.path === 'ai/chat') { chats.push(m.body); return { status: 200, body: JSON.stringify({ reply: 'تمام' }) }; } } });
  await t.goto('11-today'); await t.page.waitForTimeout(400);
  let s = await look(t);
  ok('before the link: the steps and sleep tiles are the person\'s to fill', s.steps && s.steps[0] === 'الخطوات ✎' && s.steps[1] === '–' && s.sleep[0] === 'النوم ✎' && s.sleep[1] === '–', s);
  ok('and the phone was not asked, and Health was not read', t.health.asked === 0 && t.health.reads === 0 && !t.health.on, t.health);
  let o = await t.page.evaluate(async () => { C('#fitBtn'); await W(600); const a = Q('#sheetBody [data-hk]'); const steps = a && a.textContent.trim(); const hint = Q('#sheetBody .hint').textContent;
    sheet(false); await W(450); C('#sleepBtn'); await W(600); const b = Q('#sheetBody [data-hk]'); const sleep = b && b.textContent.trim();
    sheet(false); await W(450); openProfile(); await W(600); const row = Q('#healthRow'); const line = row && row.querySelector('.tx').textContent; const after = row && row.previousElementSibling && row.previousElementSibling.id; sheet(false); await W(450);
    return { steps, sleep, hint, line, after, morning: nowCands().some(c => c.k === 'sleep') }; });
  // the name on the screens is the approved prototype's «صحة أبل»: plain «صحة أبل» is also the Ministry of Health's app
  ok('the steps sheet offers the link by the name the approved screens use, and keeps its approved hint', o.steps === 'اقرأها من صحة أبل' && /«الصحة»/.test(o.hint) && !/صحتي/.test(o.hint), o);
  ok('the sleep sheet offers it too', o.sleep === 'اقرأه من صحة أبل', o);
  ok('the profile has a row for it, under the reminders', /^صحة أبل/.test(o.line || '') && /اربطها/.test(o.line) && o.after === 'remindRow', o);
  ok('in the morning, with no night known, the day asks how long the person slept', o.morning === true, o);

  // 2. a step count typed before the link, then the link from the steps sheet
  await t.page.evaluate(async () => { C('#fitBtn'); await W(500); C('#sheetBody [data-sth="5000"]'); await W(200); C('#stSave'); await W(700); });
  s = await look(t);
  ok('a typed step count is the person\'s own and is written down', s.read[0] === 5000 && s.own[0] && s.saved[0] === 5000 && s.steps[0] === 'الخطوات ✎', s);
  o = await t.page.evaluate(() => sanadContext());
  ok('typed steps are in the helper\'s context, as before', /خطوات 5000/.test(o), o.slice(0, 400));
  // the step count is typed, so the sheet opens: the offer is in it
  await t.page.evaluate(async () => { C('#fitBtn'); await W(600); C('#sheetBody [data-hk]'); await W(1200); });
  s = await look(t);
  const held = t.health.days[TODAY];
  ok('the link: the phone asked once and Health was read', t.health.asked === 1 && t.health.reads >= 1 && t.health.on, t.health.asked + ' asked, ' + t.health.reads + ' reads');
  ok('the steps tile shows Health\'s count and says so', s.steps[0] === 'الخطوات · صحة أبل' && numbers(s.steps[1])[0] === String(held.steps), s.steps);
  ok('so does the sleep tile', s.sleep[0] === 'النوم · صحة أبل' && numbers(s.sleep[1])[0] === String(held.sleep), s.sleep);
  ok('and the weight tile', s.weight && s.weight[0] === 'الوزن · صحة أبل' && numbers(s.weight[1])[0] === String(held.weight), s.weight);
  ok('the count typed that morning gave way to the live one', s.read[0] === held.steps && !s.own[0] && s.saved[0] === undefined, s);

  // 3. nothing of Health's is written down: the page's storage, the phone's copy, a backup file
  // which of the three a written-down document holds in any of its days (the profile's own weight is the person's, typed in setup)
  const leak = text => { const j = JSON.parse(text), days = (j.data || j).days || {}; return ['steps', 'sleep', 'weight'].filter(f => Object.values(days).some(d => d && f in d)); };
  ok('the page reads all three from Health, and none is the day\'s own', s.read[1] === held.sleep && s.read[2] === held.weight && !s.own[1] && !s.own[2], s);
  ok('the saved document holds none of them', leak(s.text).length === 0, leak(s.text));
  ok('and no day that is there for Health alone', s.savedDays.join() === TODAY && s.days.length === 10, { saved: s.savedDays, page: s.days.length });
  await t.page.evaluate(async () => { location.hash = '#today'; await W(500); C('[data-water="0.5"]'); await W(900); });
  s = await look(t);
  ok('after the person logs something: still none', leak(s.text).length === 0 && /"water":0\.5/.test(s.text) && s.read[0] === held.steps, leak(s.text));
  ok('the phone\'s own copy of the document is that same text', !!t.kept[DOC] && t.kept[DOC].text === s.text && leak(t.kept[DOC].text).length === 0);
  o = await t.page.evaluate(() => JSON.stringify({ app: 'dabbir', data: A }));
  ok('a backup file holds none either', leak(o).length === 0 && /"water":0\.5/.test(o), leak(o));

  // 4. a change undone replaces the whole document: Health's numbers are still behind it
  await t.page.evaluate(async () => { location.hash = '#today'; await W(500); C('[data-water="0.5"]'); await W(600); const twice = A.days[TODAY].water; C('#toastUndo'); await W(700); window.__twice = twice; });
  s = await look(t);
  o = await t.page.evaluate(() => window.__twice);
  ok('after an undo the tiles still show Health\'s numbers', o === 1 && s.read[0] === held.steps && s.read[1] === held.sleep && !s.own[0] && s.steps[0] === 'الخطوات · صحة أبل' && /"water":0\.5/.test(s.text), { twice: o, read: s.read, own: s.own, steps: s.steps });

  // 5. steps are not typed over; a night is the person's to correct, and what they type wins and stays
  o = await t.page.evaluate(async () => { C('#fitBtn'); await W(600); const open = !!Q('.sheet.on'); const said = Q('#toastMsg').textContent; return { open, said }; });
  ok('a touch on the steps tile opens no sheet and says where the count comes from', !o.open && /صحة أبل/.test(o.said), o);
  o = await t.page.evaluate(async () => { C('#sleepBtn'); await W(600); const starts = Q('#sheetBody .slv b').textContent, hint = Q('#sheetBody .hint').textContent, offer = !!Q('#sheetBody [data-hk]');
    C('#sheetBody [data-sh="6"]'); await W(200); C('#sleepSave'); await W(700); return { starts, hint, offer }; });
  s = await look(t);
  ok('the sleep sheet opens on Health\'s number and says so, with no offer left to make', numbers(o.starts)[0] === String(held.sleep) && /من صحة أبل/.test(o.hint) && !o.offer, o);
  ok('the night the person typed is their own: shown, written down, no longer marked as Health\'s', s.read[1] === 6 && s.own[1] && s.saved[1] === 6 && s.sleep[0] === 'النوم ✎', s);
  t.health.days[TODAY].sleep = 8.4; t.health.days[TODAY].steps += 1200;
  await t.page.evaluate(async () => { document.dispatchEvent(new Event('visibilitychange')); await W(700); });
  s = await look(t);
  ok('back on the screen: the steps have moved on', s.read[0] === held.steps && numbers(s.steps[1])[0] === String(held.steps), s.steps);
  ok('and the typed night still wins over Health\'s new number', s.read[1] === 6 && s.own[1] && s.saved[1] === 6, s);

  // 6. the helper: while the link is on, steps and sleep are not in what goes to the AI, typed or not
  o = await t.page.evaluate(() => sanadContext());
  const inCtx = n => new RegExp('(^|[^\\d.])' + String(n).replace('.', '\\.') + '([^\\d]|$)').test(o);
  ok('the helper\'s context leaves steps and sleep out', !/خطوات \d|نوم \d|ما سجل/.test(o.replace(/خطوات \d+\.\n/, '')) && !inCtx(held.steps) && !inCtx(held.weight), o.slice(0, 500));
  ok('it still has the day\'s food and water', /ماء 0\.5 لتر/.test(o) && /أهداف يومية/.test(o), o.slice(0, 300));
  await t.page.evaluate(async () => { if (Q('.sheet.on')) { sheet(false); await W(450); } SRV.ai = true; chat = []; openSanad(); await W(600); Q('#sanadIn').value = 'وش أتعشى الليلة؟'; Q('#sanadForm').requestSubmit(); await W(1500); });
  const sent = chats.join('\n');
  ok('a question to the helper went out, and nothing of Health\'s went with it', chats.length >= 1 && !new RegExp('(^|[^\\d.])' + held.steps + '([^\\d]|$)').test(sent) && !/خطوات \d{3,}|نوم \d/.test(sent.replace(/خطوات \d+\./, '')), { calls: chats.length, text: sent.slice(0, 300) });

  // 7. the morning question about sleep is not asked when Health knows the night
  o = await t.page.evaluate(async () => { if (Q('.sheet.on')) { sheet(false); await W(450); } delete A.days[TODAY].sleep; save(); render(); await W(300); return { asks: nowCands().some(c => c.k === 'sleep'), sleep: A.days[TODAY].sleep }; });
  ok('with the night known from Health the day does not ask about it', o.asks === false && o.sleep === 8.4, o);
  delete t.health.days[TODAY].sleep;
  o = await t.page.evaluate(async () => { document.dispatchEvent(new Event('visibilitychange')); await W(700); return { asks: nowCands().some(c => c.k === 'sleep'), sleep: A.days[TODAY].sleep }; });
  ok('and asks again on a morning Health knows nothing of', o.asks === true && o.sleep == null, o);
  await t.page.evaluate(async () => { A.days[TODAY].sleep = 6; save(); render(); await W(300); });

  // 8. closed and opened again: the phone remembers the link, the page is not asked twice, the numbers come back
  await t.again();
  await t.page.waitForTimeout(600);
  s = await look(t);
  ok('opened again: Health\'s steps are back without a question', t.health.asked === 1 && s.read[0] === held.steps && !s.own[0] && s.steps[0] === 'الخطوات · صحة أبل', { asked: t.health.asked, s });
  ok('the typed night is still the person\'s, and the document still holds nothing of Health\'s', s.read[1] === 6 && s.own[1] && leak(s.text).join() === 'sleep' && s.savedDays.join() === TODAY, { leak: leak(s.text), days: s.savedDays });

  // 9. the link switched off in the profile: Health's numbers go, the person's stay
  o = await t.page.evaluate(async () => { if (Q('.sheet.on')) { sheet(false); await W(450); } openProfile(); await W(600); const line = Q('#healthRow .tx').textContent; C('#healthRow'); await W(500);
    const asks = Q('#sheetBody p') ? Q('#sheetBody p').textContent : ''; C('#cfOk'); await W(900); const after = Q('#healthRow') ? Q('#healthRow .tx').textContent : null; return { line, asks, after }; });
  s = await look(t);
  ok('the profile said it was linked, and asked before unlinking', /مربوطة/.test(o.line) && /تفصل صحة أبل/.test(o.asks) && /اربطها/.test(o.after || ''), o);
  ok('unlinked: the phone was told, the steps tile is the person\'s to fill again', !t.health.on && s.steps[0] === 'الخطوات ✎' && s.steps[1] === '–' && s.read[0] === undefined, { on: t.health.on, s });
  ok('the typed night stayed, and the days that were there for Health alone are gone', s.read[1] === 6 && s.sleep[0] === 'النوم ✎' && s.days.join() === TODAY && s.savedDays.join() === TODAY, { days: s.days, saved: s.savedDays });
  const reads = t.health.reads;
  await t.page.evaluate(async () => { document.dispatchEvent(new Event('visibilitychange')); await W(500); });
  ok('and Health is not read any more', t.health.reads === reads, { before: reads, now: t.health.reads });
  ok('a person\'s own app with صحة أبل: no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // 10. the phone could not ask; then a link that brings nothing (every switch left off)
  t = await open({ real: true, now: NOW, health: { days: {}, answer: 'fail' } });
  await t.goto('11-today'); await t.page.waitForTimeout(300);
  o = await t.page.evaluate(async () => { location.hash = '#progress'; await W(500); C('#fitBtn'); await W(600); C('#sheetBody [data-hk]'); await W(900); return { said: Q('#toastMsg').textContent, open: !!Q('.sheet.on'), on: window.__health.on }; });
  ok('the phone could not ask: the person is told, the sheet stays for typing, the link is off', /ما قدرنا نربط صحة أبل/.test(o.said) && o.open && !o.on, o);
  t.health.answer = 'on';
  o = await t.page.evaluate(async () => { C('#sheetBody [data-hk]'); await W(1000); return { said: Q('#toastMsg').textContent, on: window.__health.on, empty: window.__health.empty }; });
  s = await look(t);
  ok('linked, and Health sent nothing: the person is told where to allow it, and the tiles stay theirs to fill', o.on && o.empty && /ما وصلتنا أرقام/.test(o.said) && s.steps[0] === 'الخطوات ✎' && s.sleep[0] === 'النوم ✎', { o, s });
  ok('no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // 11. a device with no Health app: nothing is offered
  t = await open({ real: true, now: NOW, health: { available: false } });
  await t.goto('11-today'); await t.page.waitForTimeout(300);
  o = await t.page.evaluate(async () => { location.hash = '#progress'; await W(500); C('#fitBtn'); await W(600); const offer = !!Q('#sheetBody [data-hk]'), typing = !!Q('#stSave'); sheet(false); await W(450); openProfile(); await W(600); const row = !!Q('#healthRow'), remind = !!Q('#remindRow'); return { offer, typing, row, remind }; });
  ok('no Health app on the device: no offer and no row, and steps are typed as before', !o.offer && o.typing && !o.row && o.remind, o);
  ok('no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // 12. the example data (the test link): its own numbers, no link to anyone's Health
  t = await open({ now: NOW, health: { days: HELD() } });
  await t.goto('11-today'); await t.page.waitForTimeout(300);
  o = await t.page.evaluate(async () => { location.hash = '#progress'; await W(500); openProfile(); await W(600); const row = !!Q('#healthRow'); sheet(false); await W(450); return { bridge: !!window.__phoneHealth, layer: !!window.__health, row, mk: Q('#fitBtn .mk').textContent.trim() }; });
  ok('the example data has no link to Health', !o.bridge && !o.layer && !o.row && o.mk === 'الخطوات ✎' && t.health.reads === 0 && t.health.asked === 0, o);
  ok('no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  console.log(bad ? bad + ' failed' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
