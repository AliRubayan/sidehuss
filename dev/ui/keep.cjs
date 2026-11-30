// The phone's second copy of what a person logged (app/keep.js and ios/Dabbir/Support/Kept.swift), checked in
// local Chromium with a stand-in for the phone: a person sets the app up, and then the app is closed and opened
// again in every way that could lose data.
// node dev/ui/keep.cjs        Needs Playwright. Exits 1 if any line fails.
const { open } = require('./lib.cjs');
const DOC = 'dabbir.v1', CONS = 'dabbir.proto.consent';
let bad = 0;
const ok = (what, pass, more) => { console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || more === undefined ? '' : '  ' + JSON.stringify(more))); if (!pass) bad++; };
// A and TODAY are the page's own (declared with let and const, so they are not on window)
const state = page => page.evaluate(k => ({ setup: !document.querySelector('#ob').hidden, name: A && A.profile ? A.profile.name : null, onboarded: !!(A && A.onboarded),
  water: A && A.days && A.days[TODAY] ? A.days[TODAY].water || 0 : null, text: localStorage.getItem(k), at: +localStorage.getItem(k + '.at') || 0, cons: localStorage.getItem('dabbir.proto.consent') }), DOC);
const keeps = (t, from) => t.calls.slice(from).filter(c => c.startsWith('keep '));

