/* دبّر on top of the app's screens: consent first (with the terms and privacy text one tap away), the plans
   (Free 10 AI notes in total, Plus 100 a month, Pro 300 a month) with the money lock, notes that hold money or
   gym sorted by the new router, and, in the artifact only, a small "what is real" sheet. */
{
const DAB = window.__dabbir, PLANS = DAB.PLANS;
const isPro = () => DAB.quota().paid; /* money comes with Plus and Pro */
const CK = "dabbir.proto.consent";
/* What the person agreed to, in one word: "1" the terms and the AI, "noai" the terms alone (the AI tick left off on
   the first screen, or the AI stopped later from the profile). One key, so the two can never fall out of step: the
   phone's second copy (keep.js) and "احذف حسابي" each treat it as one thing. */
const consVal = () => { let v = null; try { v = localStorage.getItem(CK); } catch (e) {} return v || window.__cons || null; };
const consented = () => { const v = consVal(); return v === "1" || v === "noai"; };
const aiYes = () => consVal() === "1";
/* the phone is told at once (keep.js), not after its usual wait: a yes or a no to the AI is not a save to batch */
const setCons = v => { try { localStorage.setItem(CK, v); } catch (x) { window.__cons = v; } if (window.__keepNow) window.__keepNow(); };
window.__aiYes = aiYes; /* the page asks this before every call to the AI (aiOff, build.py section 31) */
/* Who the server sends text to, and what is sent, in the words the person agrees to. The first screen, the profile's
   row and the privacy text all say it from here: change the name in the same change that switches the server's model. */
const AI_VENDOR = "Groq";
const AI_SENT = `يروح لـ ${AI_VENDOR} نص ملاحظاتك وملخص أرقامك بس، بدون اسمك ولا أي معرّف. ممكن يكون فيها شي عن صحتك أو فلوسك.`;
let c1 = false, c2 = false;

/* ---------- 1. consent, before the welcome screen ---------- */
function drawConsent() {
  const row = (k, on, t, sub) => `<button type="button" class="ocons ${on ? "on" : ""}" data-cons="${k}" role="checkbox" aria-checked="${on}"><span class="ock"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span class="oct"><b>${t}</b><small>${sub}</small></span></button>`;
  /* .cons: the page is a column where only the logo gives way, so both ticks and the two links fit every iPhone (ds/polish.css) */
  $("#ob").innerHTML = `<div class="ob-body cons"><div class="opalm">${DLOGO}</div><div class="owel"><div class="obrand">دبّر</div><h2>قبل نبدأ</h2><p class="lead">دقيقة وحدة، وبعدها يومك كله في مكان واحد.</p></div>
    ${row(1, c1, "قرأت الشروط وسياسة الخصوصية وأوافق عليها", "بياناتك لك. ما نبيعها لأحد، وتقدر تحذف حسابك متى ما تبي.")}
    ${row(2, c2, "أوافق إن ملاحظاتي تنرسل لذكاء اصطناعي يرتبها", `${AI_SENT} اختياري، وتوقفه من ملفك.`)}
    <div class="olinks"><button type="button" class="lnk" data-doc="terms">الشروط</button><button type="button" class="lnk" data-doc="privacy">سياسة الخصوصية</button></div></div>
    <div class="foot"><button type="button" class="obnext" data-consok ${c1 ? "" : "disabled"}>${c1 && !c2 ? "أكمل بدون الذكاء" : "أوافق وأكمل"}</button></div>`;
  $("#ob").classList.add("prem"); document.body.classList.add("obon");
}
const _drawOb = drawOb;
let _lk = null; /* which onboarding screen is showing: -1 consent, then the step number */
drawOb = function () {
  const k = consented() ? obStep : -1, changed = k !== _lk, dir = _lk === null ? 0 : k > _lk ? 1 : -1;
  window.__noMorph = changed; try { if (k < 0) drawConsent(); else _drawOb(); } finally { window.__noMorph = false; }
  if (changed) { const b = $("#ob .ob-body"); if (b) b.classList.add(dir > 0 ? "ob-fwd" : dir < 0 ? "ob-back" : "ob-fade"); }
  _lk = k;
};
$("#ob").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.doc) { e.stopImmediatePropagation(); openDoc(b.dataset.doc); }
  else if (b.dataset.cons) { e.stopImmediatePropagation(); if (b.dataset.cons === "1") c1 = !c1; else c2 = !c2; window.__haptic("select"); drawConsent(); }
  else if (b.dataset.consok !== undefined) { e.stopImmediatePropagation(); if (!c1) return; setCons(c2 ? "1" : "noai"); obStep = 0; drawOb(); }
  /* "خلّنا نذكّرك": the phone asks its own question at "يلا نبدأ", and the first day opens once it is answered (section 8) */
  else if (b.dataset.ob === "next" && obStep === 7 && consented() && window.__phoneRemind && !b.dataset.asked) {
    e.stopImmediatePropagation(); b.dataset.asked = "1"; b.disabled = true;
    const go = () => { b.disabled = false; b.click(); };
    Promise.resolve().then(() => window.__phoneRemind.ask()).then(go, go);
  }
}, true);
if (!$("#ob").hidden) drawOb();

/* ---------- 2. the terms and the privacy text, inside the app ---------- */
/* Short and in plain words, and the same facts as the policy on the web (public/dabbir/privacy.html on the
   server's branch). The contact line is added when the support email exists. */
