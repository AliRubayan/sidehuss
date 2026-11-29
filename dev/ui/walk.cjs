// Runs the simulator's own walk script (sim.cjs) in local Chromium, so the two sets of screenshots are taken at
// the same moments and can be compared screen by screen.
// node dev/ui/walk.cjs [outDir]           the journey on the example data (the test link)
// node dev/ui/walk.cjs [outDir] person    a new person's own app, then the same person opening it again, and
//                                         once more after the page's storage was emptied
//                                         (check what it left with: python3 dev/ui/simcheck.py person <outDir>)
// node dev/ui/walk.cjs [outDir] store    the App Store's screenshots: a person's own app with four weeks of
//                                         sample data, the page's clock at 9:41
// env: PHONE (default 15), DPR. Needs dev/server.mjs and Playwright.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { open } = require('./lib.cjs');
const out = process.argv[2] || path.join(__dirname, '../out/walk'), person = process.argv[3] === 'person', store = process.argv[3] === 'store';
const script = mode => execFileSync('node', [path.join(__dirname, 'sim.cjs'), mode], { encoding: 'utf8' });
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const files = {};
  const t = await open({ phone: process.env.PHONE, dpr: +(process.env.DPR || 1), real: person || store, now: store ? '2026-12-02T09:41:00+03:00' : undefined, op: async (m, page) => {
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
    console.log(JSON.stringify({ error: files.error || null, pageErrs: pageErrs() }));
  }
  await t.close();
})();
