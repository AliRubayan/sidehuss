#!/usr/bin/env node
// Dabbir studio v3: script JSON ("hf" scenes) + voice -> a HyperFrames project -> MP4.
// Style learned from Saudi app reels (Jayek, BetterMe): dark navy, one idea per beat,
// big headline with a saffron highlight box, app screens in a phone with a colour label,
// fast GSAP cuts timed to each spoken phrase, logo end card.
//   node marketing/studio/hf/build.mjs w1-01 [--draft]
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const M = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HF = process.env.HF_DIR || '/tmp/hf';           // folder with node_modules/hyperframes + gsap
const END = 2.6;
const sh = (c, a, o = {}) => execFileSync(c, a, { stdio: ['ignore', 'pipe', 'pipe'], ...o }).toString();
const dur = f => parseFloat(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
// [word] -> saffron highlight box, {word} -> saffron text
const fmt = s => String(s).replace(/\[([^\]]+)\]/g, '<span class="hl">$1</span>').replace(/\{([^}]+)\}/g, '<span class="sf">$1</span>');

// ---------- app screens shown inside the phone ----------
const SCREENS = {
  voice: (o) => `<div class="scr"><div class="sh">دبّر</div>
    <div class="say" id="${o.id}-say">${o.say || 'لعبت بنش ٣ جولات، وذكرني أذاكر بعد العصر'}</div>
    <div class="wave">${Array.from({ length: 19 }, (_, i) => `<i style="--h:${20 + ((i * 37) % 60)}px"></i>`).join('')}</div>
    ${(o.cards || [['🏋️', 'بنش · ٣ جولات', 'النادي'], ['📚', 'مذاكرة', 'بعد العصر']]).map((c, i) => `<div class="card c${i}" id="${o.id}-c${i}"><b>${c[0]}</b><div><p>${c[1]}</p><small>${c[2]}</small></div></div>`).join('')}
    <div class="mic"><svg viewBox="0 0 48 48"><rect x="16" y="6" width="16" height="26" rx="8" fill="#0f1a3c"/><path d="M10 22a14 14 0 0 0 28 0M24 36v7" stroke="#0f1a3c" stroke-width="4" fill="none" stroke-linecap="round"/></svg></div></div>`,
  day: (o) => `<div class="scr"><div class="sh">يومك</div>
    ${(o.rows || [['الفجر', '٤:٥٨'], ['📚 محاضرة إحصاء', ''], ['الظهر', '١١:٥٢'], ['🏋️ نادي', ''], ['العصر', '٣:٠٢'], ['🚗 مشوار أمي', ''], ['المغرب', '٥:٢٦'], ['العشاء', '٦:٥٦']]).map((r, i) => r[1] ? `<div class="pr r${i}" id="${o.id}-r${i}"><span>${r[0]}</span><em>${r[1]}</em></div>` : `<div class="it r${i}" id="${o.id}-r${i}">${r[0]}</div>`).join('')}</div>`,
  tasks: (o) => `<div class="scr"><div class="sh">مهامك</div>
    ${(o.rows || ['📨 أرسل العرض · الأحد', '📞 كلّم المورّد · بعد الظهر', '📊 جهّز التقرير · الاثنين', '🚗 مشوار أمي · بعد المغرب']).map((r, i) => `<div class="tk r${i}" id="${o.id}-r${i}"><i></i>${r}</div>`).join('')}</div>`,
};

