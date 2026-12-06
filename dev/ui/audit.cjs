// Evidence for the UI check: walks the same journey as ref.cjs and measures every screen.
// Reports small hit areas, inputs under 16px, controls with no name, clipped or overflowing text, low contrast.
// node dev/ui/audit.cjs   (needs dev/server.mjs on :8788; VW/VH set the screen size)
const { open } = require('./lib.cjs');
const steps = require('./steps.cjs');

const pageAudit = () => {
  const vw = innerWidth, vh = innerHeight, out = [];
  const sig = e => { let s = e.tagName.toLowerCase(); if (e.id) s += '#' + e.id; const c = (e.className && e.className.baseVal === undefined ? e.className : '').toString().trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.'); if (c) s += '.' + c; const d = [...e.attributes].filter(a => a.name.startsWith('data-')).map(a => a.name).slice(0, 2).join(','); if (d) s += '[' + d + ']'; return s; };
  const path2 = e => { const p = []; let x = e; for (let i = 0; i < 3 && x && x !== document.body; i++) { p.unshift(sig(x)); x = x.parentElement; } return p.join(' > '); };
  const txt = e => (e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 28);
  const vis = e => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return null; if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) return null; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return null; return r; };
  const hit = (e, x, y) => { if (x < 0 || y < 0 || x >= vw || y >= vh) return false; const t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t)); };
  // 1. hit areas
  for (const e of document.querySelectorAll('button,a,input,select,textarea,[role=button],[onclick],label,summary')) {
    const r = vis(e); if (!r) continue;
    const cx = Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), cy = Math.min(vh - 1, Math.max(0, r.top + r.height / 2));
    if (!hit(e, cx, cy)) continue; // covered by something else (a sheet, the tab bar)
    if (e.tagName === 'LABEL' && !e.htmlFor && !e.querySelector('input,select,textarea')) continue;
    if (e.disabled) continue;
    // how far the tap area really reaches from the centre, pixel by pixel (an invisible ::after counts)
    let l = 0, rr = 0, u = 0, d = 0;
    while (l < 40 && hit(e, cx - l - 1, cy)) l++; while (rr < 40 && hit(e, cx + rr + 1, cy)) rr++;
    while (u < 40 && hit(e, cx, cy - u - 1)) u++; while (d < 40 && hit(e, cx, cy + d + 1)) d++;
    const w = l + rr + 1, h = u + d + 1;
    if (w < 44 || h < 44) out.push({ k: 'hit', id: path2(e), t: txt(e), v: Math.round(r.width) + 'x' + Math.round(r.height) + ' hit ' + (w > 80 ? '80+' : w) + 'x' + (h > 80 ? '80+' : h) });
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) && !/checkbox|radio|range|file|hidden/.test(e.type)) { const fs = parseFloat(getComputedStyle(e).fontSize); if (fs < 16) out.push({ k: 'font<16', id: path2(e), t: txt(e), v: fs + 'px' }); }
    if (/^(BUTTON|A)$/.test(e.tagName) || e.getAttribute('role') === 'button') { const name = (e.getAttribute('aria-label') || e.getAttribute('title') || e.innerText || '').trim(); if (!name || /^[‹›+\-−×✕✓↺⇄‹›<>]$/.test(name)) out.push({ k: 'name', id: path2(e), t: name, v: e.innerHTML.slice(0, 60).replace(/\s+/g, ' ') }); }
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) && !/hidden/.test(e.type)) { const lab = e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || (e.id && document.querySelector('label[for="' + e.id + '"]')) || e.closest('label'); if (!lab) out.push({ k: 'label', id: path2(e), t: txt(e), v: e.type || e.tagName }); }
  }
  // 2. text: overflow, clipping, contrast
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).map(parseFloat); return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]]; };
  const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const bgOf = e => { const stack = []; for (let x = e; x; x = x.parentElement) { const cs = getComputedStyle(x); const c = parse(cs.backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 1) break; } } let b = [10, 10, 10, 1]; for (let i = stack.length - 1; i >= 0; i--) b = over(stack[i], b); return b; };
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const seen = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!n.nodeValue.trim()) continue; const e = n.parentElement; if (!e || seen.has(e)) continue; seen.add(e);
    const r = vis(e); if (!r) continue;
    const cx = Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), cy = Math.min(vh - 1, Math.max(0, r.top + r.height / 2));
    const top = document.elementFromPoint(cx, cy); if (!top || !(top === e || e.contains(top) || top.contains(e))) continue;
    let op = 1; for (let x = e; x; x = x.parentElement) op *= +getComputedStyle(x).opacity; if (op < .99 && op > 0 && document.querySelector('.scrim.on')) { /* behind a sheet */ }
    const cs = getComputedStyle(e);
    if (r.right > vw + 1 || r.left < -1) { let sc = false; for (let x = e.parentElement; x; x = x.parentElement) { const o = getComputedStyle(x).overflowX; if (o === 'auto' || o === 'scroll') { sc = true; break; } } if (!sc) out.push({ k: 'offscreen', id: path2(e), t: txt(e), v: Math.round(r.left) + '..' + Math.round(r.right) }); }
    if (e.scrollWidth > e.clientWidth + 1 && cs.overflowX !== 'visible' && e.clientWidth > 0) out.push({ k: 'clipped', id: path2(e), t: txt(e), v: e.scrollWidth + '>' + e.clientWidth + (cs.textOverflow === 'ellipsis' ? ' …' : ' cut') });
    const fg0 = parse(cs.color); if (!fg0) continue; const bg = bgOf(e); const fg = over([fg0[0], fg0[1], fg0[2], fg0[3] * op], bg);
    const L1 = lum(fg), L2 = lum(bg), cr = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
    const fs = parseFloat(cs.fontSize), big = fs >= 24 || (fs >= 18.66 && +cs.fontWeight >= 700);
    if (cr < (big ? 3 : 4.5)) out.push({ k: 'contrast', id: path2(e), t: txt(e), v: cr.toFixed(2) + ' @' + fs + 'px' + (op < 1 ? ' op' + op.toFixed(2) : '') });
    if (fs < 11) out.push({ k: 'tiny', id: path2(e), t: txt(e), v: fs + 'px' });
  }
  return out;
};

