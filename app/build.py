# Builds دبّر's screens from the web app (public/index.html of روتين) with the smallest set of changes.
# The same output runs in two places: the artifact (in a browser) and the iPhone app (ios/Dabbir/Web, shown by
# WebAppView.swift). Run from the repo root:
#   npx esbuild@0.24.0 app/entry.js --bundle --format=iife --global-name=DabbirAPI --outfile=ios/Dabbir/Web/api.js   (the server's code, for the page)
#   python3 app/build.py public/index.html ios/Dabbir/Web
# The second argument is the folder to write to. Fonts, icons and lib/ (pdf.js, Chart.js) already live there.
# For the artifact: copy ios/Dabbir/Web to another folder and run the same line on it with CHART_CDN=1.
import re, os, sys, shutil
src = open(sys.argv[1], encoding="utf8").read()
s = src
OUT = sys.argv[2]
D = os.path.dirname(os.path.abspath(__file__))

def rep(old, new, count=1):
    global s
    if old not in s:
        raise SystemExit("patch not found: " + old[:80])
    s = s.replace(old, new, count)

# 1. name only (the palm, colours and layout stay as they are)
s = re.sub(r'(?<![؀-ۿ])روتين(?![؀-ۿ])', 'دبّر', s)

# 2. the server runs inside the page (shim.js + api.js)
# Chart.js: the iPhone app carries its own copy (it has to draw with no network). The artifact keeps loading it
# from the CDN, as the web app does (CHART_CDN=1), so the artifact holds only files that are written here.
CHART = '<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"></script>'
CHART_CDN = bool(os.environ.get("CHART_CDN"))
rep(CHART, (CHART if CHART_CDN else '<script src="lib/chart.umd.min.js"></script>') + '\n<script src="api.js"></script>\n<script src="shim.js"></script><script src="motion.js"></script><script src="reminders.js"></script>')
rep('const KEY=new URLSearchParams(location.search).has("demo")?"routine.demo.v3":"routine.v1"; const IS_DEMO=KEY==="routine.demo.v3";',
    'const IS_DEMO=!window.__REAL, KEY=IS_DEMO?"dabbir.proto.v1":"dabbir.v1";')
rep('await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");', 'await loadScript("lib/pdf.min.js");')
rep('pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";', 'pdfjsLib.GlobalWorkerOptions.workerSrc="lib/pdf.worker.min.js";')

# 3. sign-in: Apple only, and asked only of a person who said yes to the AI. The account holds the count of smart
# notes and the subscription's record for them, and nothing else, so a person who goes on without the AI needs none
# (Apple's review rule 5.1.1(v)): their first step has no Apple button and "ابدأ" is open. They are asked the day
# they turn the AI on, from the profile (proto.js, section 2).
rep('any=(L.apple||L.google)&&!IS_DEMO&&!TOKEN;', 'any=!ME&&(!window.__aiYes||window.__aiYes());')
rep('${TOKEN&&ME?`<p class="ohint" style="text-align:center">دخلت باسم ${esc(ME.email||ME.name||"حسابك")} ✓</p>`:""}',
    '${ME?`<p class="ohint" style="text-align:center">دخلت بحساب Apple ✓</p>`:""}')
rep('cta=any?"ابدأ بدون حساب":"ابدأ"; }', 'cta="ابدأ"; ok=!any; }')
# The old web app keeps a person's entries in their account. دبّر keeps them on the phone: its account holds a count of
# smart notes and the subscription and nothing else (the privacy text says the same), so the line under the button says that.
rep('بياناتك تنحفظ في حسابك وترجع لك لو غيّرت جوالك.', 'حسابك يحفظ عدد ملاحظاتك الذكية واشتراكك بس.')
# In a build for people the phone asks Apple (window.__appleSignIn, proto.js section 9). Here and on the test link the
# button stands in for it.
rep('function signIn(p){', 'function signIn(p){ if(window.__appleSignIn){ window.__appleSignIn(); return; } ME={id:"apple",name:"",email:""}; toast("دخلت بحساب Apple"); obStep=Math.max(obStep,1); drawOb(); return;')

# 4. last onboarding step: a real app asks for notifications instead of "Add to Home Screen"
i = s.index('if(obStep===7){ body=`<h2>ثبّته على جوالك</h2>')
j = s.index('cta="يلا نبدأ"; }', i) + len('cta="يلا نبدأ"; }')
s = s[:i] + '''if(obStep===7){ body=`<h2>خلّنا نذكّرك</h2>
      <div class="oinst"><div><b>١</b><span>بالصلاة، قبل الأذان بعشر دقايق</span></div><div><b>٢</b><span>بالنادي، يوم تمرينك بعد الصلاة</span></div><div><b>٣</b><span>بمهامك، قبل موعدها</span></div></div>
      <p class="ohint" style="text-align:center">بيطلب منك الجوال الإذن، وتقدر تغيّره من الإعدادات.</p>`; cta="يلا نبدأ"; }''' + s[j:]

# 5. voice: this browser's dictation (the iPhone app uses the phone's own on-device speech)
i = s.index('function startVoice(){'); j = s.index('\n', s.index('try{ r.start(); }catch(e){} }', i))
s = s[:i] + '''function startVoice(){ const d=window.__dict, b=$("#micBtn");
  if(!d){ toast("الصوت يشتغل في كروم على الكمبيوتر. اكتبها هنا."); const i=$("#smartIn"); if(i) i.focus(); return; }
  if(window.__listening){ d.stop().catch(()=>{}); return; }
  window.__heard=""; window.__listening=true; b&&b.classList.add("rec");
  d.start().catch(e=>{ window.__listening=false; b&&b.classList.remove("rec"); if(e&&e.code==="not_granted"){ if(window.__settings) toast("المايك مقفل. افتحه من الإعدادات، أو اكتبها.",window.__settings,"الإعدادات"); else toast("المايك مقفل. افتحه من إعدادات المتصفح، أو اكتبها."); }
    else toast(e&&e.code==="unavailable"?"الإملاء العربي مو متوفر على هالجهاز. اكتبها هنا.":"ما قدرنا نفتح المايك. اكتبها هنا."); const i=$("#smartIn"); if(i) i.focus(); }); }''' + s[j:]

# 6. free plan meter under the box
rep('<p class="hint" style="margin:8px 0 0">مثل: «شاورما وكوب ماء» · «واجب فيزياء الخميس ٨م» · «٧٨.٤»</p>`;',
    '<p class="hint" style="margin:8px 0 0">مثل: «تغديت كبسة بـ٣٥» · «واجب فيزياء الخميس ٨م» · «بنش ٣ جولات ٦٠ كيلو»</p><p class="hint" id="aiMeter" style="margin:4px 0 0"></p>`; setTimeout(()=>window.__meter&&window.__meter(),0);')

# 7. bank statement: read by code on the phone; the file never goes to an AI
rep('''const viaAI=async(payload,label)=>{ if(aiOff()) return fail("قراءة PDF والصور تحتاج الذكاء الاصطناعي، وهو مو مفعّل بعد. صدّر الكشف CSV من تطبيق البنك.");''',
    '''const byCode=(text,label)=>{ wait(label); const st=DabbirAPI.parseStatement(text||""); if(!st.txs.length) return fail(window.__APP?"ما لقينا عمليات بتاريخ ومبلغ. جرّب كشف PDF من تطبيق البنك أو CSV.":"ما لقينا عمليات بتاريخ ومبلغ. لو الكشف صورة، التطبيق على الآيفون يقرأه بالجوال نفسه. هنا جرّب PDF من تطبيق البنك أو CSV."); setTimeout(()=>done(st.txs,file.name,{bank:st.bank}),400); };
  const viaAI=async(payload,label)=>{ if(true) return fail(window.__APP?"قراءة صورة الكشف جاية في تحديث قريب. جرّب كشف PDF من تطبيق البنك أو CSV.":"الصور تنقرأ في تطبيق الآيفون بالجوال نفسه، بدون ما تطلع. هنا جرّب PDF من تطبيق البنك أو CSV.");''')
rep('else viaAI({text:String(r.result).slice(0,60000)},"الملف بصيغة غريبة، نخلي الذكاء الاصطناعي يقرأه"); };',
    'else byCode(String(r.result),"نقرأ الملف على جهازك"); };')
rep('pdfToImages(file).then(p=>viaAI({images:p.images,text:p.text.slice(0,40000)},`نقرأ ${p.images.length} صفحات${p.pages>p.images.length?` (أول ${p.images.length} من ${p.pages})`:""}`)).catch(x=>fail(netMsg(x))); return; }',
    'pdfText(file).then(t=>byCode(t,"نقرأ الكشف على جهازك")).catch(x=>fail("ما قدرنا نفتح الملف")); return; }')
rep('<div class="hint" style="text-align:center">ملف CSV يُقرأ على جوالك. الصور وPDF يقرأها الذكاء الاصطناعي.</div>',
    '<div class="hint" style="text-align:center">الكشف يُقرأ على جوالك، والملف ما يطلع منه.</div>')


# 12. training: ask which exercises they don't want (swapped for another one for the same muscle),
#     and a simpler "your plan is ready" screen (cards stacked, no dense text block, nothing cut at the edge)
rep('const bad=new Set((p.inj||[]).flatMap(k=>INJ[k]||[])),', 'const bad=new Set([...(p.inj||[]).flatMap(k=>INJ[k]||[]),...(p.skip||[])]),')
rep('p.where,p.inj,p.focus,', 'p.where,p.inj,p.skip,p.focus,')
rep('<div class="olab">عضلة تبي تركز عليها؟</div>',
    '<div class="olab">تمارين ما تبيها؟</div>\n      <div class="ochips">${SKIPABLE.map(n=>`<button type="button" class="${(p.skip||[]).includes(n)?"on":""}" data-skip="${n}">${n}</button>`).join("")}</div>\n      <p class="ohint" style="margin-top:6px">نبدّلها بتمرين ثاني لنفس العضلة.</p>\n      <div class="olab">عضلة تبي تركز عليها؟</div>')
rep('if(b.dataset.inj){ const k=b.dataset.inj;',
    'if(b.dataset.skip){ const n=b.dataset.skip, sk=p.skip||[]; p.skip=sk.includes(n)?sk.filter(x=>x!==n):[...sk,n]; p.plan=null; drawOb(); return; }\n  if(b.dataset.inj){ const k=b.dataset.inj;')
rep('const INJ_AR={', 'const SKIPABLE=["سكوات","ديدلفت","ديدلفت روماني","بنش بريس","تجديف بالبار","ضغط أكتاف","ليق برس","سحب أمامي","رفرفة جانبية","سمانة"];\nconst INJ_AR={')
rep('${an?`<ul class="oan2">${an.lines.map(l=>`<li>${l}</li>`).join("")}</ul>`:""}',
    '${p.skip&&p.skip.length?`<p class="ohint" style="margin:10px 0 0">بدّلنا: ${p.skip.map(esc).join("، ")}</p>`:""}')
s = re.sub(r'\n      <div class="olab">مجموعات كل عضلة بالأسبوع</div>\n      <div class="ovol">.*?</div>', '', s, count=1)
assert 'مجموعات كل عضلة بالأسبوع</div>\n      <div class="ovol">' not in s

# 13. calculation gate fixes (loops/calc): no "-0", no "0 اشتراكات" line, the money tab uses the
#     tested merchant list (DabbirAPI.merchantCat) when its own short list says "other"
rep('const fmt = (n,d=0) => n==null||isNaN(n)?"–":Number(n).toLocaleString("en-US",{maximumFractionDigits:d});',
    'const fmt = (n,d=0) => n==null||isNaN(n)?"–":(Number((+n).toFixed(d))||0).toLocaleString("en-US",{maximumFractionDigits:d});')
