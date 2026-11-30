// What the page hands the phone for its widgets (app/widget.js), checked in local Chromium with a stand-in for the
// phone that only keeps what it is handed. What it has to hold: the three rings are the summary's own; the prayer
// times are the page's own, for a fortnight; the «الحين» lines for later today are what the summary really shows
// at those hours; working them out changes nothing and leaves the clock alone; nothing of money or of the Health
// app's numbers is in it; and it is handed over again when something is logged.
// node dev/ui/widget.cjs        Needs Playwright and dev/server.mjs. Exits 1 if any line fails.
const { open } = require('./lib.cjs');
const TODAY = '2026-11-29', at = hm => `${TODAY}T${hm}:00+03:00`;
let bad = 0;
const ok = (what, pass, more) => { console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || more === undefined ? '' : '  ' + JSON.stringify(more))); if (!pass) bad++; };
const back = n => { const d = new Date(TODAY + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
// a Health app with numbers in it, linked: none of them may reach the widgets
const HELD = () => Object.fromEntries([...Array(10)].map((_, i) => [back(i), { steps: 6213 + i * 311, sleep: 7.3, weight: 81.3 }]));
const riyadh = ms => new Date(ms + 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
// the summary as it is on the screen: the three rings (how much of each is drawn) and the «الحين» card
const summary = t => t.page.evaluate(async () => {
  if (Q('.sheet.on')) { sheet(false); await W(450); } if (location.hash !== '#today') { location.hash = '#today'; await W(600); }
  const L = 2 * Math.PI * 24, ring = k => { const c = document.querySelectorAll(`#t-rings [data-ring="${k}"] circle`)[1]; return c ? Math.round((1 - c.getAttribute('stroke-dashoffset') / L) * 100) / 100 : null; };
  const p = P(), np = nextPrayer(), times = prayerTimes(TODAY, p.city || 'riyadh');
  return { rings: { gym: ring('gym'), study: ring('study'), food: ring('food') }, card: [(Q('#t-now .nt') || {}).textContent || '', (Q('#t-now .ns') || {}).textContent || ''],
    next: [PR_AR[np.name], np.date, np.time], times: PRAYERS.map(k => [PR_AR[k], times[k]]), days: p.days.slice().sort() };
});
const lineAt = (s, ms) => [...s.now].reverse().find(l => l.at <= ms) || s.now[0];
const person = now => open({ real: true, now, health: { on: true, days: HELD() } });

(async () => {
  // 1. a new person, at 2:23 in the afternoon
  let t = await person(at('14:23'));
  await t.page.waitForTimeout(2300);
  ok('before setup the widgets are told there is nothing of the person\'s yet', !!t.widget.last && t.widget.last.set === false && Object.keys(t.widget.last).sort().join() === 'set,v', t.widget.last);
  await t.goto('11-today'); await t.page.waitForTimeout(2300);
  let s = t.widget.last, p = await summary(t);
  ok('after setup the day is handed over', !!s && s.set === true && s.v === 1 && s.day === TODAY, s && { set: s.set, day: s.day });
  ok('it holds only what the widgets draw', Object.keys(s).sort().join() === 'day,gymDays,now,prayers,rings,salah,set,v', Object.keys(s));
  ok('the three rings are the summary\'s own', JSON.stringify(s.rings) === JSON.stringify(p.rings), { handed: s.rings, drawn: p.rings });
  ok('the training days are the person\'s', JSON.stringify(s.gymDays) === JSON.stringify(p.days), { handed: s.gymDays, page: p.days });

  // the prayers: from yesterday to a fortnight ahead, in order, and today's are the page's own to the minute
  const todays = s.prayers.filter(x => riyadh(x.at).startsWith(TODAY)).map(x => [x.n, riyadh(x.at).slice(11)]);
  ok('prayer times: sixteen days of five, in order', s.salah === true && s.prayers.length === 80 && s.prayers.every((x, i) => !i || x.at > s.prayers[i - 1].at)
    && riyadh(s.prayers[0].at).startsWith(back(1)) && riyadh(s.prayers[79].at).startsWith(back(-14)), { n: s.prayers.length, first: riyadh(s.prayers[0].at), last: riyadh(s.prayers[79].at) });
  ok('today\'s are the page\'s own, to the minute', JSON.stringify(todays) === JSON.stringify(p.times), { handed: todays, page: p.times });
  const nowMs = Date.parse(at('14:23')), next = s.prayers.find(x => x.at > nowMs + 60000);
  ok('the next one is the one the app says is next', !!next && next.n === p.next[0] && riyadh(next.at) === p.next[1] + ' ' + p.next[2], { handed: next && [next.n, riyadh(next.at)], page: p.next });

  // «الحين» for the rest of today
  ok('the first line is the card on the screen now', s.now.length > 0 && s.now[0].t === p.card[0] && s.now[0].s === p.card[1], { handed: s.now[0], card: p.card });
  // (two neighbours may read the same while the card that stands in for them, once answered on a notification, differs)
  ok('the lines are all today\'s, in order, and no two neighbours say the same', s.now.every((l, i) => riyadh(l.at).startsWith(TODAY) && (!i || (l.at > s.now[i - 1].at && ['t', 's', 'a', 'b'].some(f => l[f] !== s.now[i - 1][f])))), s.now.map(l => [riyadh(l.at), l.t, l.a || '']));
  ok('they are plain words: nothing of the page\'s markup', s.now.every(l => !/[<>]|&[a-z#0-9]+;/.test(l.t + l.s) && l.t.length > 0), s.now.map(l => l.t + ' | ' + l.s));
  for (const l of s.now) console.log('       ' + riyadh(l.at).slice(11) + '  ' + l.t + (l.s ? '  ·  ' + l.s : ''));

  // working it out: nothing of the person's changes, and the clock is where it was
  let o = await t.page.evaluate(() => { const doc = JSON.stringify(A), h = new Date().getHours(), c0 = Date.now(), p0 = performance.now(); const made = window.__widget.snap();
    return { same: doc === JSON.stringify(A), hour: [h, new Date().getHours()], drift: Math.round((Date.now() - c0) - (performance.now() - p0)), ms: Math.round(performance.now() - p0), n: made.now.length }; });
  ok('working it out changes nothing in the person\'s document', o.same, o);
  ok('and leaves the clock where it was', o.hour[0] === o.hour[1] && Math.abs(o.drift) < 50, o);
  ok('it is quick (under a fifth of a second)', o.ms < 200, o);

  // nothing of money, and nothing the Health app holds (it is linked here, and holds 6213 steps, 7.3 hours, 81.3 kg)
  o = await t.page.evaluate(() => ({ linked: !!(window.__health && window.__health.on), steps: td().steps, sleep: td().sleep, weight: td().weight }));
  const text = JSON.stringify(s);
  ok('the Health app is linked and the page shows its numbers', o.linked && o.steps === 6213 && o.sleep === 7.3 && o.weight === 81.3, o);
  ok('none of them is in what the widgets get', !/6213|7\.3|81\.3|خطو|نوم|وزن/.test(text), text.match(/.{0,20}(6213|7\.3|81\.3|خطو|نوم|وزن).{0,20}/));
  ok('and nothing of money', !/ريال|مصروف|رصيد|راتب/.test(text));

  // 2. something is logged: the widgets are told, and the ring is the summary's again
  let handed = t.widget.handed;
  await t.page.evaluate(() => change(() => { const d = td(); d.protein = (d.protein || 0) + 62; d.kcal = (d.kcal || 0) + 540; (d.items = d.items || []).push({ meal: 'l', name: 'كبسة دجاج', kcal: 540, protein: 62 }); }, 'x'));
  await t.page.waitForTimeout(2300);
  s = t.widget.last; p = await summary(t);
  ok('a meal logged is handed over within two seconds', t.widget.handed === handed + 1, { before: handed, after: t.widget.handed });
  ok('the food ring moved, as the summary\'s did', s.rings.food > 0 && JSON.stringify(s.rings) === JSON.stringify(p.rings), { handed: s.rings, drawn: p.rings });
  ok('lunch is logged, so the line no longer asks about it', s.now[0].t === p.card[0] && !s.now.some(l => l.t === 'تغدّيت؟'), s.now.map(l => l.t));
  handed = t.widget.handed;
  await t.page.evaluate(() => { save(); save(); }); await t.page.waitForTimeout(2300);
  ok('a save that changes nothing is not handed over again', t.widget.handed === handed, { before: handed, after: t.widget.handed });

  // prayer times switched off in the profile, and on again
  await t.page.evaluate(() => change(() => { P().salah = false; }, 'x')); await t.page.waitForTimeout(2300);
  ok('prayer times switched off: the widgets are told, and get no times', t.widget.last.salah === false && t.widget.last.prayers.length === 0, { salah: t.widget.last.salah, n: t.widget.last.prayers.length });
  await t.page.evaluate(() => change(() => { P().salah = true; }, 'x')); await t.page.waitForTimeout(2300);
  ok('and switched on again: the times are back', t.widget.last.salah === true && t.widget.last.prayers.length === 80);
  ok('a person\'s own app: no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  const lunchLogged = t.widget.last;
  await t.close();

  // 3. the lines for later today are what the summary really shows then: the same person, opened at those hours
  for (const hm of ['18:30', '23:40']) {
    t = await person(at(hm));
    await t.goto('11-today'); await t.page.waitForTimeout(600);
    await t.page.evaluate(() => change(() => { const d = td(); d.protein = (d.protein || 0) + 62; d.kcal = (d.kcal || 0) + 540; (d.items = d.items || []).push({ meal: 'l', name: 'كبسة دجاج', kcal: 540, protein: 62 }); }, 'x'));
    await t.page.waitForTimeout(700);
    p = await summary(t);
    const l = lineAt(lunchLogged, Date.parse(at(hm)));
    ok(`the line handed over for ${hm} is the card the app shows at ${hm}`, l.t === p.card[0] && l.s === p.card[1], { handed: [l.t, l.s], card: p.card });
    ok(`${hm}: no page errors`, t.errs.length === 0, t.errs.slice(0, 4));
    await t.close();
  }

  // 3b. the small widget has one line for the card's title: a card that greets is handed over without its greeting
  t = await open({ real: true, now: at('08:10') });
  await t.goto('11-today'); await t.page.waitForTimeout(2300);
  s = t.widget.last; p = await summary(t);
  ok('in the morning the card greets, and the widget\'s line is the question alone', p.card[0] === 'صباح الخير! كم نمت البارحة؟' && s.now[0].t === 'كم نمت البارحة؟' && s.now[0].s === p.card[1], { card: p.card, line: s.now[0] });
  ok('08:10: no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // 4. the test link's example data has widgets too
  t = await open({ now: at('14:23') });
  await t.goto('11-today'); await t.page.waitForTimeout(2300);
  s = t.widget.last; p = await summary(t);
  ok('the example data is handed over as well, with the summary\'s rings', !!s && s.set === true && JSON.stringify(s.rings) === JSON.stringify(p.rings) && s.now[0].t === p.card[0], s && { handed: s.rings, drawn: p.rings, line: s.now[0], card: p.card });
  ok('the test link: no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  console.log(bad ? `${bad} FAILED` : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
