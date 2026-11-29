// Presses every button it can find on every tab (and one level into each sheet a press opens) and reports
// page errors. It is a safety net for the layers on top of the screens (morphing, polish), not a test of features.
// node dev/ui/crawl.cjs      env: ARTIFACT=1 (the page as the artifact runs it), PHONE. Needs dev/server.mjs.
//                            REAL=1: a new person's own app on Pro instead of the example data. Every tab is pressed with
//                            nothing in it yet, then the money tab again with a first statement of three lines: the example
//                            data never shows what an empty app or a small statement does.
const path = require('path');
const { open } = require('./lib.cjs');
(async () => {
  const REAL = !!process.env.REAL && !process.env.ARTIFACT;
  const t = await open(REAL ? { real: true, signIn: true, store: true, storeHas: 'pro', phone: process.env.PHONE }
    : { artifact: !!process.env.ARTIFACT, phone: process.env.PHONE, width: process.env.ARTIFACT ? 393 : undefined, height: process.env.ARTIFACT ? 852 : undefined });
  const p = t.page; let presses = 0, sheets = 0;
  await t.goto('11-today'); await p.waitForTimeout(3300);
  const skip = /احذف|حذف|خروج|من البداية|ابدأ من جديد|امسح/; // nothing that wipes the data mid-walk
  const closeAll = async () => { await p.evaluate(() => { if (document.querySelector('.sheet.on')) sheet(false); const f = document.querySelector('.fov.on, .fovon'); if (f && typeof stopFocus === 'function') { try { stopFocus(true); } catch (e) {} } }); await p.waitForTimeout(220); };
  const visibleButtons = sel => p.evaluate(s => [...document.querySelectorAll(s)].map((b, i) => { const r = b.getBoundingClientRect(); return { i, t: (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 30), ok: r.width > 0 && r.height > 0 && !b.disabled }; }).filter(x => x.ok), sel);
  const press = (sel, i) => p.evaluate(([s, n]) => { const b = document.querySelectorAll(s)[n]; if (b) b.click(); }, [sel, i]);
  const crawl = async views => {
    for (const v of views) {
      await p.evaluate(h => { location.hash = '#' + h; }, v); await p.waitForTimeout(600);
      const sel = 'section.view.on button, section.view.on a.chip, section.view.on [data-ring]';
      const list = await visibleButtons(sel);
      for (const b of list.slice(0, 60)) {
        if (skip.test(b.t)) continue;
        await p.evaluate(h => { if (location.hash !== '#' + h) location.hash = '#' + h; }, v);
        await press(sel, b.i); presses++; await p.waitForTimeout(160);
        if (await p.$('.sheet.on')) { sheets++;
          const inner = await visibleButtons('#sheetBody button');
          for (const s of inner.slice(0, 14)) { if (skip.test(s.t)) continue; if (!(await p.$('.sheet.on'))) break; await press('#sheetBody button', s.i); presses++; await p.waitForTimeout(110); }
        }
        await closeAll();
        if (await p.evaluate(() => !document.querySelector('#ob').hidden)) { await t.goto('11-today'); } // a press restarted onboarding: walk back in
      }
    }
  };
  await crawl(['today', 'workout', 'calendar', 'focus', 'money', 'progress']);
  let own = null;
  if (REAL) { // a person's first statement, then every button of the money tab once more
    await p.evaluate(() => { location.hash = '#money'; }); await p.waitForTimeout(600);
    await p.setInputFiles('#stFile', path.join(__dirname, 'statement.pdf')); await p.waitForTimeout(1900);
    own = await p.evaluate(() => ({ setUp: !!(A && A.onboarded) && document.querySelector('#ob').hidden, accounts: finAccounts().length, lines: finAccounts().flatMap(a => a.txs || []).length, shown: /صرفت/.test(document.querySelector('#mBody').innerText), example: IS_DEMO }));
    await crawl(['money']);
  }
  const errs = [...new Set(t.errs)];
  console.log(JSON.stringify({ presses, sheets, ...(own ? { own } : {}), errs: errs.slice(0, 12) }, null, 1));
  await t.close(); process.exit(errs.length || (own && (own.example || !own.setUp || !own.lines || !own.shown)) ? 1 : 0);
})();
