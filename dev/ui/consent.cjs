// The AI as the person's own choice (app/proto.js sections 1 and 2, app/build.py section 31), checked in local
// Chromium. What it has to hold: the terms are a must and the AI is not; the AI tick's line says who gets the text,
// what goes, that it may hold health or money details, that it is a choice and where to stop it; with no yes,
// nothing of a note or a question leaves the phone, whatever the person does; the profile's row stops the AI and
// starts it again with the same words; and the phone's second copy remembers a no as well as a yes. And the account
// comes with the AI (build.py section 3): a person who goes on without it is not asked to sign in, and is asked the
// day they start the AI from the profile.
// node dev/ui/consent.cjs       Needs Playwright and dev/server.mjs. Exits 1 if any line fails.
const { open } = require('./lib.cjs');
const STEPS = require('./steps.cjs');
const CONS = 'dabbir.proto.consent', NOW = '2026-12-06T09:30:00+03:00';
let bad = 0;
const ok = (what, pass, more) => { console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || more === undefined ? '' : '  ' + JSON.stringify(more))); if (!pass) bad++; };
// the journey's own steps, with the first screen answered as this person answers it: ai false leaves the second tick
// off, and then the first step has no Apple button to press: "ابدأ" is open and leads on
const NO_AI = { '01-consent-ticked': `sheet(false); await W(450); C('[data-cons="1"]'); await W(250);`, '03-about': `C('#ob [data-ob=next]'); await W(700); const n = Q('#obName'); if (n) { n.value = 'علي'; }` };
const walk = async (t, to, ai, after) => { let go = !after; for (const [n, js] of STEPS) { if (!go) { go = n === after; continue; } await t.run(!ai && NO_AI[n] ? NO_AI[n] : js); await t.page.waitForTimeout(250); if (n === to) return; } };
const welcome = t => t.page.evaluate(() => { const go = Q('#ob [data-ob=next]'); return { step: obStep, apple: !!Q('#ob [data-login="apple"]'), lines: [...document.querySelectorAll('#ob .ohint')].map(e => e.textContent).join(' | '), go: go ? { label: go.textContent.trim(), off: go.disabled } : null, me: !!ME }; });
// every call to the AI the page makes is answered here and written down: none of them reaches a server
const stub = sent => m => { if (/^(note|ai\/|merchants)/.test(m.path)) { sent.push(m.path);
  return { status: 200, body: JSON.stringify(m.path === 'note' ? { items: [{ kind: 'money', amount: 35, what: 'غدا', said: 'تغديت بـ35' }] } : m.path === 'ai/chat' ? { reply: 'تمام' } : m.path === 'ai/parse' ? { actions: [] } : {}) }; } };
const first = t => t.page.evaluate(() => { const b = Q('[data-consok]'), s = [...document.querySelectorAll('#ob .ocons small')].map(e => e.textContent);
  return { off: b.disabled, label: b.textContent.trim(), line: s[1] || '', ticks: [...document.querySelectorAll('#ob .ocons')].map(e => e.getAttribute('aria-checked')), privacy: !!Q('#ob [data-doc="privacy"]'), terms: !!Q('#ob [data-doc="terms"]') }; });
const state = t => t.page.evaluate(k => ({ cons: localStorage.getItem(k), off: aiOff(), meter: (Q('#aiMeter') || {}).textContent || '', ob: !Q('#ob').hidden }), CONS);
// things a person does that would reach the AI if it were on: a note with money in it, one with a workout, a
// list of tasks, a food the phone's own list does not have, a question to the helper, and the week's coach
const everything = async t => {
  for (const note of ['تغديت كبسة بـ35', 'بنش 3 جولات 60 كيلو', 'واجب فيزياء الخميس، واختبار رياضيات الأحد، وتقرير كيمياء الثلاثاء']) {
    await t.run(`if (Q('.sheet.on')) { sheet(false); await W(450); } location.hash = '#today'; await W(300); smartSubmit(${JSON.stringify(note)}); await W(900);`);
  }
  await t.run(`if (Q('.sheet.on')) { sheet(false); await W(450); } openFoodReview('مرقوق لحم بالخضار'); await W(900);`);
  const food = await t.page.evaluate(() => ({ open: !!Q('.sheet.on'), ask: !!Q('#sheetBody [data-fai]') }));
  await t.run(`sheet(false); await W(450); chat = []; openSanad(); await W(600);`);
  const hint = await t.page.evaluate(() => [...document.querySelectorAll('#sheetBody .hint')].map(e => e.textContent).join(' | '));
  await t.run(`Q('#sanadIn').value = 'وش أتعشى الليلة؟'; Q('#sanadForm').requestSubmit(); await W(1400);`);
  const answered = await t.page.evaluate(() => chat.length >= 2 && !chat[chat.length - 1].me);
  await t.run(`sheet(false); await W(450); A.coach = null; maybeCoach(); await W(900);`);
  return { food, hint, answered, trained: await t.page.evaluate(() => new Set(A.log.filter(r => r.date >= addDays(TODAY, -14)).map(r => r.date)).size) };
};