const DOCS = {
  privacy: ["سياسة الخصوصية", [
    ["وش نجمع", ["حسابك: تحتاجه بس إذا شغّلت الذكاء الاصطناعي، وتدخل له بحساب Apple. وقتها سيرفرنا يحفظ معرّف دخولك من Apple وتاريخ آخر دخول وعدد ملاحظاتك الذكية، ورقم اشتراكك إذا اشتركت. اسمك إذا شاركته يبقى على جوالك، وما نطلب إيميلك ولا نستلم كلمة سرّك.", "اللي تدخله: الأكل، التمارين، الوزن، المهام، جدولك، جلسات التركيز وأهدافك. ينحفظ على جوالك.", "صوتك: الجوال يحوّله لنص على جهازك، والصوت نفسه ما يطلع من الجوال.", "المال: كشف حسابك يُقرأ على جوالك، والملف وعملياته ما تطلع منه. وميزانيتك اللي تحطها تبقى على جوالك.", "الصلاة والتنبيهات: المواقيت والتنبيهات تنحسب على جوالك، وما تمر على سيرفرنا. وجوابك على سؤال من التنبيه نفسه ينحفظ على جوالك، وإذا كتبت فيه أكلة أو مبلغ يترتب مثل أي ملاحظة لما تفتح التطبيق.", "صحة أبل: إذا ربطتها، دبّر يقرأ خطواتك ونومك ووزنك من جوالك ويعرضها لك، وما يكتب فيها شي. ما نحفظها عندنا، وما نرسلها لأحد ولا للذكاء الاصطناعي. واللي يحسبه التطبيق منها (مثل هدف سعراتك) يبقى على جوالك. وتفصلها من ملفك متى ما بغيت.", "الويدجت: يعرض الصلاة الجاية وتقدّم يومك على شاشة جوالك، بدون فلوسك ولا وزنك ولا أرقام صحة أبل.", "اشتراكك: حالته من Apple. ما نشوف بطاقتك.", "ملاحظاتك لنا: لو أرسلت لنا ملاحظة من ملفك، توصلنا هي ونسخة التطبيق ونوع جوالك والشاشة اللي كنت فيها، بدون اسمك ولا حسابك. نحفظها سنة."]],
    ["الذكاء الاصطناعي", [`لما تكتب أو تقول ملاحظة، نرسل نصها بس لمزوّد ذكاء اصطناعي (${AI_VENDOR}) عشان يرتبها: أكل، نادي، مهمة أو فلوس. ما نرسل معها اسمك ولا حسابك، والمعالجة ممكن تكون خارج المملكة.`, "الملاحظة ممكن يكون فيها معلومات صحية أو مالية، وعشان كذا نطلب موافقتك قبل. الذكاء اختياري: دبّر يشتغل بدونه، وتوقفه أو تشغّله من ملفك متى ما تبي.", "ولما تسأل سند، نرسل سؤالك مع ملخص أرقامك (أكلك، تمرينك، مهامك وجدول يومك)، بدون اسمك وبدون مصاريفك. ومدربك الأسبوعي يرسل ملخص تمارينك، ومعه إصاباتك وإحساسك بعد التمرين إذا سجلتها، عشان يقترح عليك. ولو كتبت مهام كثيرة مرة وحدة نرسل معها أسماء موادك.", "سيرفرنا ما يحفظ ملاحظاتك. نحفظ جواب الأكلة (مثل «كبسة دجاج») 30 يوم بدون أي شي يدل عليك، عشان يطلع أسرع."]],
    ["وش ما نسوي", ["ما نبيع بياناتك، وما نستخدمها للإعلانات."]],
    ["حقوقك", ["تقدر تشوف بياناتك وتصححها وتصدّرها وتحذفها، وتسحب موافقتك، من ملفك في التطبيق في أي وقت.", "ولك حق تشتكي للهيئة السعودية للبيانات والذكاء الاصطناعي (سدايا)."]],
    ["الحفظ والأمان", ["بياناتك تبقى لين تحذفها أو تحذف حسابك.", "لو حذفت حسابك نحذفه من سيرفرنا. يبقى عندنا عدد ملاحظاتك المجانية بس، 12 شهر وبعدها ينحذف، تحت بصمة ما تنقرأ، عشان المجانية ما تنحسب مرتين.", "البيانات مشفّرة وهي تنتقل. لو صار تسريب نبلّغ سدايا خلال 72 ساعة، ونبلّغك إذا فيه ضرر محتمل."]],
    ["العمر", ["دبّر لمن عمره 18 سنة أو أكثر، أو بموافقة ولي الأمر."]],
    ["التغييرات", ["أي تغيير نعلنه داخل التطبيق قبل ما يبدأ."]]]],
  terms: ["الشروط", [
    ["وش هو دبّر", ["دبّر يساعدك تنظم يومك: أكلك، تمرينك، مذاكرتك ومهامك، صلاتك وفلوسك."]],
    ["الأرقام تقديرات", ["السعرات والبروتين والماء والمجموعات والأوزان تقديرات مبنية على جداول أكل موثقة وأبحاث وعلى اللي تدخله، وتختلف من شخص لشخص."]],
    ["مو نصيحة طبية", ["دبّر ما يغني عن الطبيب أو أخصائي التغذية. لو عندك حالة صحية أو إصابة أو حمل، استشر مختص قبل تغيّر أكلك أو تمرينك. ووقّف أي تمرين يسبب لك ألم."]],
    ["الذكاء الاصطناعي ومواقيت الصلاة", ["الذكاء الاصطناعي اختياري وممكن يخطئ، فراجع اللي يطلع لك قبل ما تحفظه. مواقيت الصلاة محسوبة حسب تقويم أم القرى، وتقدر تتأكد منها من مسجد حيّك."]],
    ["المال", ["دبّر يرتب مصاريفك من الكشف اللي ترفعه أنت. ما يربط حسابك البنكي، وما يعطي نصايح استثمار."]],
    ["الاشتراك", [`المجاني فيه ${PLANS.free.notes} ملاحظات ذكية بالمجموع. Plus بـ ${PLANS.plus.price} ريال بالشهر وفيه ${PLANS.plus.notes} ملاحظة ذكية بالشهر. Pro بـ ${PLANS.pro.price} ريال بالشهر وفيه ${PLANS.pro.notes} ملاحظة ذكية بالشهر. المال مع Plus و Pro.`, "الدفع عن طريق Apple. الاشتراك يتجدد كل شهر تلقائياً لين تلغيه من إعدادات حسابك في Apple، قبل التجديد بيوم على الأقل."]],
    ["حسابك", ["أنت مسؤول عن حسابك. لا تستخدم التطبيق بشكل يضر غيرك أو يضر الخدمة.", "دبّر لمن عمره 18 سنة أو أكثر، أو بموافقة ولي الأمر."]],
    ["التغييرات", ["ممكن نحدّث التطبيق أو هذي الشروط، ولو التغيير كبير نعلمك داخل التطبيق."]],
    /* the three sections the legal review added on 6 Dec, word for word as on the web page (data/dabbir-terms.md on the server's branch) */
    ["المسؤولية", ["نقدم دبّر كما هو، ونسعى إنه يكون دقيق وشغّال دائماً. في حدود ما يسمح به النظام، ما نكون مسؤولين عن قرارات صحية أو مالية تاخذها بناءً على أرقام التطبيق."]],
    ["النظام المطبق", ["تخضع هذه الشروط لأنظمة المملكة العربية السعودية، وأي خلاف تختص به المحاكم المختصة في المملكة."]]]] };