// ---------- scenes: html + animation (absolute times) ----------
function scene(sc, i, t0, t1) {
  const id = `s${i}`, d = (t1 - t0).toFixed(3);
  let html = '', A = [];
  const pop = (sel, at, from = { scale: 1.6, opacity: 0, y: 30 }, dd = 0.35, ease = 'back.out(1.7)') => A.push(`tl.fromTo("${sel}",${JSON.stringify(from)},{scale:1,opacity:1,y:0,x:0,rotation:0,duration:${dd},ease:"${ease}"},${(t0 + at).toFixed(3)});`);
  const head = (lines, top, size) => lines.map((l, k) => `<div class="hd" id="${id}-h${k}" style="top:${top + k * size * 1.3}px;font-size:${size}px">${fmt(l)}</div>`).join('');
  const heads = (n, at = 0.05, step = 0.14) => { for (let k = 0; k < n; k++) pop(`#${id}-h${k}`, at + k * step); };
  switch (sc.type) {
    case 'headline': {
      const n = sc.lines.length, size = sc.size || 150, top = sc.top || (960 - n * size * 0.68);
      html = (sc.sticker ? `<div class="stk" id="${id}-st">${sc.sticker}</div>` : '') + head(sc.lines, top, size);
      if (sc.sticker) pop(`#${id}-st`, 0, { scale: 0, rotation: -20, opacity: 0 }, 0.4);
      heads(n, sc.sticker ? 0.15 : 0.03);
      if (sc.drift !== false) A.push(`tl.to("#${id} .hd",{scale:1.04,duration:${d},ease:"none"},${(t0 + 0.45).toFixed(3)});`);
      break;
    }
    case 'question': { // a question card, the hook of a video
      html = `<div class="qc" id="${id}-q"><div class="qa">؟</div><div class="qt">${fmt(sc.q)}</div></div>` + head(sc.lines || [], 1180, sc.size || 110);
      pop(`#${id}-q`, 0, { scale: 0.3, opacity: 0, y: 80 }, 0.45); heads((sc.lines || []).length, 0.3);
      break;
    }
    case 'logo': {
      html = `<div class="lg" id="${id}-lg"><img src="logo.png"></div><div class="ring" id="${id}-rg"></div>` + head(sc.lines, 1130, sc.size || 120);
      pop(`#${id}-lg`, 0, { scale: 0, rotation: -30, opacity: 0 }, 0.55, 'back.out(2)');
      A.push(`tl.fromTo("#${id}-rg",{scale:0.3,opacity:1},{scale:2.4,opacity:0,duration:0.8,ease:"power2.out"},${(t0 + 0.1).toFixed(3)});`);
      heads(sc.lines.length, 0.3);
      break;
    }
    case 'phone': {
      const so = { id, ...sc };
      html = `<div class="lab" id="${id}-lb" style="--c:${sc.color || '#8fb3ff'}">${sc.label}</div>` + head(sc.lines || [], 300, sc.size || 92) +
        `<div class="ph" id="${id}-ph">${SCREENS[sc.screen](so)}</div>`;
      pop(`#${id}-lb`, 0, { opacity: 0, y: -40, scale: 1 }, 0.3, 'power3.out'); heads((sc.lines || []).length, 0.08);
      A.push(`tl.fromTo("#${id}-ph",{y:900,rotation:6,opacity:1},{y:0,rotation:0,duration:0.55,ease:"power4.out"},${(t0 + 0.05).toFixed(3)});`);
      A.push(`tl.to("#${id}-ph",{y:-40,duration:${d},ease:"none"},${(t0 + 0.6).toFixed(3)});`);
      const span = Math.max(0.8, t1 - t0 - 0.9);
      if (sc.screen === 'voice') {
        A.push(`tl.fromTo("#${id}-say",{clipPath:"inset(0 0 0 100%)"},{clipPath:"inset(0 0 0 0%)",duration:${(span * 0.45).toFixed(2)},ease:"none"},${(t0 + 0.5).toFixed(3)});`);
        A.push(`tl.fromTo("#${id} .wave i",{scaleY:0.2},{scaleY:1,duration:0.18,repeat:${Math.floor((t1 - t0) / 0.18)},yoyo:true,stagger:{each:0.03,from:"center"},ease:"sine.inOut"},${(t0 + 0.4).toFixed(3)});`);
        (sc.cards || [0, 0]).forEach((_, k) => pop(`#${id}-c${k}`, 0.55 + span * 0.5 + k * 0.25, { x: -500, opacity: 0, scale: 1 }, 0.45, 'power4.out'));
      } else {
        const n = (sc.rows || SCREENS[sc.screen]({ id }).match(/id="[^"]*-r\d+"/g)).length;
        for (let k = 0; k < n; k++) pop(`#${id}-r${k}`, 0.45 + k * Math.min(0.22, span / n), { x: -300, opacity: 0, scale: 1 }, 0.35, 'power3.out');
      }
      break;
    }
    case 'apps': { // app tiles: in, then greyed (sad) or merged into the Dabbir icon (merge)
      const T = sc.apps || [['🕌', 'صلاة', '#8fb3ff'], ['🏋️', 'نادي', '#f6d08c'], ['✅', 'مهام', '#9fe0b8'], ['🍽️', 'أكل', '#f2a3a3']];
      html = head(sc.lines || [], 260, sc.size || 100) + T.map(([e, n, c], k) => `<div class="tile" id="${id}-t${k}" style="left:${k % 2 ? 330 : 750}px;top:${860 + Math.floor(k / 2) * 380}px;background:${c}"><b>${e}</b>${n}${sc.sad ? `<span class="dim" id="${id}-d${k}"></span>` : ''}</div>` + (sc.sad ? `<span class="bd" id="${id}-b${k}" style="left:${(k % 2 ? 330 : 750) - 175}px;top:${860 + Math.floor(k / 2) * 380 - 175}px">٠</span>` : '')).join('') + (sc.merge ? `<div class="lg sm" id="${id}-lg"><img src="logo.png"></div>` : '');
      heads((sc.lines || []).length, 0.05);
      const st = sc.stagger ?? 0.12;
      T.forEach((_, k) => pop(`#${id}-t${k}`, (sc.sad || sc.merge ? 0 : 0.1) + k * (sc.sad || sc.merge ? 0 : st), { scale: 0, opacity: 0, rotation: k % 2 ? 12 : -12 }, 0.4));
      if (sc.sad) T.forEach((_, k) => { A.push(`tl.fromTo("#${id}-d${k}",{opacity:0},{opacity:0.62,duration:0.35},${(t0 + 0.35 + k * 0.15).toFixed(3)});`); A.push(`tl.to("#${id}-t${k}",{rotation:${k % 2 ? 6 : -6},duration:0.35},${(t0 + 0.35 + k * 0.15).toFixed(3)});`); pop(`#${id}-b${k}`, 0.55 + k * 0.15, { scale: 0, opacity: 0 }, 0.3); });
      if (sc.merge) { const at = (t0 + (t1 - t0) * 0.45).toFixed(3); T.forEach((_, k) => A.push(`tl.to("#${id}-t${k}",{x:${k % 2 ? 210 : -210},y:${200 - Math.floor(k / 2) * 380},scale:0.2,opacity:0,duration:0.45,ease:"power3.in"},${at});`)); pop(`#${id}-lg`, (t1 - t0) * 0.45 + 0.4, { scale: 0, opacity: 0, rotation: -40 }, 0.5, 'back.out(2)'); }
      break;
    }
    case 'count': {
      html = `<div class="num" id="${id}-n">${sc.from}</div><div class="hd" id="${id}-u" style="top:1180px;font-size:110px">${sc.unit}</div>` + head(sc.lines || [], 1400, 80);
      A.push(`tl.fromTo("#${id}-n",{scale:2.2,opacity:0},{scale:1,opacity:1,duration:0.5,ease:"power4.out"},${t0.toFixed(3)});`);
      A.push(`(function(){const o={v:${sc.from + 16}},el=document.querySelector("#${id}-n");tl.to(o,{v:${sc.from},duration:0.9,ease:"power3.out",onUpdate(){el.textContent=String(Math.round(o.v)).replace(/\\d/g,d=>"٠١٢٣٤٥٦٧٨٩"[d])}},${t0.toFixed(3)})})();`);
      pop(`#${id}-u`, 0.5); heads((sc.lines || []).length, 0.75);
      break;
    }
    case 'form': {
      html = head(sc.lines, 300, sc.size || 120) + [0, 1, 2, 3, 4].map(k => `<div class="fld" id="${id}-f${k}" style="top:${760 + k * 170}px"></div>`).join('') + `<svg class="x" viewBox="0 0 1080 1920"><path id="${id}-x1" d="M180 740 L900 1560"/><path id="${id}-x2" d="M900 740 L180 1560"/></svg>`;
      heads(sc.lines.length, 0.03); for (let k = 0; k < 5; k++) pop(`#${id}-f${k}`, 0.05 + k * 0.06, { x: 200, opacity: 0, scale: 1 }, 0.3, 'power3.out');
      ['x1', 'x2'].forEach((x, k) => A.push(`tl.fromTo("#${id}-${x}",{strokeDashoffset:1100},{strokeDashoffset:0,duration:0.3,ease:"power2.in"},${(t0 + (t1 - t0) * 0.4 + k * 0.18).toFixed(3)});`));
      break;
    }
    case 'stretch': { // kashida: the word grows with tatweel, a ruler measures it
      const [a, b] = sc.word.split('|'), maxK = sc.k || 7;
      html = head(sc.lines || [], 330, sc.size || 96) + `<div class="hd big" id="${id}-w" style="top:820px;font-size:${sc.wsize || 230}px">${a}${b}</div><div class="rul" id="${id}-ru"></div><div class="meas" id="${id}-m">+٠px</div>`;
      heads((sc.lines || []).length, 0.03); pop(`#${id}-w`, 0.05, { scale: 1.4, opacity: 0, y: 0 }, 0.3);
      A.push(`(function(){const o={k:0},el=document.querySelector("#${id}-w"),m=document.querySelector("#${id}-m");tl.to(o,{k:${maxK},duration:${Math.min(1.2, (t1 - t0) * 0.6).toFixed(2)},ease:"power2.inOut",onUpdate(){const k=Math.round(o.k);el.textContent="${a}"+"ـ".repeat(k)+"${b}";m.textContent="+"+String(k*31).replace(/\\d/g,d=>"٠١٢٣٤٥٦٧٨٩"[d])+"px"}},${(t0 + 0.35).toFixed(3)})})();`);
      A.push(`tl.fromTo("#${id}-ru",{scaleX:0},{scaleX:1,duration:${Math.min(1.2, (t1 - t0) * 0.6).toFixed(2)},ease:"power2.inOut"},${(t0 + 0.35).toFixed(3)});`);
      pop(`#${id}-m`, 0.5, { opacity: 0, y: 20, scale: 1 }, 0.3, 'power2.out');
      break;
    }
    case 'chapter': { // interstitial: small label, big number, word, saffron underline
      html = `<div class="ck" id="${id}-k">${sc.kicker || ''}</div><div class="num cn" id="${id}-n">${sc.num}</div><div class="hd" id="${id}-h0" style="top:1180px;font-size:${sc.size || 110}px">${fmt(sc.word)}</div><div class="ul" id="${id}-u"></div>` + head(sc.lines || [], 1420, 70).replace(/-h0"/g, '-x0"');
      pop(`#${id}-k`, 0, { opacity: 0, y: 20, scale: 1 }, 0.3, 'power2.out'); pop(`#${id}-n`, 0.08, { scale: 2, opacity: 0, y: 0 }, 0.45, 'power4.out'); pop(`#${id}-h0`, 0.3);
      A.push(`tl.fromTo("#${id}-u",{scaleX:0},{scaleX:1,duration:0.35,ease:"power3.out"},${(t0 + 0.45).toFixed(3)});`);
      if (sc.from) A.push(`(function(){const o={v:${sc.from}},el=document.querySelector("#${id}-n");tl.to(o,{v:${sc.to},duration:0.9,ease:"power3.out",onUpdate(){el.textContent=String(Math.round(o.v)).replace(/\\d/g,d=>"٠١٢٣٤٥٦٧٨٩"[d])}},${(t0 + 0.1).toFixed(3)})})();`);
      if ((sc.lines || []).length) pop(`#${id}-x0`, 0.7);
      break;
    }
    case 'terminal': { // behind the scenes: this very video being rendered
      html = head(sc.lines || [], 250, sc.size || 100) + `<div class="term" id="${id}-t"><div class="tb"><i></i><i></i><i></i><span>studio — دبّر</span></div><div class="tc">$ node studio/hf/build.mjs ${sc.vid || 'w1-01'}<br><span class="dimt">rendering · 30fps · 1080×1920</span><div class="pb"><div class="pf" id="${id}-p"></div></div><span id="${id}-f" class="dimt">0 / 633 frames</span></div></div>`;
      heads((sc.lines || []).length, 0.05);
      A.push(`tl.fromTo("#${id}-t",{y:500,opacity:0},{y:0,opacity:1,duration:0.5,ease:"power4.out"},${(t0 + 0.2).toFixed(3)});`);
      A.push(`tl.fromTo("#${id}-p",{scaleX:0},{scaleX:1,duration:${(t1 - t0 - 0.8).toFixed(2)},ease:"none"},${(t0 + 0.6).toFixed(3)});`);
      A.push(`(function(){const o={v:0},el=document.querySelector("#${id}-f");tl.to(o,{v:633,duration:${(t1 - t0 - 0.8).toFixed(2)},ease:"none",onUpdate(){el.textContent=Math.round(o.v)+" / 633 frames"}},${(t0 + 0.6).toFixed(3)})})();`);
      break;
    }
    case 'list': { // words stack one by one, big type
      const n = sc.items.length, size = sc.size || 170, top = 960 - n * size * 0.66;
      html = sc.items.map((w, k) => `<div class="hd" id="${id}-h${k}" style="top:${top + k * size * 1.32}px;font-size:${size}px">${fmt(w)}</div>`).join('');
      const span = (t1 - t0 - 0.3) / n; for (let k = 0; k < n; k++) pop(`#${id}-h${k}`, 0.02 + k * span, { x: 260, opacity: 0, scale: 1, y: 0 }, 0.28, 'power4.out');
      break;
    }
    case 'voice': { // minimal: one headline and a live voice waveform
      html = head(sc.lines, 420, sc.size || 120) + `<div class="vw">${Array.from({ length: 27 }, (_, k) => `<i style="--h:${60 + ((k * 53) % 230)}px"></i>`).join('')}</div><div class="vdot" id="${id}-d"></div>`;
      heads(sc.lines.length, 0.03);
      A.push(`tl.fromTo("#${id} .vw i",{scaleY:0.08},{scaleY:1,duration:0.16,repeat:${Math.floor((t1 - t0) / 0.16)},yoyo:true,stagger:{each:0.025,from:"center"},ease:"sine.inOut"},${(t0 + 0.2).toFixed(3)});`);
      pop(`#${id}-d`, 0.1, { scale: 0, opacity: 0 }, 0.4);
      break;
    }
    case 'memory': {
      html = `<div class="mem" id="${id}-m"></div><div class="grain"></div>` + head(sc.lines, sc.top || 620, sc.size || 130).replace(/class="hd"/g, 'class="hd dk"');
      A.push(`tl.fromTo("#${id}-m",{scale:1},{scale:1.12,duration:${d},ease:"none"},${t0.toFixed(3)});`);
      heads(sc.lines.length, 0.1, 0.5);
      break;
    }
    case 'stack': {
      const C = ['#8fb3ff', '#f6d08c', '#9fe0b8', '#f2a3a3'];
      html = head(sc.lines, 300, sc.size || 130) + sc.items.map((t, k) => `<div class="pill" id="${id}-p${k}" style="top:${1500 - k * 190}px;background:${C[k % 4]};transform:rotate(${k % 2 ? 4 : -5}deg)">${t}</div>`).join('');
      heads(sc.lines.length, 0.03); sc.items.forEach((_, k) => A.push(`tl.fromTo("#${id}-p${k}",{y:-1400},{y:0,duration:0.45,ease:"bounce.out"},${(t0 + 0.2 + k * 0.35).toFixed(3)});`));
      break;
    }
  }
  const light = sc.theme ? sc.theme === 'light' : i % 2 === 0;
  const bar = `<div class="bar">${Array.from({ length: scene.n }, (_, k) => `<i class="${k === i ? 'on' : k < i ? 'done' : ''}"></i>`).join('')}</div><div class="chap">${String(i + 1).padStart(2, '0').replace(/\d/g, x => '٠١٢٣٤٥٦٧٨٩'[x])} · ${sc.chap || ''}</div>`;
  return { html: `<section id="${id}" class="clip sc ${sc.type === 'memory' ? '' : light ? 'lt' : 'dkt'}" data-start="${t0.toFixed(3)}" data-duration="${d}" data-track-index="1"${sc.type === 'memory' ? ' style="background:#2b1d10"' : ''}>${html}${bar}</section>`, anim: A.join('\n') };
}

function page(s, T, beats, total) {
  scene.n = beats.length;
  const parts = beats.map((b, i) => scene(b, i, b.t0, b.t1));
  const endT = total.toFixed(3);
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=1080, height=1920">
<script src="gsap.min.js"></script>
<style>
@font-face{font-family:R;src:url(ReadexPro.ttf);font-weight:200 700}
@font-face{font-family:D;src:url(Alexandria-Arabic-900.woff2);font-weight:900;unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200F,U+060C,U+061F}
@font-face{font-family:D;src:url(Alexandria-Latin-900.woff2);font-weight:900;unicode-range:U+0000-00FF}
:root{--n:#0f1a3c;--sand:#f2e6cc;--saf:#f5a524}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden;background:var(--n);font-family:R,sans-serif}
#root{position:relative;width:1080px;height:1920px;overflow:hidden;background:radial-gradient(circle at 50% 38%,#1f2e6a 0,#0f1a3c 62%)}
.clip{position:absolute;inset:0}
.sc{overflow:hidden}
.hd{position:absolute;left:60px;right:60px;text-align:center;color:var(--sand);font-family:D,R,sans-serif;font-weight:900;line-height:1.3}
.hd.sm{font-family:R,sans-serif;font-weight:600;opacity:.75}
.hd.dk{color:#2b1d10}
.hl{background:var(--saf);color:var(--n);padding:0 .22em;border-radius:.16em;display:inline-block;line-height:1.2}
.sf{color:var(--saf)}
.stk{position:absolute;top:470px;left:50%;margin-left:-110px;width:220px;height:220px;border-radius:50%;background:var(--saf);color:var(--n);font-size:120px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 20px 60px rgba(245,165,36,.35)}
.qc{position:absolute;top:620px;left:110px;right:110px;background:#fff;border-radius:44px;padding:44px 50px;display:flex;gap:30px;align-items:center;box-shadow:0 30px 80px rgba(0,0,0,.45)}
.qa{flex:none;width:110px;height:110px;border-radius:50%;background:var(--saf);color:var(--n);font-size:80px;font-weight:700;display:flex;align-items:center;justify-content:center}
.qt{color:var(--n);font-size:64px;font-weight:700;line-height:1.3}
.lg{position:absolute;top:520px;left:50%;margin-left:-210px;width:420px;height:420px}
.lg img{width:100%;height:100%}
.lg.sm{top:900px;margin-left:-180px;width:360px;height:360px}
.ring{position:absolute;top:530px;left:50%;margin-left:-200px;width:400px;height:400px;border-radius:50%;border:8px solid var(--saf)}
.lab{position:absolute;top:150px;left:50%;transform:translateX(-50%);color:var(--c);font-size:52px;font-weight:700;border-bottom:6px solid var(--c);padding-bottom:6px;white-space:nowrap}
.ph{position:absolute;top:640px;left:50%;margin-left:-330px;width:660px;height:1340px;border-radius:90px;background:#060b1e;border:14px solid #2a3570;box-shadow:0 40px 120px rgba(0,0,0,.6);overflow:hidden}
.scr{position:absolute;inset:0;padding:70px 46px;background:linear-gradient(#141f4a,#0b1430)}
.sh{color:var(--sand);font-size:56px;font-weight:700;margin-bottom:40px}
.say{color:var(--sand);font-size:46px;line-height:1.45;font-weight:600;min-height:200px}
.wave{display:flex;gap:9px;align-items:center;justify-content:center;height:110px;margin:20px 0 30px}
.wave i{display:block;width:12px;height:var(--h);border-radius:6px;background:var(--saf)}
.card{display:flex;gap:24px;align-items:center;background:#f2e6cc;border-radius:30px;padding:24px 28px;margin-bottom:22px}
.card b{font-size:64px}.card p{color:var(--n);font-size:44px;font-weight:700}.card small{color:#5b6280;font-size:34px;font-weight:600}
.mic{position:absolute;bottom:80px;left:50%;margin-left:-80px;width:160px;height:160px;border-radius:50%;background:var(--saf);display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 26px rgba(245,165,36,.18)}
.mic svg{width:84px;height:84px}
.pr{display:flex;justify-content:space-between;color:var(--saf);font-size:42px;font-weight:700;padding:16px 6px;border-top:3px solid rgba(242,230,204,.15)}
.pr em{font-style:normal;color:var(--sand);opacity:.7}
.it{background:#f2e6cc;color:var(--n);font-size:40px;font-weight:700;border-radius:26px;padding:18px 26px;margin:6px 30px 10px 0}
.tk{display:flex;gap:22px;align-items:center;background:#f2e6cc;color:var(--n);font-size:40px;font-weight:700;border-radius:28px;padding:30px 28px;margin-bottom:24px}
.tk i{flex:none;width:44px;height:44px;border-radius:12px;border:5px solid var(--n)}
.tile{position:absolute;width:300px;height:300px;margin:-150px 0 0 -150px;border-radius:76px;display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--n);font-size:52px;font-weight:700;box-shadow:0 26px 60px rgba(0,0,0,.45)}
.tile b{font-size:120px;line-height:1.1}
.dim{position:absolute;inset:0;border-radius:76px;background:#1a1f33}
.bd{position:absolute;width:90px;height:90px;border-radius:50%;background:#e5484d;color:#fff;font-size:54px;display:flex;align-items:center;justify-content:center}
.num{position:absolute;top:420px;left:0;right:0;text-align:center;color:var(--saf);font-family:D,R,sans-serif;font-size:560px;font-weight:900;line-height:1.2}
.fld{position:absolute;left:150px;right:150px;height:120px;border-radius:24px;border:6px solid currentColor;opacity:.85}
.lt .fld{color:#0f1a3c}.dkt .fld{color:#f2e6cc}
.x{position:absolute;inset:0;width:1080px;height:1920px}
.x path{stroke:#e5484d;stroke-width:52;stroke-linecap:round;fill:none;stroke-dasharray:1100}
.mem{position:absolute;inset:-60px;background:radial-gradient(circle at 50% 42%,#e3c594,#8a6238 75%)}
.grain{position:absolute;inset:0;background-image:repeating-radial-gradient(circle at 17% 23%,rgba(0,0,0,.08) 0 1px,transparent 1px 4px);box-shadow:inset 0 0 220px rgba(43,29,16,.75)}
.pill{position:absolute;left:50%;margin-left:-260px;width:520px;text-align:center;color:var(--n);font-size:84px;font-weight:700;border-radius:999px;padding:30px 0;box-shadow:0 20px 50px rgba(0,0,0,.4)}

.sc.lt{background:#f2e6cc}
.sc.dkt{background:#0f1a3c}
.lt .hd{color:#0f1a3c}
.lt .ring{border-color:#0f1a3c}
.bar{position:absolute;top:96px;left:60px;display:flex;gap:10px;direction:ltr;z-index:6}
.bar i{display:block;width:46px;height:8px;border-radius:4px;background:currentColor;opacity:.25}
.bar i.done{opacity:.7}.bar i.on{opacity:1;background:var(--saf)}
.lt .bar{color:#0f1a3c}.dkt .bar{color:#f2e6cc}
.chap{position:absolute;top:80px;right:60px;font-size:34px;font-weight:600;z-index:6}
.lt .chap{color:#0f1a3c}.dkt .chap{color:#f2e6cc}
.big{line-height:1.3;white-space:nowrap}
.vw{position:absolute;top:900px;left:0;right:0;height:320px;display:flex;gap:14px;align-items:center;justify-content:center}
.vw i{display:block;width:16px;height:var(--h);border-radius:8px;background:currentColor}
.lt .vw{color:#0f1a3c}.dkt .vw{color:#f2e6cc}
.vw i:nth-child(7n+3){background:var(--saf)}
.vdot{position:absolute;top:1400px;left:50%;margin-left:-70px;width:140px;height:140px;border-radius:50%;background:var(--saf);box-shadow:0 0 0 28px rgba(245,165,36,.2)}
.rul{position:absolute;top:1180px;left:140px;right:140px;height:24px;border-left:4px solid var(--saf);border-right:4px solid var(--saf);background:linear-gradient(var(--saf),var(--saf)) center/100% 4px no-repeat}
.meas{position:absolute;top:1230px;left:0;right:0;text-align:center;color:var(--saf);font-size:44px;font-weight:700;direction:ltr}
.ck{position:absolute;top:380px;left:0;right:0;text-align:center;font-size:54px;font-weight:600;opacity:.6}
.lt .ck,.lt .cn{color:#0f1a3c}.dkt .ck{color:#f2e6cc}
.num.cn{top:520px;font-size:440px}
.dkt .num.cn{color:#f2e6cc}
.ul{position:absolute;top:1360px;left:50%;margin-left:-90px;width:180px;height:12px;border-radius:6px;background:var(--saf)}
.term{position:absolute;top:780px;left:70px;right:70px;border-radius:30px;background:#060b1e;box-shadow:0 40px 100px rgba(0,0,0,.5);overflow:hidden;direction:ltr}
.tb{display:flex;gap:14px;align-items:center;padding:24px 30px;background:#1a2550}
.tb i{width:22px;height:22px;border-radius:50%;background:#f2643a}.tb i:nth-child(2){background:#f5a524}.tb i:nth-child(3){background:#9fe0b8}
.tb span{margin-left:20px;color:#a9b0cc;font-size:30px}
.tc{padding:40px 36px;color:#f2e6cc;font:600 38px/1.7 monospace}
.dimt{color:#a9b0cc;font-size:32px}
.pb{height:26px;border-radius:13px;background:#26336a;margin:26px 0 14px;overflow:hidden}
.pf{height:100%;background:var(--saf);transform-origin:left}
#brand{position:absolute;inset:auto;bottom:70px;right:60px;display:flex;gap:16px;align-items:center;color:#8a8fa8;font-size:40px;font-weight:700;opacity:.9;z-index:5}
#brand img{width:64px;height:64px}
#ai{position:absolute;inset:auto;bottom:84px;left:60px;color:#8a8fa8;opacity:.9;font-size:28px;z-index:5}
#flash{position:absolute;inset:0;background:var(--sand);opacity:0;z-index:4;pointer-events:none}
#end{background:var(--saf)}
#end .lg{top:560px}
#end .hd{color:var(--n)}
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${(total + END).toFixed(3)}" data-width="1080" data-height="1920">
${parts.map(p => p.html).join('\n')}
<section id="end" class="clip sc" data-start="${endT}" data-duration="${END}" data-track-index="1"><div class="lg" id="e-lg"><img src="logo.png"></div><div class="hd" id="e-h0" style="top:1080px;font-size:120px">نطلق <span style="white-space:nowrap">٢٧ ديسمبر</span></div><div class="hd" id="e-h1" style="top:1290px;font-size:60px;font-weight:600">تابعنا وكن أول من يجرّبه</div></section>
<div id="brand" class="clip" data-start="0" data-duration="${total.toFixed(3)}" data-track-index="2"><img src="logo.png">دبّر</div>
<div id="ai" class="clip" data-start="0" data-duration="${(total + END).toFixed(3)}" data-track-index="2">صوت مولّد بالذكاء الاصطناعي</div>
<div id="flash" class="clip" data-start="0" data-duration="${(total + END).toFixed(3)}" data-track-index="3"></div>
<audio id="vo" class="clip" src="voice.mp3" data-start="0" data-duration="${total.toFixed(3)}" data-track-index="4" data-volume="1"></audio>
<audio id="mu" class="clip" src="music.wav" data-start="0" data-duration="${(total + END).toFixed(3)}" data-track-index="5" data-volume="0.3"></audio>
</div>
<script>
const tl = gsap.timeline({ paused: true });
${parts.map(p => p.anim).join('\n')}
tl.set("#flash",{opacity:0},0);
${beats.slice(1).map(b => `tl.fromTo("#flash",{opacity:0.28},{opacity:0,duration:0.14,ease:"power1.out",immediateRender:false},${b.t0.toFixed(3)});`).join('\n')}
tl.fromTo("#flash",{opacity:0.28},{opacity:0,duration:0.14,immediateRender:false},${endT});
tl.fromTo("#e-lg",{scale:0,rotation:-30,opacity:0},{scale:1,rotation:0,opacity:1,duration:0.5,ease:"back.out(2)"},${endT});
tl.fromTo("#e-h0",{scale:1.6,opacity:0},{scale:1,opacity:1,duration:0.35,ease:"back.out(1.7)"},${(total + 0.25).toFixed(3)});
tl.fromTo("#e-h1",{y:30,opacity:0},{y:0,opacity:1,duration:0.35},${(total + 0.5).toFixed(3)});
window.__timelines = window.__timelines || {}; window.__timelines["main"] = tl; tl.seek(0);
</script></body></html>`;
}

export function build(id, { draft = false } = {}) {
  const s = JSON.parse(readFileSync(join(M, 'scripts', `${id}.json`), 'utf8'));
  if (!s.hf) throw new Error(`${id}: no "hf" scenes`);
  const voice = join(M, s.voice_file || `media/voice/${id}.mp3`);
  if (!existsSync(voice)) throw new Error(`${id}: no voice file`);
  const total = dur(voice);
  // one scene per spoken phrase (split on pauses); else spread evenly
  const sil = [...spawnSync('ffmpeg', ['-i', voice, '-af', 'silencedetect=n=-35dB:d=0.18', '-f', 'null', '-']).stderr.toString().matchAll(/silence_(start|end): ([\d.]+)/g)].map(m => +m[2]);
  let starts = [0]; for (let i = 1; i < sil.length; i += 2) if (sil[i] < total - 0.3) starts.push(sil[i]);
  if (starts.length !== s.hf.length) { console.error(`${id}: ${starts.length} phrases vs ${s.hf.length} scenes, spreading evenly`); starts = s.hf.map((_, i) => total * i / s.hf.length); }
  const beats = s.hf.map((b, i) => ({ ...b, t0: starts[i], t1: i + 1 < starts.length ? starts[i + 1] : total }));
  const P = join('/tmp/hfp', id); rmSync(P, { recursive: true, force: true }); mkdirSync(P, { recursive: true });
  copyFileSync(join(HF, 'node_modules/gsap/dist/gsap.min.js'), join(P, 'gsap.min.js'));
  copyFileSync(join(M, 'studio/fonts/ReadexPro.ttf'), join(P, 'ReadexPro.ttf'));
  for (const f of ['Alexandria-Arabic-900.woff2', 'Alexandria-Latin-900.woff2']) copyFileSync(join(M, 'studio/fonts', f), join(P, f));
  copyFileSync(join(M, 'brand/dabbir-endcard-logo.png'), join(P, 'logo.png'));
  copyFileSync(voice, join(P, 'voice.mp3'));
  sh('python3', [join(M, 'studio/music.py'), join(P, 'music.wav'), (total + END).toFixed(2), beats.slice(1).map(b => b.t0.toFixed(2)).join(',')]);
  writeFileSync(join(P, 'index.html'), page(s, total, beats, total));
  writeFileSync(join(P, 'meta.json'), JSON.stringify({ id, name: id }));
  writeFileSync(join(P, 'hyperframes.json'), readFileSync(join(HF, 't1/hyperframes.json')));
  const out = join(M, 'media', `${id}.mp4`);
  if (process.argv.includes('--html')) return { id, project: P };
  sh('npx', ['--prefix', HF, 'hyperframes', 'render', '--quality', draft ? 'draft' : 'delivery', '-o', out], { cwd: P, timeout: 1200000 });
  const q = { id, video: `media/${id}.mp4`, title: s.title, caption: s.caption, platforms: s.platforms, scheduled_at: s.scheduled_at || null };
  writeFileSync(join(M, 'queue', `${id}.json`), JSON.stringify(q, null, 2) + '\n');
  return { id, out, seconds: +(total + END).toFixed(1), scenes: beats.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const id of process.argv.slice(2).filter(a => !a.startsWith('--'))) console.log(build(id, { draft: process.argv.includes('--draft') }));
}
