// The account (app/proto.js section 9, PhoneAccount.swift), checked in local Chromium with a stand-in for the phone
// that signs in at the local server (dev/server.mjs) the way the phone does: Apple's signed answer for a session,
// which the phone keeps and the page never sees. The account comes with the AI (app/build.py section 3): the last
// two parts are a person who goes on without it, who is asked nothing until the day they start the AI from the
// profile, and who has no account to delete before that.
// node dev/ui/account.cjs        Needs Playwright and dev/server.mjs. Exits 1 if any line fails.
const { open } = require('./lib.cjs');
let bad = 0;
const ok = (what, pass, more) => { console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || more === undefined ? '' : '  ' + JSON.stringify(more))); if (!pass) bad++; };
const count = (t, name, from = 0) => t.calls.slice(from).filter(c => c === name || c.startsWith(name + ' ')).length;
// what the page knows about the account, and where it stands
const state = t => t.page.evaluate(() => ({ me: !!ME, token: TOKEN, step: obStep, setup: !document.querySelector('#ob').hidden, onboarded: !!(A && A.onboarded),
  login: !!document.querySelector('#ob [data-login="apple"]'), name: (document.querySelector('#obName') || {}).value, said: document.querySelector('#toast').classList.contains('show') ? document.querySelector('#toastMsg').textContent : '',
  consent: !!document.querySelector('#ob [data-consok]'), stored: JSON.stringify(localStorage), meter: (document.querySelector('#aiMeter') || {}).textContent || '' }));
const profile = t => t.page.evaluate(async () => { openProfile(); await W(500);
  const out = { card: !!document.querySelector('#sheetBody [data-login="apple"]'), cardText: (document.querySelector('#sheetBody .card b') || {}).textContent || '', wipe: (document.querySelector('#wipe') || {}).textContent || '', logout: !!document.querySelector('#logout'), sync: !!document.querySelector('#syncNow') };
  return out; });
const note = async (t, text) => { await t.page.evaluate(x => { if (document.querySelector('.sheet.on')) sheet(false); location.hash = '#today'; smartSubmit(x); }, text); };
const until = async (f, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { if (await f()) return true; await new Promise(r => setTimeout(r, 100)); } return false; };