rep('<div class="insight">${ico("ring","#7B61FF")}<span>عندك <b class="num">${subs.length}</b> اشتراكات بـ <b class="num">${fmt(subsT)}</b> ريال شهرياً. راجعها: ${subs.map(s=>esc(s.desc)).slice(0,4).join("، ")}.</span></div>',
    '${subs.length?`<div class="insight">${ico("ring","#7B61FF")}<span>عندك <b class="num">${subs.length}</b> اشتراكات بـ <b class="num">${fmt(subsT)}</b> ريال شهرياً. راجعها: ${subs.map(s=>esc(s.desc)).slice(0,4).join("، ")}.</span></div>`:""}')
rep('for(const [k,r] of RULES) if(r.test(d)) return k; return "other"; };',
    'for(const [k,r] of RULES) if(r.test(d)) return k; const m=window.DabbirAPI&&DabbirAPI.merchantCat&&DabbirAPI.merchantCat(d); return ({food:"food",coffee:"food",transport:"transport",bills:"bills",shopping:"shop"})[m]||"other"; };')

# 14. money never leaves the phone: not synced, not kept on the server
assert 'const LOCAL_ONLY=["pushIds","mailPulled","snooze","finance","catRules"];' in s  # in the web app itself since 0.12.1

# no web-app manifest in the bundle (the artifact and the iPhone app don't use one)
rep('<link rel="manifest" href="manifest.webmanifest">\n', '')

# 9. the agreed دبّر identity: logo, colours, font (the journey and screens stay the old app's)
s = re.sub(r'background:var\(--tint\);color:#fff', 'background:var(--tint);color:var(--on-tint)', s)
s = re.sub(r'<link rel="preconnect" href="https://fonts\.g[^>]*>\s*', '', s)
s = re.sub(r'<link href="https://fonts\.googleapis\.com/[^>]*>\s*', '', s)
s = s.replace('content="#F4F4F8" media="(prefers-color-scheme: light)"', 'content="#0A0A0A" media="(prefers-color-scheme: light)"').replace('content="#000000" media="(prefers-color-scheme: dark)"', 'content="#0A0A0A" media="(prefers-color-scheme: dark)"')
# the whole look comes from one file: ds/dabbir-ds.css (the دبّر design system). Fonts are bundled.
rd = lambda f: open(os.path.join(D, f), encoding="utf8").read()
ID = '<style id="dabbir-ds">\n' + rd('ds/fonts.css') + rd('ds/dabbir-ds.css') + '\n</style>\n<style id="dabbir-polish">\n' + rd('ds/polish.css') + '</style>\n'
rep('</head>', ID + '</head>')
rep('<div class="opalm">${treeSVG(1,false)}</div>', '<div class="opalm">${DLOGO}</div>')
rep('<div class="oanp">${treeSVG(.2,false)}</div>', '<div class="oanp">${DLOGO}</div>')
rep('if(el) el.innerHTML=treeSVG(Math.min(1,.2+k*.16),false);', 'void el;')

# 10. no palm anywhere: the focus "tree" becomes the دبّر clock ring filling up; wording follows
rep('function treeSVG(p,dead,size){', r"""function treeSVG(p,dead,size){
  p=Math.max(0,Math.min(1,p)); const r=40, L=2*Math.PI*r, ring=dead?"var(--muted)":"var(--logo-ring)", sun=dead?"var(--line)":"var(--tint)";
  const a=(-90+360*Math.max(p,.04))*Math.PI/180, sx=50+r*Math.cos(a), sy=50+r*Math.sin(a);
  return `<svg viewBox="0 0 100 100" aria-hidden="true"${size?` style="width:${size}px;height:${size}px"`:""}><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--line)" stroke-width="7"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="${ring}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${L}" stroke-dashoffset="${L*(1-Math.max(p,.04))}" transform="rotate(-90 50 50)"/><path d="M50 50V27M50 50l12-12" stroke="${ring}" stroke-width="6" stroke-linecap="round" fill="none"/><circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${(5+6*p).toFixed(1)}" fill="${sun}"/></svg>`;
}
function treeSVG_palm(p,dead,size){""")
rep("tree:'<path d=\"M12 21v-6M12 15c-4 0-6-2.5-6-5.5S9 3 12 3s6 3.5 6 6.5S16 15 12 15z\"/>'", "tree:'<circle cx=\"12\" cy=\"12\" r=\"8\"/><path d=\"M12 12V8M12 12l3-3\"/>'")
for a,b in [("واحتك هالأسبوع","تركيزك هالأسبوع"),('title="نخلة ذبلت"','title="جلسة انقطعت"'),
  ("النخلة الصغيرة = مذاكرة سجلتها بنفسك.","الدائرة الصغيرة = مذاكرة سجلتها بنفسك."),("ازرعوا مع بعض","ذاكروا مع بعض"),
  ("إذا واحد طلع تذبل نخلة الكل","إذا واحد طلع تنقطع جلسة الكل"),("ويطلع نخلة صغيرة في واحتك.","ويطلع في أسبوعك."),
  ("نخلتك ذبلت","انقطعت الجلسة"),("بنيت نخلة 🌴","خلّصت جلستك"),("رجّع جوالك على وجهه 🌴","رجّع جوالك على وجهه"),
  ("والنخلة تذبل.","والجلسة تنقطع."),("خلصت جلسة التركيز 🌴","خلصت جلسة التركيز"),("نخلتك كبرت. قم خذ استراحة بدون جوال.","قم خذ استراحة بدون جوال."),
  ("طلع، ونخلة المجموعة ذبلت. كمّل نخلتك أنت.","طلع، وانقطعت جلسة المجموعة. كمّل جلستك أنت."),("تذبل نخلة المجموعة.","تنقطع جلسة المجموعة."),
  ("تعال نذاكر مع بعض في دبّر 🌴","تعال نذاكر مع بعض في دبّر"),("<b>نخلتك تكبر</b>","<b>جلسة تركيز</b>"),('ico("tree","#2E8B57")','ico("tree","var(--tint)")'),('m.state==="dead"?"🥀":"🌴"','m.state==="dead"?"○":"●"'),('<div class="gr"><span>🌴 ','<div class="gr"><span>'),('<a href="#focus" data-v="focus"><svg viewBox="0 0 24 24"><path d="M12 21v-6M12 15c-4 0-6-2.5-6-5.5S9 3 12 3s6 3.5 6 6.5S16 15 12 15z"/></svg>','<a href="#focus" data-v="focus"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 12V8M12 12l3-3"/></svg>')]:
    n=s.count(a); assert n, a; s=s.replace(a,b)

# 11. anti-slop pass (uizze AI UI Slop, Emil, Vercel): one accent + the five category colours, no emoji as icons
import colorsys
PAL = [(20, "#FF8A7A"), (62, "#F5A524"), (180, "#9FE0B8"), (250, "#8FB3FF"), (340, "#C9B8FF"), (361, "#FF8A7A")]
VAR = {"#FF8A7A": "var(--bad)", "#F5A524": "var(--tint)", "#9FE0B8": "var(--good)", "#8FB3FF": "var(--study)", "#C9B8FF": "var(--salah)"}
KEEP = {"#4285F4", "#34A853", "#FBBC05", "#EA4335", "#0F1A3C", "#142048", "#18265A", "#26336A", "#F2E6CC", "#A9B0CC"}
def recolour(m):
    h = m.group(0)
    if h.upper() in KEEP: return h
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
    hu, li, sa = colorsys.rgb_to_hls(r, g, b)
    if sa < .3 or li < .3 or li > .97: return h
    c = next(c for lim, c in PAL if hu * 360 < lim)
    return VAR[c] if m.string[m.start() - 1] in ':(, ' else c
head, sep, rest = s.partition('<style id="dabbir-ds">')
ident, sep2, tail = rest.partition('</style>')
s = re.sub(r'#[0-9A-Fa-f]{6}\b', recolour, head) + sep + ident + sep2 + re.sub(r'#[0-9A-Fa-f]{6}\b', recolour, tail)
for a, b in [('" · 🔁 "+repText', '" · يتكرر "+repText'), ('" · 🔁"', '" · يتكرر"'), ('[["1","😣"],["2","🙂"],["3","🔥"]]', '[["1","صعب"],["2","عادي"],["3","ممتاز"]]'),
             ('<span class="r">🔥 <span class="num">', '<span class="r">سلسلة <span class="num">'), ('<span>🥩</span>', '<span>•</span>'), ('<span>😴</span>', '<span>•</span>'), ('<span>🚶</span>', '<span>•</span>'), ('<span>🔁 ${repText', '<span>يتكرر ${repText'),
             ('<span style="color:#D97757">✦</span>', ''), ('>✦ خلّ الذكاء', '>خلّ الذكاء')]:
    s = s.replace(a, b)
s = re.sub(r' ?[👏🔥💪📚🤍👌🏆🙏📅]️? ?', lambda m: ' ' if m.group(0).startswith(' ') and m.group(0).endswith(' ') else '', s)
s = s.replace('⚙️ ', '').replace('⚙ ', '')
rep('const ico = (k,c) => `<span class="ico" style="background:${c}">', 'const ico = (k,c) => `<span class="ico" style="--c:${c}">')

# 15. polish pass (checked against the Vercel guidelines, Emil Kowalski's notes and the anti-slop list)
# reduced motion: the old rule switched every animation off, so the "analysing" ticks never appeared and
# spinners froze. The design system's own rule (ds/dabbir-ds.css + ds/polish.css) keeps fades and drops movement.
rep('@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}\n', '')
# hours left this week: "10 ساعات", not "10 ساعة"
rep('باقي ${fmt(wl.left/60,1)} ساعة على هدف الأسبوع', 'باقي ${fmt(wl.left/60,1)} ${wl.left>=180&&wl.left<=600?"ساعات":"ساعة"} على هدف الأسبوع')
rep('باقي <b class="num">${fmt(wl.left/60,1)}</b> ساعة على هدف الأسبوع', 'باقي <b class="num">${fmt(wl.left/60,1)}</b> ${wl.left>=180&&wl.left<=600?"ساعات":"ساعة"} على هدف الأسبوع')
# the toast: its button can say something other than "undo" (the phone's Settings), and a longer message
# stays long enough to be read (about 55 ms a letter, never under 3 seconds)
rep('function toast(msg,undo){ $("#toastMsg").textContent=msg; tUndo=undo||null; $("#toastUndo").hidden=!undo;',
    'function toast(msg,undo,label){ $("#toastMsg").textContent=msg; tUndo=undo||null; $("#toastUndo").hidden=!undo; $("#toastUndo").textContent=label||"تراجع";')
rep('tTimer=setTimeout(()=>$("#toast").classList.remove("show"),undo?5000:3000); }',
    'tTimer=setTimeout(()=>$("#toast").classList.remove("show"),Math.max(undo?5000:3000,1400+String(msg).length*55)); }')
# the Terms and the Privacy text are the app's own (proto.js), not web pages the bundle doesn't have
rep('<a href="/privacy.html" target="_blank" rel="noopener">الخصوصية</a> · <a href="/terms.html" target="_blank" rel="noopener">الشروط</a>',
    '<button type="button" class="lnk" data-docp="privacy" style="font-size:inherit">الخصوصية</button> · <button type="button" class="lnk" data-docp="terms" style="font-size:inherit">الشروط</button>')