(async () => {
  // 1. a new person sets the app up: the phone has the same document, saved at the same moment
  let t = await open({ real: true });
  await t.goto('11-today');
  await t.run(`C('[data-water="0.5"]'); await W(900);`);
  let s = await state(t.page);
  ok('a new person is set up', s.onboarded && !s.setup && s.name === 'علي' && s.water === 0.5, s);
  ok('the phone has the same document', !!t.kept[DOC] && t.kept[DOC].text === s.text && t.kept[DOC].at === s.at, { phone: t.kept[DOC] && t.kept[DOC].at, page: s.at });
  ok('and the consent that was given', !!t.kept[CONS] && t.kept[CONS].text === '1');

  // 2. a burst of saves is one hand-over, and leaving the screen does not wait for it
  let n = t.calls.length;
  await t.page.evaluate(() => { for (let i = 1; i <= 12; i++) { A.days[TODAY].water = i / 4; save(); } });
  await t.page.waitForTimeout(600);
  s = await state(t.page);
  ok('twelve saves in a row reach the phone once, as the last of them', keeps(t, n).length === 1 && s.water === 3 && t.kept[DOC].text === s.text && t.kept[DOC].at === s.at, keeps(t, n));
  n = t.calls.length;
  await t.page.evaluate(() => { save(); save(); });
  await t.page.waitForTimeout(600);
  ok('a save that changes nothing is not handed over again', keeps(t, n).length === 0 && (await state(t.page)).at === s.at, keeps(t, n));
  n = t.calls.length;
  await t.page.evaluate(() => { A.days[TODAY].water = 1; save(); window.__keepNow(); });
  await t.page.waitForTimeout(60);
  s = await state(t.page);
  ok('a save is handed over at once when the app leaves the screen', keeps(t, n).length === 1 && t.kept[DOC].text === s.text && s.water === 1, keeps(t, n));

  // 3. the clock set back: a later save still counts as later
  const stamps = await t.page.evaluate(async k => { const a = +localStorage.getItem(k + '.at'); const real = Date.now; Date.now = () => real() - 86400000; A.days[TODAY].water = 1.5; save(); A.days[TODAY].water = 1; save(); const b = +localStorage.getItem(k + '.at'); Date.now = real; await W(500); return [a, b]; }, DOC);
  ok('with the clock set back a day, the next save is still the later one', stamps[1] > stamps[0] && t.kept[DOC].at === stamps[1], stamps);

  // 4. closed and opened again, nothing lost: nothing to hand over, and the day is as it was left
  await t.again();
  s = await state(t.page);
  ok('opened again: straight to the day, with what was logged', !s.setup && s.name === 'علي' && s.water === 1, s);
  // (the page itself may save once as it opens, when it has something to add to an older document; the second time it has not)
  await t.page.waitForTimeout(500);
  n = t.calls.length;
  await t.again();
  await t.page.waitForTimeout(500);
  s = await state(t.page);
  ok('opened once more: the two copies are the same and nothing is handed over', keeps(t, n).length === 0 && t.kept[DOC].text === s.text && t.kept[DOC].at === s.at, keeps(t, n));

  // 5. the page's storage emptied while the app was closed: the phone's copy fills it before the page reads it
  const before = t.kept[DOC].text;
  await t.again({ lost: true });
  s = await state(t.page);
  ok('storage emptied: the app still opens on the day, not on setup', !s.setup && s.onboarded && s.name === 'علي' && s.water === 1, s);
  ok('with the document as the phone kept it, and the consent', s.text === before && s.cons === '1', { same: s.text === before, cons: s.cons });

  // 6. the page's storage lost its last save (the phone's copy is the later one): the later one is used
  const later = JSON.parse(t.kept[DOC].text); later.days[Object.keys(later.days).pop()].water = 2.5;
  t.kept[DOC] = { at: t.kept[DOC].at + 5, text: JSON.stringify(later) };
  await t.again();
  s = await state(t.page);
  ok('the phone has a later save than the page: the later one is shown', s.water === 2.5 && s.at === t.kept[DOC].at, s.water);

  // 7. the phone missed the last save (its copy is the older one): it is given the page's
  const pageText = s.text, pageAt = s.at, old = JSON.parse(pageText); old.days[Object.keys(old.days).pop()].water = 0;
  t.kept[DOC] = { at: pageAt - 5, text: JSON.stringify(old) };
  n = t.calls.length;
  await t.again();
  s = await state(t.page);
  ok('the page has a later save than the phone: the page keeps it', s.water === 2.5 && s.text === pageText, s.water);
  ok('and the phone is given it', keeps(t, n).length >= 1 && t.kept[DOC].text === pageText, keeps(t, n));

  // 8. a reload inside one launch carries the copy from when the app opened: it must not undo what came after
  await t.page.evaluate(() => { A.days[TODAY].water = 3; save(); });
  await t.page.waitForTimeout(500);
  await t.page.reload(); await t.page.waitForTimeout(1500);
  s = await state(t.page);
  ok('a reload does not bring back an older copy', s.water === 3 && t.kept[DOC].text === s.text, s.water);

  // 9. "امسح كل شي": the phone's copy goes too, and neither a reload nor the next launch brings it back
  n = t.calls.length;
  await t.run(`openProfile(); await W(700); C('#wipe'); await W(500); setTimeout(() => C('#cfOk'), 50);`); // the page reloads itself after "نعم"
  await t.page.waitForTimeout(2500);
  s = await state(t.page);
  ok('wiped: the app is back at setup', s.setup && s.text === null, s.setup);
  ok('and the phone no longer has the document', t.kept[DOC] === null, keeps(t, n));
  await t.again();
  s = await state(t.page);
  ok('opened again after a wipe: still empty', s.setup && s.text === null && t.kept[DOC] === null);
  ok('no page errors so far', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  // 10. a wipe the phone did not hear about (it still has the copy): it is told when the app opens, and nothing comes back
  t = await open({ real: true });
  await t.goto('11-today');
  await t.page.waitForTimeout(500);
  const copy = { ...t.kept[DOC] };
  await t.page.evaluate(k => localStorage.removeItem(k), DOC);
  await t.page.waitForTimeout(200);
  t.kept[DOC] = copy; // as if the removal never reached the phone
  await t.again();
  s = await state(t.page);
  ok('a wipe the phone missed: nothing comes back', s.setup && s.text === null, s.setup);
  ok('and the phone removes its copy when the app opens', t.kept[DOC] === null);
  await t.close();

  // 11. a page that has data from before this was built (no moment recorded, no copy on the phone): the phone is given it
  t = await open({ real: true });
  await t.goto('11-today');
  await t.page.waitForTimeout(500);
  s = await state(t.page);
  await t.page.evaluate(keys => keys.forEach(k => localStorage.removeItem(k + '.at')), Object.keys(t.kept)); // the moments are not kept keys themselves, so the phone hears nothing of this
  for (const k of Object.keys(t.kept)) t.kept[k] = null;
  await t.again();
  const s2 = await state(t.page);
  ok('data from an earlier build is handed to the phone at the first launch', !s2.setup && !!t.kept[DOC] && t.kept[DOC].text === s2.text && t.kept[DOC].at === s2.at && !!t.kept[CONS], { setup: s2.setup, phone: !!t.kept[DOC] });
  await t.close();

  // 12. the test link (example data) keeps no second copy, and the page is left alone
  t = await open({});
  await t.goto('11-today');
  await t.page.waitForTimeout(500);
  ok('the test link hands nothing to the phone', keeps(t, 0).length === 0 && await t.page.evaluate(() => typeof window.__keepNow === 'undefined'), keeps(t, 0));
  ok('no page errors', t.errs.length === 0, t.errs.slice(0, 4));
  await t.close();

  console.log(bad ? bad + ' FAILED' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