/* back: what to draw again when the reader is done (the paywall), or nothing to just close the sheet */
function openDoc(kind, back) {
  const [title, parts] = DOCS[kind];
  $("#sheetBody").innerHTML = `<h3><span>${title}</span><button type="button" data-close>${back ? "رجوع" : "تم"}</button></h3>
    <div class="doc">${parts.map(([h, ps]) => `<h4>${h}</h4>${ps.map(t => `<p>${esc(t)}</p>`).join("")}`).join("")}<p class="hint">آخر تحديث: 16 ديسمبر 2026</p></div>`;
  $("#sheetBody").oninput = null;
  $("#sheetBody").onclick = e => { const b = e.target.closest("button"); if (b && b.dataset.close !== undefined) { if (back) back(); else sheet(false); } };
  $("#sheet").scrollTop = 0; sheet(true);
}
window.__doc = openDoc;
/* The AI is the person's own choice, after the first screen too: one row in the profile, under «بياناتك», says
   whether it is on, stops it, and starts it again with the first screen's own words. Stopped, nothing of a note or
   a question leaves the phone (aiOff, build.py section 31), and the notes box says so.
   Starting it is also the moment an account is needed: smart notes are counted by account, and nothing else of the
   app needs one (build.py section 3). So a person who went on without the AI is asked for Apple here, the question
   says so before they answer, and the AI starts only once they are in. In the artifact and on the test link one
   line stands in for Apple, as the first step's button does. */
window.__aiRow = () => `<button type="button" class="conn" id="aiRow" style="width:100%;border:0;background:none;text-align:start;color:inherit">${ico("check", "var(--tint)")}<span class="tx" style="flex:1"><b>الذكاء الاصطناعي</b><span>${aiYes() ? `شغّال: يرتّب ملاحظاتك عند ${AI_VENDOR}` : "موقّف: ما يطلع شي من ملاحظاتك"}</span></span><span style="color:var(--faint)">‹</span></button>`;
const aiSet = v => { setCons(v); window.__meter(); openProfile(); };
const signedFor = async () => { if (ME) return true;
  if (window.__appleSignIn) return !!(await window.__appleSignIn());
  ME = { id: "apple", name: "", email: "" }; toast("دخلت بحساب Apple"); return true; };
document.addEventListener("click", e => { const b = e.target.closest("#aiRow"); if (!b) return; e.preventDefault(); e.stopPropagation();
  if (aiYes()) confirmInline("توقف الذكاء الاصطناعي؟ ما عاد يطلع شي من ملاحظاتك ولا أسئلتك، ودبّر يكمل معك وتسجّل بنفسك. تقدر تشغّله مرة ثانية متى ما تبي.", () => aiSet("noai"));
  else confirmInline(`تشغّل الذكاء الاصطناعي؟ ${AI_SENT}${ME ? "" : " وتدخل بحساب Apple، عشان نعدّ ملاحظاتك الذكية."}`, async () => {
    const ok = $("#cfOk"); if (!ok || ok.disabled) return; ok.disabled = true; /* one question to Apple at a time */
    const inNow = await signedFor(); if ($("#cfOk") === ok) ok.disabled = false;
    if (inNow) aiSet("1"); }); }, true);
/* the same two documents from the bottom of the profile sheet; "رجوع" goes back to it */
document.addEventListener("click", e => { const b = e.target.closest("[data-docp]"); if (b) { e.preventDefault(); e.stopPropagation(); openDoc(b.dataset.docp, () => openProfile()); } }, true);
/* in the app the phone itself keeps the screen on while a focus session runs */
if (window.__awake) { wakeOn = async function () { window.__awake(true); }; wakeOff = function () { window.__awake(false); }; }

/* ---------- 3. the plans: meter under the box, and the paywall ---------- */
/* Where the App Store sells the plans (window.__phoneStore, a build for people) the phone shows Apple's own sheet,
   keeps the subscription and says which plan the person is on. In the artifact and on the test link a small sheet
   stands in for Apple's, and nothing is paid. */
const ST = window.__phoneStore;
window.__meter = () => { const el = $("#aiMeter"); if (!el) return; const q = DAB.quota();
  el.textContent = !aiYes() ? "الذكاء الاصطناعي موقّف. تشغّله من ملفك." : q.paid ? `${q.name}: باقي لك ${q.left} من ${q.limit} ملاحظة ذكية هالشهر` : `باقي لك ${q.left} من ${q.limit} ملاحظات ذكية مجانية`; };
/* The phone's word on the plan: as the app opens, after buying, and whenever Apple changes it (a renewal, an
   upgrade, a refund, the end). The count under the box follows, and the money tab if it is the one showing. */
const onPlan = p => { if (!p || !DAB.setPlan(p.tier, p.since)) return false;
  window.__meter(); if (A && A.onboarded && $("#ob").hidden && view === "money") renderMoney(); return true; };