# this is the iPhone app: nothing is "coming with the iPhone app"
rep('<div class="cgh">قريباً مع تطبيق الآيفون</div>', '<div class="cgh">قريباً</div>')
rep('\n    <p class="hint" style="text-align:center">هذي تحتاج تطبيق آيفون من الآب ستور، لأن أبل ما تسمح فيها لتطبيقات الويب.</p>`;', '`;')
rep('القراءة التلقائية تجي مع تطبيق الآيفون.', 'القراءة التلقائية جاية في تحديث قريب.')
rep('القراءة التلقائية من الآيفون تجي مع تطبيق الآيفون.', 'القراءة التلقائية جاية في تحديث قريب.')
# what the helper (سند) sends to the AI matches the privacy text: no name, and nothing about money or prayer.
# Money questions are answered on the phone, from the statement that never leaves it. So are questions about
# prayer: the times are worked out on the phone and stay there, and the AI is never asked about prayer.
rep('). الاسم: ${p.name||"-"}. الهدف:', '). الهدف:')
rep('مواعيد اليوم: ${evs}. الصلاة الجاية: ${PR_AR[np.name]} ${np.time}.', 'مواعيد اليوم: ${evs}.')
rep('\nمهام مفتوحة: ${open}.\nالمصاريف حسب التصنيف: ${fin}.`;', '\nمهام مفتوحة: ${open}.`;')
rep('if(/(سجل|سجّل).*(ماء|موية|مويه)|^ماء$/.test(q)||aiOff()){', 'if(/(سجل|سجّل).*(ماء|موية|مويه)|^ماء$/.test(q)||aiOff()||ASKS[2][3].test(q)||ASKS[5][3].test(q)){')
# An answer made on the phone stays on the phone: it and its question are left out of what a later question
# takes along to the AI (the last eight messages), or a saving answer's amounts would go with the next question.
rep("""const ask=async q=>{ chat.push({me:true,html:esc(q),text:q}); chat.push({me:false,html:'<span class="spin"></span>'}); draw();""",
    """const ask=async q=>{ const mq={me:true,html:esc(q),text:q}, ma={me:false,html:'<span class="spin"></span>'}; chat.push(mq,ma); draw();""")
rep('setTimeout(()=>{ chat[chat.length-1].html=sanadReply(q); show(); },500); return; }', 'setTimeout(()=>{ ma.html=sanadReply(q); mq.local=ma.local=true; show(); },500); return; }')
rep('const msgs=chat.slice(0,-1).slice(-8).map(', 'const msgs=chat.slice(0,-1).filter(m=>!m.local).slice(-8).map(')
rep('catch(e){ chat[chat.length-1].html=sanadReply(q); } show(); };', 'catch(e){ ma.html=sanadReply(q); mq.local=ma.local=true; } show(); };')
rep('"سند يرسل ملخص أرقامك لـ DeepSeek عشان يرد، بدون اسمك الكامل أو تفاصيل حساباتك."', '"سند يرسل سؤالك وملخص أرقامك للذكاء الاصطناعي عشان يرد، بدون اسمك وبدون مصاريفك."')
# a tab always opens at its top. On a phone the page itself scrolls (the inner scroller only exists in the
# desktop frame), so the old reset did nothing there: a tab opened wherever the last one had been left.
rep('window.addEventListener("hashchange",()=>{ const sc=$("#scroller"); if(sc) sc.scrollTop=0; route(); });',
    'window.addEventListener("hashchange",()=>{ const sc=$("#scroller"); if(sc) sc.scrollTop=0; window.scrollTo({top:0,behavior:"instant"}); route(); });')
# chart numbers use the same digits as every other number in the app (80, not ٨٠), whatever the phone's region
rep('const base={responsive:true,maintainAspectRatio:false,', 'const base={locale:"en-US",responsive:true,maintainAspectRatio:false,')
# when the server's AI is switched off or its account is empty, people see a plain message, not the reason
# (the server's own wording, "the AI credit has run out", is for the owner's logs)
rep('const netMsg=e=>e&&(e.name==="AbortError"', 'const netMsg=e=>e&&(e.code==="ai_balance"||e.code==="ai_off")?"الترتيب الذكي واقف الحين. جرّب بعد شوي.":e&&(e.name==="AbortError"')
# the weekly coach: one failed try no longer means no coach for the whole week. It tries again after half an hour.
rep('function maybeCoach(){ const wk=weekStart(TODAY); if(coachBusy||!SRV.ai||(A.coach&&A.coach.week===wk)) return;',
    'let coachWait=0; function maybeCoach(){ const wk=weekStart(TODAY); if(coachBusy||!SRV.ai||Date.now()<coachWait||(A.coach&&A.coach.week===wk)) return;')
rep('.catch(()=>{ A.coach={week:wk,items:[],dec:{}}; save(); }).finally(()=>{ coachBusy=false; }); }', '.catch(()=>{ coachWait=Date.now()+30*60000; }).finally(()=>{ coachBusy=false; }); }')
# a phone's keyboard stays up for as long as its field has the focus. A field behind a sheet that opens lets
# go of it (or the keyboard would sit on top of the sheet), and so does a field inside a sheet that closes.
rep('function sheet(on){ if(!on&&typeof stopScan==="function") stopScan();',
    'function sheet(on){ const fa=document.activeElement; if(fa&&fa!==document.body&&fa.blur&&($("#sheet").contains(fa)?!on:on)) fa.blur(); if(!on&&typeof stopScan==="function") stopScan();'
    ' if(on) AFTER_SHEET=null; else if(AFTER_SHEET){ const f=AFTER_SHEET; AFTER_SHEET=null; setTimeout(()=>{ if(!$("#sheet").classList.contains("on")) f(); },350); }')
# a note that holds a task and a meal ("تغديت كبسة دجاج وعندي واجب فيزياء الخميس") keeps both. The old page
# opened the task's sheet and dropped the meal. Now the meal's sheet comes once the task's sheet is gone,
# whether the person added the task, cancelled it or put the sheet away: each sheet is its own yes or no.
# It does not come when the app itself took the sheet away to go somewhere else (a reminder that was
# touched: proto.js, __go), nor on top of another sheet that opened meanwhile.
# (var, not let: sheet() is a hoisted function, and a call that came before this line would stop on a let)
rep('function sheet(on){', 'var AFTER_SHEET=null; function sheet(on){')
rep('  if(tasks.length) return openTaskPreview(tasks.map(x=>x.kind==="task"?{...x,est:Math.round(x.est/15)*15||15}:x));\n',
    '  if(tasks.length){ openTaskPreview(tasks.map(x=>x.kind==="task"?{...x,est:Math.round(x.est/15)*15||15}:x)); if(foods.length) AFTER_SHEET=()=>openFoodReview(foods.map(f=>f.text).join(" و")); return; }\n')
# the helper empties its box when a question is sent. The old page counted on the redraw to do that; here a
# redraw leaves a field that is being typed in alone (motion.js), so the question stayed in the box and the
# next one was typed after it.
rep('const q=$("#sanadIn").value.trim(); if(q) ask(q); };', 'const i=$("#sanadIn"), q=i.value.trim(); if(q){ i.value=""; ask(q); } };')
# codes are not words: no autocorrect, no spelling marks
rep('<input id="jCode" placeholder="RTN-XXXX"', '<input id="jCode" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="RTN-XXXX"')
rep('<input id="tgCode" placeholder="NKH-XXXX"', '<input id="tgCode" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="NKH-XXXX"')
# nor are names: an exercise that is looked up or added, and the person's own name. The phone put a red dotted
# line under «سكوات» in the exercise search, and would have "corrected" a name as it was typed.
rep('<input id="swQ" type="search" ', '<input id="swQ" type="search" autocorrect="off" spellcheck="false" ')
rep('<input id="swNew" ', '<input id="swNew" autocorrect="off" spellcheck="false" ')
rep('<input type="text" id="obName" class="oname" ', '<input type="text" id="obName" class="oname" autocorrect="off" spellcheck="false" ')

# 16. what the page hands to the phone: a file, and the old name that still showed in two places
# The backup. Its file is named after دبّر. And "last copy: today" is written only once a copy has really been
# handed over: the phone's share sheet says so (a person who closes it has no copy), and so does the artifact's
# viewer, which is the only thing that can save a file there (window.__save, shim.js). A plain browser download
# cannot say, so there it counts as it did.
rep("""function doBackup(){
  A.lastBackup=TODAY; save();
  const blob=new Blob([JSON.stringify({app:"routine",ver:APP_VER,at:new Date().toISOString(),data:A})],{type:"application/json"}), name=`routine-backup-${TODAY}.json`;
  const file=new File([blob],name,{type:"application/json"});
  if(navigator.canShare&&navigator.canShare({files:[file]})){ navigator.share({files:[file],title:"نسخة دبّر"}).catch(()=>{}); }
  else { const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),4000); }
  toast("جهّزنا النسخة. احفظها في الملفات أو أرسلها لنفسك"); openProfile();
}""", """function doBackup(){
  const blob=new Blob([JSON.stringify({app:"dabbir",ver:APP_VER,at:new Date().toISOString(),data:A})],{type:"application/json"}), name=`dabbir-backup-${TODAY}.json`;
  const file=new File([blob],name,{type:"application/json"}), ready="جهّزنا النسخة. احفظها في الملفات أو أرسلها لنفسك";
  const kept=()=>{ A.lastBackup=TODAY; save(); if($("#sheet").classList.contains("on")&&$("#backup")) openProfile(); };
  const failed=e=>{ if(!e||(e.name!=="AbortError"&&e.code!=="declined")) toast("ما قدرنا نجهّز النسخة هنا"); };
  if(window.__save){ window.__save.save({filename:name,data:blob}).then(()=>{ toast("نزّلنا النسخة"); kept(); },failed); return; }
  if(navigator.canShare&&navigator.canShare({files:[file]})){ toast(ready); navigator.share({files:[file],title:"نسخة دبّر"}).then(kept,failed); return; }
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  toast(ready); kept();
}""")
# the old name glued to a letter reads as another word («يتصل بروتين» is "connects protein"), so step 1 left it
rep('Claude يتصل بروتين عبر MCP', 'Claude يتصل بدبّر عبر MCP')
# the example link in the same sheet named a site that is somebody else's. ".example" is nobody's, by rule.
rep('const MCP_URL="https://mcp.routine.app/mcp";', 'const MCP_URL="https://mcp.dabbir.example/mcp";')
# an invite to a challenge or to study together ended with the page's own address. In the app that is
# dabbir://app/index.html, which opens nothing on a friend's phone. The friend types the code in the app, so
# the invite is the code alone, until there is an App Store link to send with it.
rep('const url=location.origin+location.pathname+"?join="+code, text=`انضم لتحديي في دبّر\\nالكود: ${code}\\n${url}`;', 'const text=`انضم لتحديي في دبّر\\nالكود: ${code}`;')
rep('const url=location.origin+location.pathname+"?tg="+TG.code, text=`تعال نذاكر مع بعض في دبّر\\nالكود: ${TG.code}\\n${url}`;', 'const text=`تعال نذاكر مع بعض في دبّر\\nالكود: ${TG.code}`;')

# 17. small truths
# a week that runs over two months is headed by both. It was headed by its Wednesday's month, so on Sunday
# 29 November, with that day picked, the calendar said "December".
rep('<span class="mo">${MONTHS[D(ds[3]).getMonth()]}</span>',
    '<span class="mo">${D(ds[0]).getMonth()===D(ds[6]).getMonth()?MONTHS[D(ds[0]).getMonth()]:MONTHS[D(ds[0]).getMonth()]+" – "+MONTHS[D(ds[6]).getMonth()]}</span>')
# «المذاكرة» is feminine: «متأخرة»
rep('weak.t+" متأخر هالأسبوع"', 'weak.t+(weak.k==="study"?" متأخرة":" متأخر")+" هالأسبوع"')
# a statement is read from a CSV or a PDF. A photo of one is not read yet (the sheet says so when one is
# picked), so the invitation does not promise it.
rep('(CSV أو PDF أو صورة)', '(CSV أو PDF)')
rep('fail("نقبل CSV أو PDF أو صورة.")', 'fail("نقبل CSV أو PDF.")')

