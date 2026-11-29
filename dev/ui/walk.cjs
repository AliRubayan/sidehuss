// Runs the simulator's own walk script (sim.cjs) in local Chromium, so the two sets of screenshots are taken at
// the same moments and can be compared screen by screen.
// node dev/ui/walk.cjs [outDir]           the journey on the example data (the test link)
// node dev/ui/walk.cjs [outDir] person    a new person's own app, then the same person opening it again, once more
//                                         after the page's storage was emptied, and then linking صحة أبل (the Health app)
//                                         (check what it left with: python3 dev/ui/simcheck.py person <outDir>, and
//                                         python3 dev/ui/simcheck.py linked <outDir>)
// node dev/ui/walk.cjs [outDir] store    the App Store's screenshots: a person's own app with four weeks of
//                                         sample data, the page's clock at 9:41
// env: PHONE (default 15), DPR. Needs dev/server.mjs and Playwright.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { open } = require('./lib.cjs');
const out = process.argv[2] || path.join(__dirname, '../out/walk'), person = process.argv[3] === 'person', store = process.argv[3] === 'store';
const script = mode => execFileSync('node', [path.join(__dirname, 'sim.cjs'), mode], { encoding: 'utf8' });
// what the stand-in Health app holds, as the simulator's stand-in does (healthStandIn in WebAppView.swift): a fortnight ending today
const fortnight = () => { const steps = [6214, 9130, 7422, 10388, 5210, 8040, 11020, 4630, 8815, 7240, 9566, 6102, 12044, 7890], sleep = [7.2, 6.5, 7.8, 6.9, 8.1, 7.4, 6.2, 7.0, 7.6, 6.8, 8.0, 7.3, 6.6, 7.9], days = {};
  // the day in Riyadh, which is the page's day here (lib.cjs opens it on Saudi time)
  steps.forEach((n, i) => { const d = new Date(Date.now() + 3 * 3600e3 - i * 864e5); days[d.toISOString().slice(0, 10)] = Object.assign({ steps: n, sleep: sleep[i] }, i % 3 ? {} : { weight: Math.round((81.4 + i * 0.1) * 10) / 10 }); });
  return days; };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const files = {};
  const t = await open({ phone: process.env.PHONE, dpr: +(process.env.DPR || 1), real: person || store, now: store ? '2026-12-02T09:41:00+03:00' : undefined, health: { days: fortnight() }, op: async (m, page) => {
    if (m.op === 'shot') { await page.screenshot({ path: path.join(out, m.name + '.png') }); return true; }
    if (m.op === 'write') { files[m.name] = m.text; fs.writeFileSync(path.join(out, m.name + '.txt'), m.text); return null; }
  } });
  // the walk ends by asking for an address outside the app, to see it refused: that refusal is not a page error
  const pageErrs = () => [...new Set(t.errs)].filter(e => !/outside\.invalid/.test(e)).slice(0, 8);
  const run = mode => t.page.evaluate('(async () => {\n' + script(mode) + '\n})()').catch(e => { files.error = e.message; });
  if (store) {
    await run('store');
    const done = files['store-done'] ? JSON.parse(files['store-done']) : null;
    console.log(JSON.stringify({ steps: done && done.steps, errs: done ? done.errs : [files.error], pageErrs: pageErrs(), store: done && done.store, offer: done && done.offer, said: done && done.said }, null, 1));
  } else if (!person) {
    await run('demo');
    const done = files.done ? JSON.parse(files.done) : null;
    console.log(JSON.stringify({ info: files.info ? JSON.parse(files.info) : null, steps: done && done.steps, errs: done ? done.errs : [files.error], pageErrs: pageErrs() }, null, 1));
    if (done) for (const [k, v] of Object.entries(done.seen)) console.log(k.padEnd(20), JSON.stringify(v));
  } else {
    await run('new');
    // closing the app and opening it again: the page is loaded afresh, and all it has is what it kept
    await t.again();
    await run('back');
    // and again with the page's storage emptied: all it has is what the phone kept (Kept.swift)
    await t.again({ lost: true });
    await run('lost');
    // and the same person links صحة أبل: the phone's stand-in holds a fortnight
    await t.again();
    await run('health');
    console.log(JSON.stringify({ error: files.error || null, pageErrs: pageErrs() }));
  }
  await t.close();
})();