if (ST) { window.__plan = onPlan; ST.plan().then(onPlan, () => {}); }
let shopping = false; /* one question to the App Store at a time */
/* why: "notes" (Free used up), "upgrade" (Plus used up, only Pro is offered), "money" (the money section) */
function paywall(why, note, pick) {
  const q = DAB.quota(), shown = q.tier === "plus" ? ["pro"] : ["pro", "plus"];
  pick = shown.includes(pick) ? pick : "pro";
  const line = note || (why === "notes" ? `خلصت ملاحظاتك الذكية المجانية (${q.limit} من ${q.limit}). اختر خطة وكمّل.` : why === "upgrade" ? "خلصت ملاحظاتك لهالشهر. رقّ لـ Pro وكمّل الحين، وتدفع الفرق بس." : "المال مع Plus و Pro: ارفع كشف حسابك ونرتب لك مصاريفك.");
  const draw = () => { $("#sheetBody").innerHTML = `<h3><span>خطط دبّر</span><button type="button" data-close>بعدين</button></h3>
    <p class="hint" style="margin:0 0 12px">${esc(line)}</p>
    <div class="group">${[["ملاحظات ذكية أكثر", "قلها بصوتك، ونرتبها أكل أو نادي أو مهمة أو فلوس"], ["المال", "ارفع كشف حسابك، يُقرأ على جوالك ونرتب مصاريفك"]].map(([t, d]) => `<div class="gr"><span>${t}<small style="display:block;font-size:12px;color:var(--muted)">${d}</small></span><span style="color:var(--good)" aria-hidden="true">✓</span></div>`).join("")}</div>
    <div class="plans" role="radiogroup" aria-label="الخطة">${shown.map(k => `<button type="button" class="opt plan ${pick === k ? "on" : ""}" role="radio" aria-checked="${pick === k}" data-plan="${k}"><i class="okc"></i><span class="pn"><b>${PLANS[k].name}</b><span>${PLANS[k].notes} ملاحظة ذكية بالشهر</span></span><span class="pp"><b class="num">${PLANS[k].price}</b><span>ريال بالشهر</span></span></button>`).join("")}</div>
    <button type="button" class="tap primary block" data-buy>اشترك في ${PLANS[pick].name}</button>
    <p class="hint" style="text-align:center;margin-top:8px">الدفع عن طريق Apple. يتجدد كل شهر، وتلغيه متى ما تبي من إعدادات الجوال.</p>
    <div class="nlinks"><button type="button" class="lnk" data-restore>استرجع اشتراكي</button><button type="button" class="lnk" data-doc="terms">الشروط</button><button type="button" class="lnk" data-doc="privacy">الخصوصية</button></div>`; };
  draw();
  const done = () => { sheet(false); route(); window.__meter(); window.__haptic("ok"); };
  /* Apple's own sheet comes up over the app; what the phone answers comes back here */
  const ask = async (b, what) => { if (shopping) return null; shopping = true; b.disabled = true;
    try { return (await what()) || {}; } catch (e) { return {}; } finally { shopping = false; b.disabled = false; } };
  const buy = async b => { const r = await ask(b, () => ST.buy(pick)); if (!r) return;
    if (r.ok) { onPlan(r); done(); toast(`صرت ${DAB.quota().name || PLANS[pick].name}، حيّاك`); }
    else if (r.code === "pending") toast("الدفع ينتظر الموافقة. نفعّل اشتراكك أول ما يتم");
    else if (r.code === "unavailable") toast("الاشتراك مو متوفر الحين. جرّب بعد شوي");
    else if (r.code !== "canceled") { window.__haptic("warn"); toast("ما تم الاشتراك. جرّب مرة ثانية"); } };
  const restore = async b => { const was = DAB.quota().tier, r = await ask(b, () => ST.restore()); if (!r) return;
    onPlan(r); const q = DAB.quota();
    if (!q.paid) toast("ما لقينا اشتراك على حسابك في Apple");
    else if (q.tier === was) toast(`اشتراكك ${q.name} شغّال`);
    else { done(); toast(`رجّعنا اشتراكك ${q.name}، حيّاك`); } };
  $("#sheetBody").oninput = null;
  $("#sheetBody").onclick = e => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.close !== undefined) sheet(false);
    else if (b.dataset.plan) { pick = b.dataset.plan; window.__haptic("select"); draw(); }
    else if (b.dataset.doc) openDoc(b.dataset.doc, () => paywall(why, note, pick));
    else if (b.dataset.restore !== undefined) { if (ST) restore(b); else toast("ما لقينا اشتراك على حسابك في Apple"); }
    else if (b.dataset.buy !== undefined && ST) buy(b);
    else if (b.dataset.buy !== undefined) { $("#sheetBody").innerHTML = `<h3><span>App Store</span><button type="button" data-close>إلغاء</button></h3><div class="group"><div class="gr"><span>دبّر ${PLANS[pick].name} · شهري</span><b class="num">SAR ${PLANS[pick].price}</b></div></div><button type="button" class="tap primary block" data-paid>تأكيد</button><p class="hint" style="text-align:center;margin-top:8px">نموذج تجريبي، ما فيه دفع حقيقي.</p>`; }
    else if (b.dataset.paid !== undefined) { DAB.setTier(pick); sheet(false); route(); window.__meter(); window.__haptic("ok"); toast(`صرت ${PLANS[pick].name}، حيّاك`); } };
  sheet(true);
}
window.__paywall = paywall;
/* the notes are used up. srvTier: the plan the server counted on, when it was the server that said so */
window.__usedUp = async srvTier => { let q = DAB.quota();
  if (srvTier && srvTier !== q.tier && !ST) { toast("وضع التجربة: السيرفر يعدّ لك ملاحظات المجاني بس"); return; } /* a stand-in purchase adds nothing on the real server */
  if (srvTier && srvTier !== q.tier) { /* the server counted another plan than the page knows: the plan may have just changed, so the phone is asked again */
    try { onPlan(await ST.plan()); } catch (e) {} q = DAB.quota();
    if (srvTier !== q.tier) { toast("ما قدرنا نتأكد من اشتراكك الحين. جرّب بعد شوي"); return; } }
  if (q.tier === "pro") toast("خلصت ملاحظاتك لهالشهر، وترجع مع التجديد"); else paywall(q.tier === "plus" ? "upgrade" : "notes"); };
document.addEventListener("click", e => { const b = e.target.closest("[data-pro]"); if (b) { e.preventDefault(); paywall("money"); } }, true);