# 18. a note to us is sent to us
# The sheet promised "the note, the app version and your phone type, nothing of your data", and then sent the
# person's name and the app's id for them with it. Now it sends what it says. And when it could not be sent, the
# old page opened an email with nobody to send it to (and the sheet closed, so in a simulator nothing happened at
# all): now the sheet stays open with the text in it and says why. The app sends it to the server (shim.js);
# the artifact has no server, and says so.
rep('try{ await api("feedback",{kind,text,name:P().name||"",uid:A.uid,ver:APP_VER,ua:navigator.userAgent.slice(0,160),view}); window._fbDraft=""; sheet(false); toast("وصلت ملاحظتك، شكراً"); }\n      catch(err){ const body=encodeURIComponent(`[دبّر ${APP_VER} · ${kind}]\\n${text}`); sheet(false); location.href=`mailto:?subject=${encodeURIComponent("ملاحظات دبّر")}&body=${body}`; } } };',
    'try{ await api("feedback",{kind,text,ver:APP_VER,ua:navigator.userAgent.slice(0,160),view}); window._fbDraft=""; sheet(false); toast("وصلت ملاحظتك، شكراً"); }\n      catch(err){ b.disabled=false; b.textContent="أرسل"; const m=$("#fbErr"); if(m) m.textContent=window.__APP?netMsg(err):"هذا نموذج تجريبي وما يرسل. ملاحظاتك توصلنا من التطبيق نفسه."; } } };')

# 19. the version a person sees (profile, a note to us, the backup file) is the app's own, the one the App Store
# shows. The phone tells the page (window.__VER, WebAppView.swift); the artifact keeps the web app's number.
s, k = re.subn(r'const APP_VER="([\d.]+)";', r'const APP_VER=window.__VER||"\1";', s, count=1)
assert k == 1, "APP_VER not found"

# 20. the week's balance says only what is true
# It judged days that had not happened. On a Sunday morning, or on a new person's first day, it said "0%",
# "study is late this week", "you missed 1 gym day" and "by today you were due 1 day of protein": nothing was due
# yet, and for a new person the days before they joined were counted as missed. Now:
#   - the week is counted from Sunday, or from the day the person joined if that is later;
#   - a pillar is judged from the day something of it was due (a gym day that has passed, a day of food that has
#     passed or today's once it is reached, study from the second day or the first minute). Until then it shows
#     this week's plan, and it is left out of the score;
#   - with nothing to judge yet, the card says "a new week" (or "your first day") instead of a score.
# From the second day on, study and the gym read as they did. Food is counted up to yesterday until today's
# protein is reached (it used to count today's share from the morning), and its sentence says so.
rep('const p=P(), g=G(), wkS=addDays(TODAY,-D(TODAY).getDay()), n=D(TODAY).getDay()+1, days=[...Array(n)].map((_,i)=>addDays(wkS,i));\n  const nowM=',
    'const p=P(), g=G(), wk0=addDays(TODAY,-D(TODAY).getDay()), wkS=A.createdAt&&A.createdAt>wk0&&A.createdAt<=TODAY?A.createdAt:wk0, n=Math.round((D(TODAY)-D(wkS))/864e5)+1, days=[...Array(n)].map((_,i)=>addDays(wkS,i)), dow=D(TODAY).getDay();\n  const hrs=h=>h===1?"ساعة":h===2?"ساعتين":h>=3&&h<=10?h+" ساعات":h+" ساعة", dys=k=>k===1?"يوم":k===2?"يومين":k+" أيام";\n  const nowM=')
rep('gymPlan=Math.max(1,p.days.filter(d=>d<n-1).length+(wentToday&&p.days.includes(n-1)?1:0)),',
    'gymBefore=days.slice(0,-1).filter(d=>p.days.includes(D(d).getDay())).length, gymPlan=gymBefore+(wentToday&&(p.days.includes(dow)||!gymBefore)?1:0),')
rep('ولين اليوم المفروض ${foodTgt}. وصلت في ${foodOk}', 'ولين ${foodToday?"اليوم":"أمس"} المفروض ${foodTgt}. وصلت في ${foodOk}')
rep('foodTgt=Math.max(1,Math.round((p.foodDays||5)*n/7));',
    'foodToday=((A.days[TODAY]||{}).protein||0)>=g.protein*.9, foodTgt=Math.max(foodToday?1:0,Math.round((p.foodDays||5)*(foodToday?n:n-1)/7));')
rep("""  P_.forEach(x=>x.p=Math.max(0,Math.min(1,x.p)));
  return P_;""",
    """  const on={study:n>1||studyM>0,gym:gymPlan>0,food:foodTgt>0}, next=[...Array(7)].map((_,i)=>(dow+i)%7).find(d=>p.days.includes(d));
  const plan={study:[`${studyT/60}`,`هدفك ${hrs(studyT/60)} مذاكرة هالأسبوع`,`كل جلسة ٤٥ دقيقة ترفعها ${Math.round(45/studyT*100)}%`],
    gym:[`${p.days.length}`,p.days.length?`خطتك ${dys(p.days.length)} نادي بالأسبوع: ${p.days.map(d=>DAYS[d]).join("، ")}`:"ما اخترت أيام للنادي",next==null?"اختر أيامك من ملفك":next===dow?"تمرين اليوم ينتظرك":`أول تمرين يوم ${DAYS[next]}`],
    food:[`${p.foodDays||5}`,`هدفك ${dys(p.foodDays||5)} بالأسبوع توصل فيها ${g.protein} غ بروتين`,"سجّل أكلك اليوم ونبدأ نحسب"]};
  P_.forEach(x=>{ x.on=on[x.k]; if(!x.on){ x.p=0; [x.v,x.src,x.up]=plan[x.k]; } x.p=Math.max(0,Math.min(1,x.p)); });
  P_.from=wkS===wk0?"الأحد":"يوم بدأت";
  return P_;""")
# hours and days are counted as Arabic counts them: ساعة، ساعتين، 3 ساعات … 11 ساعة ("باقي 10 ساعة" was wrong),
# and a single day with no food logged is "يوم واحد", not "1 يوم ما سجلت فيها"
rep('ركّزت ${r1(studyM/60)} ساعة من هدفك ${studyT/60} ساعات هالأسبوع', 'ركّزت ${hrs(r1(studyM/60))} من هدفك ${hrs(studyT/60)} هالأسبوع')
rep('`باقي ${r1((studyT-studyM)/60)} ساعة. كل جلسة', '`باقي ${hrs(r1((studyT-studyM)/60))}. كل جلسة')
rep('${foodNone?`. ${foodNone} ${foodNone>2?"أيام":"يوم"} ما سجلت فيها أكل وانحسبت ما وصلت`:""}',
    '${foodNone?`. ${foodNone===1?"يوم واحد ما سجلت فيه أكل وانحسب ما وصلت":foodNone===2?"يومين ما سجلت فيهم أكل وانحسبوا ما وصلت":foodNone+" أيام ما سجلت فيها أكل وانحسبت ما وصلت"}`:""}')
# the card
rep('const B=balanceData(), score=Math.round(B.reduce((a,x)=>a+x.p,0)/B.length*100), weak=[...B].sort((a,b)=>a.p-b.p)[0], R=26, L=2*Math.PI*R;',
    'const B=balanceData(), M=B.filter(x=>x.on), score=M.length?Math.round(M.reduce((a,x)=>a+x.p,0)/M.length*100):null, weak=[...M].sort((a,b)=>a.p-b.p)[0], R=26, L=2*Math.PI*R;')
rep('<button type="button" class="balbtn" id="balBtn" aria-label="ليش سكورك ${score}%؟">\n    <div class="label"><span>توازن أسبوعك</span><span class="bscore"><span class="num">${score}</span>%</span></div>',
    '<button type="button" class="balbtn" id="balBtn" aria-label="${score==null?"خطة أسبوعك":`ليش سكورك ${score}%؟`}">\n    <div class="label"><span>توازن أسبوعك</span>${score==null?"":`<span class="bscore"><span class="num">${score}</span>%</span>`}</div>')
rep('<circle cx="30" cy="30" r="${R}" stroke="${x.c}" stroke-width="6" fill="none" stroke-linecap="round" stroke-dasharray="${L}" stroke-dashoffset="${L*(1-x.p)}" transform="rotate(-90 30 30)"/><text x="30" y="35" text-anchor="middle" class="bpt">${Math.round(x.p*100)}</text>',
    '${x.on&&x.p>0?`<circle cx="30" cy="30" r="${R}" stroke="${x.c}" stroke-width="6" fill="none" stroke-linecap="round" stroke-dasharray="${L}" stroke-dashoffset="${L*(1-x.p)}" transform="rotate(-90 30 30)"/>`:""}<text x="30" y="35" text-anchor="middle" class="bpt">${x.on?Math.round(x.p*100):"–"}</text>')
rep('<span class="cdot" style="background:${weak.c}"></span><span><b>${weak.p>=.85?"أسبوعك متوازن":weak.t+(weak.k==="study"?" متأخرة":" متأخر")+" هالأسبوع"}</b><small>اضغط وشوف ليش سكورك ${score}%</small></span>',
    '<span class="cdot" style="background:${weak?weak.c:"var(--tint)"}"></span><span><b>${!weak?(A.createdAt===TODAY?"أول يوم لك":"أسبوع جديد"):weak.p>=.85?"أسبوعك متوازن":weak.t+(weak.k==="study"?" متأخرة":" متأخر")+" هالأسبوع"}</b><small>${weak?`اضغط وشوف ليش سكورك ${score}%`:"اضغط وشوف خطة أسبوعك"}</small></span>')
# the sheet behind it
rep("""const B=balanceData(), score=Math.round(B.reduce((a,x)=>a+x.p,0)/B.length*100);
  $("#sheetBody").innerHTML=`<h3><span>ليش سكورك ${score}%؟</span><button type="button" data-close>تم</button></h3>
    <p class="hint" style="margin-top:-6px">متوسط ثلاث أشياء من الأحد لليوم: ${B.map(x=>`${x.t} <b class="num">${Math.round(x.p*100)}</b>`).join(" + ")} ÷ ٣</p>""",
    """const B=balanceData(), M=B.filter(x=>x.on), score=M.length?Math.round(M.reduce((a,x)=>a+x.p,0)/M.length*100):null, sum=M.map(x=>`${x.t} <b class="num">${Math.round(x.p*100)}</b>`).join(" + ");
  $("#sheetBody").innerHTML=`<h3><span>${score==null?"خطة أسبوعك":`ليش سكورك ${score}%؟`}</span><button type="button" data-close>تم</button></h3>
    <p class="hint" style="margin-top:-6px">${score==null?"السكور يبدأ مع أول شي تسويه، أو مع أول يوم يعدّي من خطتك.":M.length===3?`متوسط ثلاث أشياء من ${B.from} لليوم: ${sum} ÷ ٣`:`محسوب من ${B.from} لليوم: ${sum}${M.length===2?" ÷ ٢":""}. والباقي يبدأ حسابه مع أول يوم له.`}</p>""")
rep('<b class="num" style="color:${x.c};font-size:18px">${Math.round(x.p*100)}%</b></div>`).join("")}</div>\n    <p class="hint">كل الأرقام من بياناتك داخل التطبيق، ما فيه تخمين.</p>`;',
    '<b class="num" style="color:${x.c};font-size:18px">${x.on?Math.round(x.p*100)+"%":"–"}</b></div>`).join("")}</div>\n    <p class="hint">كل الأرقام من بياناتك داخل التطبيق، ما فيه تخمين.</p>`;')
# and what the helper is told about the week
rep('const B2=balanceData().map(x=>`${x.t} ${Math.round(x.p*100)}%`).join("، "),', 'const B2=balanceData().filter(x=>x.on).map(x=>`${x.t} ${Math.round(x.p*100)}%`).join("، ")||"الأسبوع توّه بدأ",')

