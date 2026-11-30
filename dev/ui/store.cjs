// The plans (app/proto.js section 3, app/shim.js, PhoneStore.swift), checked in local Chromium with a stand-in for the
// phone that holds the plan the way the phone does: Apple's signed record of the purchase (made here by dev/server.mjs)
// stays with the phone and goes to the server with every note; the page is only told which plan the person is on.
// node dev/ui/store.cjs        Needs Playwright and dev/server.mjs. Exits 1 if any line fails.
const { open } = require('./lib.cjs');
let bad = 0;
const ok = (what, pass, more) => { console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || more === undefined ? '' : '  ' + JSON.stringify(more))); if (!pass) bad++; };
const count = (t, name, from = 0) => t.calls.slice(from).filter(c => c === name || c.startsWith(name + ' ')).length;
const until = async (f, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { if (await f()) return true; await new Promise(r => setTimeout(r, 100)); } return false; };
// what the page knows about the plan, and what it shows
const state = t => t.page.evaluate(() => { const q = window.__dabbir.quota(), sb = document.querySelector('#sheetBody'), on = !!document.querySelector('.sheet.on'); window.__meter();
  return { tier: q.tier, left: q.left, limit: q.limit, meter: (document.querySelector('#aiMeter') || {}).textContent || '', view,
    said: document.querySelector('#toast').classList.contains('show') ? document.querySelector('#toastMsg').textContent : '',
    sheet: on, title: on ? (sb.querySelector('h3 span') || {}).textContent || '' : '', line: on ? (sb.querySelector('p.hint') || {}).textContent || '' : '',
    plans: on ? [...sb.querySelectorAll('[data-plan]')].map(b => b.dataset.plan + (b.classList.contains('on') ? '*' : '')) : [],
    buy: on && sb.querySelector('[data-buy]') ? sb.querySelector('[data-buy]').textContent + (sb.querySelector('[data-buy]').disabled ? ' (off)' : '') : '',
    standIn: on && /نموذج تجريبي/.test(sb.textContent), locked: !!document.querySelector('#mBody [data-pro]'),
    stored: JSON.parse(localStorage.getItem('dabbir.plan.v1') || '{}') }; });
const quiet = t => t.page.evaluate(() => { document.querySelector('#toast').classList.remove('show'); });
const tab = (t, name) => t.page.evaluate(async h => { if (document.querySelector('.sheet.on')) sheet(false); location.hash = '#' + h; await W(350); }, name);
const note = async (t, text) => { await tab(t, 'today'); await t.page.evaluate(x => { smartSubmit(x); }, text); };
const press = async (t, sel, wait = 450) => { await quiet(t); await t.page.evaluate(s => C('#sheetBody ' + s), sel); await t.page.waitForTimeout(wait); return state(t); };
// what the page says once the note has been answered ("نرتبها…" is said while it is away)
const told = t => until(async () => { const x = (await state(t)).said; return x !== '' && x !== 'نرتبها…'; }, 6000);
// the question "احذف حسابي وكل بياناتي" asks before anything is deleted
const wipeAsks = t => t.page.evaluate(async () => { openProfile(); await W(450); C('#wipe'); await W(400); const said = (document.querySelector('#sheetBody p') || {}).textContent || ''; sheet(false); await W(300); return said; });
const FREE = n => new RegExp('^باقي لك ' + n + ' من 10 ملاحظات ذكية مجانية$'), PAID = (name, n, of) => new RegExp('^' + name + ': باقي لك ' + n + ' من ' + of + ' ملاحظة ذكية هالشهر$');

