// What the app asks, and the answers it takes (app/ask.js, phonePlan in app/reminders.js, PageReminders.swift).
// Checked in local Chromium, with a stand-in for the phone that keeps what is pressed on a notification.
// What it has to hold: a question is never about what is known; it comes at the person's own time, never on a
// prayer's minutes, at night or during a focus session; three a day at most; one left unanswered three times
// goes quiet until the person logs that thing; the card, the notification and the widget ask the same thing in
// the same words with the same two answers; an answer pressed on a notification is kept by the phone, written
// into the day when the app is next open, and written once; a line typed on a notification waits to be looked at
// and is kept only when confirmed; nothing of it is synced, and a notification carries no amount.
// node dev/ui/ask.cjs [out]     Needs Playwright and dev/server.mjs. Photos go to `out` when given (DPR=2 for ones
// a person will look at). Exits 1 if any line fails.
process.env.TZ = 'Asia/Riyadh';
const { open } = require('./lib.cjs');
const fs = require('fs'), path = require('path');
// the planner is a page script (this repository's .js files are modules to node): run as the page runs it
const R = (() => { const m = { exports: {} }; new Function('module', fs.readFileSync(path.join(__dirname, '../../app/reminders.js'), 'utf8'))(m); return m.exports; })();
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const dpr = +process.env.DPR || 1;
let bad = 0;
const ok = (what, pass, more) => { console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || more === undefined ? '' : '  ' + JSON.stringify(more))); if (!pass) bad++; };
const T = (d, hm) => new Date(`${d}T${hm}:00+03:00`).getTime();
const hm = at => new Date(at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit' });
const key = d => d.replace(/-/g, '');
const shot = async (t, name) => { if (!out) return; await t.page.evaluate(() => Q('#toast').classList.remove('show')); await t.page.waitForTimeout(350); await t.page.screenshot({ path: path.join(out, name + '.png') }); };
const settle = (t, ms = 1800) => t.page.waitForTimeout(ms); // the page hands its list over a moment after a save
const person = (now, more) => open({ real: true, signIn: true, store: true, remind: 'on', dpr, now, ...more });
const asks = (t, d) => t.remind.list.filter(r => r.id.startsWith('ask-') && (!d || r.id.endsWith(key(d))));
// the page's clock, moved to another time of the same day (the day itself is fixed when the page opens)
const clock = async (t, d, time) => { await t.page.evaluate(at => { const Real = window.__Real || (window.__Real = Object.getPrototypeOf(window.Date)), off = at - Real.now();
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } }; render(); }, T(d, time));
  await t.page.evaluate(() => window.__remind.hand()); await t.page.waitForTimeout(300); };
const look = t => t.page.evaluate(() => { const txt = e => e ? e.textContent.replace(/\s+/g, ' ').trim() : '', S = Q('#sheetBody'), on = Q('#sheet').classList.contains('on');
  return { hash: location.hash, card: txt(Q('#t-now .nt')), sub: txt(Q('#t-now .ns')), answers: [...document.querySelectorAll('#t-now [data-nans]')].map(b => txt(b)), button: txt(Q('#t-now [data-now]')),
    ring: txt(Q('[data-ring=gym] span')), toast: Q('#toast').classList.contains('show') ? txt(Q('#toastMsg')) : '', sheet: on ? txt(S.querySelector('h3 span')) : '', said: on ? txt(S) : '',
    cands: nowCands().map(c => c.k), gym: gymSaid(TODAY), pend: ((A.ask || {}).pend || []).map(p => p.text), hint: (Q('#smartIn') || {}).placeholder || '', focus: document.activeElement && document.activeElement.id }; });
// three days of the same lunch, a little after two
const LUNCHES = `for (let i = 1; i <= 3; i++) { const d = addDays(TODAY, -i), rec = day(d), when = D(d); when.setHours(14, 5 * i, 0, 0);
  rec.items = (rec.items || []).filter(x => x.meal !== 'l').concat([{ id: i, name: 'كبسة دجاج', kcal: 650, protein: 38, carbs: 70, fat: 20, meal: 'l', t: when.getTime() }, { id: 10 + i, name: 'لبن', kcal: 120, protein: 6, carbs: 9, fat: 6, meal: 'l', t: when.getTime() + 60000 }]);
  rec.kcal = 770; rec.protein = 44; } save(); render();`;