# 21. reminders are real in the iPhone app (the phone rings, see proto.js section 8): their row moves up from
# "soon" to "works now", says whether the phone lets them through, and one press asks for them or opens the
# phone's Settings. In the artifact the sheet stays as it is.
rep('function openIntegrations(){',
    '''const remindLine=()=>({on:"شغّالة: الصلاة والنادي والمهام وأسئلة يومك",off:"مقفلة. افتحها من إعدادات الجوال",ask:"اضغط وفعّلها"})[window.__remindState]||"الصلاة والنادي والمهام وأسئلة يومك";
const remindRow=line=>`<button type="button" class="conn" id="remindRow" style="width:100%;border:0;${line?"border-bottom:.5px solid var(--line);":""}background:none;text-align:start;color:inherit">${ico("bell","#FF8A7A")}<span class="tx" style="flex:1"><b>التنبيهات</b><span>${remindLine()}</span></span><span style="color:var(--faint)">‹</span></button>`;
window.__remindShow=()=>{ const el=$("#remindRow .tx span"); if(el) el.textContent=remindLine(); };
const remindPress=()=>{ if(window.__remindState==="ask") window.__remind.ask().then(window.__remindShow); else window.__settings(); };
function openIntegrations(){''')
rep('<div class="group"><button type="button" class="conn" id="mailSetup" style="width:100%;border:0;',
    '<div class="group">${window.__phoneRemind?remindRow(true):""}<button type="button" class="conn" id="mailSetup" style="width:100%;border:0;')
rep('<div class="group">${soon.map(([k,n,d,c,ic])=>', '<div class="group">${soon.filter(x=>!(window.__phoneRemind&&x[0]==="notif")).map(([k,n,d,c,ic])=>')
rep('if(b.id==="mailSetup") openMailSetup(); };', 'if(b.id==="mailSetup") openMailSetup(); if(b.id==="remindRow") remindPress(); };')
rep('<b>الربط</b><span>${A.mailCode?"إيميل الجامعة مربوط":"إيميل الجامعة"} · والباقي قريباً</span>', '<b>الربط</b><span>${window.__phoneRemind?"التنبيهات · ":""}${A.mailCode?"إيميل الجامعة مربوط":"إيميل الجامعة"} · والباقي قريباً</span>')

# 22. the account in the profile. Sign-in comes with the AI (section 3), so the profile has no "save your data in an
# account" card: the phone holds the session (PhoneAccount.swift) and the page holds none. Only a person who uses
# the AI and whose session the phone has lost is offered the button again. And where sign-in is real, the button
# that deletes the data deletes the account with it (proto.js section 9), and says so; a person who never signed in
# has no account, and for them it stays "احذف كل بياناتي".
rep(':(L.apple||L.google)&&!IS_DEMO?`<div class="card" style="margin-bottom:12px"><b>احفظ بياناتك في حساب</b><p class="hint" style="margin:4px 0 10px">عشان ما تضيع لو غيّرت جوالك، وتقدر تفتحها من أي جهاز.</p>${loginButtons()}</div>`:""}',
    ':window.__phoneAccount&&!ME&&window.__aiYes()?`<div class="card" style="margin-bottom:12px"><b>ادخل بحساب Apple</b><p class="hint" style="margin:4px 0 10px">عشان تكمل ملاحظاتك الذكية واشتراكك.</p>${loginButtons()}</div>`:""}')
rep('id="wipe" style="margin-top:8px;background:transparent;color:var(--bad)">احذف كل بياناتي</button>',
    'id="wipe" style="margin-top:8px;background:transparent;color:var(--bad)">${window.__phoneAccount&&(ME||window.__aiYes())?"احذف حسابي وكل بياناتي":"احذف كل بياناتي"}</button>')

# 23. a person's own app offers only what works on a phone. Six things the screens offer have nothing behind
# them there yet: the barcode (a web view has no scanner, and the lookup went to an outside service), the
# timetable photo (photos never leave the phone), study together and challenges (the server keeps no shared
# state for the app), the university email, and the list of "soon" connections. Apple's review asks that
# everything shown works (guideline 2.1), so a person's own app (window.__REAL) leaves them out until each is
# built; LATER names them one by one, so each comes back by taking its name out. The test link and the artifact
# show all of it, as approved.
rep('const IS_DEMO=!window.__REAL, KEY=IS_DEMO?"dabbir.proto.v1":"dabbir.v1";',
    'const IS_DEMO=!window.__REAL, KEY=IS_DEMO?"dabbir.proto.v1":"dabbir.v1";\n'
    '/* what a person\'s own app leaves out until it works on a phone (build.py, section 23) */\n'
    'const LATER=window.__REAL?{scan:1,ttPhoto:1,together:1,challenges:1,mail:1,soon:1,stPhoto:1}:{};\n'
    '/* a statement is a file: the phone offers Files at once, not the camera and the photo library first */\n'
    'if(LATER.stPhoto) document.getElementById("stFile").accept=".csv,text/csv,application/pdf";')

def unless(cond, start, end):
    """The piece of a template from `start` to the first `end` after it is drawn only where `cond` is not set."""
    global s
    if s.count(start) != 1:
        raise SystemExit("patch not found once: " + start[:80])
    i = s.index(start); j = s.index(end, i) + len(end)
    s = s[:i] + '${' + cond + '?"":`' + s[i:j] + '`}' + s[j:]

# the barcode button beside the mic
unless('LATER.scan', '<button type="button" class="sbtn" id="scanBtn"', '</button>')
rep('function openScan(){\n  if(IS_DEMO) return openScanDemo();', 'function openScan(){\n  if(IS_DEMO) return openScanDemo(); if(LATER.scan) return;')
# study together and challenges, under the focus tab
unless('LATER.together', '<button type="button" class="card chrow" id="openTg">', '<span class="go">‹</span></button>')
unless('LATER.challenges', '<button type="button" class="card chrow" id="openCh">', '<span class="go">‹</span></button>')
# the university email: under today's tasks and under the task list
unless('LATER.mail', '<button type="button" class="lnk" id="bbSync" style="margin-top:10px">', '</button>')
unless('LATER.mail', '<button type="button" class="lnk" id="bbSync" style="margin-top:8px">', '</button>')
# the timetable is typed in: the chip on the calendar opens the lectures as the calendar holds them, and setup
# has the one button, drawn as the quiet one it was (the step's own "التالي" stays the only filled button).
# Saving replaces the weekly lectures the editor showed and nothing else (it also removed a lecture added for
# one date), and says how many in Arabic's own plurals.
rep('<button type="button" class="chip" id="ttBtn">${A.ttImported?"عدّل جدول الجامعة":"صوّر جدول الجامعة"}</button>',
    '<button type="button" class="chip" id="ttBtn">${LATER.ttPhoto?(A.events.some(uniWeekly)?"عدّل جدول الجامعة":"أضف جدول الجامعة"):A.ttImported?"عدّل جدول الجامعة":"صوّر جدول الجامعة"}</button>')
rep('if(t.id==="ttBtn") $("#ttFile").click();', 'if(t.id==="ttBtn"){ if(LATER.ttPhoto) openCourseEditor(coursesNow()); else $("#ttFile").click(); }')
rep('function openCourseEditor(list,msg){',
    """/* the lectures the editor shows: weekly ones, Sunday to Thursday */
const uniWeekly=e=>e.cat==="uni"&&!e.date&&e.dow<5;
function coursesNow(){ const m=new Map(); A.events.filter(uniWeekly).forEach(e=>{ const k=[e.title,e.start,e.dur||75].join("|"); if(!m.has(k)) m.set(k,{t:e.title,ds:[],st:e.start,du:e.dur||75}); m.get(k).ds.push(e.dow); });
  const l=[...m.values()]; l.forEach(c=>c.ds.sort()); return l.length?l:[{t:"",ds:[],st:"08:00",du:75}]; }
const coursesSaid=n=>n===0?"جدول الجامعة فاضي الحين":n===1?"حفظنا مادة وحدة":n===2?"حفظنا مادتين":n>10?`حفظنا ${n} مادة`:`حفظنا ${n} مواد`;
function openCourseEditor(list,msg){""")
rep('<h3><span>راجع الجدول</span><button type="button" data-close>إلغاء</button></h3><p class="hint" style="margin-top:-6px;${msg?"color:var(--bad)":""}">${msg||"قرينا الصورة. صحّح أي مادة أو وقت غلط قبل الحفظ."}</p>',
    '<h3><span>${LATER.ttPhoto?"جدول الجامعة":"راجع الجدول"}</span><button type="button" data-close>إلغاء</button></h3><p class="hint" style="margin-top:-6px;${msg?"color:var(--bad)":""}">${msg||(LATER.ttPhoto?"اكتب كل مادة، واختر أيامها ووقتها.":"قرينا الصورة. صحّح أي مادة أو وقت غلط قبل الحفظ.")}</p>')
rep('change(()=>{ A.events=A.events.filter(e=>!(e.cat==="uni")); ok.forEach(c=>c.ds.forEach(dow=>A.events.push({id:nid(),title:c.t.trim(),cat:"uni",dow,start:c.st,dur:c.du||75,fromPhoto:true}))); A.ttImported=true; P().courses=ok; },`حفظنا ${ok.length} مواد`); } };',
    'change(()=>{ A.events=A.events.filter(e=>!uniWeekly(e)); ok.forEach(c=>c.ds.forEach(dow=>A.events.push({id:nid(),title:c.t.trim(),cat:"uni",dow,start:c.st,dur:c.du||75,fromPhoto:true}))); A.ttImported=ok.length>0; P().courses=ok; },coursesSaid(ok.length)); } };')
rep(':`<div class="orow2"><button type="button" class="obtn" data-tt="photo">صوّر جدولك</button><button type="button" class="obtn ghost" data-tt="manual">أدخله بنفسي</button></div>`}</div>',
    ':LATER.ttPhoto?`<button type="button" class="obtn ghost" data-tt="manual">أدخل جدولك</button>`:`<div class="orow2"><button type="button" class="obtn" data-tt="photo">صوّر جدولك</button><button type="button" class="obtn ghost" data-tt="manual">أدخله بنفسي</button></div>`}</div>')
# "الربط" held the reminders, the university email and the "soon" list. With the last two left out, the
# profile's row is the reminders row itself: one press fewer
unless('LATER.soon', '<button type="button" class="conn" id="openInt"', '</button>')
rep('${LATER.soon?"":`<button type="button" class="conn" id="openInt"', '${LATER.soon?remindRow(false):`<button type="button" class="conn" id="openInt"')
rep('if(b.id==="openInt") openIntegrations();', 'if(b.id==="openInt") openIntegrations(); if(b.id==="remindRow") remindPress();')
# and no line promises a later update: steps and sleep are typed in, a statement is a PDF or a CSV file
rep('تلقاها في تطبيق «الصحة» بالآيفون. القراءة التلقائية جاية في تحديث قريب.', 'تلقاها في تطبيق «الصحة» بالآيفون.${LATER.soon?"":" القراءة التلقائية جاية في تحديث قريب."}')
rep('سجّله كل صباح بلمسة. القراءة التلقائية جاية في تحديث قريب.', 'سجّله كل صباح بلمسة.${LATER.soon?"":" القراءة التلقائية جاية في تحديث قريب."}')
rep('return fail(window.__APP?"قراءة صورة الكشف جاية في تحديث قريب. جرّب كشف PDF من تطبيق البنك أو CSV."', 'return fail(LATER.stPhoto?"الكشف يكون ملف PDF من تطبيق البنك أو CSV، مو صورة.":window.__APP?"قراءة صورة الكشف جاية في تحديث قريب. جرّب كشف PDF من تطبيق البنك أو CSV."')

# 24. in the iPhone app the page can reach nothing but its own files. What leaves the phone goes through the
# phone (the list of server paths in WebAppView.swift); the page has no business with any other address, and
# this line makes the web view refuse them, so no line of the page (the barcode's lookup, a script from a CDN)
# can call out. The artifact is a page in a browser that loads Chart.js from its CDN, so it gets no such line.
# The PDF reader would try `new Function` to see if it may (for drawing fonts, which reading a statement's text
# never does); told not to (here and in proto.js, section 6), it asks for nothing the rule refuses.
# It reads in a worker of its own. Where the page's address is not one it knows as an origin (a web view's own
# scheme can be such a one), it starts that worker from a few lines it writes itself (a blob) that load
# lib/pdf.worker.min.js, so the rule lets a worker start from the app's files or from a blob. Such a worker is
# under this same rule: it can load the app's files and nothing else.
rep('pdfjsLib.getDocument({data:await file.arrayBuffer()})', 'pdfjsLib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false})')
if not CHART_CDN:
    rep('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src \'self\' dabbir: data: blob:; script-src \'self\' dabbir: \'unsafe-inline\'; style-src \'self\' dabbir: \'unsafe-inline\'; worker-src \'self\' dabbir: blob:; object-src \'none\'; frame-src \'none\'">')