(async () => {
  // 1. a person's own app: free, and the money tab opens the plans
  const answers = {}; let srv = null, found = null;
  let t = await open({ real: true, signIn: true, store: true, buyAnswer: n => answers[n], restoreFinds: () => found,
    api: m => srv && m.path === 'note' ? { status: 429, body: JSON.stringify({ error: 'خلصت', code: 'quota', quota: srv }) } : null });
  await t.goto('11-today');
  let s = await state(t);
  ok('a new person is on the free plan, and the phone was asked for the plan as the app opened', s.tier === 'free' && FREE(10).test(s.meter) && count(t, 'plan') >= 1 && t.store.bought === 0, { tier: s.tier, meter: s.meter, plan: count(t, 'plan') });
  await tab(t, 'money'); s = await state(t);
  ok('the money tab is locked on the free plan', s.locked, s.view);
  await t.page.evaluate(async () => { C('#mBody [data-pro]'); await W(450); }); s = await state(t);
  ok('its button opens the plans: Pro and Plus, Pro picked, as approved', s.sheet && s.title === 'خطط دبّر' && s.plans.join() === 'pro*,plus' && s.buy === 'اشترك في Pro', { title: s.title, plans: s.plans, buy: s.buy });

  // 2. the button asks the phone, and the phone shows Apple's sheet. The person closes it
  answers[1] = { ok: false, code: 'canceled' };
  s = await press(t, '[data-buy]');
  ok('"اشترك في Pro" asks the phone for Pro, and no stand-in sheet is drawn', t.store.bought === 1 && count(t, 'buy pro') === 1 && !s.standIn && s.title === 'خطط دبّر', { bought: t.store.bought, calls: t.calls.slice(-3), title: s.title });
  ok('closed Apple\'s sheet: nothing is said, the plans are still there and the button can be pressed again', s.sheet && s.said === '' && s.tier === 'free' && s.buy === 'اشترك في Pro', { said: s.said, buy: s.buy });
  answers[2] = { ok: false, code: 'pending' }; s = await press(t, '[data-buy]');
  ok('the payment waits for someone\'s approval: it says so, and the plan stays free', s.said === 'الدفع ينتظر الموافقة. نفعّل اشتراكك أول ما يتم' && s.tier === 'free' && s.sheet, s.said);
  answers[3] = { ok: false, code: 'unavailable' }; s = await press(t, '[data-buy]');
  ok('the App Store does not offer the plan: it says so', s.said === 'الاشتراك مو متوفر الحين. جرّب بعد شوي' && s.tier === 'free' && s.sheet, s.said);
  answers[4] = { ok: false, code: 'failed' }; s = await press(t, '[data-buy]');
  ok('the purchase failed: it says to try again', s.said === 'ما تم الاشتراك. جرّب مرة ثانية' && s.tier === 'free' && s.sheet, s.said);
  s = await press(t, '[data-plan="plus"]', 250);
  ok('picking Plus changes the button', s.plans.join() === 'pro,plus*' && s.buy === 'اشترك في Plus', { plans: s.plans, buy: s.buy });
  await press(t, '[data-plan="pro"]', 250);

  // 3. bought: two quick presses are one question, and the person is on Pro
  answers[5] = new Promise(r => setTimeout(r, 700)); // Apple's sheet is up for a moment, then the purchase goes through
  await quiet(t);
  const mid = await t.page.evaluate(async () => { C('#sheetBody [data-buy]'); await W(60); const b = document.querySelector('#sheetBody [data-buy]'), off = b.disabled; C('#sheetBody [data-buy]'); b.disabled = false; b.click(); await W(60); return off; });
  await until(async () => (await state(t)).tier === 'pro'); await t.page.waitForTimeout(500);
  s = await state(t);
  ok('while Apple\'s sheet is up the button is off, and pressing again asks nothing more', mid === true && t.store.bought === 5 && count(t, 'buy') === 5, { mid, bought: t.store.bought });
  ok('bought: it says "صرت Pro، حيّاك" and the plans close', s.tier === 'pro' && s.said === 'صرت Pro، حيّاك' && !s.sheet, { tier: s.tier, said: s.said, sheet: s.sheet });
  ok('the money tab is open to them at once', s.view === 'money' && !s.locked, { view: s.view, locked: s.locked });
  await tab(t, 'today'); s = await state(t);
  ok('the count under the box is Pro\'s: 300 of 300 this month', PAID('Pro', 300, 300).test(s.meter), s.meter);
  const hidden = async () => { const all = await t.page.evaluate(() => document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage)); return !!t.store.proof && !all.includes(t.store.proof) && !all.includes(t.store.proof.split('.')[2]); };
  ok('Apple\'s signed record of the purchase is with the phone: nothing of it is in the page or its storage', await hidden());

  // 4. a note from a person on Pro: the phone adds the record, and the server counts it on Pro
  let from = t.calls.length;
  await note(t, 'شريت قهوة بـ18'); await until(async () => count(t, 'api note', from) === 1 && /299/.test((await state(t)).meter));
  s = await state(t);
  ok('a note is answered and counted on Pro by the server (299 of 300 left)', PAID('Pro', 299, 300).test(s.meter) && s.stored.srv && s.stored.srv.tier === 'pro' && s.stored.srv.left === 299 && s.stored.srv.until > Date.now(), { meter: s.meter, srv: s.stored.srv });
  ok('the record is still not in the page', await hidden());
  await t.page.evaluate(() => { if (document.querySelector('.sheet.on')) sheet(false); });

  // 5. opened again, and with the page's storage emptied
  from = t.calls.length; await t.again(); await t.page.waitForTimeout(700); s = await state(t);
  ok('opened again: the phone is asked for the plan, and it is Pro with 299 left', count(t, 'plan', from) === 1 && s.tier === 'pro' && PAID('Pro', 299, 300).test(s.meter), { plan: count(t, 'plan', from), meter: s.meter });
  await t.again({ lost: true }); await t.page.waitForTimeout(700); s = await state(t);
  ok('the page\'s storage was emptied: still Pro with 299 left', s.tier === 'pro' && PAID('Pro', 299, 300).test(s.meter), s.meter);

  // 6. the server says Pro's month is used up, then Apple takes the next payment
  srv = { tier: 'pro', limit: 300, used: 300, left: 0, resets: Date.now() + 20 * 864e5 }; from = t.calls.length;
  await quiet(t); await note(t, 'شريت قهوة بـ18'); await told(t);
  s = await state(t);
  ok('Pro used up, says the server: "ترجع مع التجديد", no plans to buy, and the count shows 0', s.said === 'خلصت ملاحظاتك لهالشهر، وترجع مع التجديد' && !s.sheet && PAID('Pro', 0, 300).test(s.meter), { said: s.said, sheet: s.sheet, meter: s.meter });
  srv = null; const before = t.store.since;
  await t.store.renew(); await t.page.waitForTimeout(300); s = await state(t);
  ok('Apple took the next payment: a new month of notes at once (300 of 300), though the app stayed open', t.store.since > before && s.tier === 'pro' && PAID('Pro', 300, 300).test(s.meter) && !s.stored.srv, { meter: s.meter, srv: s.stored.srv });
  from = t.calls.length; await note(t, 'شريت قهوة بـ18'); await until(async () => count(t, 'api note', from) === 1 && /299/.test((await state(t)).meter));
  s = await state(t);
  ok('and the server counts the new month from its start (299 of 300)', PAID('Pro', 299, 300).test(s.meter) && s.stored.srv && s.stored.srv.left === 299, { meter: s.meter, srv: s.stored.srv });
  await t.page.evaluate(() => { if (document.querySelector('.sheet.on')) sheet(false); });

  // 7. the server counted another plan than the phone knows
  srv = { tier: 'free', limit: 10, used: 10, left: 0, resets: null }; from = t.calls.length;
  await quiet(t); await note(t, 'شريت قهوة بـ18'); await told(t);
  s = await state(t);
  ok('the server did not take the record: the phone is asked again, and the page says it could not check, with no plans to buy', count(t, 'plan', from) === 1 && s.said === 'ما قدرنا نتأكد من اشتراكك الحين. جرّب بعد شوي' && !s.sheet && s.tier === 'pro', { plan: count(t, 'plan', from), said: s.said, sheet: s.sheet });
  await t.store.quietly('free'); from = t.calls.length;
  await quiet(t); await note(t, 'شريت قهوة بـ18'); await until(async () => (await state(t)).sheet, 5000); await t.page.waitForTimeout(300);
  s = await state(t);
  ok('the subscription had ended and the phone had not said yet: asked again, the page is free and offers the plans', count(t, 'plan', from) === 1 && s.tier === 'free' && s.sheet && s.title === 'خطط دبّر' && s.line.startsWith('خلصت ملاحظاتك الذكية المجانية') && s.plans.join() === 'pro*,plus', { tier: s.tier, title: s.title, line: s.line, plans: s.plans });
  srv = null;

  // 8. restore
  s = await press(t, '[data-restore]');
  ok('"استرجع اشتراكي" asks the phone; nothing found is said as approved', t.store.restored === 1 && count(t, 'restore') === 1 && s.said === 'ما لقينا اشتراك على حسابك في Apple' && s.sheet && s.tier === 'free', { restored: t.store.restored, said: s.said });
  found = 'plus'; s = await press(t, '[data-restore]', 700);
  ok('a subscription found: the person is on Plus, it says so and the plans close', t.store.restored === 2 && s.tier === 'plus' && s.said === 'رجّعنا اشتراكك Plus، حيّاك' && !s.sheet, { tier: s.tier, said: s.said, sheet: s.sheet });
  await tab(t, 'today'); s = await state(t);
  ok('the count is Plus\'s: 100 of 100 this month', PAID('Plus', 100, 100).test(s.meter), s.meter);

  // 9. Plus used up: only Pro is offered, and buying it is an upgrade
  await t.page.evaluate(() => { const q = JSON.parse(localStorage.getItem('dabbir.plan.v1')); q.n = 100; localStorage.setItem('dabbir.plan.v1', JSON.stringify(q)); });
  from = t.calls.length; await quiet(t); await note(t, 'شريت قهوة بـ18'); await until(async () => (await state(t)).sheet, 5000); await t.page.waitForTimeout(300);
  s = await state(t);
  ok('Plus used up: the note is not sent, and the plans offer Pro alone', count(t, 'api note', from) === 0 && s.sheet && s.plans.join() === 'pro*' && s.line.startsWith('خلصت ملاحظاتك لهالشهر. رقّ لـ Pro') && s.buy === 'اشترك في Pro', { calls: t.calls.slice(from), plans: s.plans, line: s.line });
  s = await press(t, '[data-restore]');
  ok('restore there finds the Plus they have, and says it is running', s.said === 'اشتراكك Plus شغّال' && s.sheet && s.tier === 'plus', s.said);
  s = await press(t, '[data-buy]', 700);
  ok('the upgrade: on Pro, with Pro\'s 300 notes', s.tier === 'pro' && s.said === 'صرت Pro، حيّاك' && !s.sheet && PAID('Pro', 300, 300).test(s.meter) && count(t, 'buy pro') === 6, { tier: s.tier, said: s.said, meter: s.meter });

  // 10. the subscription ends while the money tab is showing
  await tab(t, 'money'); s = await state(t);
  ok('on Pro the money tab is open', !s.locked && s.view === 'money');
  await t.store.end(); await t.page.waitForTimeout(300); s = await state(t);
  ok('Apple says the subscription ended: the page is free again and the money tab locks', s.tier === 'free' && s.locked, { tier: s.tier, locked: s.locked });
  await tab(t, 'today'); s = await state(t);
  ok('the free count is the one they had before: 10 of 10, none of it used on the paid plans', FREE(10).test(s.meter), s.meter);
  from = t.calls.length; await note(t, 'شريت قهوة بـ18'); await until(async () => count(t, 'api note', from) === 1 && /9 من 10/.test((await state(t)).meter));
  s = await state(t);
  ok('a free note is counted by the server on the account (9 of 10)', FREE(9).test(s.meter) && s.stored.srv && s.stored.srv.tier === 'free', { meter: s.meter, srv: s.stored.srv });

  // 11. a count the server gave for a paid month that has ended is not believed
  const left = await t.page.evaluate(() => { const q = JSON.parse(localStorage.getItem('dabbir.plan.v1')); const was = JSON.stringify(q);
    Object.assign(q, { tier: 'pro', m: 's1', n: 0, srv: { tier: 'pro', left: 0, until: Date.now() - 1000 } }); localStorage.setItem('dabbir.plan.v1', JSON.stringify(q));
    const out = window.__dabbir.quota().left; localStorage.setItem('dabbir.plan.v1', was); return out; });
  ok('a server count from a month that has ended is dropped', left === 300, left);
  ok('no page errors', t.errs.length === 0, t.errs);
  await t.close();

  // 12. a person who already has Pro on their Apple account sets the app up on a new phone
  t = await open({ real: true, signIn: true, store: true, storeHas: 'pro' });
  await t.goto('11-today'); s = await state(t);
  ok('a new phone, Pro already on the Apple account: Pro from the first day, with nothing pressed', s.tier === 'pro' && PAID('Pro', 300, 300).test(s.meter) && t.store.bought === 0 && t.store.restored === 0, { tier: s.tier, meter: s.meter });
  await tab(t, 'money'); s = await state(t);
  ok('and the money tab is open', !s.locked);
  let asked = await wipeAsks(t);
  ok('deleting the account on Pro: the question says the subscription is not cancelled with it, and where to cancel', asked.includes('نحذف حسابك') && asked.includes('واشتراكك ما ينلغي بحذف الحساب: الغِه من إعدادات الجوال.'), asked);
  await t.store.end(); await t.page.waitForTimeout(300); asked = await wipeAsks(t);
  ok('on the free plan the question says nothing about a subscription', asked.includes('نحذف حسابك') && !asked.includes('اشتراك'), asked);
  ok('no page errors', t.errs.length === 0, t.errs);
  await t.close();

  // 13. the test link: the screens' own sheet stands in for Apple's, and the phone is asked nothing
  let said429 = null;
  t = await open({ api: m => said429 && m.path === 'note' ? { status: 429, body: JSON.stringify({ error: 'خلصت', code: 'quota', quota: said429 }) } : null });
  await t.goto('11-today'); await t.page.evaluate(async () => { window.__paywall('money'); await W(400); });
  s = await press(t, '[data-restore]');
  ok('the test link: restore answers as approved, without the phone', s.said === 'ما لقينا اشتراك على حسابك في Apple' && count(t, 'restore') === 0, s.said);
  s = await press(t, '[data-buy]');
  ok('the test link: the stand-in sheet says nothing is paid', s.standIn && s.title === 'App Store' && count(t, 'buy') === 0, { standIn: s.standIn, title: s.title });
  s = await press(t, '[data-paid]');
  ok('the test link: "تأكيد" makes the tester Pro, as approved', s.tier === 'pro' && s.said === 'صرت Pro، حيّاك' && !s.sheet && count(t, 'plan') === 0, { tier: s.tier, said: s.said });
  said429 = { tier: 'free', limit: 10, used: 10, left: 0, resets: null };
  await quiet(t); await note(t, 'شريت قهوة بـ18'); await told(t); s = await state(t);
  ok('the test link: the server counts free notes only, and the page says so', s.said === 'وضع التجربة: السيرفر يعدّ لك ملاحظات المجاني بس' && s.tier === 'pro', s.said);
  ok('no page errors', t.errs.length === 0, t.errs);
  await t.close();

  // 14. the artifact
  t = await open({ artifact: true });
  await t.goto('11-today'); await t.page.evaluate(async () => { window.__paywall('money'); await W(400); });
  s = await press(t, '[data-buy]');
  const art = await t.page.evaluate(() => ({ store: typeof window.__phoneStore, plan: typeof window.__plan }));
  ok('the artifact: the stand-in sheet, as approved', art.store === 'undefined' && art.plan === 'undefined' && s.standIn && s.title === 'App Store', { ...art, standIn: s.standIn });
  s = await press(t, '[data-paid]');
  ok('the artifact: "تأكيد" makes the viewer Pro', s.tier === 'pro' && s.said === 'صرت Pro، حيّاك', { tier: s.tier, said: s.said });
  await t.close();

  console.log(bad ? bad + ' FAILED' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('broke:', e); process.exit(1); });