(async () => {
  const D0 = '2026-11-29', D1 = '2026-11-30', YES = '2026-11-28'; // a Sunday (a gym day), the Monday after, the Saturday before

  // ---------- 1. the plan itself, on made-up days (phonePlan is pure) ----------
  {
    const prayers = d => ({ Fajr: T(d, '04:57'), Dhuhr: T(d, '11:42'), Asr: T(d, '14:43'), Maghrib: T(d, '17:04'), Isha: T(d, '18:34') });
    const dayOf = (d, ask, more) => ({ day: T(d, '00:00'), prayers: prayers(d), gym: null, study: null, ask, ...more });
    const four = d => [{ q: 'lunch', at: T(d, '13:15'), rank: 70, usual: 'كبسة دجاج' }, { q: 'dinner', at: T(d, '19:40'), rank: 65 }, { q: 'gymq', at: T(d, '21:00'), rank: 88, sess: 'علوي' }, { q: 'money', at: T(d, '21:30'), rank: 54 }];
    const now = T(D0, '09:00'), plan = (state, at = now) => R.phonePlan(state, at), qs = (p, d) => p.list.filter(r => r.id.startsWith('ask-') && r.id.endsWith(key(d)));
    let p = plan({ days: [dayOf(D0, four(D0)), dayOf(D1, four(D1))], tasks: [] });
    ok('three questions a day at most, and the lowest in rank is the one left out', [D0, D1].every(d => qs(p, d).map(r => r.ask.q).join() === 'lunch,dinner,gymq'), p.list.filter(r => r.id.startsWith('ask-')).map(r => r.id));
    ok('each at its own time', qs(p, D0).map(r => hm(r.at)).join() === '13:15,19:40,21:00', qs(p, D0).map(r => hm(r.at)));
    ok('every unanswered question is named as open, asked or not', four(D0).every(a => p.open.includes('ask-' + a.q + '-' + key(D0))) && p.open.length === 8, p.open);
    const l0 = qs(p, D0)[0], l1 = qs(p, D1)[0], g0 = qs(p, D0)[2], d0 = qs(p, D0)[1];
    ok('the words change from day to day', l0.title !== l1.title && [l0.title, l1.title].every(w => ['تغدّيت؟', 'وش تغدّيت اليوم؟', 'الغدا، وش كان؟'].includes(w)) && l0.title === R.askWords('lunch', T(D0, '12:00')), [l0.title, l1.title]);
    ok('a meal that repeats: «نفس المعتاد» is offered and the meal is named', l0.cat === 'dabbir.meal.same' && l0.body === 'المعتاد: كبسة دجاج' && d0.cat === 'dabbir.meal' && d0.body === 'اكتب وش أكلت ونحسبها لك', [l0.cat, l0.body, d0.cat, d0.body]);
    ok('the gym\'s question names the workout and carries its two buttons', g0.cat === 'dabbir.gym' && g0.body === 'تمرين علوي' && g0.go === 'today', g0);
    ok('an answer comes back knowing what it is about', JSON.stringify(l0.ask) === JSON.stringify({ q: 'lunch', d: D0, ks: 'lunch' }) && g0.ask.ks === 'gymq,gym' && g0.ask.d === D0, [l0.ask, g0.ask]);
    ok('no question carries a number', p.list.filter(r => r.id.startsWith('ask-')).every(r => !/[\d٠-٩]/.test(r.title + r.body)));
    ok('and none is about a prayer', !p.list.some(r => r.id.startsWith('salah-') && (r.cat || r.ask)) && p.list.filter(r => r.id.startsWith('salah-')).length === 9);
    p = plan({ days: [dayOf(D0, four(D0), { asked: 2 }), dayOf(D1, four(D1))], tasks: [] });
    ok('two already asked today: one more, the highest in rank; tomorrow has its three', qs(p, D0).map(r => r.ask.q).join() === 'gymq' && qs(p, D1).length === 3, qs(p, D0).map(r => r.id));
    p = plan({ days: [dayOf(D0, four(D0))], tasks: [], muted: ['lunch'] });
    ok('a question that went quiet is not asked, and its place goes to the next', qs(p, D0).map(r => r.ask.q).join() === 'dinner,gymq,money' && !p.open.includes('ask-lunch-' + key(D0)), qs(p, D0).map(r => r.id));
    p = plan({ days: [dayOf(D0, [{ q: 'lunch', at: T(D0, '14:45'), rank: 70 }, { q: 'dinner', at: T(D0, '18:30'), rank: 65 }, { q: 'money', at: T(D0, '23:10'), rank: 54 }])], tasks: [] });
    ok('never on a prayer\'s minutes: it waits until twenty minutes after the adhan', qs(p, D0).map(r => r.ask.q + ' ' + hm(r.at)).join() === 'lunch 15:03,dinner 18:54', qs(p, D0).map(r => r.ask.q + ' ' + hm(r.at)));
    ok('never at night: that one is not asked at all', !qs(p, D0).some(r => r.ask.q === 'money') && p.open.includes('ask-money-' + key(D0)));
    p = plan({ days: [dayOf(D0, [{ q: 'lunch', at: T(D0, '13:15'), rank: 70 }, { q: 'dinner', at: T(D0, '19:40'), rank: 65 }])], tasks: [], focusFrom: T(D0, '13:00'), focusEnd: T(D0, '13:40') }, T(D0, '13:05'));
    ok('during a focus session a question waits for its end', qs(p, D0).map(r => r.ask.q + ' ' + hm(r.at)).join() === 'lunch 13:42,dinner 19:40', qs(p, D0).map(r => r.ask.q + ' ' + hm(r.at)));
    p = plan({ days: [dayOf(D0, [{ q: 'lunch', at: T(D0, '12:50'), rank: 70 }, { q: 'dinner', at: T(D0, '19:40'), rank: 65 }])], tasks: [], focusFrom: T(D0, '13:00'), focusEnd: T(D0, '13:40') }, T(D0, '13:05'));
    ok('one asked before the session began is not asked again after it', qs(p, D0).map(r => r.ask.q).join() === 'dinner' && p.open.includes('ask-lunch-' + key(D0)), qs(p, D0).map(r => r.id));
    p = plan({ days: [dayOf(D0, four(D0)), dayOf(D1, four(D1))], tasks: [], snooze: { lunch: T(D0, '14:15') } });
    ok('«مو الحين» on the card moves today\'s question by the hour it promised, not tomorrow\'s', hm(qs(p, D0)[0].at) === '14:15' && hm(qs(p, D1)[0].at) === '13:15', [hm(qs(p, D0)[0].at), hm(qs(p, D1)[0].at)]);
    const tasks = [{ id: 7, title: 'تقرير المختبر', due: T(D0, '17:00'), hasTime: true }, { title: 'بدون رقم', due: T(D0, '20:00'), hasTime: true }];
    p = plan({ days: [dayOf(D0, [])], tasks, againText: 'ذكّرناك مثل ما طلبت' });
    const tk = p.list.find(r => r.title === 'تقرير المختبر'), plain = p.list.find(r => r.title === 'بدون رقم');
    ok('a task\'s reminder carries «خلّصتها» and «بعد ساعة», and says which task', tk && tk.cat === 'dabbir.task' && tk.ask.q === 'task' && tk.ask.t === '7' && tk.ask.ks === 't7,late7' && hm(tk.at) === '16:00' && p.open.includes(tk.id), tk);
    ok('a task with no number of its own has no buttons', plain && !plain.cat && !plain.ask, plain);
    p = plan({ days: [dayOf(D0, [])], tasks, againText: 'ذكّرناك مثل ما طلبت' }, T(D0, '16:20'));
    ok('once it has rung it is still unanswered: the phone keeps it on its list while the task is open', !p.list.some(r => r.id === tk.id) && p.open.includes(tk.id) && p.open.includes('task-later-7'), { list: p.list.map(r => r.id), open: p.open });
    ok('and a task that is done is no longer among them', !plan({ days: [dayOf(D0, [])], tasks: tasks.slice(1) }, T(D0, '16:20')).open.some(i => /^task-/.test(i)));
    p = plan({ days: [dayOf(D0, [])], tasks, later: { 7: T(D0, '17:40') }, againText: 'ذكّرناك مثل ما طلبت' }, T(D0, '16:40'));
    const again = p.list.find(r => r.id === 'task-later-7');
    ok('«بعد ساعة»: it rings once more at that time, with the same two buttons', again && hm(again.at) === '17:40' && again.title === 'تقرير المختبر' && again.body === 'ذكّرناك مثل ما طلبت' && again.cat === 'dabbir.task' && p.open.includes('task-later-7'), again);
    p = plan({ days: [0, 1, 2, 3, 4, 5, 6].map(i => { const d = new Date(T(D0, '12:00') + i * 864e5).toISOString().slice(0, 10); return dayOf(d, four(d), { gym: T(d, '19:15'), study: T(d, '15:10') }); }), tasks: [] });
    ok('a whole week of everything still fits what the phone can hold, soonest first', p.list.length === 60 && p.list.every((r, i) => !i || p.list[i - 1].at <= r.at) && new Set(p.list.map(r => r.id)).size === 60, p.list.length);
    ok('phoneReminders is the same list', JSON.stringify(R.phoneReminders({ days: [dayOf(D0, four(D0))], tasks }, now)) === JSON.stringify(plan({ days: [dayOf(D0, four(D0))], tasks }).list));
  }

  // ---------- 2. the buttons' words are the card's, and the phone knows every kind of reminder the page names ----------
  let t = await person(`${D0}T21:35:00+03:00`, { storeHas: 'pro' });
  await t.goto('11-today'); await settle(t, 2500);
  {
    const swift = fs.readFileSync(path.join(__dirname, '../../ios/Dabbir/Reminders/PageReminders.swift'), 'utf8');
    const titles = Object.fromEntries([...swift.matchAll(/(?:button|line)\("(\w+)", "([^"]+)"/g)].map(m => [m[1], m[2]]));
    const cats = [...swift.matchAll(/category\("([\w.]+)"/g)].map(m => m[1]);
    const two = await t.page.evaluate(() => window.__ask.two);
    const words = Object.fromEntries([...two.meal, ...two.gymq, ...two.money]);
    ok('the notification\'s buttons say what the card\'s say', Object.keys(words).length === 6 && Object.keys(words).every(a => titles[a] === words[a]) && titles.done === 'خلّصتها' && titles.later === 'بعد ساعة', { titles, words });
    ok('the phone knows each kind of buttons the page names', ['dabbir.meal.same', 'dabbir.meal', 'dabbir.gym', 'dabbir.money', 'dabbir.task'].every(c => cats.includes(c)) && cats.length === 5, cats);
  }

  // ---------- 3. a Pro person in the evening of a gym day, nothing logged ----------
  let s = await look(t);
  ok('the card asks about the gym first, with its two answers', s.card === (await t.page.evaluate(() => askWords('gymq', D(TODAY)))) && s.answers.join() === 'تمرّنت,اليوم راحة' && /^تمرين /.test(s.sub) && !s.button, s);
  ok('behind it: dinner, closing the day, and the day\'s spending', s.cands.slice(0, 4).join() === 'gymq,dinner,close,money' && !s.cands.includes('gym'), s.cands);
  await shot(t, 'a1-gym-question');
  const sess0 = await t.page.evaluate(() => nextSession());
  await t.page.tap('#t-now [data-nans="rest"]'); await t.page.waitForTimeout(450);
  let said = (await look(t)).toast; await settle(t);
  s = await look(t);
  ok('«اليوم راحة»: a rest day, and nothing more about the gym today', s.gym === 'rest' && s.ring === 'راحة' && said === 'تمام، اليوم راحة' && !s.cands.includes('gymq') && !s.cands.includes('gym') && !t.remind.list.some(r => r.id.endsWith('gymq-' + key(D0))), { s, said });
  ok('tomorrow\'s workout is still the one that was due', (await t.page.evaluate(d => gymSessionFor(d), D1)) === sess0);
  await t.page.evaluate(() => { delete day(TODAY).gym; save(); render(); }); await t.page.waitForTimeout(300);
  await t.page.tap('#t-now [data-nans="trained"]'); await t.page.waitForTimeout(450);
  said = (await look(t)).toast;
  await t.page.tap('#toastUndo'); await t.page.waitForTimeout(500);
  s = await look(t);
  ok('«تمرّنت», then undone: the question is back', said === 'سجّلنا تمرين اليوم' && s.gym === null && s.cands[0] === 'gymq' && s.ring !== '✓ تمرّنت', { s, said });
  await t.page.tap('#t-now [data-nans="trained"]'); await settle(t);
  s = await look(t);
  const after = await t.page.evaluate(d => ({ sess: nextSession(), tomorrow: gymSessionFor(d), went: wentOn(TODAY), rec: { gym: day(TODAY).gym, gymSess: day(TODAY).gymSess }, sets: A.log.length, gymDays: dayValue('gym', TODAY) }), D1);
  ok('«تمرّنت»: the day counts as a day at the gym, with no sets', s.gym === 'done' && after.went && after.rec.gymSess === sess0 && after.sets === 0 && after.gymDays === 1, after);
  ok('the ring says so', s.ring === '✓ تمرّنت', s.ring);
  ok('the next workout follows it', after.sess === sess0 && after.tomorrow !== sess0, after);
  ok('nothing more is asked or rung for about today\'s gym', !s.cands.includes('gymq') && !s.cands.includes('gym') && !t.remind.list.some(r => r.id === 'ask-gymq-' + key(D0) || r.id === 'gym-' + key(D0)) && !t.remind.open.includes('ask-gymq-' + key(D0)), { cands: s.cands, open: t.remind.open.slice(0, 4) });
  await shot(t, 'a2-gym-said');

  // the day's spending (Plus and Pro)
  s = await look(t);
  ok('the day\'s spending is asked about, with its two answers', s.cands.includes('money'));
  await t.page.evaluate(() => { window.__native('go', { to: 'today', ask: 'money' }); }); await t.page.waitForTimeout(400);
  s = await look(t);
  ok('its notification touched: the summary shows that question first', s.card === (await t.page.evaluate(() => askWords('money', D(TODAY)))) && s.answers.join() === 'ما صرفت,اكتب المبلغ', s);
  await shot(t, 'a3-money-question');
  const calls0 = t.calls.length;
  await t.page.tap('#t-now [data-nans="amount"]'); await t.page.waitForTimeout(500);
  s = await look(t);
  ok('«اكتب المبلغ» opens the note box for it', s.focus === 'smartIn' && s.hint === 'كم صرفت، وعلى إيش؟', s);
  await t.page.fill('#smartIn', '٣٠ بنزين'); await t.page.evaluate(() => { Q('#smartForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }); await t.page.waitForTimeout(700);
  s = await look(t);
  ok('one amount is read on the phone and shown for a yes', s.sheet === 'تأكد منها' && /بنزين/.test(s.said) && /30/.test(s.said) && /فلوس/.test(s.said), s.said);
  await t.page.tap('#sheetBody [data-save]'); await settle(t);
  const spent = await t.page.evaluate(() => ({ txs: finAccounts().filter(a => a.manual).flatMap(a => a.txs), cands: nowCands().map(c => c.k) }));
  ok('kept as today\'s spending, with no note sent anywhere', spent.txs.length === 1 && spent.txs[0].amount === -30 && spent.txs[0].date === D0 && /بنزين/.test(spent.txs[0].desc) && !t.calls.slice(calls0).some(c => /^api (note|ai)/.test(c)), { spent, calls: t.calls.slice(calls0) });
  ok('and the question is closed everywhere', !spent.cands.includes('money') && !t.remind.open.includes('ask-money-' + key(D0)));
  await t.close();

  // ---------- 4. meals: the person's own time, the meal that repeats, and its answer on the card ----------
  t = await person(`${D0}T14:20:00+03:00`, { storeHas: 'pro' });
  await t.goto('11-today'); await settle(t, 1200);
  s = await t.page.evaluate(() => ({ mt: mealTimes(), cands: nowCands().map(c => c.k) }));
  const first = asks(t, D0).map(r => r.ask.q + ' ' + hm(r.at));
  ok('a new person: lunch is asked about after Dhuhr and dinner after Maghrib, by the page\'s own times', s.mt.l === '12:12' && s.mt.d === '17:49' && first.includes('dinner 18:54'), { mt: s.mt, first });
  await t.page.evaluate(LUNCHES); await settle(t);
  s = await look(t);
  const u = await t.page.evaluate(() => ({ mt: mealTimes(), minute: window.__ask.usualMinute('lunch'), foods: window.__ask.usualFoods('lunch') }));
  ok('three days of lunch a little after two: that is when lunch is', u.mt.l === '14:10' && u.minute === 14 * 60 + 10, u.mt);
  let lunch = asks(t, D0).find(r => r.ask.q === 'lunch');
  ok('the question comes 45 minutes after it, moved off Asr\'s minutes, and offers the usual', lunch && hm(lunch.at) === '15:03' && lunch.cat === 'dabbir.meal.same' && lunch.body === 'المعتاد: كبسة دجاج ولبن', lunch);
  ok('the card asks the same thing in the same words, with the same two answers', s.card === lunch.title && s.sub === 'المعتاد: كبسة دجاج ولبن' && s.answers.join() === 'نفس المعتاد,اكتب وش أكلت', s);
  await shot(t, 'a4-lunch-usual');
  await t.page.tap('#t-now [data-nans="write"]'); await t.page.waitForTimeout(400);
  s = await look(t);
  ok('«اكتب وش أكلت» opens the note box', s.focus === 'smartIn' && s.hint === 'وش تغدّيت؟', s);
  await t.page.evaluate(() => { Q('#smartIn').blur(); }); await t.page.tap('#t-now [data-nans="same"]'); await settle(t);
  s = await look(t);
  const eaten = await t.page.evaluate(() => ({ items: (td().items || []).map(x => [x.name, x.meal, x.kcal, x.q || 0]), kcal: td().kcal, cands: nowCands().map(c => c.k) }));
  ok('«نفس المعتاد»: the meal is logged as today\'s lunch', JSON.stringify(eaten.items) === JSON.stringify([['كبسة دجاج', 'l', 650, 1], ['لبن', 'l', 120, 1]]) && eaten.kcal === 770 && s.toast === 'سجّلنا غداك المعتاد: كبسة دجاج ولبن', { eaten, toast: s.toast });
  ok('and lunch is not asked about again, on the card or on the phone', !eaten.cands.includes('lunch') && !asks(t, D0).some(r => r.ask.q === 'lunch') && !t.remind.open.includes('ask-lunch-' + key(D0)));
  ok('tomorrow\'s is still planned, at the person\'s time', asks(t, D1).some(r => r.ask.q === 'lunch' && hm(r.at) === '15:03'), asks(t, D1).map(r => r.ask.q + ' ' + hm(r.at)));
  // what a usual time is learned from
  const learned = await t.page.evaluate(() => { const set = fn => { fn(); save(); return window.__ask.usualMinute('lunch'); };
    const at = (i, h, m) => { const w = D(addDays(TODAY, -i)); w.setHours(h, m, 0, 0); return w.getTime(); };
    const base = window.__ask.usualMinute('lunch');
    /* day -1's lunch was only logged after the question came (15:03), within the hour: it says when the question came */
    const prompted = set(() => { const d = addDays(TODAY, -1); day(d).items.forEach(x => { if (x.meal === 'l') x.t = at(1, 15, 20); }); A.ask.asked = { [d]: [['lunch', at(1, 15, 3)]] }; });
    /* logged from a notification's button: the same */
    const pressed = set(() => { A.ask.asked = {}; day(addDays(TODAY, -1)).items.forEach(x => { if (x.meal === 'l') x.q = 1; }); });
    const back = set(() => { day(addDays(TODAY, -1)).items.forEach(x => { if (x.meal === 'l') { delete x.q; x.t = at(1, 14, 5); } }); });
    return { base, prompted, pressed, back }; });
  ok('a lunch logged only because the question came does not move the time, and two days are too few to learn from', learned.base === 850 && learned.prompted === null && learned.pressed === null && learned.back === 850, learned);

  // a dinner logged before the clock's own dinner hour is a dinner
  await clock(t, D0, '18:10');
  await t.page.evaluate(() => { addFood({ name: 'شاورما دجاج', kcal: 480, protein: 28, carbs: 40, fat: 20 }); }); await settle(t);
  s = await t.page.evaluate(() => ({ meal: td().items[td().items.length - 1].meal, cands: nowCands().map(c => c.k) }));
  ok('a dinner logged at ten past six, after the person\'s dinner time, is kept as dinner', s.meal === 'd' && !s.cands.includes('dinner') && !asks(t, D0).some(r => r.ask.q === 'dinner'), s);
  ok('nothing of this is synced: it stays on this phone', await t.page.evaluate(() => !!A.ask && !('ask' in docOf(A))));
  await t.close();

  // ---------- 4b. a meal's notification touched after its card's own hours ----------
  t = await person(`${D0}T16:30:00+03:00`);
  await t.goto('11-today'); await settle(t, 1200);
  const before4 = await t.page.evaluate(() => nowCands().map(c => c.k));
  await t.page.evaluate(() => { window.__native('go', { to: 'today', ask: 'lunch' }); }); await t.page.waitForTimeout(400);
  const late = await look(t), after4 = await t.page.evaluate(() => nowCands().map(c => c.k));
  ok('lunch\'s card ends at four; its notification touched at half past four still puts the question in front', !before4.includes('lunch') && after4[0] === 'lunch' && late.card === 'الغدا، وش كان؟', { before: before4, after: after4, card: late.card });
  await t.page.evaluate(() => { window.__native('go', { to: 'today', ask: 'dinner' }); }); await t.page.waitForTimeout(400);
  ok('a question whose time has not come today is not put there', !(await t.page.evaluate(() => nowCands().map(c => c.k))).includes('dinner'));
  ok('this person\'s app: no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // ---------- 5. answers pressed on a notification ----------
  t = await person(`${D0}T09:30:00+03:00`, { storeHas: 'pro' });
  await t.goto('11-today'); await settle(t, 1200);
  await t.page.evaluate(LUNCHES);
  await t.page.evaluate(() => { addTaskDraft({ title: 'تقرير المختبر', due: TODAY, time: '17:00', est: 30, cat: 'study' }, 'voice'); save(); render(); }); await settle(t);
  const held = Object.fromEntries(t.remind.list.filter(r => r.cat).map(r => [r.id.replace(/-?\d{8}-?/, ':'), r]));
  const gq = asks(t, D0).find(r => r.ask.q === 'gymq'), lq = asks(t, D0).find(r => r.ask.q === 'lunch'), task = t.remind.list.find(r => r.title === 'تقرير المختبر');
  ok('the morning\'s list: lunch with the usual, the gym\'s question, dinner, and the task with its buttons', gq && lq && lq.cat === 'dabbir.meal.same' && task && task.cat === 'dabbir.task' && asks(t, D0).length === 3, Object.keys(held));
  // the app is closed; three buttons are pressed during the day
  await t.press(lq.id, 'same', null, { quiet: true }); await t.press(gq.id, 'trained', null, { quiet: true }); await t.press(task.id, 'done', null, { quiet: true });
  ok('pressed with the app closed: the phone keeps the three answers', t.remind.answers.length === 3 && (await t.page.evaluate(() => gymSaid(TODAY))) === null);
  await t.again(); await settle(t, 2600);
  s = await look(t);
  let dayNow = await t.page.evaluate(() => ({ items: (td().items || []).map(x => [x.name, x.meal]), gym: day(TODAY).gym, task: A.tasks.filter(x => x.title === 'تقرير المختبر').map(x => x.done), seen: Object.keys(A.ask.seen || {}).length }));
  ok('opened again: the day has all three', JSON.stringify(dayNow.items) === JSON.stringify([['كبسة دجاج', 'l'], ['لبن', 'l']]) && dayNow.gym === 'done' && dayNow.task.join() === 'true' && s.ring === '✓ تمرّنت', dayNow);
  ok('one toast says what was written', /سجّلنا غداك المعتاد/.test(s.toast) && /سجّلنا تمرين اليوم/.test(s.toast) && /خلصت مهمة/.test(s.toast), s.toast);
  ok('the phone was told the page has them, and holds none', t.remind.answers.length === 0 && t.calls.some(c => c === 'remindAnswered'), t.remind.answers);
  ok('and the phone\'s list has none of the three any more', !t.remind.list.some(r => [lq.id, gq.id, task.id].includes(r.id)) && ![lq.id, gq.id, task.id].some(i => t.remind.open.includes(i)), t.remind.open.slice(0, 5));
  // the same notification's button once more (it was still on the lock screen), and the app open this time
  await t.press({ id: lq.id, ask: lq.ask }, 'same'); await t.press({ id: gq.id, ask: gq.ask }, 'rest'); await settle(t, 1200);
  dayNow = await t.page.evaluate(() => ({ items: (td().items || []).length, gym: day(TODAY).gym }));
  ok('an answer about what is already known changes nothing', dayNow.items === 2 && dayNow.gym === 'done' && t.remind.answers.length === 0, dayNow);
  await t.close();

  // a line typed on a notification
  t = await person(`${D0}T20:10:00+03:00`, { storeHas: 'pro' });
  await t.goto('11-today'); await settle(t, 1500);
  const dq = { id: 'ask-dinner-' + key(D0), ask: { q: 'dinner', d: D0, ks: 'dinner' } }, mq = { id: 'ask-money-' + key(YES), ask: { q: 'money', d: YES, ks: 'money' } };
  const before = t.calls.length;
  await t.press(dq, 'write', 'شاورما دجاج', { quiet: true }); await t.press(mq, 'amount', '٤٥ قهوة', { quiet: true });
  await t.again(); await settle(t, 2600);
  s = await look(t);
  ok('opened again: the two lines wait on the card, and nothing is kept yet', s.pend.join('|') === 'شاورما دجاج|٤٥ قهوة' && (await t.page.evaluate(() => (td().items || []).length === 0 && finAccounts().length === 0)), s.pend);
  ok('the first one is shown at once, the way any note is', s.sheet === 'راجع الحسبة' && /شاورما/.test(s.said), s.sheet);
  await t.page.tap('#sheetBody [data-close]'); await t.page.waitForTimeout(1200);
  s = await look(t);
  ok('left for later: it stays on the card, with «راجعها وسجّلها» and «احذفها»', s.card === '«شاورما دجاج»' && s.answers.join() === 'راجعها وسجّلها,احذفها' && s.pend.length === 2, s);
  await shot(t, 'a5-typed-line');
  await t.page.tap('#t-now [data-nans="rev"]'); await t.page.waitForTimeout(1500);
  await t.page.tap('#foodSave'); await settle(t);
  dayNow = await t.page.evaluate(() => ({ items: (td().items || []).map(x => [x.meal, x.q || 0]), pend: (A.ask.pend || []).map(p => p.text), cands: nowCands().map(c => c.k) }));
  ok('confirmed: it is today\'s dinner, and it stops waiting', JSON.stringify(dayNow.items) === JSON.stringify([['d', 1]]) && dayNow.pend.join() === '٤٥ قهوة' && !dayNow.cands.includes('dinner'), dayNow);
  s = await look(t);
  ok('the amount typed on yesterday\'s question is next on the card', s.card === '«٤٥ قهوة»', s.card);
  await t.page.tap('#t-now [data-nans="rev"]'); await t.page.waitForTimeout(800);
  s = await look(t);
  ok('it is shown as spending of 45', s.sheet === 'تأكد منها' && /قهوة/.test(s.said) && /45/.test(s.said), s.said);
  await t.page.tap('#sheetBody [data-save]'); await settle(t);
  dayNow = await t.page.evaluate(() => ({ txs: finAccounts().filter(a => a.manual).flatMap(a => a.txs), pend: (A.ask.pend || []).length }));
  ok('and kept as yesterday\'s spending', dayNow.txs.length === 1 && dayNow.txs[0].date === YES && dayNow.txs[0].amount === -45 && dayNow.pend === 0, dayNow);
  ok('the amount was read on the phone: only the meal went the way a note goes', t.calls.slice(before).filter(c => /^api /.test(c)).every(c => c === 'api ai/food'), t.calls.slice(before).filter(c => /^api /.test(c)));
  // one thrown away
  await t.press(dq, 'write', 'غلط', { quiet: false }); await settle(t, 1500);
  s = await look(t);
  if (s.sheet) { await t.page.tap('#sheetBody [data-close]'); await t.page.waitForTimeout(1200); }
  await t.page.tap('#t-now [data-nans="drop"]'); await settle(t, 800);
  s = await look(t);
  ok('«احذفها»: the line is gone and nothing was kept', s.pend.length === 0 && (await t.page.evaluate(() => td().items.length)) === 1 && s.toast === 'حذفناها', s);
  // «ما صرفت», and a task's «بعد ساعة»
  await t.page.evaluate(() => { addTaskDraft({ title: 'واجب الفيزياء', due: TODAY, time: '22:00', est: 30, cat: 'study' }, 'voice'); save(); render(); }); await settle(t);
  const tq = t.remind.list.find(r => r.title === 'واجب الفيزياء');
  await t.press({ id: 'ask-money-' + key(D0), ask: { q: 'money', d: D0, ks: 'money' } }, 'none'); await settle(t, 1200);
  ok('«ما صرفت»: today\'s spending is not asked about again', (await t.page.evaluate(() => day(TODAY).nospend === true && !nowCands().some(c => c.k === 'money'))) && !t.remind.open.includes('ask-money-' + key(D0)));
  const pressedAt = await t.page.evaluate(() => Date.now());
  await t.press(tq, 'later'); await settle(t, 2200);
  const later = t.remind.list.find(r => r.id.startsWith('task-later-'));
  ok('«بعد ساعة»: the task rings once more an hour after the button was pressed', later && later.title === 'واجب الفيزياء' && Math.abs(later.at - pressedAt - 3600e3) < 20e3 && later.cat === 'dabbir.task' && (await t.page.evaluate(() => A.tasks.some(x => x.title === 'واجب الفيزياء' && !x.done))), later && [hm(later.at), later.body]);
  ok('this person\'s app: no page errors', t.errs.length === 0, t.errs);
  await t.close();

  // ---------- 6. asked, left unanswered, and quiet ----------
  t = await person(`${D0}T14:00:00+03:00`);
  await t.goto('11-today'); await settle(t, 1500);
  ok('a free plan is never asked about spending', !asks(t).some(r => r.ask.q === 'money') && !(await t.page.evaluate(() => nowCands().some(c => c.k === 'money'))));
  const planned = await t.page.evaluate(() => A.ask.plan);
  ok('the page keeps what the phone was given to ask', Object.keys(planned).length === 7 && Object.keys(planned[D0] || {}).sort().join() === 'dinner,gymq' && asks(t, D0).every(r => planned[D0][r.ask.q] === r.at), planned[D0]);
  // lunch (12:57) was not planned today: the app was first opened after its time. Dinner's time comes and goes:
  await clock(t, D0, '19:05');
  s = await t.page.evaluate(() => ({ asked: A.ask.asked, left: A.ask.plan }));
  ok('a question whose time has come was asked', JSON.stringify((s.asked[D0] || []).map(x => x[0])) === '["dinner"]' && !('dinner' in (s.left[D0] || {})), s.asked);
  // three evenings of dinner asked about and never answered
  let quiet = await t.page.evaluate(() => { const at = i => D(addDays(TODAY, -i)).getTime() + 19 * 3600e3; A.ask.asked = Object.fromEntries([1, 2, 3].map(i => [addDays(TODAY, -i), [['dinner', at(i)], ['gymq', at(i) + 3600e3]]])); save(); return window.__ask.muted(); });
  await t.page.evaluate(() => window.__remind.hand()); await t.page.waitForTimeout(400);
  ok('left unanswered three times running: those two go quiet', quiet.sort().join() === 'dinner,gymq' && !asks(t).some(r => r.ask.q === 'dinner' || r.ask.q === 'gymq') && asks(t).some(r => r.ask.q === 'lunch'), { quiet, left: asks(t).map(r => r.ask.q) });
  ok('the card inside the app still asks: only the notifications stop', (await t.page.evaluate(() => nowCands().some(c => c.k === 'dinner'))));
  quiet = await t.page.evaluate(() => { const d = addDays(TODAY, -1), w = D(d); w.setHours(20, 0, 0, 0); day(d).items = [{ id: 1, name: 'سلطة', kcal: 200, protein: 8, carbs: 20, fat: 9, meal: 'd', t: w.getTime() }]; day(d).gym = 'rest'; save(); return window.__ask.muted(); });
  await t.page.evaluate(() => window.__remind.hand()); await t.page.waitForTimeout(400);
  ok('the person logs a dinner and answers the gym\'s question themselves: both are asked again', quiet.length === 0 && asks(t, D1).some(r => r.ask.q === 'dinner') && asks(t).some(r => r.ask.q === 'gymq'), { quiet, d1: asks(t, D1).map(r => r.ask.q) });
  // reminders switched off in the phone's Settings: nothing is being asked, so nothing is being left unanswered
  await t.page.evaluate(() => { A.ask.asked = {}; A.ask.plan = { [TODAY]: { dinner: Date.now() - 60000 } }; window.__remindState = 'off'; window.__ask.roll(); });
  ok('with the phone\'s reminders off, a question is not counted as asked', await t.page.evaluate(() => !(A.ask.asked[TODAY] || []).length));
  ok('this person\'s app: no page errors', t.errs.length === 0, t.errs);
  await t.close();

  // ---------- 7. the widget follows ----------
  t = await person(`${D0}T20:20:00+03:00`, { storeHas: 'pro' });
  await t.goto('11-today'); await settle(t, 2600);
  const lines = (t.widget.last || {}).now || [], q = lines.find(l => l.k === 'gymq'), plainLine = lines.find(l => l.k === 'close');
  ok('the widget\'s line for a question says which it is, and what shows once it is answered on the notification', q && q.t === (await t.page.evaluate(() => askWords('gymq', D(TODAY)))) && q.a && q.ak === 'dinner' && hm(q.at) === '20:45', q);
  ok('a card no notification can answer carries nothing more', !plainLine || (plainLine.a === undefined && plainLine.ak === undefined), plainLine);
  await t.page.evaluate(() => { location.hash = '#today'; }); await clock(t, D0, '20:50');
  await t.page.tap('#t-now [data-nans="trained"]'); await settle(t, 2400);
  const w2 = t.widget.last;
  ok('answered: the widget\'s gym ring is whole and the question is gone from its lines', w2.rings.gym === 1 && !w2.now.some(l => l.k === 'gymq' || l.k === 'gym'), w2.now.map(l => l.k));
  ok('this person\'s app: no page errors', t.errs.length === 0, t.errs);
  await t.close();

  // ---------- 8. the example data on the test link ----------
  t = await open({ dpr, now: `${D0}T14:20:00+03:00`, remind: 'on' });
  await t.goto('11-today'); await settle(t, 2200);
  s = await look(t);
  ok('the test link\'s example week: questions are planned, three a day at most', asks(t).length > 6 && [D0, D1].every(d => asks(t, d).length <= 3) && t.errs.length === 0, { n: asks(t).length, errs: t.errs });
  await shot(t, 'a6-example');
  await t.close();

  console.log(bad ? bad + ' failed' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