# 25. the money tab with a person's own statement
# The approved screens were only ever seen with the three example accounts. A person's own first statement
# (one account, a few lines, often no balance in the file) showed what the examples never did:
#   - a statement with no spending in it (a salary account's deposits, a wallet's top-ups) stopped the tab:
#     "جاري التحليل…" stayed for good, on every later visit too, because the page asked for the biggest
#     category of none. Now the cards that need spending give way to one line that says there is none;
#   - the three numbers under "صرفت" were drawn 64 px wide with the third on a line of its own: a second,
#     older `.mrow` rule (two columns, for rows that no longer exist) overrode the money one. They are three
#     equal boxes again, as the money rule always said, and four (with a refund) are two by two;
#   - counts read as Arabic counts: حساب واحد، حسابين، 3 حسابات، 11 حساب (it said "1 حسابات", "2 طلب",
#     "حلّلنا 3 عملية");
#   - "you spent 0 on restaurants in 0 orders, halve it and save 0" is not said, nor "the day you spend most"
#     from a single day of spending, and "a month" is promised only by a statement that covers about one;
#   - with no balance known for any account the total is not a number (it showed the lines' sum as "~-36");
#   - "صرفت من 25 نوفمبر لـ 25 نوفمبر" is "صرفت يوم 25 نوفمبر", and within one month "من 20 لـ 25 نوفمبر",
#     which also fits on its line; the account's name beside it stays on one line;
#   - the ring's middle word fits the ring ("سوبرماركت" ran over it), a few days' bars are not slabs, and the
#     kind picker says "بطاقة" (as the first screen's own sentence does) so its four choices sit on one line.
rep('.mrow{display:grid;grid-template-columns:64px 1fr;align-items:center;gap:6px} .mrow>span{font-weight:700;font-size:14px}\n',
    '.mrow:has(>.stat:nth-child(4)){grid-template-columns:repeat(2,1fr)}\n')
# a number box's number sits under its label, on the side the page reads from, as in the day's boxes on the
# progress page. (`.num` turns the digits left to right, and on a block that also pushed them to the left edge:
# in a wide box the label and its number stood at opposite corners.)
rep('.stat .v{font-family:var(--round);font-size:18px;font-weight:600}', '.stat .v{font-family:var(--round);font-size:18px;font-weight:600;text-align:right}')
rep('function renderMoney(){\n  const B=$("#mBody");',
    'const cnt=(n,one,two,few,many)=>n===1?one:n===2?two:`${n} ${n>=3&&n<=10?few:many}`, cntB=(n,one,two,few,many)=>n===1?`<b>${one}</b>`:n===2?`<b>${two}</b>`:`<b class="num">${n}</b> ${n>=3&&n<=10?few:many}`;\n'
    'const subsOf=out=>{ const S=[]; out.map((t,i)=>[t,i]).filter(x=>x[0].cat==="subs").sort((a,b)=>a[0].date<b[0].date?-1:a[0].date>b[0].date?1:a[1]-b[1]).forEach(([t,i])=>{ const s=S.find(s=>s.desc===t.desc&&Math.abs(s.amount-t.amount)<=Math.abs(s.amount)*.15&&(D(t.date)-D(s.date))/864e5>=20); if(s){ s.date=t.date; s.amount=t.amount; } else S.push({desc:t.desc,amount:t.amount,date:t.date,i}); }); return S.sort((a,b)=>a.i-b.i); };\n'
    'function renderMoney(){\n  const B=$("#mBody");')
rep('const dates=[...new Set(tx.map(t=>t.date))].sort();',
    'const dates=[...new Set(tx.map(t=>t.date))].sort(), dowN=byDow.filter(v=>v>0).length, span=dates.length?Math.round((D(dates[dates.length-1])-D(dates[0]))/864e5)+1:0, monthly=span>=25&&span<=35;')
rep('<span class="ab num">${unk?"~":""}${fmt(cash-owe)}</span><span class="ak">${accs.length} حسابات${owe?',
    '<span class="ab num">${accs.every(a=>a.open==null)?"–":(unk?"~":"")+fmt(cash-owe)}</span><span class="ak">${cnt(accs.length,"حساب واحد","حسابين","حسابات","حساب")}${owe?')
rep('<span>طابقنا <b class="num">${pend.length}</b> تحويلات بين حساباتك وما حسبناها صرف. <b style="color:var(--tint)">تأكد منها ‹</b></span>',
    '<span>طابقنا ${cntB(pend.length,"تحويل واحد","تحويلين","تحويلات","تحويل")} بين حساباتك وما ${pend.length===1?"حسبناه":"حسبناها"} صرف. <b style="color:var(--tint)">${pend.length===1?"تأكد منه":"تأكد منها"} ‹</b></span>')
rep('<span>${moves.length} تحويلات بين حساباتك متأكد منها، وما انحسبت صرف.</span>',
    '<span>${cnt(moves.length,"تحويل واحد","تحويلين","تحويلات","تحويل")} بين حساباتك ${moves.length===1?"متأكد منه، وما انحسب":"متأكد منها، وما انحسبت"} صرف.</span>')
rep('<span><b class="num">${oth.length}</b> أماكن ما عرفنا تصنيفها. <b style="color:var(--tint)">صنّفها ‹</b></span>',
    '<span>${cntB(oth.length,"مكان واحد","مكانين","أماكن","مكان")} ما عرفنا ${oth.length===1?"تصنيفه":"تصنيفها"}. <b style="color:var(--tint)">${oth.length===1?"صنّفه":"صنّفها"} ‹</b></span>')
rep('<span>صرفت ${(()=>{ const ds=all.map(t=>t.date).sort(); return ds.length?`من ${nice(ds[0])} لـ ${nice(ds[ds.length-1])}`:""; })()}</span><span class="r">',
    '<span>صرفت ${(()=>{ const ds=all.map(t=>t.date).sort(), a=ds[0], b=ds[ds.length-1]; return !ds.length?"":a===b?`يوم ${nice(a)}`:a.slice(0,7)===b.slice(0,7)?`من ${D(a).getDate()} لـ ${nice(b)}`:`من ${nice(a)} لـ ${nice(b)}`; })()}</span><span class="r" style="white-space:nowrap">')
rep('    <div class="card"><div class="label"><span>وين راحت فلوسك</span></div><div class="donut-wrap" style="margin-top:8px"><div class="donut"><canvas id="cDonut" width="132" height="132"></canvas><div class="c">الأكبر<b>${FCATS[cats[0][0]][0].split(" ")[0]}</b></div></div>',
    '    ${out.length?`<div class="card"><div class="label"><span>وين راحت فلوسك</span></div><div class="donut-wrap" style="margin-top:8px"><div class="donut"><canvas id="cDonut" width="132" height="132"></canvas><div class="c">الأكبر${(w=>`<b${w.length>6?` style="font-size:${w.length>8?13:15}px"`:""}>${w}</b>`)(FCATS[cats[0][0]][0].split(" ")[0])}</div></div>')
rep('    <div class="card"><div class="label"><span>ملاحظات ذكية</span></div>\n      <div class="insight">${ico("flame","var(--flame)")}<span>صرفت <b class="num">${fmt(food)}</b> ريال على المطاعم والتوصيل في <b class="num">${foodN}</b> طلب. لو تقلّلها للنص توفّر <b class="num">${fmt(food/2)}</b> ريال بالشهر.</span></div>',
    '    ${foodN||subs.length||dowN>1?`<div class="card"><div class="label"><span>ملاحظات ذكية</span></div>\n      ${foodN?`<div class="insight">${ico("flame","var(--flame)")}<span>صرفت <b class="num">${fmt(food)}</b> ريال على المطاعم والتوصيل في ${cntB(foodN,"طلب واحد","طلبين","طلبات","طلب")}. لو تقلّلها للنص توفّر <b class="num">${fmt(food/2)}</b> ريال${monthly?" بالشهر":""}.</span></div>`:""}')
rep('<span>عندك <b class="num">${subs.length}</b> اشتراكات بـ <b class="num">${fmt(subsT)}</b> ريال شهرياً. راجعها: ',
    '<span>عندك ${cntB(subs.length,"اشتراك واحد","اشتراكين","اشتراكات","اشتراك")} بـ <b class="num">${fmt(subsT)}</b> ريال شهرياً. ${subs.length===1?"راجعه":"راجعها"}: ')
# a statement's names are mostly in Latin letters: each is kept to itself, so the Arabic comma between two of
# them stays between them ("شاهد VIP، Spotify" drew its comma on the wrong side of "VIP")
rep(': ${subs.map(s=>esc(s.desc)).slice(0,4).join("، ")}.</span></div>`:""}', ': ${[...new Set(subs.map(s=>s.desc))].map(d=>`<bdi>${esc(d)}</bdi>`).slice(0,4).join("، ")}.</span></div>`:""}')
# a statement of three months holds three lines of one subscription, and the tab said "3 اشتراكات" at three times
# the price "شهرياً", naming it three times. A line is the renewal of an earlier one when it has the same name,
# nearly the same amount, and comes twenty days or more after it; a subscription is counted once, at its latest
# price. Two different amounts under one name (two plans billed by one company) stay two.
rep('const subs=out.filter(t=>t.cat==="subs"), subsT=-subs.reduce((a,t)=>a+t.amount,0), food=byCat.food||0,', 'const subs=subsOf(out), subsT=-subs.reduce((a,t)=>a+t.amount,0), food=byCat.food||0,')
rep('      <div class="insight">${ico("check","var(--good)")}<span>أكثر يوم تصرف فيه: <b>${DAYS[maxDow]}</b>. حط حد صرف لهذا اليوم.</span></div></div>',
    '      ${dowN>1?`<div class="insight">${ico("check","var(--good)")}<span>أكثر يوم تصرف فيه: <b>${DAYS[maxDow]}</b>. حط حد صرف لهذا اليوم.</span></div>`:""}</div>`:""}')
rep('<p class="hint" style="margin:6px 0 0">اضغط أي مكان تغيّر تصنيفه، ونتذكره.</p></div>`\n  : `<div class="card">${[...tx].reverse()',
    '<p class="hint" style="margin:6px 0 0">اضغط أي مكان تغيّر تصنيفه، ونتذكره.</p></div>`:`<div class="card"><div class="label"><span>وين راحت فلوسك</span></div><p class="hint" style="margin:6px 0 0">ما فيه صرف ${mAcc==="all"?"في كشوفك":"في هالحساب"} للحين.</p></div>`}`\n  : `<div class="card">${[...tx].reverse()')
rep('backgroundColor:css("--r2"),borderRadius:4}]},options:{plugins:{legend:{display:false}}}});', 'backgroundColor:css("--r2"),borderRadius:4,maxBarThickness:28}]},options:{plugins:{legend:{display:false}}}});')
rep('},file?`حلّلنا ${tx.length} عملية`:"حلّلنا ٣ حسابات"); };', '},file?`حلّلنا ${cnt(tx.length,"عملية وحدة","عمليتين","عمليات","عملية")}`:"حلّلنا ٣ حسابات"); };')
rep('data-nk="${k}">${v[0].replace("حساب ","")}</button>', 'data-nk="${k}">${v[0].replace("حساب ","").replace(" ائتمانية","")}</button>')

