// Screenshots of every screen of the journey, in the mode the iPhone app runs the page.
// node dev/ui/ref.cjs [outDir]     env: DPR=2, ARTIFACT=1 (the page as the artifact runs it), VW/VH, RM=1 (reduced motion),
//                                       PHONE=se|mini|14|15|16pro|max (that phone's size and safe areas)
// Needs: node dev/server.mjs, and Playwright (NODE_PATH=$(npm root -g)).
const fs = require('fs'), path = require('path'), { open } = require('./lib.cjs');
const out = process.argv[2] || path.join(__dirname, '../out/ui');
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const t = await open({ dpr: +(process.env.DPR || 1), artifact: !!process.env.ARTIFACT, width: +process.env.VW || (process.env.ARTIFACT ? 393 : undefined), height: +process.env.VH || (process.env.ARTIFACT ? 852 : undefined), reducedMotion: !!process.env.RM, phone: process.env.PHONE });
  const steps = require('./steps.cjs');
  for (const [name, js] of steps) { await t.run(js); await t.page.waitForTimeout(350); await t.page.screenshot({ path: path.join(out, name + '.png') }); }
  console.log(JSON.stringify({ shots: steps.length, calls: [...new Set(t.calls)], errs: [...new Set(t.errs)].slice(0, 12) }));
  await t.close();
})();