(async () => {
  // 1. setup: the button on the first step asks the phone, and the phone asks Apple
  const answers = {}; let offline = false, revoked; // revoked: what the server says of Apple when an account is deleted
  let t = await open({ real: true, signIn: true, signInAnswer: n => answers[n], revoked: () => revoked, api: m => offline && m.path === 'account' ? { status: 503, body: '{"error":"ما فيه نت. جرّب بعد شوي"}' } : null });
  await t.goto('02-welcome');
  let s = await state(t);
  ok('before the button: the first step offers Apple, and the phone has asked nothing', s.setup && s.step === 0 && s.login && !s.me && t.account.asked === 0 && count(t, 'signIn') === 0, s);
  await t.page.evaluate(() => C('#ob [data-login="apple"]')); await until(() => t.page.evaluate(() => obStep === 1));
  s = await state(t);
  ok('the phone asked Apple once, and setup goes on to the name', t.account.asked === 1 && t.account.signedIn && s.step === 1 && s.me, { asked: t.account.asked, step: s.step, me: s.me });
  ok('the name Apple gave is already in the field', s.name === 'علي', s.name);
  ok('it says so', s.said === 'دخلت بحساب Apple', s.said);
  const first = t.account.session;
  const hidden = async () => { const html = await t.page.evaluate(() => document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + String(TOKEN) + JSON.stringify(ME)); return !!t.account.session && !html.includes(t.account.session); };
  ok('the session is with the phone: nothing of it is in the page or its storage', await hidden() && s.token === null, { token: s.token });

  // 2. the rest of setup, and the profile of a person who is signed in
  await t.goto('11-today'); // (the journey's own press on the Apple button finds none: the step is past it)
  s = await state(t);
  ok('setup ends on the first day, and the phone was not asked again', s.onboarded && !s.setup && t.account.asked === 1, { onboarded: s.onboarded, asked: t.account.asked });
  let p = await profile(t);
  ok('the profile has no card about an account, no sign-out and no sync row', !p.card && !p.logout && !p.sync, p);
  ok('its last button deletes the account with the data, and says so', p.wipe === 'احذف حسابي وكل بياناتي', p.wipe);

  // 3. a note from a person who is signed in: the server counts it on their account
  let from = t.calls.length;
  await note(t, 'شريت قهوة بـ18'); await until(async () => count(t, 'api note', from) === 1 && (await state(t)).meter.includes('9'));
  s = await state(t);
  ok('a note is answered, and the meter shows the server\'s count for this account (9 of 10 left)', count(t, 'api note', from) === 1 && /باقي لك 9 من 10/.test(s.meter), s.meter);
  ok('the session is still not in the page', await hidden());

  // 4. opened again: the phone is still signed in, nobody is asked
  await t.again(); await t.page.waitForTimeout(600);
  s = await state(t); p = await profile(t);
  ok('opened again: signed in, straight to the day, no question and no card', s.me && s.onboarded && !s.setup && t.account.asked === 1 && !p.card, { me: s.me, asked: t.account.asked, card: p.card });
  await t.page.evaluate(() => sheet(false));

  // 5. the session ran out on the server (they last six months): the phone asks Apple again and the note goes through
  await t.account.expire(); from = t.calls.length;
  await note(t, 'شريت قهوة بـ18'); await until(() => count(t, 'api note', from) === 2);
  await until(async () => (await state(t)).meter.includes('8'));
  s = await state(t);
  ok('a note after the session ran out: refused, the phone asks Apple, the same note is sent again', t.calls.slice(from).filter(c => c === 'api note' || c === 'signIn').join(' > ') === 'api note > signIn > api note' && t.account.asked === 2, t.calls.slice(from));
  ok('it is answered and counted once (8 of 10 left)', /باقي لك 8 من 10/.test(s.meter) && s.me, s.meter);
  ok('the phone holds a new session', !!t.account.session && t.account.session !== first);

  // 6. asked again, the person closes Apple's sheet: the note is not sent, and the profile offers the button
  await t.page.evaluate(() => { if (document.querySelector('.sheet.on')) sheet(false); });
  await t.account.expire(); answers[3] = { ok: false, code: 'canceled' }; from = t.calls.length;
  await note(t, 'شريت قهوة بـ18'); await until(() => count(t, 'signIn', from) === 1); await t.page.waitForTimeout(900);
  s = await state(t);
  ok('the sheet closed: the note was sent once and not again, and the person is signed out', count(t, 'api note', from) === 1 && !s.me && !t.account.signedIn && /باقي لك 8 من 10/.test(s.meter), { calls: t.calls.slice(from), me: s.me, meter: s.meter });
  p = await profile(t);
  ok('the profile now offers "ادخل بحساب Apple"', p.card && p.cardText === 'ادخل بحساب Apple', p);
  await t.page.evaluate(() => C('#sheetBody [data-login="apple"]')); await until(() => t.account.signedIn); await t.page.waitForTimeout(700);
  p = await t.page.evaluate(() => ({ card: !!document.querySelector('#sheetBody [data-login="apple"]'), open: !!document.querySelector('.sheet.on'), me: !!ME, wipe: !!document.querySelector('#wipe') }));
  ok('its button signs in, and the card is gone from the profile', t.account.asked === 4 && p.me && p.open && p.wipe && !p.card, { asked: t.account.asked, ...p });

  // 7. deleting the account with no network: nothing is deleted, on the server or on the phone
  offline = true; from = t.calls.length;
  await t.page.evaluate(() => { C('#wipe'); }); await t.page.waitForTimeout(400);
  const asked = await t.page.evaluate(() => (document.querySelector('#sheetBody p') || {}).textContent || '');
  ok('the question says the account goes too, and that it cannot be undone', asked.includes('نحذف حسابك') && asked.includes('ما نقدر نرجّعها'), asked);
  await t.page.evaluate(() => { C('#cfOk'); }); await until(() => count(t, 'api account', from) === 1); await t.page.waitForTimeout(500);
  s = await state(t);
  const btn = await t.page.evaluate(() => { const b = document.querySelector('#cfOk'); return b ? { disabled: b.disabled } : null; });
  ok('offline: it says so, the data and the account stay, and the button can be pressed again', s.onboarded && s.me && t.account.signedIn && s.said.startsWith('ما قدرنا نحذف حسابك') && btn && !btn.disabled && !!t.kept['dabbir.v1'], { said: s.said, btn, onboarded: s.onboarded });

  ok('the question also says Apple will ask once', asked.includes('Apple'), asked);

  // 8. deleting the account: the server first, then the phone. As the request goes the phone asks Apple once more,
  //    for a one-time code the server uses to tell Apple to forget the sign-in. Here Apple does not confirm (as today,
  //    with no key on the server yet): the account and the data go all the same, and the person is shown the by-hand
  //    way before the app starts over.
  offline = false; revoked = false; from = t.calls.length; const last = t.account.session;
  await t.page.evaluate(() => { C('#cfOk'); }); await until(() => t.page.evaluate(() => !!document.querySelector('#byHandOk')));
  const hand = await t.page.evaluate(() => ({ title: document.querySelector('#sheetBody h3').textContent, text: document.querySelector('#sheetBody p').textContent, stored: JSON.stringify(localStorage) }));
  ok('the phone asked Apple once more, and its code went with the request', t.account.deleteAsked === 1 && !!t.account.deleteCode, { asked: t.account.deleteAsked, code: t.account.deleteCode });
  ok('Apple did not confirm: the person is told the account is deleted, and where to remove Dabbir by hand, in the words of Apple\'s own page',
    hand.title.includes('انحذف حسابك') && hand.text.includes('الإعدادات') && hand.text.includes('«تسجيل الدخول باستخدام Apple»') && hand.text.includes('حذف'), hand);
  ok('by then nothing of the person is left on the phone', !/dabbir\.v1"|proto\.consent"/.test(hand.stored) && t.kept['dabbir.v1'] === null && t.kept['dabbir.proto.consent'] === null && !t.account.signedIn, { stored: hand.stored.slice(0, 160) });
  await Promise.all([t.page.waitForNavigation({ timeout: 15000 }).catch(() => {}), t.page.evaluate(() => { setTimeout(() => C('#byHandOk'), 50); })]);
  await t.page.waitForTimeout(1800);
  s = await state(t);
  const gone = await (await fetch('http://localhost:8788/api/note', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + last }, body: '{"text":"x"}' })).status;
  ok('the account is deleted on the server: its session is refused', count(t, 'api account', from) === 1 && gone === 401, { calls: t.calls.slice(from), gone });
  ok('the phone is signed out and holds no copy of the data or of the consent', !t.account.signedIn && t.kept['dabbir.v1'] === null && t.kept['dabbir.proto.consent'] === null, { signedIn: t.account.signedIn, kept: Object.keys(t.kept).filter(k => t.kept[k]) });
  ok('the app starts over at the consent page, with nothing of the person in the page', s.setup && s.consent && !s.onboarded && !s.me && !/dabbir\.v1"|proto\.consent"/.test(s.stored), { setup: s.setup, consent: s.consent, stored: s.stored.slice(0, 200) });
  ok('no page errors', t.errs.length === 0, t.errs);
  await t.close();

  // 8b. Apple confirms (the server has the developer account's key): nothing more is asked of the person
  // 8c. the person closes Apple's sheet: no code goes, the account is deleted all the same, and the by-hand way shows
  for (const [name, o, want] of [['Apple confirmed', { revoked: true }, { hand: false, code: true }], ['Apple\'s sheet closed', { revoked: false, deleteCode: null }, { hand: true, code: false }]]) {
    t = await open({ real: true, signIn: true, ...o });
    await t.goto('11-today'); await t.run(`openProfile(); await W(700); C('#wipe'); await W(400);`);
    const was = t.account.session;
    await t.page.evaluate(() => { C('#cfOk'); }); await until(() => !t.account.signedIn); await t.page.waitForTimeout(900);
    const shown = await t.page.evaluate(() => !!document.querySelector('#byHandOk')).catch(() => false);
    ok(name + ': the phone asked Apple once, and ' + (want.code ? 'its code went with the request' : 'no code went'), t.account.deleteAsked === 1 && !!t.account.deleteCode === want.code, { asked: t.account.deleteAsked, code: t.account.deleteCode });
    ok(name + ': ' + (want.hand ? 'the by-hand way is shown' : 'the app starts over at once, with nothing more to do'), shown === want.hand, { shown });
    if (shown) { await Promise.all([t.page.waitForNavigation({ timeout: 15000 }).catch(() => {}), t.page.evaluate(() => { setTimeout(() => C('#byHandOk'), 50); })]); await t.page.waitForTimeout(1200); }
    s = await state(t);
    const refused = await (await fetch('http://localhost:8788/api/note', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + was }, body: '{"text":"x"}' })).status;
    ok(name + ': the account is deleted and the app is at the consent page', refused === 401 && s.setup && s.consent && !s.onboarded && !s.me && t.kept['dabbir.v1'] === null, { refused, setup: s.setup, consent: s.consent });
    ok(name + ': no page errors', t.errs.length === 0, t.errs);
    await t.close();
  }

  // 9. at the first step the person closes Apple's sheet, the phone is offline, Apple or the server refuses
  const said = { 1: { ok: false, code: 'canceled' }, 2: { ok: false, code: 'offline' }, 3: { ok: false, code: 'failed' }, 4: { ok: false, code: 'server' } };
  t = await open({ real: true, signIn: true, signInAnswer: n => said[n] });
  await t.goto('02-welcome');
  const press = async () => { await t.page.evaluate(() => { document.querySelector('#toast').classList.remove('show'); C('#ob [data-login="apple"]'); }); await t.page.waitForTimeout(500); return state(t); };
  s = await press();
  ok('closed Apple\'s sheet: still on the first step, nothing is said, the button is there to press again', s.step === 0 && s.login && !s.me && s.said === '', s);
  const go = await t.page.evaluate(() => { const b = document.querySelector('#ob [data-ob=next]'); return b ? b.disabled : null; });
  ok('setup cannot go on without signing in', go === true, go);
  s = await press(); ok('offline: it says there is no network', s.step === 0 && s.said === 'ما فيه نت. جرّب بعد شوي', s.said);
  s = await press(); ok('Apple could not: it says to try again', s.step === 0 && s.said === 'ما قدرنا ندخلك، جرّب مرة ثانية', s.said);
  s = await press(); ok('the server refused Apple\'s answer: it says to try again', s.step === 0 && !s.me && s.said === 'ما قدرنا ندخلك، جرّب مرة ثانية', s.said);
  // 10. signed in, then the app is closed before the end of setup
  s = await press();
  ok('the fifth press signs in', s.step === 1 && s.me && t.account.asked === 5, { step: s.step, asked: t.account.asked });
  await t.again(); await t.page.waitForTimeout(700);
  s = await state(t);
  const line = await t.page.evaluate(() => [...document.querySelectorAll('#ob .ohint')].map(e => e.textContent).join(' | '));
  ok('opened again before the end of setup: the first step knows the person is signed in and does not ask twice', s.setup && s.step === 0 && s.me && !s.login && line.includes('دخلت بحساب Apple') && t.account.asked === 5, { ...s, stored: undefined, line });
  ok('no page errors', t.errs.length === 0, t.errs);
  await t.close();

  // 11. Apple gives no name (it only does the first time): the field is empty and waits for one
  t = await open({ real: true, signIn: true, appleName: '' });
  await t.goto('02-welcome'); await t.page.evaluate(() => C('#ob [data-login="apple"]')); await until(() => t.page.evaluate(() => obStep === 1));
  s = await state(t);
  ok('no name from Apple: setup goes on and the name field is empty', s.step === 1 && s.me && !s.name, s.name);
  await t.close();

  // 12. the test link: the screens' own button stands in, and the phone is asked nothing
  t = await open({});
  await t.goto('03-about');
  s = await state(t);
  ok('the test link: the button stands in for Apple, the phone is not asked', s.step === 1 && s.me && count(t, 'signIn') === 0 && count(t, 'account') === 0 && t.account.asked === 0, { step: s.step, calls: t.calls });
  await t.goto('11-today'); p = await profile(t);
  ok('the test link: the profile is as approved ("احذف كل بياناتي", no card)', p.wipe === 'احذف كل بياناتي' && !p.card, p);
  await t.close();

  // 13. a person's own data with the stand-in (the simulator's walk of a new person's app): no card either
  t = await open({ real: true });
  await t.goto('11-today'); await t.again(); await t.page.waitForTimeout(500); p = await profile(t);
  ok('a person\'s own app without real sign-in: no card about an account after it is opened again', !p.card && p.wipe === 'احذف كل بياناتي', p);
  await t.close();

  // 14. the artifact
  t = await open({ artifact: true });
  await t.goto('03-about');
  s = await t.page.evaluate(() => ({ account: typeof window.__phoneAccount, apple: typeof window.__appleSignIn, step: obStep, me: !!ME }));
  ok('the artifact: its button stands in for Apple, as approved', s.account === 'undefined' && s.apple === 'undefined' && s.step === 1 && s.me, s);
  await t.close();

  // 15. the account comes with the AI. A person who leaves the AI tick off is not asked to sign in, at the first
  //     step or anywhere else, and the profile says nothing of an account
  const noAi = async o => { const x = await open({ real: true, signIn: true, ...o }); await x.goto('00-consent');
    await x.run(`C('[data-cons="1"]'); await W(250); C('[data-consok]'); await W(700);`); return x; };
  const cons = x => x.page.evaluate(() => localStorage.getItem('dabbir.proto.consent'));
  const asks = {};
  t = await noAi({ signInAnswer: n => asks[n] });
  s = await state(t);
  const start = await t.page.evaluate(() => { const b = document.querySelector('#ob [data-ob=next]'); return b ? { label: b.textContent.trim(), off: b.disabled } : null; });
  ok('without the AI: the first step has no Apple button, "ابدأ" is open, and the phone has asked nothing', s.setup && s.step === 0 && !s.login && !s.me && start && start.label === 'ابدأ' && !start.off && t.account.asked === 0 && count(t, 'signIn') === 0, { step: s.step, login: s.login, start, calls: t.calls });
  await t.run(`C('#ob [data-ob=next]'); await W(700);`);
  await t.goto('11-today'); // (the journey's steps up to the name find nothing to press: this person is past them)
  s = await state(t); p = await profile(t);
  ok('setup ends on the first day with nobody signed in and nothing asked of Apple', s.onboarded && !s.setup && !s.me && !t.account.signedIn && t.account.asked === 0, { onboarded: s.onboarded, me: s.me, asked: t.account.asked });
  ok('the profile offers no sign-in, and its last button only empties the phone', !p.card && p.wipe === 'احذف كل بياناتي', p);
  //     the day they start the AI, from the profile: the question says an account comes with it, and Apple is asked
  //     after the yes. The first time the person closes Apple's sheet: nothing changes.
  asks[1] = { ok: false, code: 'canceled' };
  await t.page.evaluate(() => { document.querySelector('#toast').classList.remove('show'); C('#aiRow'); }); await t.page.waitForTimeout(500);
  const q15 = await t.page.evaluate(() => (document.querySelector('#sheetBody p') || {}).textContent || '');
  ok('starting the AI asks first, and says it comes with signing in with Apple', /^تشغّل الذكاء الاصطناعي؟/.test(q15) && /وتدخل بحساب Apple، عشان نعدّ ملاحظاتك الذكية\.$/.test(q15) && t.account.asked === 0, q15);
  await t.page.evaluate(() => { C('#cfOk'); }); await until(() => t.account.asked === 1); await t.page.waitForTimeout(500);
  s = await state(t);
  let again15 = await t.page.evaluate(() => { const b = document.querySelector('#cfOk'); return b ? { off: b.disabled } : null; });
  ok('Apple\'s sheet closed: the AI stays stopped, nobody is signed in, nothing is said, and the yes can be pressed again', await cons(t) === 'noai' && !s.me && !t.account.signedIn && s.said === '' && again15 && !again15.off, { cons: await cons(t), me: s.me, said: s.said, again15 });
  from = t.calls.length;
  await t.page.evaluate(() => { C('#cfOk'); }); await until(() => t.account.signedIn); await t.page.waitForTimeout(700);
  s = await state(t);
  const row15 = await t.page.evaluate(() => { const r = document.querySelector('#aiRow'); return { line: r ? r.querySelector('.tx span').textContent : null, wipe: (document.querySelector('#wipe') || {}).textContent || '', card: !!document.querySelector('#sheetBody [data-login="apple"]') }; });
  ok('the second yes: the phone asks Apple, the person is signed in, and only then is the AI on', t.account.asked === 2 && s.me && await cons(t) === '1' && /^شغّال/.test(row15.line || ''), { asked: t.account.asked, me: s.me, cons: await cons(t), row15 });
  ok('no text went anywhere while the person was being asked', !t.calls.slice(from).some(c => /^api (note|ai\/|merchants)/.test(c)), t.calls.slice(from));
  ok('now there is an account, and the last button deletes it with the data', row15.wipe === 'احذف حسابي وكل بياناتي' && !row15.card, row15);
  ok('the session is with the phone, not in the page', !!t.account.session && !(await t.page.evaluate(() => document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + String(TOKEN) + JSON.stringify(ME))).includes(t.account.session));
  from = t.calls.length;
  await note(t, 'شريت قهوة بـ18'); await until(async () => count(t, 'api note', from) === 1 && (await state(t)).meter.includes('9'));
  s = await state(t);
  ok('a note is sorted and counted on the new account (9 of 10 left)', count(t, 'api note', from) === 1 && /باقي لك 9 من 10/.test(s.meter), s.meter);
  //     stopping the AI later does not take the account away: the button still deletes it
  await t.run(`if (Q('.sheet.on')) { sheet(false); await W(450); } openProfile(); await W(600); C('#aiRow'); await W(500); C('#cfOk'); await W(700);`);
  p = await profile(t);
  ok('the AI stopped again: still signed in, and the last button still deletes the account', await cons(t) === 'noai' && t.account.signedIn && p.wipe === 'احذف حسابي وكل بياناتي' && !p.card && t.account.asked === 2, { cons: await cons(t), p, asked: t.account.asked });
  ok('no page errors', t.errs.length === 0, t.errs);
  await t.close();

  // 16. a person with no account deletes their data: the phone is emptied, their consent with it, and nothing is
  //     asked of the server or of Apple
  t = await noAi({});
  await t.run(`C('#ob [data-ob=next]'); await W(700);`); await t.goto('11-today');
  await t.page.waitForTimeout(600);
  const had = !!t.kept['dabbir.v1'] && !!t.kept['dabbir.proto.consent'];
  await t.run(`openProfile(); await W(700); C('#wipe'); await W(400);`);
  const q16 = await t.page.evaluate(() => (document.querySelector('#sheetBody p') || {}).textContent || '');
  ok('with no account the question is about the phone only, and says it cannot be undone', q16.startsWith('كل شي ينمسح من هالجوال') && q16.includes('ما نقدر نرجّعها') && !q16.includes('حسابك') && !q16.includes('Apple'), q16);
  from = t.calls.length;
  await Promise.all([t.page.waitForNavigation({ timeout: 15000 }).catch(() => {}), t.page.evaluate(() => { setTimeout(() => C('#cfOk'), 50); })]);
  await t.page.waitForTimeout(1800);
  s = await state(t);
  ok('yes: nothing is asked of the server or of Apple', count(t, 'api account', from) === 0 && t.account.deleteAsked === 0 && t.account.asked === 0 && count(t, 'signIn') === 0, { calls: t.calls.slice(from), deleteAsked: t.account.deleteAsked });
  ok('the phone holds no copy of the data or of the consent', had && t.kept['dabbir.v1'] === null && t.kept['dabbir.proto.consent'] === null, { had, kept: Object.keys(t.kept).filter(k => t.kept[k]) });
  ok('and the app starts over at the consent page', s.setup && s.consent && !s.onboarded && !s.me && !/dabbir\.v1"|proto\.consent"/.test(s.stored), { setup: s.setup, consent: s.consent, stored: s.stored.slice(0, 200) });
  ok('no page errors', t.errs.length === 0, t.errs);
  await t.close();

  console.log(bad ? bad + ' FAILED' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('broke:', e); process.exit(1); });