# 26. the helper's own answers, from a person's own data
# سند answers from the phone when the AI cannot be reached, and always about money (spending is never sent).
# Those answers were written against the example data. With a person's own:
#   - "how was my week" on a first day was a list of nothing: "تمرّنت 0 أيام و0 مجموعة صعبة (أكثر من اللي قبله بـ 0)",
#     averages of "–", and then the advice to eat more protein. Each line is now said only when there is
#     something behind it, the comparison only when there was a week before (and "the same" when it is), the
#     advice only from a protein figure, and a week with nothing in it says so in one line;
#   - "where can I save" listed "0 اشتراكات بـ 0 ريال" and "التسوق 0 ريال". It lists what the statement has, says
#     "two orders fewer a week" only to someone who orders that often, counts a subscription once (as the money
#     tab does), and says plainly when the statement has none of the three.
# With the example data both answers read exactly as approved.
rep('const fh=r1(studyRange(s7,TODAY)/60), pr=avg("protein"), g=G();\n  return `أسبوعك باختصار:<ul><li>تمرّنت <b class="num">${gd}</b> أيام و<b class="num">${sets}</b> مجموعة صعبة (${sets>=prev?"أكثر":"أقل"} من اللي قبله بـ <span class="num">${Math.abs(sets-prev)}</span>)</li><li>متوسط البروتين <b class="num">${fmt(pr)}</b> غ من <span class="num">${g.protein}</span></li><li>النوم <b class="num">${fmt(avg("sleep"),1)}</b> ساعة والخطوات <b class="num">${fmt(avg("steps"))}</b></li><li>ركّزت <b class="num">${fh}</b> ساعة وسلسلتك <b class="num">${streakInfo().n}</b> أيام</li></ul>${pr<g.protein*.9?"نصيحتي: زد البروتين، أضف وجبة بعد التمرين.":"كمّل كذا، أداؤك ممتاز"}`;',
    'const fh=r1(studyRange(s7,TODAY)/60), pr=avg("protein"), g=G(), sl=avg("sleep"), st=avg("steps"), sn=streakInfo().n;\n'
    '  const li=[gd?`تمرّنت ${cntB(gd,"يوم واحد","يومين","أيام","يوم")}${sets?` و${cntB(sets,"مجموعة صعبة وحدة","مجموعتين صعبة","مجموعات صعبة","مجموعة صعبة")}`:""}${prev?` (${sets===prev?"مثل اللي قبله":`${sets>prev?"أكثر":"أقل"} من اللي قبله بـ <span class="num">${Math.abs(sets-prev)}</span>`})`:""}`:prev?"ما تمرّنت هالأسبوع":"",\n'
    '    pr!=null?`متوسط البروتين <b class="num">${fmt(pr)}</b> غ من <span class="num">${g.protein}</span>`:"",\n'
    '    [sl!=null?`النوم <b class="num">${fmt(sl,1)}</b> ساعة`:"",st!=null?`الخطوات <b class="num">${fmt(st)}</b>`:""].filter(Boolean).join(" و"),\n'
    '    [fh?`ركّزت <b class="num">${fh}</b> ساعة`:"",sn?`سلسلتك ${cntB(sn,"يوم واحد","يومين","أيام","يوم")}`:""].filter(Boolean).join(" و")].filter(Boolean);\n'
    '  return li.length?`أسبوعك باختصار:<ul>${li.map(x=>`<li>${x}</li>`).join("")}</ul>${pr==null?"":pr<g.protein*.9?"نصيحتي: زد البروتين، أضف وجبة بعد التمرين.":"كمّل كذا، أداؤك ممتاز"}`:"أسبوعك توّه بدأ، وما سجّلت فيه شي للحين. سجّل أكلك أو تمرينك وأعطيك ملخصه.";')
rep('sum=c=>-out.filter(t=>t.cat===c).reduce((a,t)=>a+t.amount,0), subs=out.filter(t=>t.cat==="subs");\n  return `أكبر فرص التوفير:<ul><li>المطاعم والتوصيل <b class="num">${fmt(sum("food"))}</b> ريال، طلبين أقل بالأسبوع يوفّر تقريباً <b class="num">${fmt(sum("food")*.3)}</b></li><li><span class="num">${subs.length}</span> اشتراكات بـ <b class="num">${fmt(sum("subs"))}</b> ريال، شيك إذا تستخدمها كلها</li><li>التسوق <b class="num">${fmt(sum("shop"))}</b> ريال، جرّب قاعدة الـ ٤٨ ساعة قبل الشراء</li></ul>`;',
    'sum=c=>-out.filter(t=>t.cat===c).reduce((a,t)=>a+t.amount,0), subs=subsOf(out), subsT=-subs.reduce((a,t)=>a+t.amount,0), foodN=out.filter(t=>t.cat==="food").length, ds=out.map(t=>t.date).sort(), weeks=ds.length?Math.max(1,(Math.round((D(ds[ds.length-1])-D(ds[0]))/864e5)+1)/7):1;\n'
    '  const li=[sum("food")>0?`المطاعم والتوصيل <b class="num">${fmt(sum("food"))}</b> ريال${foodN/weeks>=2?`، طلبين أقل بالأسبوع يوفّر تقريباً <b class="num">${fmt(sum("food")*.3)}</b>`:""}`:"",\n'
    '    subs.length?`${subs.length===1?"اشتراك واحد":subs.length===2?"اشتراكين":`<span class="num">${subs.length}</span> ${subs.length<=10?"اشتراكات":"اشتراك"}`} بـ <b class="num">${fmt(subsT)}</b> ريال، شيك إذا ${subs.length===1?"تستخدمه":"تستخدمها كلها"}`:"",\n'
    '    sum("shop")>0?`التسوق <b class="num">${fmt(sum("shop"))}</b> ريال، جرّب قاعدة الـ ٤٨ ساعة قبل الشراء`:""].filter(Boolean);\n'
    '  return li.length?`أكبر فرص التوفير:<ul>${li.map(x=>`<li>${x}</li>`).join("")}</ul>`:"كشفك ما فيه صرف على مطاعم أو اشتراكات أو تسوق، فما عندي اقتراح توفير للحين.";')

# 27. the door to the progress screen
# The week's balance, the day's numbers (steps, sleep, weight) and the strength, body and log charts are on
# "تقدمك" (#progress). Routine 0.9 opened it from a row on the summary; the 0.10 redesign of the summary dropped
# the row and put nothing in its place, so the screen could only be reached by typing its address. The row is
# back, under the three rings, in the style it had (.plink is still among the page's styles).
rep('</button>`:""}`;\n  const C=nowCands()',
    '</button>`:""}<a class="plink" href="#progress"><span><b>تقدمك</b><small>الخطوات · النوم · الوزن · القوة</small></span><span class="go">‹</span></a>`;\n  const C=nowCands()')

# 28. صحة أبل (the Health app): steps, sleep and weight, read by the phone, shown and never written down
# On the screens it is «صحة أبل», the name the approved prototype gives it. The phone itself calls the app «صحتي» in
# Arabic, and so does the Ministry of Health's own app, which is the one a person here thinks of first.
# A person's own iPhone app only (window.__phoneHealth, shim.js): app/health.js does the linking and puts each day's
# numbers behind that day's record. Here are the page's own lines that have to know about it.
# mine(): a number the person typed (the day's own). hkFrom(): the number on show came from Health.
# hkOffer(): the line in a sheet that offers the link, where there is a Health app and it is not linked yet.
rep('const day=d=>(A.days[d] ||= {foods:[]}), td=()=>day(TODAY);',
    'const day=d=>(A.days[d] ||= {foods:[]}), td=()=>day(TODAY);\n'
    'const mine=(o,k)=>o&&Object.prototype.hasOwnProperty.call(o,k)?o[k]:undefined, hkCan=()=>!!(window.__health&&window.__health.available), hkOn=()=>!!(window.__health&&window.__health.on), hkFrom=(o,k)=>hkOn()&&o[k]!=null&&mine(o,k)===undefined;\n'
    'const hkOffer=t=>hkCan()&&!hkOn()?`<button type="button" class="hkoffer" data-hk>${t}</button>`:"";')
# steps: the phone counts them all day, so a count from Health is not typed over; the sheet offers the link instead of typing
rep('function openSteps(){\n  const t=td(); let v=t.steps??0;',
    'function openSteps(){\n  if(hkFrom(td(),"steps")){ toast("خطواتك تجي من صحة أبل وتتحدّث لحالها"); return; }\n  const t=td(); let v=t.steps??0;')
rep('تلقاها في تطبيق «الصحة» بالآيفون.${LATER.soon?"":" القراءة التلقائية جاية في تحديث قريب."}</p>',
    'تلقاها في تطبيق «الصحة» بالآيفون.${LATER.soon?"":" القراءة التلقائية جاية في تحديث قريب."}</p>${hkOffer("اقرأها من صحة أبل")}')
# sleep: Health's number opens in the sheet, and the person can still put their own over it
rep('<p class="hint" style="text-align:center">سجّله كل صباح بلمسة.${LATER.soon?"":" القراءة التلقائية جاية في تحديث قريب."}</p>',
    '<p class="hint" style="text-align:center">${hkFrom(td(),"sleep")?"هذا من صحة أبل. عدّله إذا مو مضبوط.":"سجّله كل صباح بلمسة."}${LATER.soon?"":" القراءة التلقائية جاية في تحديث قريب."}</p>${hkOffer("اقرأه من صحة أبل")}')
# the tiles on "تقدمك" say where a number came from
rep('<div class="mk">النوم ✎</div>', '<div class="mk">النوم ${hkFrom(t,"sleep")?"· صحة أبل":"✎"}</div>')
rep('<div class="mk">الخطوات ✎</div>', '<div class="mk">الخطوات ${hkFrom(t,"steps")?"· صحة أبل":"✎"}</div>')
rep('<div class="mk">الوزن</div><div class="mv">${t.weight!=null?fmt(t.weight,1):"–"}', '<div class="mk">الوزن${hkFrom(t,"weight")?" · صحة أبل":""}</div><div class="mv">${t.weight!=null?fmt(t.weight,1):"–"}')
# The helper's context is the one place steps and sleep went to the AI. While صحة أبل is linked they are left out of
# it altogether (a number read from Health is not shared with anyone), and so is the week's average of them.
rep('، كافيين ${t.caf||0} ملغ، خطوات ${t.steps??"ما سجل"}، نوم ${t.sleep??"ما سجل"} ساعة.',
    '، كافيين ${t.caf||0} ملغ${hkOn()?"":`، خطوات ${t.steps??"ما سجل"}، نوم ${t.sleep??"ما سجل"} ساعة`}.')
rep('آخر ٧ أيام: متوسط بروتين ${avg("protein")} غ، نوم ${avg("sleep")} س، خطوات ${avg("steps")}. أيام نادي',
    'آخر ٧ أيام: متوسط بروتين ${avg("protein")} غ${hkOn()?"":`، نوم ${avg("sleep")} س، خطوات ${avg("steps")}`}. أيام نادي')
# the profile: a row under the reminders that links صحة أبل and unlinks it
rep('const remindPress=()=>{ if(window.__remindState==="ask") window.__remind.ask().then(window.__remindShow); else window.__settings(); };',
    'const remindPress=()=>{ if(window.__remindState==="ask") window.__remind.ask().then(window.__remindShow); else window.__settings(); };\n'
    'const healthRow=()=>hkCan()?`<button type="button" class="conn" id="healthRow" style="width:100%;border:0;background:none;text-align:start;color:inherit">${ico("drop","#FF8A7A")}<span class="tx" style="flex:1"><b>صحة أبل</b><span>${hkOn()?"مربوطة: خطواتك ونومك ووزنك":"اربطها، وخطواتك ونومك ووزنك تجي بدون كتابة"}</span></span><span style="color:var(--faint)">‹</span></button>`:"";\n'
    'const healthPress=()=>{ const h=window.__health; if(!h) return; if(!h.on){ h.link().then(()=>{ if($("#healthRow")) openProfile(); }); return; }\n'
    '  confirmInline("تفصل صحة أبل؟ أرقامها تختفي من دبّر، واللي كتبته بنفسك يبقى. وتقدر تربطها مرة ثانية متى ما تبي.",()=>{ h.unlink().then(()=>openProfile()); }); };')
