// Reminders on the phone (app/proto.js section 8, phoneReminders in app/reminders.js, PageReminders.swift), checked in
// local Chromium with a stand-in for the phone: what the page asks the phone to ring for, and when it asks.
// node dev/ui/remind.cjs        Needs Playwright. Exits 1 if any line fails.
const { open } = require('./lib.cjs');
const NOW = '2026-11-29T09:45:00+03:00'; // a Sunday morning in Riyadh: a gym day, four prayers still ahead
let bad = 0;
const ok = (what, pass, more) => { console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || more === undefined ? '' : '  ' + JSON.stringify(more))); if (!pass) bad++; };
const hm = at => new Date(at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit' });
const day = at => new Date(at + 3 * 3600e3).toISOString().slice(0, 10);
const calls = (t, from, name) => t.calls.slice(from).filter(c => c === name || c.startsWith(name + ' '));
const ids = t => t.remind.list.map(r => r.id);
const settle = (t, ms = 1700) => t.page.waitForTimeout(ms); // the page hands its list over a moment after a save

(async () => {
  // 1. setup: the phone asks at "يلا نبدأ", once, and the first day opens when it is answered
  let asking = null, release = null;
  let t = await open({ real: true, now: NOW, op: async m => { if (m.op === 'remindAsk' && asking === null) { asking = true; await new Promise(r => { release = r; }); asking = false; } } });
  await t.goto('10-notify');
  ok('nothing is asked before the last step of setup', t.remind.asked === 0 && t.remind.sets === 0 && calls(t, 0, 'remindAsk').length === 0);
  await t.page.evaluate(() => { document.querySelector('#ob [data-ob=next]').click(); });
  await t.page.waitForTimeout(700);
  let s = await t.page.evaluate(() => ({ setup: !document.querySelector('#ob').hidden, disabled: document.querySelector('#ob [data-ob=next]').disabled, onboarded: !!(A && A.onboarded) }));
  ok('while the phone asks, setup waits on its last step', asking === true && s.setup && s.disabled && !s.onboarded, s);
  release(); await settle(t, 2200);
  s = await t.page.evaluate(() => ({ setup: !document.querySelector('#ob').hidden, onboarded: !!(A && A.onboarded), view: location.hash, state: window.__remindState }));
  ok('answered: the first day opens', !s.setup && s.onboarded && s.view === '#today', s);
  ok('the phone asked once and holds the list', t.remind.asked === 1 && t.remind.state === 'on' && t.remind.sets === 1 && s.state === 'on', { asked: t.remind.asked, sets: t.remind.sets, state: s.state });

  // 2. what is in the list
  const L = t.remind.list, page = await t.page.evaluate(() => ({ today: TODAY, prayers: prayerTimes(TODAY, P().city || 'riyadh'), gym: gymTimeToday(), days: P().days, session: nextSession(), now: Date.now() }));
  const mins = x => { const [h, m] = x.split(':').map(Number); return h * 60 + m; }, back10 = x => { const v = mins(x) - 10; return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); };
  const salahToday = L.filter(r => r.id.startsWith('salah-') && day(r.at) === page.today);
  ok('today: the four prayers still ahead, each ten minutes before its adhan', salahToday.length === 4 && ['Dhuhr', 'Asr', 'Maghrib', 'Isha'].every(p => { const r = salahToday.find(x => x.id.endsWith('-' + p)); return r && hm(r.at) === back10(page.prayers[p]); }), salahToday.map(r => r.id + ' ' + hm(r.at)));
  ok('the words: which adhan, and its time', salahToday[0].title === 'أذان الظهر بعد عشر دقايق' && /^\d{1,2}:\d\d (ص|م)$/.test(salahToday[0].body), salahToday[0]);
  ok('a week of prayers: five a day from tomorrow', [1, 2, 3, 4, 5, 6].every(i => L.filter(r => r.id.startsWith('salah-') && day(r.at) === day(page.now + i * 864e5)).length === 5), L.filter(r => r.id.startsWith('salah-')).length);
  const gym = L.filter(r => r.id.startsWith('gym-'));
  ok('the gym: on training days only, at the gym\'s time', gym.length === 4 && gym.every(r => page.days.includes(new Date(r.at + 3 * 3600e3).getUTCDay())) && hm(gym[0].at) === page.gym, gym.map(r => r.id + ' ' + hm(r.at)));
  ok('today\'s gym reminder names the session', gym[0].title === 'وقت النادي' && gym[0].body === 'تمرين ' + page.session + ' ينتظرك' && gym[1].body === 'تمرينك ينتظرك', gym.slice(0, 2).map(r => r.body));
  ok('no study reminder until a prayer is chosen for it, and no focus one', !L.some(r => r.id.startsWith('study-') || r.id === 'focus'));
  ok('every reminder is ahead, in order, with its own name, and the phone can hold them', L.every(r => r.at > page.now) && L.every((r, i) => !i || L[i - 1].at <= r.at) && new Set(ids(t)).size === L.length && L.length <= 60, L.length);
  ok('each says which tab it opens', L.every(r => ['today', 'workout', 'calendar', 'focus'].includes(r.go)));

  // 3. the list follows what the person does
  let n = t.remind.sets;
  await t.page.evaluate(() => { save(); save(); }); await settle(t);
  ok('a save that changes nothing about the week is not handed over again', t.remind.sets === n, t.remind.sets - n);
  await t.page.evaluate(() => { const s = sessNames()[0]; logSet('بنش بريس', 60, 8, 8); }); await settle(t, 600);
  ok('a set logged today: today\'s gym reminder goes, at once', !ids(t).includes(gym[0].id) && ids(t).includes(gym[1].id), ids(t).filter(x => x.startsWith('gym-')));
  await t.page.evaluate(() => { A.tasks.push({ id: nid(), title: 'واجب فيزياء', cat: 'study', due: addDays(TODAY, 1), time: '20:00', est: 60, type: 'task', repeat: null, start: TODAY, done: false, src: null, created: TODAY }); save(); }); await settle(t);
  let task = t.remind.list.find(r => r.id.startsWith('task-'));
  ok('a task due tomorrow at 8 pm: a reminder an hour before', !!task && task.title === 'واجب فيزياء' && task.body === 'بعد ساعة' && hm(task.at) === '19:00' && day(task.at) === day(page.now + 864e5) && task.go === 'calendar', task);
  await t.page.evaluate(() => { A.tasks.push({ id: nid(), title: 'تقرير المختبر', cat: 'study', due: addDays(TODAY, 2), time: null, est: 60, type: 'task', repeat: null, start: TODAY, done: false, src: null, created: TODAY }); save(); }); await settle(t);
  task = t.remind.list.find(r => r.title === 'تقرير المختبر');
  ok('a task with a day and no time: 9 in the morning of that day', !!task && hm(task.at) === '09:00' && task.body === 'اليوم' && day(task.at) === day(page.now + 2 * 864e5), task);
  await t.page.evaluate(() => { A.tasks.forEach(x => { x.done = true; }); save(); }); await settle(t);
  ok('tasks that are done are not rung for', !t.remind.list.some(r => r.id.startsWith('task-')));

  // 4. a focus session: its end is handed over at once, and taken back when it is stopped
  n = t.remind.sets;
  await t.page.evaluate(() => { startFocus(25); }); await t.page.waitForTimeout(400);
  let f = t.remind.list.find(r => r.id === 'focus'), endAt = await t.page.evaluate(() => F && F.endAt);
  ok('a focus session started: its end is with the phone within a moment', !!f && f.at === endAt && f.title === 'خلصت جلسة التركيز' && f.go === 'focus', f);
  await t.page.evaluate(() => { finishFocus(false); }); await t.page.waitForTimeout(400);
  ok('stopped early: the phone no longer rings for it', !t.remind.list.some(r => r.id === 'focus'));
  await t.page.evaluate(() => { closeFov(); }); await settle(t, 400);

  // 5. study after a prayer, and prayer times switched off
  await t.page.evaluate(() => { P().studyAfter = 'Asr'; save(); }); await settle(t);
  let study = t.remind.list.filter(r => r.id.startsWith('study-'));
  const asr15 = (() => { const v = mins(page.prayers.Asr) + 15; return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); })();
  ok('study after Asr: a quarter of an hour after its adhan, every day', study.length === 7 && hm(study[0].at) === asr15 && study[0].title === 'وقت المذاكرة' && study[0].body === 'بعد العصر: ركّز ٢٥ دقيقة' && study[0].go === 'focus', study.map(r => hm(r.at)));
  await t.page.evaluate(() => { A.focus.push({ date: TODAY, min: 120, ok: true, partial: false, task: null, t: Date.now() }); save(); }); await settle(t);
  ok('enough studied today: today\'s study reminder goes, tomorrow\'s stays', t.remind.list.filter(r => r.id.startsWith('study-')).length === 6 && !t.remind.list.some(r => r.id.startsWith('study-') && day(r.at) === page.today));
  await t.page.evaluate(() => { P().salah = false; save(); }); await settle(t);
  const off = t.remind.list, gymOff = off.find(r => r.id.startsWith('gym-')), gymTime = await t.page.evaluate(() => P().gymTime || '19:30');
  ok('prayer times switched off: no prayer or after-prayer reminders, the gym at its own time', !off.some(r => r.id.startsWith('salah-') || r.id.startsWith('study-')) && !!gymOff && hm(gymOff.at) === gymTime, off.map(r => r.id + ' ' + hm(r.at)).slice(0, 4));
  await t.page.evaluate(() => { P().salah = true; save(); }); await settle(t);

  // 6. a reminder that is touched opens its tab
  await t.page.evaluate(() => { openProfile(); }); await t.page.waitForTimeout(500);
  await t.page.evaluate(() => { window.__native('go', { to: 'workout' }); }); await t.page.waitForTimeout(600);
  s = await t.page.evaluate(() => ({ view: location.hash, sheet: !!document.querySelector('.sheet.on') }));
  ok('touched: the app goes to the reminder\'s tab and closes what was open', s.view === '#workout' && !s.sheet, s);
  await t.page.evaluate(() => { window.__native('go', { to: 'javascript:alert(1)' }); window.__native('go', { to: 'nowhere' }); window.__native('go', null); }); await t.page.waitForTimeout(300);
  ok('anything that is not a tab is ignored', (await t.page.evaluate(() => location.hash)) === '#workout');

  // 7. the row. In a person's own app it is in the profile itself ("الربط" held the university email and the
  // list of "soon", which that app leaves out: build.py, section 23)
  const line = () => t.page.evaluate(() => (document.querySelector('#remindRow .tx span') || {}).textContent || null);
  const row = async () => t.page.evaluate(async () => { openProfile(); await W(500); const el = document.querySelector('#sheetBody #remindRow'); if (el) el.scrollIntoView({ block: 'center' }); await W(200);
    return { links: !!document.querySelector('#openInt'), name: el ? el.querySelector('.tx b').textContent : null, line: el ? el.querySelector('.tx span').textContent : null, top: el ? Math.round(el.getBoundingClientRect().top) : null }; });
  let r = await row();
  ok('the profile has the reminders row, and it says what they cover', !r.links && r.name === 'التنبيهات' && r.line === 'شغّالة: الصلاة والنادي والمهام وأسئلة يومك', r);
  n = t.calls.length;
  await t.page.evaluate(() => { document.querySelector('#remindRow').click(); }); await t.page.waitForTimeout(300);
  ok('pressing the row opens the phone\'s Settings for the app', calls(t, n, 'settings').length === 1, t.calls.slice(n));
  // switched off in Settings while the app was away: the row says so when the person is back
  t.remind.state = 'off';
  await t.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await t.page.waitForTimeout(500);
  s = { line: await line(), top: await t.page.evaluate(() => Math.round(document.querySelector('#remindRow').getBoundingClientRect().top)) };
  ok('switched off in Settings: the row says where to switch it back on, and the profile has not moved', s.line === 'مقفلة. افتحها من إعدادات الجوال' && s.top === r.top, { ...s, was: r.top });
  t.remind.state = 'on';
  await t.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(t, 2000);
  ok('switched back on: the row says so, and the phone is given the list again', (await line()) === 'شغّالة: الصلاة والنادي والمهام وأسئلة يومك' && t.remind.list.length > 20, t.remind.list.length);

  // 8. opened again: not asked again, and the list is handed over as the app opens
  n = t.remind.sets;
  await t.again(); await settle(t, 2600);
  ok('opened again: no second question, the week is handed over', t.remind.asked === 1 && t.remind.sets === n + 1 && t.remind.list.length > 20, { asked: t.remind.asked, sets: t.remind.sets - n });
  ok('no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // 9. the person says no: the first day opens all the same, the phone holds nothing, the row says where to change it
  t = await open({ real: true, now: NOW, remindAnswer: 'off' });
  await t.goto('11-today'); await settle(t, 2200);
  s = await t.page.evaluate(async () => { const o = { setup: !document.querySelector('#ob').hidden, onboarded: !!(A && A.onboarded) }; openProfile(); await W(500); o.line = (document.querySelector('#remindRow .tx span') || {}).textContent; return o; });
  ok('refused: the first day opens all the same', !s.setup && s.onboarded && t.remind.asked === 1, s);
  ok('and the phone holds no reminders', t.remind.list.length === 0 && t.remind.sets === 0);
  ok('the row says where to switch them on', s.line === 'مقفلة. افتحها من إعدادات الجوال', s.line);
  ok('no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // 10. a person who was never asked (set up before reminders existed): asked from the row, not at launch
  t = await open({ real: true, now: NOW });
  await t.goto('11-today'); await settle(t, 2200);
  t.remind.state = 'ask'; t.remind.asked = 0; t.remind.list = [];
  await t.again(); await settle(t, 2600);
  s = await t.page.evaluate(async () => { openProfile(); await W(500); return (document.querySelector('#remindRow .tx span') || {}).textContent; });
  ok('never asked: opening the app does not ask', t.remind.asked === 0 && s === 'اضغط وفعّلها', { asked: t.remind.asked, line: s });
  await t.page.evaluate(() => { document.querySelector('#remindRow').click(); }); await settle(t, 1200);
  s = await t.page.evaluate(() => (document.querySelector('#remindRow .tx span') || {}).textContent);
  ok('pressing the row asks, and the week is handed over', t.remind.asked === 1 && t.remind.list.length > 20 && s === 'شغّالة: الصلاة والنادي والمهام وأسئلة يومك', { asked: t.remind.asked, n: t.remind.list.length, line: s });
  await t.close();

  // 11. the test link (example data) asks and plans the same way
  t = await open({ now: NOW });
  await t.goto('11-today'); await settle(t, 2200);
  ok('the test link: asked at the end of setup, the example week is handed over', t.remind.asked === 1 && t.remind.list.length > 20 && t.remind.list.some(r => r.id.startsWith('salah-')), t.remind.list.length);
  // there the row is in the profile's "الربط" sheet, above the university email, and off the list of "soon"
  s = await t.page.evaluate(async () => { openProfile(); await W(500); const pr = (document.querySelector('#openInt .tx span') || {}).textContent; openIntegrations(); await W(500);
    const groups = [...document.querySelectorAll('#sheetBody .cgh')].map(h => [h.textContent, [...h.nextElementSibling.querySelectorAll('.tx b')].map(b => b.textContent)]);
    return { profile: pr, groups, line: (document.querySelector('#remindRow .tx span') || {}).textContent || null }; });
  ok('the test link: "الربط" says reminders work now, and what they cover', s.groups[0][0] === 'يشتغل الحين' && s.groups[0][1][0] === 'التنبيهات' && s.groups[0][1].includes('إيميل الجامعة') && !s.groups[1][1].includes('التنبيهات') && s.line === 'شغّالة: الصلاة والنادي والمهام وأسئلة يومك', s);
  ok('the test link: the profile row names them', s.profile === 'التنبيهات · إيميل الجامعة · والباقي قريباً', s.profile);
  n = t.calls.length;
  await t.page.evaluate(() => { document.querySelector('#remindRow').click(); }); await t.page.waitForTimeout(300);
  ok('the test link: pressing the row opens the phone\'s Settings for the app', calls(t, n, 'settings').length === 1, t.calls.slice(n));
  t.remind.state = 'off';
  await t.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await t.page.waitForTimeout(500);
  s = await t.page.evaluate(() => ({ line: (document.querySelector('#remindRow .tx span') || {}).textContent, sheet: (document.querySelector('#sheetBody h3 span') || {}).textContent }));
  ok('the test link: switched off in Settings, the open sheet says so', s.line === 'مقفلة. افتحها من إعدادات الجوال' && s.sheet === 'الربط', s);
  ok('no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // 12. the artifact: a page in a browser has no phone to ring, and its sheet stays as approved
  t = await open({ artifact: true, root: process.env.ARTIFACT || undefined });
  await t.goto('11-today'); await settle(t, 1500);
  s = await t.page.evaluate(async () => { openIntegrations(); await W(500); const groups = [...document.querySelectorAll('#sheetBody .cgh')].map(h => [h.textContent, [...h.nextElementSibling.querySelectorAll('.tx b')].map(b => b.textContent)]);
    return { phone: typeof window.__phoneRemind, row: !!document.querySelector('#remindRow'), groups }; });
  ok('the artifact: nothing is asked, and "التنبيهات" stays under "قريباً"', s.phone === 'undefined' && !s.row && s.groups[1][1].includes('التنبيهات') && !s.groups[0][1].includes('التنبيهات') && t.remind.asked === 0, s);
  await t.close();

  // 13. the plan itself, on made-up weeks (phoneReminders is pure: the page is only where it runs)
  t = await open({ now: NOW });
  const made = await t.page.evaluate(() => {
    const T = (d, hm) => { const [h, m] = hm.split(':').map(Number); const x = new Date(d + 'T00:00:00'); x.setHours(h, m, 0, 0); return +x; };
    const dates = [...Array(14)].map((_, i) => { const x = new Date('2026-11-29T12:00:00'); x.setDate(x.getDate() + i); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); });
    const dayOf = d => ({ day: T(d, '00:00'), prayers: { Fajr: T(d, '04:57'), Dhuhr: T(d, '11:42'), Asr: T(d, '14:43'), Maghrib: T(d, '17:04'), Isha: T(d, '18:34') }, gym: T(d, '19:15'), study: T(d, '14:58') });
    const now = T(dates[0], '09:45'), at = r => { const d = new Date(r.at); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const full = phoneReminders({ days: dates.map(dayOf), tasks: dates.flatMap((d, i) => [1, 2, 3].map(k => ({ title: 'مهمة ' + i + '-' + k, due: T(d, (12 + k) + ':00'), hasTime: true }))), focusEnd: now + 25 * 60000 }, now);
    const week = dates.slice(0, 3).map(dayOf);
    const tasks = phoneReminders({ days: week, tasks: [{ title: 'منتصف الليل', due: T(dates[1], '00:00'), hasTime: true }, { title: 'بدري', due: T(dates[1], '06:30'), hasTime: true }, { title: 'وقت الظهر', due: T(dates[1], '12:50'), hasTime: true }, { title: 'فات', due: T(dates[0], '08:00'), hasTime: true }] }, now).filter(r => r.id.startsWith('task-'));
    const empty = phoneReminders({ days: [{ day: T(dates[0], '00:00'), prayers: null, gym: null, study: null }], tasks: [] }, now);
    return { n: full.length, first: full[0].id, lastDay: new Date(full[full.length - 1].at).getDate(), sorted: full.every((r, i) => !i || full[i - 1].at <= r.at), unique: new Set(full.map(r => r.id)).size === full.length,
      tasks: tasks.map(r => r.title + ' ' + new Date(r.at).getDate() + ' ' + at(r)), empty: empty.length };
  });
  ok('two weeks of everything: the phone is given the soonest 60, in order, each once', made.n === 60 && made.first === 'focus' && made.sorted && made.unique, made);
  ok('a task due at midnight rings the evening before, an early one at 6, one in a prayer after it, a past one not at all', JSON.stringify(made.tasks) === JSON.stringify(['منتصف الليل 29 22:30', 'بدري 30 06:00', 'وقت الظهر 30 12:02']), made.tasks);
  ok('nothing to ring for is an empty list', made.empty === 0);
  await t.close();

  console.log(bad ? bad + ' FAILED' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