/* ---------- 4. money comes with Plus and Pro ---------- */
const _renderMoney = renderMoney;
renderMoney = function () {
  if (isPro()) return _renderMoney();
  $("#mBody").innerHTML = `<div class="card upload"><div class="ill"><svg viewBox="0 0 24 24">${IC.wallet}</svg></div><h2>المال مع Plus و Pro</h2><p>ارفع كشف حسابك من البنك، ونطلع لك وين تروح فلوسك. الكشف يُقرأ على جوالك، والملف ما يطلع منه.</p><button type="button" class="tap primary block" data-pro>شوف الخطط</button></div>`;
};

/* ---------- 5. one note -> food / gym / task / money (the new router) ---------- */
const MONEY = /شريت|اشتريت|دفعت|سددت|سدّدت|حولت|حوّلت|صرفت|عبيت|فاتور|اشتراك|ريال|بـ\s*\d/;
const GYM = /جولات|جولة|عدات|عدّات|عدة|سكوات|بنش|ديدلفت|ليق برس|تمرنت|لعبت|ركضت|مشيت|بلانك|كيرل|برس/;
const KC = { food: ["أكل", "var(--flame)"], gym: ["نادي", "var(--gym)"], task: ["مهمة", "var(--study)"], expense: ["فلوس", "var(--tint)"] };
const head = i => i.kind === "food" ? i.what : i.kind === "gym" ? `${i.exercise}${i.sets ? ` ${i.sets}${i.reps ? "×" + i.reps : " جولات"}` : ""}${i.kg ? ` · ${i.kg} كيلو` : ""}`
  : i.kind === "task" ? `${i.title}${i.due ? " · " + nice(i.due) : ""}` : `${i.what}${i.amount ? ` · ${fmt(i.amount)} ريال` : ""}`;
function review(items, raw) {
  if (!items.length) return _smart(raw);
  const draw = () => {
    $("#sheetBody").innerHTML = `<h3><span>تأكد منها</span><button type="button" data-close>إلغاء</button></h3>
      <div class="group">${items.map((i, n) => `<div class="gr" style="gap:10px"><span style="flex:1;min-width:0"><b style="font-weight:600">${esc(head(i))}</b><small style="display:block;font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">“${esc(i.said || raw)}”${i.fixed === "money_not_food" ? " · صلّحناها: فلوس مو أكل" : ""}</small>
        ${i.kind === "expense" && !i.amount ? `<input inputmode="decimal" placeholder="كم ريال؟" data-amt="${n}" style="margin-top:6px;width:120px;border:0;background:var(--fill);border-radius:10px;padding:8px 10px;font:inherit">` : ""}</span>
        <button type="button" class="k ${i.kind}" data-k="${n}" aria-label="النوع: ${KC[i.kind][0]}، اضغط للتغيير">${KC[i.kind][0]}</button></div>`).join("")}</div>
      <p class="hint" style="margin:0 0 10px">ما نحفظ شي قبل ما تأكد. اضغط النوع لو غلط.</p>
      <button type="button" class="tap primary block" data-save>سجّلها</button>`;
  };
  draw(); sheet(true);
  $("#sheetBody").oninput = e => { const n = e.target.dataset.amt; if (n !== undefined) items[+n].amount = +AR_DIG(e.target.value) || null; };
  $("#sheetBody").onclick = e => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.close !== undefined) { sheet(false); return; }
    if (b.dataset.k !== undefined) { const i = items[+b.dataset.k], order = ["food", "gym", "task", "expense"], k = order[(order.indexOf(i.kind) + 1) % 4], s = i.said || raw;
      items[+b.dataset.k] = k === "food" ? { kind: k, what: i.what || i.title || s, said: s } : k === "gym" ? { kind: k, exercise: i.exercise || s, said: s } : k === "task" ? { kind: k, title: i.title || i.what || s, said: s } : { kind: k, what: i.what || i.title || s.slice(0, 30), amount: DabbirAPI.priceIn(s), said: s }; draw(); return; }
    if (b.dataset.save !== undefined) {
      if (isPro() && items.some(i => i.kind === "expense" && !i.amount)) { toast("اكتب المبلغ أول"); return; }
      const foods = items.filter(i => i.kind === "food"), money = items.filter(i => i.kind === "expense");
      /* an amount typed on yesterday's «صرفت شي اليوم؟» is yesterday's spending (ask.js) */
      const about = window.__askCtx && window.__askCtx(), on = (about && about.d) || TODAY;
      change(() => {
        items.filter(i => i.kind === "task").forEach(t => addTaskDraft({ title: t.title, due: t.due || TODAY, est: 15, cat: "other" }, "voice"));
        /* sets, reps or a load that were said are a workout: the day counts as a day at the gym and nothing asks about
           it again (build.py, section 30). A walk or a run is kept as it was said, and the gym's question still comes. */
        items.filter(i => i.kind === "gym").forEach(g => { A.quickSets = A.quickSets || []; A.quickSets.push({ date: TODAY, ex: g.exercise, sets: g.sets, reps: g.reps, kg: g.kg }); if ((g.sets || g.reps || g.kg) && !day(TODAY).gym) day(TODAY).gym = "done"; });
        if (isPro()) money.forEach(x => { if (!A.finance) A.finance = { accounts: [], at: TODAY, v2: true }; const accs = finAccounts(); let acc = accs.find(a => a.manual);
          if (!acc) { acc = { id: Math.max(0, ...accs.map(a => a.id)) + 1, bank: "مصاريفي", kind: "cash", last4: "", open: 0, txs: [], manual: true, src: "صوت", at: TODAY }; accs.push(acc); }
          acc.txs.push({ date: on, desc: x.what, amount: -x.amount }); });
        /* each note is told which account it is in and what kind of spending it is, as a statement's lines are */
        if (isPro() && money.length) linkInternal(finAccounts());
        planAll(true);
      }, "تمّ، سجلتها لك");
      sheet(false); $("#smartIn") && ($("#smartIn").value = "");
      if (foods.length) { setTimeout(() => openFoodReview(foods.map(f => f.what).join(" و")), 350); if (money.length && !isPro()) setTimeout(() => toast("الفلوس مع Plus و Pro، سجلنا الباقي"), 400); }
      else if (money.length && !isPro()) setTimeout(() => paywall("money", "سجلنا الباقي. الفلوس مع Plus و Pro."), 350);
    } };
}
window.__review = review;
/* While a note is with the AI the box itself shows it (body.sorting, styled in ds/polish.css): the toast is gone
   in three seconds and an answer can take longer. It starts after 150 ms so a quick answer doesn't flash. */