rep('${LATER.soon?remindRow(false):`<button type="button" class="conn" id="openInt"', '${LATER.soon?remindRow(hkCan())+healthRow():`<button type="button" class="conn" id="openInt"')
rep('if(b.id==="openInt") openIntegrations(); if(b.id==="remindRow") remindPress();', 'if(b.id==="openInt") openIntegrations(); if(b.id==="remindRow") remindPress(); if(b.id==="healthRow") healthPress();')

# 29. the month's money: a budget for each kind of spending, set at the start of each month (app/month.js)
# month.js adds the step, the guide to getting a statement and the budget's card from outside the page. Here are
# the page's own lines that have to know about it, and about the account that holds a person's spending notes.
rep('const LOCAL_ONLY=["pushIds","mailPulled","snooze","finance","catRules"];', 'const LOCAL_ONLY=["pushIds","mailPulled","snooze","finance","catRules","budget"];')
# «مصاريفي»: the account a Plus or Pro person's spending notes go to (proto.js, section 5; `manual` on the account).
# The money tab was written for accounts that come from statements, and with this one in the list it could not be
# drawn at all. It is an account of notes, not a bank's:
#   - a note is never one half of a move between the person's own accounts (a lunch of 45 and 45 coming in from a
#     friend two days later are not a transfer);
#   - it has no balance: it is left out of "كل حساباتك", and its own tile says what was noted, not a debt in red;
#   - seen on its own it says how much and how many, not income, net and a savings rate of nothing;
#   - a statement is never read into it, so the sheet that asks which account a statement is for leaves it out;
#   - where every account is summed (the tab, and the helper's own answer about saving), a note on a day a
#     statement covers is left out: the statement holds that spending already (month.js, __noteDup).
rep('all.filter(t=>t.amount<0).forEach(o=>{ const m=all.find(i=>!i.internal&&i.amount===-o.amount&&i.acc!==o.acc&&',
    'const man=new Set(accs.filter(a=>a.manual).map(a=>a.id));\n  all.filter(t=>t.amount<0&&!man.has(t.acc)).forEach(o=>{ const m=all.find(i=>!i.internal&&!man.has(i.acc)&&i.amount===-o.amount&&i.acc!==o.acc&&')
rep('const sel=accs.filter(a=>mAcc==="all"||a.id===mAcc), all=sel.flatMap(a=>a.txs), tx=all.filter(t=>!t.internal),',
    'const dup=mAcc==="all"&&window.__noteDup?window.__noteDup():()=>false;\n  const sel=accs.filter(a=>mAcc==="all"||a.id===mAcc), all=sel.flatMap(a=>a.txs).filter(t=>!dup(t)), tx=all.filter(t=>!t.internal),')
rep('cash=accs.filter(a=>a.kind!=="card").reduce((s,a)=>s+bal(a),0)', 'cash=accs.filter(a=>a.kind!=="card"&&!a.manual).reduce((s,a)=>s+bal(a),0)')
rep('${accs.every(a=>a.open==null)?"–":(unk?"~":"")+fmt(cash-owe)}', '${accs.every(a=>a.open==null||a.manual)?"–":(unk?"~":"")+fmt(cash-owe)}')
rep('`<span class="ab num" style="${b<0?"color:var(--bad)":""}">${fmt(b)}</span>`}<span class="ak">', '`<span class="ab num" style="${b<0&&!a.manual?"color:var(--bad)":""}">${fmt(a.manual?-b:b)}</span>`}<span class="ak">')
rep('    if(one&&one.kind==="card") return', '    if(one&&one.manual) return `<div class="mrow">${st("العمليات",out.length)}</div>`;\n    if(one&&one.kind==="card") return')
rep('function openAccPick(){\n  const accs=finAccounts(); let nb=null, nk="current";', 'function openAccPick(){\n  const accs=finAccounts().filter(a=>!a.manual); let nb=null, nk="current";')
rep('const out=finAccounts().flatMap(a=>a.txs).filter(t=>t.amount<0&&!t.internal), sum=c=>',
    'const dup=window.__noteDup?window.__noteDup():()=>false, out=finAccounts().flatMap(a=>a.txs).filter(t=>t.amount<0&&!t.internal&&!dup(t)), sum=c=>')

# 30. what the app asks, and the answers it takes (app/ask.js, app/reminders.js)
# ask.js is the one place that decides what is asked: the summary's «الحين» card, the phone's notifications and the
# widget follow it. Here are the page's own lines that have to know about two of its answers.
rep('"catRules","budget"];', '"catRules","budget","ask"];')
# «تمرّنت» and «اليوم راحة»: a person can say they trained without logging a set (on the card, or on a notification
# without opening the app), or that a training day is a rest day. day(d).gym keeps it: "done" (with gymSess, the
# session it was, so the next one follows it) or "rest". A day that was said "done" counts as a day at the gym
# wherever days are counted; the sets, loads and records are still only what was logged.
rep('function lastLogged(){ const p=A.log.filter(r=>r.date<TODAY); return p.length?p[p.length-1]:null; }',
    'const gymSaid=d=>(A.days[d]||{}).gym||null, wentOn=d=>A.log.some(r=>r.date===d)||gymSaid(d)==="done";\n'
    'function lastLogged(){ const p=A.log.filter(r=>r.date<TODAY), l=p.length?p[p.length-1]:null, s=Object.keys(A.days).filter(d=>d<TODAY&&A.days[d].gym==="done"&&A.days[d].gymSess&&(!l||d>l.date)).sort().pop(); return s?{date:s,session:A.days[s].gymSess}:l; }')
rep('function nextSession(){ const t=A.log.find(r=>r.date===TODAY); if(t) return t.session;',
    'function nextSession(){ const t=A.log.find(r=>r.date===TODAY); if(t) return t.session; if(gymSaid(TODAY)==="done"&&A.days[TODAY].gymSess) return A.days[TODAY].gymSess;')
rep('const wentToday=A.log.some(r=>r.date===TODAY), gymBefore=', 'const wentToday=wentOn(TODAY), gymBefore=')
rep('gymDone=Math.min(gymPlan,new Set(A.log.filter(r=>r.date>=wkS&&r.date<=TODAY).map(r=>r.date)).size);', 'gymDone=Math.min(gymPlan,days.filter(wentOn).length);')
rep('if(d<=TODAY){ const r=A.log.find(x=>x.date===d); if(r) return r.session; if(d===TODAY) return nextSession(); return "راحة"; }\n  let idx=n.indexOf(nextSession()); if(A.log.some(r=>r.date===TODAY)) idx++;',
    'if(d<=TODAY){ const r=A.log.find(x=>x.date===d); if(r) return r.session; if(gymSaid(d)==="done"&&A.days[d].gymSess) return A.days[d].gymSess; if(d===TODAY) return nextSession(); return "راحة"; }\n  let idx=n.indexOf(nextSession()); if(A.log.some(r=>r.date===TODAY)||(gymSaid(TODAY)==="done"&&A.days[TODAY].gymSess)) idx++;')
rep('if(type==="gym") return A.log.some(r=>r.date===d)?1:0;', 'if(type==="gym") return wentOn(d)?1:0;')
rep('const x=A.days[d], s=A.log.find(r=>r.date===d); return `<tr style="border-top:.5px solid var(--line)">',
    'const x=A.days[d], s=A.log.find(r=>r.date===d)||(gymSaid(d)==="done"?{session:x.gymSess||"تمرين"}:null); return `<tr style="border-top:.5px solid var(--line)">')
rep('gd=new Set(A.log.filter(r=>r.date>=s7).map(r=>r.date)).size',
    'gd=new Set([...A.log.filter(r=>r.date>=s7).map(r=>r.date),...Object.keys(A.days).filter(d=>d>=s7&&d<=TODAY&&gymSaid(d)==="done")]).size', 2)
# the summary: the gym's ring and its line in the day's plan
rep('gymDay=p.days.includes(D(TODAY).getDay());\n  const share=(p.studyH||10)*60/7, sm=studyMin(TODAY), R=24',
    'gymDay=p.days.includes(D(TODAY).getDay()), said=gymSaid(TODAY);\n  const share=(p.studyH||10)*60/7, sm=studyMin(TODAY), R=24')
rep('${ring("gym","var(--gym)",!gymDay&&!done?1:total?done/total:0,"النادي",!gymDay&&!done?"راحة":done>=total&&total?"✓ خلّصت":',
    '${ring("gym","var(--gym)",said==="done"&&done<total?1:said==="rest"&&!done?0:!gymDay&&!done?1:total?done/total:0,"النادي",said==="done"&&done<total?"✓ تمرّنت":(!gymDay||said==="rest")&&!done?"راحة":done>=total&&total?"✓ خلّصت":')
rep('items.push({tm:e.start,k:"gym",past:done>=total&&total,e});', 'items.push({tm:e.start,k:"gym",past:(done>=total&&total)||said==="done",e});')
# the last step of setup says what the phone will be allowed to show: the questions are named there too
rep('<div><b>٣</b><span>بمهامك، قبل موعدها</span></div></div>',
    '<div><b>٣</b><span>بمهامك، قبل موعدها</span></div><div><b>٤</b><span>ونسألك سؤال خفيف مثل «تغدّيت؟»، وتجاوبه من التنبيه نفسه</span></div></div>')
# the «الحين» card: a question with two answers shows both, the first one filled (c.two, from ask.js)
rep(':`<button type="button" class="tap block primary nbtn" data-now>${c.btn}</button>`}',
    ':c.two?`<div class="nans">${c.two.map(([a,n],i)=>`<button type="button" class="tap ${i?"":"primary"}" data-nans="${a}" data-nk="${c.k}">${n}</button>`).join("")}</div>`:`<button type="button" class="tap block primary nbtn" data-now>${c.btn}</button>`}')

# 31. the AI is the person's own choice (proto.js, sections 1 and 2)
# aiOff() is what the page asks before every call to the AI. Until here it knew only whether the server has one;
# now it also asks whether the person said yes, on the first screen or in their profile. The weekly coach asked
# the server's state by itself, so it asks aiOff() too. With no yes, a note is sorted by the page's own rules, the
# helper answers from the phone, and nothing is sent.
rep('const aiOff=()=>!SRV.ai;', 'const aiOff=()=>!SRV.ai||!window.__aiYes||!window.__aiYes();')
rep('if(coachBusy||!SRV.ai||Date.now()<coachWait', 'if(coachBusy||aiOff()||Date.now()<coachWait')
# the profile's row, the first one under «بياناتك»
rep('<button type="button" class="conn" id="backup"', '${window.__aiRow?window.__aiRow():""}<button type="button" class="conn" id="backup"')

# 8. دبّر's own layer, after the app's script
i = s.rindex('</body>')
# month.js comes before proto.js: proto.js closes the money tab to a free plan, and that has to be the outermost word
# ask.js comes after proto.js: it stands in front of the note box as proto.js leaves it
s = s[:i] + '<script src="month.js"></script>\n<script src="proto.js"></script>\n<script src="ask.js"></script>\n<script src="health.js"></script>\n<script src="widget.js"></script>\n<script src="polish.js"></script>\n' + s[i:]
os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'index.html'), 'w', encoding="utf8").write(s)
# keep.js is for the iPhone app alone: the phone runs it before the page (Kept.swift), no page asks for it
for f in ['shim.js', 'month.js', 'proto.js', 'ask.js', 'health.js', 'widget.js', 'motion.js', 'reminders.js', 'polish.js'] + ([] if CHART_CDN else ['keep.js']):
    shutil.copyfile(os.path.join(D, f), os.path.join(OUT, f))
missing = [f for f in ['api.js', 'lib/chart.umd.min.js', 'lib/pdf.min.js', 'lib/pdf.worker.min.js', 'fonts/readex-pro-arabic-400-normal.woff2', 'icons/icon-192.png'] if not os.path.exists(os.path.join(OUT, f)) and not (CHART_CDN and 'chart' in f)]
if missing: raise SystemExit("missing in " + OUT + ": " + ", ".join(missing))
print("ok", len(src), "->", len(s), "in", OUT)
