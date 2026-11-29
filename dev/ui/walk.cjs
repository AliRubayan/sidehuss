// Runs the simulator's own walk script (sim.cjs) in local Chromium, so the two sets of screenshots are taken at
// the same moments and can be compared screen by screen.
// node dev/ui/walk.cjs [outDir]    env: PHONE (default 15), DPR. Needs dev/server.mjs and Playwright.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { open } = require('./lib.cjs');
const out = process.argv[2] || path.join(__dirname, '../out/walk');
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const script = execFileSync('node', [path.join(__dirname, 'sim.cjs')], { encoding: 'utf8' });
  const files = {};
  const t = await open({ phone: process.env.PHONE, dpr: +(process.env.DPR || 1), op: async (m, page) => {
    if (m.op === 'shot') { await page.screenshot({ path: path.join(out, m.name + '.png') }); return true; }
    if (m.op === 'write') { files[m.name] = m.text; fs.writeFileSync(path.join(out, m.name + '.txt'), m.text); return null; }
  } });
  await t.page.evaluate('(async () => {\n' + script + '\n})()').catch(e => { files.error = e.message; });
  const done = files.done ? JSON.parse(files.done) : null;
  console.log(JSON.stringify({ info: files.info ? JSON.parse(files.info) : null, steps: done && done.steps, errs: done ? done.errs : [files.error], pageErrs: [...new Set(t.errs)].slice(0, 8) }, null, 1));
  if (done) for (const [k, v] of Object.entries(done.seen)) console.log(k.padEnd(20), JSON.stringify(v));
  await t.close();
})();