let busy = 0;
const _api = api;
api = function (path, body, opt) {
  /* Every call to the AI passes here. With no yes from the person it goes nowhere, whoever asked for it: the
     screens already ask aiOff() first, and this is the one door behind them. A call that does go carries the name
     of the provider the person agreed to, and the server passes the text to no other (functions/api, "ai_vendor"). */
  if (/^(note|ai\/)/.test(path)) {
    if (!aiYes()) return Promise.reject(Object.assign(new Error("الذكاء الاصطناعي موقّف"), { status: 403, code: "ai_off" }));
    if (body && typeof body === "object") body = { ...body, ai: AI_VENDOR.toLowerCase() };
  }
  if (!/^(note|ai\/parse)$/.test(path)) return _api(path, body, opt);
  busy++; const cl = document.body.classList, t = setTimeout(() => cl.add("sorting"), 150);
  return _api(path, body, opt).finally(() => { clearTimeout(t); if (!--busy) cl.remove("sorting"); });
};
const _smart = smartSubmit;
smartSubmit = async function (raw) {
  if (busy) return; /* one note at a time */
  const text = AR_DIG(raw).trim();
  if (!text || /[؟?]\s*$/.test(text) || !(MONEY.test(text) || GYM.test(text)) || aiOff()) return _smart(raw);
  toast("نرتبها…");
  try { const r = await api("note", { text, today: TODAY, weekday: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][D(TODAY).getDay()] }, { timeout: 40000 }); review(r.items || [], raw); }
  catch (e) { if (e.status !== 429) toast(netMsg(e)); }
};

/* ---------- 6. PDF text by lines, for the code-only statement reader ---------- */
/* isEvalSupported: the reader is told not to try building code from text, which the app's page refuses (build.py, section 24) */
window.pdfText = async function (file) {
  await loadScript("lib/pdf.min.js"); pdfjsLib.GlobalWorkerOptions.workerSrc = "lib/pdf.worker.min.js";
  const doc = await pdfjsLib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise; let out = "";
  for (let i = 1; i <= Math.min(doc.numPages, 15); i++) { const tc = await (await doc.getPage(i)).getTextContent(), rows = {};
    for (const x of tc.items) { if (!x.str.trim()) continue; const y = Math.round(x.transform[5] / 3); (rows[y] = rows[y] || []).push(x); }
    out += Object.keys(rows).sort((a, b) => b - a).map(y => rows[y].sort((a, b) => a.transform[4] - b.transform[4]).map(x => x.str).join(" ")).join("\n") + "\n"; }
  return out;
};

/* ---------- 7. what is real here (the artifact only: the app is the real thing) ---------- */
if (!window.__APP) {
const pill = document.createElement("button");
pill.type = "button"; pill.id = "protoPill"; pill.textContent = "نموذج تجريبي"; pill.setAttribute("aria-label", "وش الحقيقي في النموذج");
pill.style.cssText = "position:fixed;bottom:calc(env(safe-area-inset-bottom) + 76px);left:12px;z-index:60;border:0;border-radius:999px;padding:6px 12px;font:600 12px/1 inherit;font-family:inherit;background:var(--raise);color:var(--tint);box-shadow:0 0 0 1px var(--tint-soft),0 4px 12px rgba(0,0,0,.35)";
document.body.appendChild(pill);
const again = document.createElement("button");
again.type = "button"; again.id = "protoAgain"; again.textContent = "↺ من البداية"; again.setAttribute("aria-label", "ابدأ الرحلة من البداية");
again.style.cssText = pill.style.cssText; again.style.left = "128px";
again.addEventListener("click", () => { let ds = "1"; try { ds = localStorage.getItem("dabbir.ds") || "1"; localStorage.clear(); localStorage.setItem("dabbir.ds", ds); } catch (x) {} location.reload(); });
document.body.appendChild(again);

const st = document.createElement("style"); st.textContent = "body:has(.sheet.on) #protoDs{display:none} body.obon #protoDs{bottom:auto!important;top:calc(env(safe-area-inset-top) + 62px)!important;right:auto!important;left:12px!important} body.obon #protoPill,body.obon #protoAgain,body:has(.sheet.on) #protoPill,body:has(.sheet.on) #protoAgain{display:none}"; document.head.appendChild(st);
pill.addEventListener("click", () => {
  $("#sheetBody").innerHTML = `<h3><span>وش الحقيقي هنا؟</span><button type="button" data-close>تم</button></h3>
    <div class="group">${[["حقيقي", "التطبيق نفسه: نفس الشاشات والحسابات والتسجيل اللي بنيته"], ["حقيقي", "ترتيب الملاحظة (أكل، نادي، مهمة، فلوس) بنفس كود السيرفر. Claude هنا بدل نموذج السيرفر"], ["حقيقي", "السعرات من قائمتنا (505 أكلة)، ومواقيت الصلاة بأم القرى"], ["حقيقي", "كشف الحساب يُقرأ بالكود على جهازك، بدون ذكاء اصطناعي"], ["تجريبي", "تسجيل الدخول بـ Apple، الدفع، التنبيهات، والمزامنة"], ["تجريبي", "البيانات اللي تشوفها بعد التسجيل أمثلة"]].map(([k, t]) => `<div class="gr"><span>${t}</span><span class="chip" style="font-size:12px;${k === "حقيقي" ? "color:var(--good)" : "color:var(--muted)"}">${k}</span></div>`).join("")}</div>
    <div style="display:grid;gap:8px"><button type="button" class="tap block" data-tp>${isPro() ? "رجّعني مجاني" : "خلّني Pro"}</button><button type="button" class="tap block" data-tn>رجّع ملاحظاتي</button><button type="button" class="tap block" data-ts style="color:var(--bad)">ابدأ من جديد</button></div>`;
  $("#sheetBody").onclick = e => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.close !== undefined) sheet(false);
    if (b.dataset.tp !== undefined) { DAB.setTier(isPro() ? "free" : "pro"); sheet(false); route(); window.__meter(); }
    if (b.dataset.tn !== undefined) { DAB.resetNotes(); sheet(false); window.__meter(); toast("رجعت ملاحظاتك"); }
    if (b.dataset.ts !== undefined) { try { localStorage.clear(); } catch (x) {} location.reload(); } };
  sheet(true);
});
}