(async () => {
  const t = await open({ width: +process.env.VW || undefined, height: +process.env.VH || undefined, phone: process.env.PHONE }), p = t.page;
  const all = new Map();
  for (const [name, js] of steps) {
    await t.run(js); await p.waitForTimeout(400);
    for (const scroll of [0, 1, 2, 3]) {
      if (scroll) { const moved = await p.evaluate(() => { const s = document.querySelector('.sheet.on') || (document.querySelector('#ob') && !document.querySelector('#ob').hidden ? document.querySelector('#ob .ob-body') : null) || document.scrollingElement; const b = s.scrollTop; s.scrollTop = b + innerHeight * .7; return s.scrollTop !== b; }); if (!moved) break; await p.waitForTimeout(200); }
      const f = await p.evaluate(pageAudit);
      for (const x of f) { const key = x.k + '|' + x.id; if (!all.has(key)) all.set(key, { ...x, at: name, n: 1 }); else all.get(key).n++; }
    }
    await p.evaluate(() => { for (const s of [document.querySelector('.sheet.on'), document.querySelector('#ob .ob-body'), document.scrollingElement]) if (s) s.scrollTop = 0; });
  }
  const by = {}; for (const x of all.values()) (by[x.k] = by[x.k] || []).push(x);
  for (const k of Object.keys(by)) { console.log('\n== ' + k + ' (' + by[k].length + ')'); for (const x of by[k]) console.log('  ' + x.at.padEnd(18) + ' ' + x.v.padEnd(24) + ' «' + x.t + '»  ' + x.id); }
  if (t.errs.length) console.log('\n== page errors\n  ' + [...new Set(t.errs)].join('\n  '));
  await t.close();
})();