(async () => {
  // 1. the first screen, a new person
  let t = await open({ real: true, now: NOW });
  await t.page.waitForTimeout(900);
  let f = await first(t);
  ok('nothing ticked: the button is off', f.off && f.label === 'أوافق وأكمل' && f.ticks.join() === 'false,false', f);
  ok('the AI tick\'s line names who gets the text', /Groq/.test(f.line), f.line);
  ok('and says what goes, with no name and no identifier', /نص ملاحظاتك وملخص أرقامك بس/.test(f.line) && /بدون اسمك ولا أي معرّف/.test(f.line), f.line);
  ok('and that it may hold health or money details', /صحتك أو فلوسك/.test(f.line), f.line);
  ok('and that it is a choice, and where to stop it', /اختياري/.test(f.line) && /توقفه من ملفك/.test(f.line), f.line);
  ok('the privacy text and the terms are one tap away', f.privacy && f.terms, f);
  // the terms a person reads there are the terms on the web (data/dabbir-terms.md on the server's branch): the same
  // sections in the same order. The web page adds who we are and Apple's licence, and leaves the prices to the app.
  await t.run(`C('#ob [data-doc="terms"]'); await W(600);`);
  const terms = await t.page.evaluate(() => ({ heads: [...document.querySelectorAll('#sheetBody .doc h4')].map(e => e.textContent), text: (Q('#sheetBody .doc') || {}).textContent || '' }));
  ok('the terms have the sections the web page has, in its order', terms.heads.join(' | ') === 'وش هو دبّر | الأرقام تقديرات | مو نصيحة طبية | الذكاء الاصطناعي ومواقيت الصلاة | المال | الاشتراك | حسابك | التغييرات | المسؤولية | النظام المطبق', terms.heads);
  ok('and say what the legal review added: the AI can be wrong, Umm al-Qura, the limit of responsibility, Saudi law',
    /ممكن يخطئ، فراجع اللي يطلع لك قبل ما تحفظه/.test(terms.text) && /تقويم أم القرى/.test(terms.text) && /في حدود ما يسمح به النظام/.test(terms.text) && /المحاكم المختصة في المملكة/.test(terms.text), terms.text.slice(0, 120));
  // the free plan's notes are ten in all, not ten a month, and the sheet carries the date the pages on the web carry
  ok('the terms say the free notes are ten in total, and carry the web pages\' date', /المجاني فيه 10 ملاحظات ذكية بالمجموع/.test(terms.text) && /آخر تحديث: 16 ديسمبر 2026/.test(terms.text), terms.text.slice(-60));
  await t.run(`C('#sheetBody [data-close]'); await W(500);`);
  ok('closing the terms leaves the first screen as it was', (await first(t)).ticks.join() === 'false,false' && !(await t.page.evaluate(() => !!Q('.sheet.on'))));
  await t.run(`C('[data-cons="2"]'); await W(300);`); f = await first(t);
  ok('the AI tick alone: still off, the terms are a must', f.off && f.ticks.join() === 'false,true', f);
  await t.run(`C('[data-cons="2"]'); C('[data-cons="1"]'); await W(300);`); f = await first(t);
  ok('the terms tick alone: the button is on and says where it leads', !f.off && f.label === 'أكمل بدون الذكاء' && f.ticks.join() === 'true,false', f);
  await t.run(`C('[data-cons="2"]'); await W(300);`); f = await first(t);
  ok('both ticks: the button says what it always said', !f.off && f.label === 'أوافق وأكمل' && f.ticks.join() === 'true,true', f);
  await t.run(`C('[data-cons="2"]'); await W(300); C('[data-consok]'); await W(900);`);
  let s = await state(t);
  ok('continuing without the AI is remembered as a no', s.cons === 'noai' && s.off === true, s);
  await t.page.waitForTimeout(500);
  ok('and the phone\'s own copy holds the same word', t.kept[CONS] && t.kept[CONS].text === 'noai', t.kept[CONS]);
  // the app is closed and its storage emptied: the no comes back from the phone's copy, and the first screen is not asked again
  await t.again({ lost: true }); await t.page.waitForTimeout(900);
  s = await t.page.evaluate(k => ({ cons: localStorage.getItem(k), off: aiOff(), consent: !!Q('#ob [data-consok]'), restored: window.__restored }), CONS);
  ok('opened again with its storage emptied: the no is still a no, and the first screen is not shown twice', s.cons === 'noai' && s.off === true && !s.consent, s);
  ok('no page errors on the first screen', t.errs.length === 0, t.errs);
  await t.close();

  // 2. a person who left the AI tick off: nothing is sent, whatever they do (the example data, which has a training log)
  let sent = [];
  t = await open({ now: NOW, api: stub(sent) });
  await walk(t, '02-welcome', false);
  let w = await welcome(t);
  ok('without the AI the first step asks for no account: no Apple button and no line about one', w.step === 0 && !w.apple && w.lines === '' && !w.me, w);
  ok('and "ابدأ" is open', w.go && w.go.label === 'ابدأ' && w.go.off === false, w.go);
  await walk(t, '11-today', false, '02-welcome');
  s = await state(t);
  ok('without the AI: setup ends on the first day as usual, with nobody signed in', s.cons === 'noai' && !s.ob && !(await t.page.evaluate(() => !!ME)), s);
  ok('the line under the notes box says the AI is stopped, and where to start it', s.meter === 'الذكاء الاصطناعي موقّف. تشغّله من ملفك.', s.meter);
  let did = await everything(t);
  ok('the check has what the coach needs (three days of training in a fortnight)', did.trained >= 3, did);
  ok('a food the phone does not know opens its sheet with no offer to ask the AI', did.food.open && !did.food.ask, did.food);
  ok('the helper says its answers come from the phone, and answers', /الردود من بياناتك على الجهاز/.test(did.hint) && did.answered, did);
  ok('notes, tasks, a food, a question and the coach: not one call to the AI', sent.length === 0 && !t.calls.some(c => /^api (note|ai\/|merchants)/.test(c)), { sent, calls: t.calls.filter(c => /^api /.test(c)) });

  // 3. the profile's row starts the AI with the first screen's words, and stops it again
  const row = () => t.page.evaluate(async () => { if (Q('.sheet.on')) { sheet(false); await W(450); } openProfile(); await W(600); const r = Q('#aiRow');
    return r ? { title: r.querySelector('.tx b').textContent, line: r.querySelector('.tx span').textContent, next: r.nextElementSibling && r.nextElementSibling.id, first: !r.previousElementSibling } : null; });
  let r = await row();
  ok('the profile has a row for the AI, the first one under «بياناتك»', r && r.title === 'الذكاء الاصطناعي' && r.first && r.next === 'backup', r);
  ok('it says the AI is stopped', r && /^موقّف/.test(r.line), r);
  await t.run(`C('#aiRow'); await W(600);`);
  let ask = await t.page.evaluate(() => ({ text: (Q('#sheetBody p') || {}).textContent || '', yes: !!Q('#cfOk') }));
  ok('pressing it asks first, in the first screen\'s own words', ask.yes && /^تشغّل الذكاء الاصطناعي؟/.test(ask.text) && /Groq/.test(ask.text) && /بدون اسمك ولا أي معرّف/.test(ask.text) && /صحتك أو فلوسك/.test(ask.text), ask);
  ok('and says that it comes with signing in with Apple, and why', /وتدخل بحساب Apple، عشان نعدّ ملاحظاتك الذكية\.$/.test(ask.text), ask.text);
  s = await state(t);
  ok('and nothing has changed until the person says yes', s.cons === 'noai' && s.off && !(await t.page.evaluate(() => !!ME)), s);
  await t.run(`Q('#toast').classList.remove('show'); C('#cfOk'); await W(700);`);
  s = await state(t); r = await t.page.evaluate(() => { const x = Q('#aiRow'); return x ? x.querySelector('.tx span').textContent : null; });
  const inNow = await t.page.evaluate(() => ({ me: !!ME, said: Q('#toast').classList.contains('show') ? Q('#toastMsg').textContent : '' }));
  ok('yes: the person is signed in first (here the stand-in for Apple), and it says so', inNow.me && inNow.said === 'دخلت بحساب Apple', inNow);
  ok('and the AI is on, and the row says so', s.cons === '1' && s.off === false && /^شغّال/.test(r || '') && /Groq/.test(r || ''), { s, r });
  ok('the line under the notes box counts the free notes again', /ملاحظات ذكية مجانية/.test(s.meter), s.meter);
  await t.run(`sheet(false); await W(450); location.hash = '#today'; await W(300); smartSubmit('تغديت كبسة بـ35'); await W(1200);`);
  ok('and now a note with money in it goes to be sorted, once', sent.join() === 'note', sent);
  await t.run(`if (Q('.sheet.on')) { sheet(false); await W(450); } openProfile(); await W(600); C('#aiRow'); await W(600);`);
  ask = await t.page.evaluate(() => ({ text: (Q('#sheetBody p') || {}).textContent || '', yes: !!Q('#cfOk') }));
  ok('pressing the row again asks before stopping', ask.yes && /^توقف الذكاء الاصطناعي؟/.test(ask.text), ask);
  await t.run(`C('#cfOk'); await W(700);`);
  s = await state(t); r = await t.page.evaluate(() => { const x = Q('#aiRow'); return x ? x.querySelector('.tx span').textContent : null; });
  ok('yes: the AI is stopped, in one word, and the row and the notes box say so', s.cons === 'noai' && s.off === true && /^موقّف/.test(r || '') && s.meter === 'الذكاء الاصطناعي موقّف. تشغّله من ملفك.', { s, r });
  sent.length = 0; const before = t.calls.length;
  did = await everything(t);
  ok('stopped: again not one call to the AI', sent.length === 0 && !t.calls.slice(before).some(c => /^api (note|ai\/|merchants)/.test(c)), { sent, calls: t.calls.slice(before).filter(c => /^api /.test(c)) });
  await t.run(`if (Q('.sheet.on')) { sheet(false); await W(450); } openProfile(); await W(600); C('#aiRow'); await W(600);`);
  ask = await t.page.evaluate(() => ({ text: (Q('#sheetBody p') || {}).textContent || '', me: !!ME }));
  ok('starting it once more: the person has an account by now, so the question says nothing of Apple', ask.me && /^تشغّل الذكاء الاصطناعي؟/.test(ask.text) && !/Apple/.test(ask.text), ask);
  ok('no page errors', t.errs.length === 0, t.errs);
  await t.close();

  // 4. a person who said yes to both: the same things do reach the AI (so the checks above are not passing on a page that never calls it)
  sent = [];
  t = await open({ now: NOW, api: stub(sent) });
  await walk(t, '02-welcome', true);
  w = await welcome(t);
  ok('both ticks: the first step asks for Apple, says what the account holds, and "ابدأ" waits for it', w.step === 0 && w.apple && /حسابك يحفظ عدد ملاحظاتك الذكية واشتراكك بس/.test(w.lines) && w.go && w.go.off === true, w);
  await walk(t, '11-today', true, '02-welcome');
  s = await state(t);
  ok('both ticks: remembered as a yes', s.cons === '1' && s.off === false, s);
  did = await everything(t);
  const kinds = [...new Set(sent)].sort().join();
  ok('with a yes the same things are sent: notes, tasks, a food, a question, the coach', kinds === 'ai/chat,ai/coach,ai/food,ai/parse,note', { sent, did });
  ok('no page errors', t.errs.length === 0, t.errs);
  await t.close();

  console.log(bad ? `\n${bad} FAILED` : '\nall passed');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