/* ---------- 8. reminders on the phone (the iPhone app only) ---------- */
/* The page knows what to remind of: the prayer times, the gym days, the tasks, a focus session, and what it asks
   about by itself (ask.js). The phone only rings, and keeps the answer when a question's button is pressed. So the page hands the phone the whole list for the week ahead (phoneReminders in reminders.js) every time
   something that changes it is saved, when the app opens and when it comes back to the screen; the phone replaces
   what it had. Nothing goes to a server. The web app's own pushes (planPushes, pushAt) need a browser's
   notifications, which the app's page does not have: here they only mean "plan again". */
if (window.__phoneRemind) {
  const AHEAD = 7, TABS = ["today", "workout", "calendar", "focus", "money", "progress"];
  const at = (day, hm) => { const d = D(day), [h, m] = hm.split(":").map(Number); d.setHours(h, m, 0, 0); return d.getTime(); };
  const planNow = () => {
    const p = P(), city = p.city || "riyadh", salah = p.salah !== false, days = [], ask = window.__ask;
    if (ask) ask.roll();
    for (let i = 0; i < AHEAD; i++) {
      const day = addDays(TODAY, i), t = prayerTimes(day, city), today = i === 0;
      const gym = p.days.includes(D(day).getDay()) && !(today && (A.log.some(r => r.date === TODAY) || gymSaid(TODAY)));
      /* the gym's time on that day: after the prayer chosen (as gymTimeToday does for today), or the time set */
      const gymHm = today ? gymTimeToday() : p.gymAfter && salah ? minToHm(Math.ceil((hmToMin(t[p.gymAfter]) + (p.gymAfter === "Isha" ? 40 : 30)) / 15) * 15) : p.gymTime || "19:30";
      const study = !!p.studyAfter && salah && !(today && (F || studyMin(TODAY) >= (p.studyH || 10) * 60 / 7));
      days.push({ day: D(day).getTime(), prayers: salah ? Object.fromEntries(PRAYERS.map(k => [k, at(day, t[k])])) : null,
        gym: gym ? at(day, gymHm) : null, gymText: today && gym ? `تمرين ${nextSession()} ينتظرك` : null,
        study: study ? at(day, t[p.studyAfter]) + 15 * 60000 : null, studyText: study ? `بعد ${PR_AR[p.studyAfter]}: ركّز ٢٥ دقيقة` : null,
        /* the questions still unanswered that day, and how many of today's were asked already (ask.js) */
        ...(ask ? ask.day(day, gymHm) : {}) });
    }
    const tasks = (A.tasks || []).filter(t => !t.done && t.due && t.due >= TODAY).map(t => ({ id: t.id, title: t.title, due: t.time ? at(t.due, t.time) : D(t.due).getTime(), hasTime: !!t.time }));
    const focus = F && F.phase === "focus";
    /* month: the evening the month's money is put in order (month.js), for a paid plan, when it falls in these days */
    return phonePlan({ days, tasks, focusEnd: focus ? F.endAt : null, focusFrom: focus ? F.startAt : null, month: window.__monthRemind ? window.__monthRemind(AHEAD) : null,
      muted: ask ? ask.muted() : [], snooze: A.snooze || {}, later: ask ? ask.later() : {}, againText: "ذكّرناك مثل ما طلبت" }, Date.now());
  };
  let sent = "", timer = 0;
  /* window.__remindState: "on", "off" (refused in the phone's Settings) or "ask" (not asked yet), as the phone last said */
  const hand = async () => {
    clearTimeout(timer); timer = 0;
    if (!A || !A.onboarded) return;
    let plan; try { plan = planNow(); } catch (e) { return; }
    const text = JSON.stringify(plan);
    if (text === sent) return;
    /* open: the reminders with buttons that are still unanswered. The phone takes any other one off its list of
       delivered notifications, so a question answered in the app does not sit there with its buttons. */
    try { const r = await window.__phoneRemind.set(plan.list, plan.open); window.__remindState = (r && r.state) || "off";
      if (window.__remindState === "on") { sent = text; if (window.__ask) window.__ask.planned(plan.list); } } catch (e) {}
  };
  const soon = () => { if (!timer) timer = setTimeout(hand, 1200); };
  window.__remind = { plan: () => planNow().list, full: planNow, hand, ask: async () => { let r = "off"; try { r = await window.__phoneRemind.ask(); } catch (e) {} window.__remindState = r; sent = ""; await hand(); return r; } };
  const _save = save;
  save = function () { const r = _save.apply(this, arguments); soon(); return r; };
  planPushes = soon;
  pushFocusEnd = () => { hand(); }; /* at once: a focus session is often followed by putting the phone down */
  pushCancel = () => { setTimeout(hand, 0); }; /* after the page has finished what it was doing (a session ended, a set logged) */
  /* leaving: nothing waits. Back: plan again, and if the person changed the permission in Settings the row says so */
  document.addEventListener("visibilitychange", () => { if (document.hidden) { if (timer) hand(); return; }
    soon(); window.__phoneRemind.state().then(r => { const was = window.__remindState; window.__remindState = r; if (r !== was) { sent = ""; window.__remindShow(); } }, () => {}); });
  /* a reminder was touched: the app opens on its tab */
  /* q: the question that reminder asked, which the summary's card then shows first (ask.js) */
  window.__go = (to, q) => { if (!A || !A.onboarded || !TABS.includes(to) || !$("#ob").hidden || F) return; if ($(".sheet.on")) { AFTER_SHEET = null; sheet(false); } /* what the open sheet was to be followed by (a meal after a task: build.py, section 15) is left with it */
    location.hash = "#" + to; if (q && window.__ask) window.__ask.front(q); };
  window.__phoneRemind.state().then(r => { window.__remindState = r; window.__remindShow();
    /* nobody is set up on this phone (a first launch, or their data was just deleted): whatever the phone still held
       for the person before is taken off it, the questions with their buttons too */
    if (r === "on" && !(A && A.onboarded)) window.__phoneRemind.set([], []).catch(() => {}); }, () => {});
  if (A && A.onboarded) soon();
}

