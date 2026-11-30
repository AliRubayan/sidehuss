// The month's money (app/month.js): the step at the start of a month that sets a budget, the guide to getting a
// statement out of a bank's app, the budget's card on the money tab, the month's one reminder, and the account a
// person's spending notes go to. Checked in local Chromium, with a stand-in App Store holding the plan.
// What it has to hold: a month is the calendar's or starts on a pay day; the step is offered for five days and
// only to a paid plan; last month's statement is read the way the money tab reads any statement and the step goes
// on by itself; the limits are suggested from what a statement of a whole month says and from nothing less; a
// typed limit is kept by the touch on the save button; the card's sums are the statement's; a note the
// statement already holds is counted once; the notes' account is never a bank's; nothing of it is synced.
// node dev/ui/month.cjs [out]     Needs Playwright and dev/server.mjs. Photos go to `out` when given (DPR=2 for
// ones a person will look at). Exits 1 if any line fails.
const { open } = require('./lib.cjs');
const fs = require('fs'), path = require('path');
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const dpr = +process.env.DPR || 1;
let bad = 0;
const ok = (what, pass, more) => { console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || more === undefined ? '' : '  ' + JSON.stringify(more))); if (!pass) bad++; };
const at = (day, hm) => `${day}T${hm}:00+03:00`;
const shot = async (t, name) => { if (!out) return; await t.page.evaluate(() => Q('#toast').classList.remove('show')); await t.page.waitForTimeout(350); await t.page.screenshot({ path: path.join(out, name + '.png') }); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// One month of a current account, as a bank's CSV: a salary, nine things bought, one of them partly refunded.
const NOV = [['2026-11-01', 'Salary ABC Co', 9000], ['2026-11-03', 'هنقرستيشن - البيك', -42], ['2026-11-05', 'بنده', -310.5], ['2026-11-08', 'NETFLIX.COM', -45],
  ['2026-11-10', 'محطة ساسكو بنزين', -120], ['2026-11-12', 'جاهز - كودو', -58], ['2026-11-15', 'STC فاتورة الجوال', -115], ['2026-11-18', 'نون', -260],
  ['2026-11-20', 'استرجاع - نون', 60], ['2026-11-25', 'التميمي', -189.5], ['2026-11-28', 'ستاربكس', -24]];
// the same account three days into December: the coffee the person also wrote down, and one more thing
const DEC = NOV.concat([['2026-12-01', 'ستاربكس', -18], ['2026-12-02', 'بنده', -80]]);
const csv = rows => ({ name: 'statement.csv', mimeType: 'text/csv', buffer: Buffer.from('date,description,amount\n' + rows.map(r => r.join(',')).join('\n') + '\n') });
// what a statement's lines come to between two days, by the page's own kinds: worked out here, not by the code under test
const sums = (rows, kinds, a, b) => { const by = {}; let total = 0;
  rows.forEach((r, i) => { if (r[0] < a || r[0] > b || kinds[i] === 'in') return; by[kinds[i]] = (by[kinds[i]] || 0) - r[2]; total -= r[2]; });
  return { by, total }; };
const up50 = v => Math.ceil(v / 50) * 50;
const ORDER = ['food', 'grocery', 'transport', 'bills', 'subs', 'shop', 'transfer', 'other'];
const n = v => v.toLocaleString('en', { maximumFractionDigits: 0 });

const look = t => t.page.evaluate(() => {
  const S = Q('#sheetBody'), on = Q('#sheet').classList.contains('on'), txt = e => e ? e.textContent.replace(/\s+/g, ' ').trim() : '';
  return { hash: location.hash, sheet: on, title: on ? txt(S.querySelector('h3 span')) : '', close: on ? txt(S.querySelector('h3 [data-close]')) : '', said: on ? txt(S) : '',
    rows: on ? [...S.querySelectorAll('[data-bi]')].map(i => [i.dataset.bi, i.value]) : [], sum: on ? txt(Q('#mSum')) : '', start: on && S.querySelector('input[readonly]') ? S.querySelector('input[readonly]').value : '',
    tab: txt(Q('#mBody')), notice: txt(Q('#monthBtn')), how: !!Q('#howSt'), card: txt(Q('#mBudget')),
    bars: [...document.querySelectorAll('#mBudget .bud')].map(b => [txt(b.querySelector('.budh span')), txt(b.querySelector('.budh .num')), Math.round(parseFloat(b.querySelector('.bar span').style.width))]),
    budget: A.budget || null, toast: Q('#toast').classList.contains('show') ? txt(Q('#toastMsg')) : '', cands: nowCands().map(c => c.k),
    month: window.__remind ? window.__remind.plan().filter(r => r.id.startsWith('month')) : null };
});
const tab = async (t, name) => { await t.page.evaluate(async v => { if (Q('#sheet').classList.contains('on')) { sheet(false); await W(450); } if (location.hash !== '#' + v) { location.hash = '#' + v; await W(700); } }, name); };
// a file is picked by touch: the press that asks for it, and the phone's file browser answered with `file`
const pick = async (t, press, file) => { const [chooser] = await Promise.all([t.page.waitForEvent('filechooser', { timeout: 8000 }), t.page.click(press)]); await chooser.setFiles(file); };
const sheetSays = (t, re, ms = 9000) => t.page.waitForFunction(r => Q('#sheet').classList.contains('on') && new RegExp(r).test((Q('#sheetBody h3 span') || {}).textContent || ''), re, { timeout: ms }).then(() => true, () => false);
const riyadh = ms => new Date(ms + 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const person = (now, more) => open({ real: true, signIn: true, store: true, remind: 'on', dpr, now, ...more });

(async () => {
  // ---------- 1. a Pro person on the first day of December ----------
  let t = await person(at('2026-12-01', '09:10'), { storeHas: 'pro' });
  await t.goto('11-today'); await t.page.waitForTimeout(1800);
  const wins = await t.page.evaluate(() => { const w = window.__month.win; return [w(0, 1), w(-1, 1), w(1, 1), w(0, 27), w(-1, 27), w(0, 28), w(0, 2)]; });
  ok('a month: the calendar\'s, or from a pay day to the day before the next', same(wins, [
    { a: '2026-12-01', b: '2026-12-31', next: '2027-01-01' }, { a: '2026-11-01', b: '2026-11-30', next: '2026-12-01' }, { a: '2027-01-01', b: '2027-01-31', next: '2027-02-01' },
    { a: '2026-11-27', b: '2026-12-26', next: '2026-12-27' }, { a: '2026-10-27', b: '2026-11-26', next: '2026-11-27' }, { a: '2026-11-28', b: '2026-12-27', next: '2026-12-28' },
    { a: '2026-11-02', b: '2026-12-01', next: '2026-12-02' }]), wins);
  const kinds = await t.page.evaluate(rows => rows.map(r => r[2] > 0 && !/استرجاع/.test(r[1]) ? 'in' : catOf(r[1])), DEC);
  ok('the statement\'s lines are of six kinds the page knows', same([...new Set(kinds.filter(k => k !== 'in'))].sort(), ['bills', 'food', 'grocery', 'shop', 'subs', 'transport']), kinds);
  const nov = sums(NOV, kinds, '2026-11-01', '2026-11-30'), suggest = ORDER.filter(k => nov.by[k] > 0).map(k => [k, String(up50(nov.by[k]))]);

  let s = await look(t);
  const card = await t.page.evaluate(() => { const c = nowCands().find(c => c.k === 'month'); return c && { t: c.t, sub: c.sub, btn: c.btn, place: nowCands().indexOf(c) }; });
  ok('the summary offers the step on the month\'s first day', !!card && card.t === 'رتّب فلوس الشهر' && card.sub === 'ارفع كشف نوفمبر وحط ميزانيتك' && card.place < 3, { card, cands: s.cands });
  ok('the phone is to ring for it once, that evening, in words with no figure', s.month.length === 1 && s.month[0].id === 'month-20261201' && riyadh(s.month[0].at) === '2026-12-01 20:30' && s.month[0].go === 'money'
    && s.month[0].title === 'رتّب فلوس الشهر' && !/\d/.test(s.month[0].title + s.month[0].body) && t.remind.list.some(r => r.id === 'month-20261201'), { planned: s.month, handed: t.remind.list.filter(r => /month/.test(r.id)) });
  await t.page.evaluate(() => { A.snooze = { month: Date.now() + 3600e3 }; });
  ok('«مو الحين» puts the card away for an hour', !(await look(t)).cands.includes('month'));
  await t.page.evaluate(() => { delete A.snooze; });

  // the money tab before any statement
  await tab(t, 'money'); s = await look(t);
  ok('before a first statement the tab offers the guide and the month\'s step', s.how && s.notice === 'بدأ شهر جديد. رتّب فلوسه ‹' && s.card === '' && /ارفع كشف الحساب/.test(s.tab), { how: s.how, notice: s.notice });
  await shot(t, 'm1-first');
  await t.page.click('#monthBtn'); await sheetSays(t, 'رتّب فلوس الشهر'); await t.page.waitForTimeout(450); s = await look(t);
  ok('the step starts with last month\'s statement, by its dates', s.title === 'رتّب فلوس الشهر' && /كشف نوفمبر/.test(s.said) && /من 1 لـ 30 نوفمبر/.test(s.said) && /ميزانية ديسمبر/.test(s.said) && /الملف ما يطلع منه/.test(s.said), s.said);
  await shot(t, 'm2-step');
  await t.page.click('#mHow'); await sheetSays(t, 'كيف أطلع'); s = await look(t);
  const steps = await t.page.evaluate(() => [...document.querySelectorAll('#sheetBody .how .gr')].map(g => g.textContent.replace(/\s+/g, ' ').trim()));
  ok('the guide: four steps, with the dates to ask the bank for', steps.length === 4 && steps[2] === '3اختر الفترة من 1 لـ 30 نوفمبر.' && /كشف الحساب/.test(steps[1]) && /PDF/.test(steps[3]) && s.close === 'رجوع', steps);
  await shot(t, 'm3-guide');
  await t.page.click('#sheetBody [data-close]'); await t.page.waitForTimeout(300); s = await look(t);
  ok('«رجوع» goes back to the step', s.sheet && s.title === 'رتّب فلوس الشهر');

  // last month's statement, picked by touch from the step
  await pick(t, '#mUp', csv(NOV));
  let went = await sheetSays(t, 'ميزانية ديسمبر'); await t.page.waitForTimeout(500); s = await look(t);
  ok('when the statement is read the step goes on by itself, to December\'s budget', went && s.title === 'ميزانية ديسمبر' && s.hash === '#money', { title: s.title, toast: s.toast });
  ok('it says what November came to, as the statement has it', new RegExp('صرفت من 1 لـ 28 نوفمبر ?من كشفك ?' + n(nov.total) + ' ?ريال').test(s.said) && nov.total === 1104, { total: nov.total, said: s.said.slice(0, 140) });
  ok('a limit is suggested for each kind spent on: last month\'s, rounded up to fifty', same(s.rows, suggest) && s.sum === n(suggest.reduce((a, r) => a + +r[1], 0)) && s.start === '1', { rows: s.rows, want: suggest, sum: s.sum });
  ok('a refund takes back what it refunds', nov.by.shop === 200 && s.rows.find(r => r[0] === 'shop')[1] === '200' && /صرفت 200/.test(s.said), nov.by);
  const reach = await t.page.evaluate(() => { const b = Q('#mSave').getBoundingClientRect(), sh = Q('#sheet'); return { top: Math.round(b.top), bottom: Math.round(b.bottom), screen: innerHeight, scrolls: sh.scrollHeight > sh.clientHeight + 4, at: sh.scrollTop }; });
  ok('the save button is in reach as the sheet opens, though the list is taller than the sheet', reach.scrolls && reach.at === 0 && reach.top > reach.screen / 2 && reach.bottom <= reach.screen - 20, reach);
  await shot(t, 'm4-budget');
  await t.page.evaluate(() => { Q('#sheet').scrollTop = 9999; }); await t.page.waitForTimeout(250); await shot(t, 'm4b-budget-end');
  await t.page.evaluate(() => { Q('#sheet').scrollTop = 0; });

  // changing it
  await t.page.click('#sheetBody [data-bd="grocery"][data-d="50"]'); await t.page.waitForTimeout(200); s = await look(t);
  ok('«+» adds fifty and the total follows', s.rows.find(r => r[0] === 'grocery')[1] === '550' && s.sum === '1,250', { rows: s.rows, sum: s.sum });
  await t.page.click('#sheetBody [data-sd="-1"]'); await t.page.click('#sheetBody [data-sd="-1"]'); await t.page.waitForTimeout(200); s = await look(t);
  const pay = sums(NOV, kinds, '2026-10-27', '2026-11-26');
  ok('a month that starts on pay day: two touches reach the 27th, and its dates are said', s.start === '27' && s.title === 'ميزانية الشهر' && /حد كل تصنيف · من 27 نوفمبر لـ 26 ديسمبر/.test(s.said), { start: s.start, title: s.title });
  ok('the limits not touched follow that month\'s sums, the one touched stays', s.rows.find(r => r[0] === 'food')[1] === String(up50(pay.by.food)) && pay.by.food === 100 && s.rows.find(r => r[0] === 'grocery')[1] === '550'
    && new RegExp('صرفت من 1 لـ 25 نوفمبر ?من كشفك ?' + n(pay.total)).test(s.said), { rows: s.rows, pay });
  await t.page.click('#sheetBody [data-sd="1"]'); await t.page.click('#sheetBody [data-sd="1"]'); await t.page.waitForTimeout(200); s = await look(t);
  ok('and back to the 1st', s.start === '1' && s.title === 'ميزانية ديسمبر' && s.rows.find(r => r[0] === 'food')[1] === '150' && s.rows.find(r => r[0] === 'grocery')[1] === '550', { start: s.start, rows: s.rows });
  // a limit typed in Arabic digits, then the save button pressed with the field still in hand
  await t.page.evaluate(() => { Q('#sheetBody [data-bi="bills"]').__same = 1; });
  await t.page.fill('#sheetBody [data-bi="bills"]', '٢٠٠'); s = await look(t);
  ok('a typed limit: the total follows the typing and nothing is drawn again under the finger', s.sum === '1,300' && await t.page.evaluate(() => Q('#sheetBody [data-bi="bills"]').__same === 1 && document.activeElement === Q('#sheetBody [data-bi="bills"]')), s.sum);
  await t.page.click('#mSave'); await t.page.waitForTimeout(700); s = await look(t);
  const typed = { food: 150, grocery: 550, transport: 150, bills: 200, subs: 50, shop: 200 };
  ok('one touch on save keeps it: the limits, the month\'s first day, and that this month is done', !s.sheet && s.toast === 'انحفظت ميزانيتك' && same(s.budget, { start: 1, cats: typed, done: '2026-12-01' }), { toast: s.toast, budget: s.budget });
  ok('the step is not offered again this month, and the phone is not to ring for it', s.notice === '' && !s.cands.includes('month') && s.month.length === 0, { notice: s.notice, cands: s.cands, month: s.month });
  await t.page.click('#toastUndo'); await t.page.waitForTimeout(600); s = await look(t);
  ok('«تراجع» takes the budget back, and the step is offered again', s.budget === null && s.notice === 'بدأ شهر جديد. رتّب فلوسه ‹' && s.card === '' && s.month.length === 1, { budget: s.budget, notice: s.notice });
  await t.page.click('#monthBtn'); went = await sheetSays(t, 'ميزانية ديسمبر'); await t.page.waitForTimeout(400); s = await look(t);
  ok('with November\'s statement there, the step opens on the budget', went && same(s.rows, suggest), s.rows);
  await t.page.click('#mSave'); await t.page.waitForTimeout(700); s = await look(t);
  const limits = Object.fromEntries(suggest.map(r => [r[0], +r[1]])), all = suggest.reduce((a, r) => a + +r[1], 0);
  ok('the budget\'s card: December, the days left, what is left, a bar for each kind', same(s.budget, { start: 1, cats: limits, done: '2026-12-01' }) && new RegExp('^ميزانية ديسمبر ?باقي 31 يوم ?' + n(all) + ' ?ريال باقي').test(s.card)
    && same(s.bars, suggest.map(r => [({ food: 'مطاعم وتوصيل', grocery: 'سوبرماركت', transport: 'مواصلات وبنزين', bills: 'فواتير واتصالات', subs: 'اشتراكات', shop: 'تسوق' })[r[0]], '0 / ' + n(+r[1]), 0])) && /عدّل الميزانية$/.test(s.card), { card: s.card, bars: s.bars });
  await t.page.evaluate(() => { Q('#mBudget').scrollIntoView({ block: 'center' }); }); await shot(t, 'm5-card');
  ok('neither the budget nor the statements are in what a sync would send', await t.page.evaluate(() => { const d = docOf(A); return !('budget' in d) && !('finance' in d) && 'budget' in A && 'finance' in A; }));

  // ---------- a spending note: the account it goes to is the person's own notes, never a bank's ----------
  await tab(t, 'today');
  await t.page.evaluate(() => { smartSubmit('شريت قهوة بـ18'); });
  await sheetSays(t, '.'); await t.page.waitForTimeout(1800);
  const review = await t.page.evaluate(() => Q('#sheetBody').textContent.replace(/\s+/g, ' ').trim());
  await t.page.click('#sheetBody [data-save]'); await t.page.waitForTimeout(1500);
  const note = await t.page.evaluate(() => { const a = finAccounts().find(a => a.manual); return a ? { id: a.id, bank: a.bank, kind: a.kind, open: a.open, lines: a.txs.map(x => ({ date: x.date, amount: x.amount, cat: x.cat, acc: x.acc, internal: !!x.internal })) } : null; });
  ok('a spending note is kept in «مصاريفي», with its day, its amount and a kind of spending', !!note && note.bank === 'مصاريفي' && note.lines.length === 1 && note.lines[0].date === '2026-12-01' && note.lines[0].amount === -18
    && ORDER.includes(note.lines[0].cat) && note.lines[0].acc === note.id, { note, review: review.slice(0, 120) });
  const noted = note ? note.lines[0].cat : 'food';
  await tab(t, 'money'); s = await look(t);
  const tiles = await t.page.evaluate(() => [...document.querySelectorAll('#mBody .acc')].map(a => ({ id: a.dataset.macc || a.id, name: (a.querySelector('.an') || {}).textContent || '', n: (a.querySelector('.ab') || {}).textContent || '', red: /color/.test((a.querySelector('.ab') || { getAttribute: () => '' }).getAttribute('style') || ''), kind: (a.querySelector('.ak') || {}).textContent || '' })));
  const mine = tiles.find(x => x.name === 'مصاريفي'), whole = tiles.find(x => x.id === 'all');
  ok('the money tab draws with it: its tile says what was noted, in plain colour, and whose it is', t.errs.length === 0 && !!mine && mine.n === '18' && !mine.red && mine.kind === 'من ملاحظاتك', { tiles, errs: t.errs.slice(0, 3) });
  ok('it is no balance: «كل حساباتك» does not count it', !!whole && whole.n === '–' && /حسابين/.test(whole.kind), whole);
  ok('the budget counts the note in its kind', s.bars.some(b => b[1] === '18 / ' + n(limits[noted])) && new RegExp(n(all - 18) + ' ?ريال باقي').test(s.card), { bars: s.bars, noted });
  const paired = await t.page.evaluate(() => { const bank = finAccounts().find(a => !a.manual), line = { date: '2026-12-02', desc: 'حوالة واردة من صديق', amount: 18 }; bank.txs.push(line); linkInternal(finAccounts());
    const r = { note: !!finAccounts().find(a => a.manual).txs[0].internal, line: !!line.internal, cat: line.cat }; bank.txs.pop(); linkInternal(finAccounts()); return r; });
  ok('a note is never one half of a move between the person\'s accounts', paired.note === false && paired.line === false && paired.cat === 'income', paired);
  await t.page.evaluate(() => { openAccPick(); }); await t.page.waitForTimeout(500);
  const picker = await t.page.evaluate(() => ({ accounts: [...document.querySelectorAll('#sheetBody .accpick b')].map(b => b.textContent), kinds: document.querySelectorAll('#sheetBody [data-nk]').length }));
  ok('a statement is never read into it: the sheet that asks "which account" leaves it out, and the kinds of a new account are still four', same(picker.accounts, ['حسابي']) && picker.kinds === 4, picker);
  await t.page.evaluate(() => { sheet(false); }); await t.page.waitForTimeout(450);
  await t.page.click(`#mBody .acc[data-macc="${note ? note.id : 2}"]`); await t.page.waitForTimeout(600);
  const alone = await t.page.evaluate(() => ({ big: (Q('#mBody .card .big .num') || {}).textContent || '', stats: [...document.querySelectorAll('#mBody .mrow .stat')].map(x => x.textContent.replace(/\s+/g, ' ').trim()) }));
  ok('seen on its own it says how much and how many, not income and a savings rate', alone.big === '18' && same(alone.stats, ['العمليات1']), alone);
  await shot(t, 'm6-notes-account');
  await t.page.click('#mBody .acc[data-macc="all"]'); await t.page.waitForTimeout(500);

  // the bank's statement now holds the same coffee: read into the same account, outside the step
  await t.page.click('#hright #upSt'); await sheetSays(t, 'لأي حساب'); await t.page.waitForTimeout(350);
  await pick(t, '#sheetBody .accpick', csv(DEC));
  await t.page.waitForTimeout(3600); s = await look(t);
  const dec = sums(DEC, kinds, '2026-12-01', '2026-12-31'), both = sums(DEC, kinds, '2026-11-01', '2026-12-31');
  const now = await t.page.evaluate(() => { const m = window.__month, x = m.spent(m.win(0)); return { total: x.total, by: x.by, skipped: x.skipped, big: (Q('#mBody > .card:not(#mBudget) .big .num') || {}).textContent || '' }; });
  ok('a statement read outside the step does not open it', !s.sheet && /حلّلنا/.test(s.toast), { sheet: s.sheet, toast: s.toast });
  ok('the coffee is on the statement and in the notes: it is counted once', dec.total === 98 && now.total === 98 && now.skipped === 1 && same(now.by, dec.by) && /ما انحسبت مرتين/.test(s.card), { want: dec, got: now });
  ok('the card follows the statement: what is left, and each kind\'s bar', new RegExp(n(all - 98) + ' ?ريال باقي').test(s.card) && s.bars.find(b => b[0] === 'مطاعم وتوصيل')[1] === '18 / 150' && s.bars.find(b => b[0] === 'سوبرماركت')[1] === '80 / 500'
    && s.bars.find(b => b[0] === 'سوبرماركت')[2] === 16, { card: s.card.slice(0, 80), bars: s.bars });
  ok('and the tab\'s own «صرفت» counts it once too', now.big === n(both.total) && both.total === 1202, { big: now.big, want: both.total });
  await t.page.evaluate(() => { Q('#mBudget').scrollIntoView({ block: 'center' }); }); await shot(t, 'm7-card-spent');
  await t.page.click('#budEdit'); went = await sheetSays(t, 'ميزانية ديسمبر'); await t.page.waitForTimeout(350); s = await look(t);
  ok('«عدّل الميزانية» opens the limits as they were kept', went && same(s.rows, suggest), s.rows);
  await t.page.evaluate(() => { sheet(false); });
  ok('a Pro person on the 1st: no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // ---------- 2. a Pro person late in a month, before any statement ----------
  t = await person(at('2026-11-29', '14:23'), { storeHas: 'pro' });
  await t.goto('11-today'); await t.page.waitForTimeout(1800);
  await tab(t, 'money'); s = await look(t);
  ok('late in a month the step is not pressed on anyone: no card, no notice before a first statement', !s.cands.includes('month') && s.notice === '' && s.how && s.card === '', { cands: s.cands, notice: s.notice });
  ok('the phone is to ring on the evening the next month starts', s.month.length === 1 && s.month[0].id === 'month-20261201' && riyadh(s.month[0].at) === '2026-12-01 20:30', s.month);
  await t.page.click('#howSt'); await sheetSays(t, 'كيف أطلع'); s = await look(t);
  ok('the guide from the first screen', s.close === 'تم' && /اختر الفترة من 1 لـ 31 أكتوبر\./.test(s.said), s.said.slice(0, 160));
  // a statement of a few days says too little to suggest a month's limits from
  await t.page.evaluate(() => { sheet(false); loadStatement(new File(['date,description,amount\n2026-11-24,بنده,-120\n2026-11-26,جاهز - كودو,-64\n2026-11-28,ستاربكس,-24\n'], 'few.csv', { type: 'text/csv' })); });
  await t.page.waitForTimeout(2600); s = await look(t);
  ok('after a first statement the tab offers a budget, quietly', !s.sheet && s.notice === 'حط حد لصرف كل تصنيف. سوّ ميزانيتك ‹', { sheet: s.sheet, notice: s.notice });
  await t.page.click('#monthBtn'); await sheetSays(t, 'ميزانية نوفمبر'); await t.page.waitForTimeout(350); s = await look(t);
  ok('five days of a statement are shown for what they are and suggest nothing', s.title === 'ميزانية نوفمبر' && /صرفت من 24 لـ 28 نوفمبر ?من كشفك ?208/.test(s.said) && same(s.rows, [['food', '0'], ['grocery', '0']]) && /ارفع كشف أكتوبر ?احفظ الميزانية$/.test(s.said), { rows: s.rows, said: s.said.slice(0, 120) });
  // the whole of November, picked from the guide
  await t.page.evaluate(() => { sheet(false); upAcc = { id: 1 }; }); await t.page.waitForTimeout(450);
  await t.page.click('#hright #upSt'); await sheetSays(t, 'لأي حساب'); await t.page.waitForTimeout(350);
  await pick(t, '#sheetBody .accpick', csv(NOV)); await t.page.waitForTimeout(2600);
  await t.page.click('#monthBtn'); await sheetSays(t, 'ميزانية نوفمبر'); await t.page.waitForTimeout(350); s = await look(t);
  const kinds2 = await t.page.evaluate(rows => rows.map(r => r[2] > 0 && !/استرجاع/.test(r[1]) ? 'in' : catOf(r[1])), NOV), nov2 = sums(NOV, kinds2, '2026-11-01', '2026-11-30');
  const suggest2 = ORDER.filter(k => nov2.by[k] > 0).map(k => [k, String(up50(nov2.by[k]))]), all2 = suggest2.reduce((a, r) => a + +r[1], 0);
  ok('a statement of this month, read in the middle of it, is what the limits are suggested from', same(s.rows, suggest2) && /صرفت من 1 لـ 28 نوفمبر ?من كشفك ?1,104/.test(s.said), { rows: s.rows, said: s.said.slice(0, 100) });
  await t.page.click('#mSave'); await t.page.waitForTimeout(700); s = await look(t);
  ok('its card counts what the month has already cost', new RegExp('^ميزانية نوفمبر ?باقي يومين ?' + n(all2 - nov2.total) + ' ?ريال باقي').test(s.card) && s.bars.find(b => b[0] === 'مطاعم وتوصيل')[1] === '124 / 150' && s.budget.done === '2026-11-01', { card: s.card.slice(0, 90), bars: s.bars });
  // a kind that went over its limit
  await t.page.evaluate(() => { A.budget.cats.food = 100; save(); renderMoney(); }); s = await look(t);
  const over = await t.page.evaluate(() => { const b = [...document.querySelectorAll('#mBudget .bud')].find(b => /مطاعم/.test(b.textContent)); return { n: b.querySelector('.budh .num').getAttribute('style') || '', bar: b.querySelector('.bar span').style.background, w: b.querySelector('.bar span').style.width }; });
  ok('a kind over its limit is said in red, with a full bar', /bad/.test(over.n) && /bad/.test(over.bar) && over.w === '100%', over);
  await t.page.evaluate(() => { A.budget.cats = { food: 100 }; save(); renderMoney(); }); s = await look(t);
  ok('over the whole budget: how much over, in red', /^ميزانية نوفمبر ?باقي يومين ?24 ?ريال فوق الميزانية/.test(s.card), s.card.slice(0, 80));
  ok('late in a month: no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // ---------- 3. a person on the free plan, on the first day of a month ----------
  t = await person(at('2026-12-01', '09:10'));
  await t.goto('11-today'); await t.page.waitForTimeout(1800);
  await tab(t, 'money'); s = await look(t);
  ok('the free plan is asked nothing about a month: no card, no ring, nothing added to its money tab', !s.cands.includes('month') && s.month.length === 0 && s.notice === '' && !s.how && s.card === '' && /المال مع Plus و Pro/.test(s.tab), { cands: s.cands, month: s.month, tab: s.tab.slice(0, 60) });
  await t.page.evaluate(() => { window.__month.open(); }); await t.page.waitForTimeout(700); s = await look(t);
  ok('asked for anyway, the step shows the plans and keeps nothing', s.sheet && !/ميزانية|رتّب فلوس/.test(s.title) && /Pro/.test(s.said) && s.budget === null, { title: s.title, said: s.said.slice(0, 80) });
  ok('the free plan: no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // ---------- 4. the test link's example accounts ----------
  t = await open({ dpr, now: at('2026-11-29', '14:23') });
  await t.goto('19a-money-accounts'); await t.page.waitForTimeout(600); s = await look(t);
  ok('the example accounts: the tab offers a budget, and the three accounts are as they were', s.notice === 'حط حد لصرف كل تصنيف. سوّ ميزانيتك ‹' && /3 حسابات/.test(s.tab), { notice: s.notice });
  await t.page.click('#monthBtn'); await sheetSays(t, 'ميزانية نوفمبر'); await t.page.waitForTimeout(350); s = await look(t);
  ok('and suggests one from them', s.rows.length >= 4 && s.rows.every(r => +r[1] > 0 && +r[1] % 50 === 0), s.rows);
  await t.page.click('#mSave'); await t.page.waitForTimeout(600); s = await look(t);
  ok('the example accounts: the card is drawn, with no page errors', /^ميزانية نوفمبر/.test(s.card) && t.errs.length === 0, { card: s.card.slice(0, 60), errs: t.errs.slice(0, 4) });
  await t.page.evaluate(() => { Q('#mBudget').scrollIntoView({ block: 'center' }); }); await shot(t, 'm8-example');
  await t.close();

  console.log(bad ? `${bad} FAILED` : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