/* ---------- 9. the account: Sign in with Apple, asked by the phone (a build for people) ---------- */
/* In the artifact and on the test link the button on the first step stands in for Apple (signIn, build.py). Where
   the phone says sign-in is real (window.__phoneAccount), the phone asks Apple, the server gives the phone a
   session, and the phone keeps it. The page holds no token: it only knows that the person is signed in (ME). */
if (window.__phoneAccount) {
  const AC = window.__phoneAccount;
  const signed = name => { ME = { id: "apple", name: name || "", email: "" }; };
  let asking = null;
  /* why "again": the server no longer knew the phone's session, in the middle of something the person asked for */
  window.__appleSignIn = why => asking || (asking = (async () => {
    if (why === "again") { ME = null; toast("انتهت جلستك. ادخل بحساب Apple وكمّل"); }
    let r = null; try { r = await AC.signIn(); } catch (e) {}
    if (!r || !r.ok) { if (!r || r.code !== "canceled") toast(r && r.code === "offline" ? "ما فيه نت. جرّب بعد شوي" : "ما قدرنا ندخلك، جرّب مرة ثانية"); return false; }
    signed(r.name); toast("دخلت بحساب Apple");
    if (!$("#ob").hidden && consented()) { if (obP && r.name && !obP.name) obP.name = r.name; obStep = Math.max(obStep, 1); drawOb(); } /* Apple gave a name: the next step starts with it */
    else if ($(".sheet.on") && $("#wipe")) openProfile();
    return true;
  })().finally(() => { asking = null; }));
  /* a person who signed in and closed the app before the end of setup is not asked twice */
  AC.state().then(a => { if (a && a.signedIn && !ME) { signed(""); if (!$("#ob").hidden && consented() && obStep === 0) drawOb(); } }, () => {});
  /* "احذف حسابي وكل بياناتي": the account goes first, on the server. Only then is the phone emptied, so a person who
     is offline is not left with an account they cannot reach. Their consent goes with it. A subscription is Apple's
     to end, not ours: a person on Plus or Pro is told that deleting the account does not cancel it, and where to.
     Apple is told to forget the sign-in as well: the phone asks Apple once more as the request goes (its own sheet,
     PhoneAccount.codeForDeleting), and the server answers whether Apple confirmed (`revoked`). When it did not (the
     person closed Apple's sheet, or Apple could not be reached) the account and the data are gone all the same, and
     the person is shown the by-hand way, in the words of Apple's own page.
     A person who went on without the AI and never signed in has no account with us: for them the button empties
     the phone, their consent with it, and nothing is asked of the server or of Apple. */
  const byHand = () => new Promise(done => {
    $("#sheetBody").innerHTML = `<h3><span>انحذف حسابك</span></h3><p style="font-size:15px;line-height:24px">بقيت خطوة وحدة عندك: دبّر للحين مربوط بحسابك في Apple. تشيله من الإعدادات ← اسمك ← «تسجيل الدخول باستخدام Apple» ← دبّر ← حذف.</p><button type="button" class="tap block" id="byHandOk" style="background:var(--tint);color:#fff">تمام</button>`;
    const end = () => { clearInterval(seen); done(); }, seen = setInterval(() => { if (!$(".sheet.on") || !$("#byHandOk")) end(); }, 300); /* a sheet closed another way ends it too */
    $("#byHandOk").addEventListener("click", end, { once: true });
  });
  openWipe = function () {
    if (!ME && !aiYes()) return confirmInline("كل شي ينمسح من هالجوال: التمارين، الأكل، الجدول، المال. ما نقدر نرجّعها بعدين. خذ نسخة احتياطية قبل إذا تبي." + (ST && isPro() ? " واشتراكك ما ينلغي بمسح بياناتك: الغِه من إعدادات الجوال." : ""), () => {
      try { localStorage.removeItem(KEY); localStorage.removeItem(CK); } catch (x) {}
      location.replace(location.pathname);
    }, true);
    confirmInline("نحذف حسابك عندنا، وكل شي ينمسح من هالجوال: التمارين، الأكل، الجدول، المال. ما نقدر نرجّعها بعدين. خذ نسخة احتياطية قبل إذا تبي. وبيسألك Apple مرة، عشان يفصل دبّر عن حسابك فيه." + (ST && isPro() ? " واشتراكك ما ينلغي بحذف الحساب: الغِه من إعدادات الجوال." : ""), async () => {
      const b = $("#cfOk"); if (!b || b.disabled) return; b.disabled = true;
      let r = null;
      try { r = await api("account", null, { method: "DELETE", timeout: 180000 }); } /* Apple's sheet is open meanwhile, for as long as the person takes */
      catch (e) { b.disabled = false; toast(e && e.code === "auth" ? "ادخل بحساب Apple أول، عشان نحذف حسابك" : "ما قدرنا نحذف حسابك. تأكد من النت وجرّب مرة ثانية"); return; }
      try { localStorage.removeItem(KEY); localStorage.removeItem(CK); } catch (x) {}
      if (r && r.revoked === false) await byHand();
      location.replace(location.pathname);
    }, true);
  };
}

/* ---------- 10. a person who opens the app again ---------- */
/* Their first screen was drawn by the page itself, before this file loaded: with no count of AI notes under the
   box, and with the money tab as the page draws it, open to a free plan. Draw it once more, now that the plans
   and the lock above are in place. */
if (A && A.onboarded && $("#ob").hidden) render();
}
