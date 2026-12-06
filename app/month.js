/* The month's money: a budget for each kind of spending, the step at the start of a month that sets it, and the
   guide to getting a statement out of a bank's app. Plus and Pro only, like the rest of the money tab.

   A month starts on the 1st, or on the day the person is paid (the 27th for most salaries here): A.budget.start.
   A.budget = { start, cats: { food: 600, ... }, done: the first day of the month the step was last finished for }.
   It is one of the keys that never leave the phone (LOCAL_ONLY, build.py section 29), like the statements.

   What was spent in a month is counted from the statements, and from the person's own spending notes only on the
   days no statement covers: a lunch they wrote down and the same lunch on the bank's statement is one lunch.
   A reminder and a widget carry the words «رتّب فلوس الشهر» and no figure of the person's. */
{
const paid = () => !!(window.__dabbir && window.__dabbir.quota().paid);

/* Spending notes are kept in an account of their own (proto.js, section 5), of a kind the page's table of kinds
   never listed: the money tab could not be drawn once a person had written one. It is in the table now, where no
   loop sees it, so the choice of kinds for a new bank account stays the four it was. */
Object.defineProperty(ACC_KINDS, "cash", { value: ["من ملاحظاتك", "var(--muted-foreground)"], enumerable: false });

const MB = () => A.budget || {};
const CATS = ["food", "grocery", "transport", "bills", "subs", "shop", "transfer", "other"], MAIN = CATS.slice(0, 6);
const startDay = () => Math.min(28, Math.max(1, Math.round(+MB().start) || 1));
const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
/* the month today falls in when months start on day s, or the one `off` months from it: its first day, its last,
   and the first day of the one after */
const win = (off = 0, s = startDay()) => { const d = D(TODAY), m = d.getMonth() + (d.getDate() < s ? -1 : 0) + off;
  const a = new Date(d.getFullYear(), m, s, 12), n = new Date(d.getFullYear(), m + 1, s, 12), b = new Date(n); b.setDate(b.getDate() - 1);
  return { a: ymd(a), b: ymd(b), next: ymd(n) }; };
/* «ديسمبر» for a month that starts on the 1st, «الشهر» for one that starts on a pay day (its dates are said beside it) */
const mTitle = (w, s = startDay()) => s === 1 ? MONTHS[D(w.a).getMonth()] : "الشهر";
const mRange = w => w.a === w.b ? `يوم ${nice(w.a)}` : w.a.slice(0, 7) === w.b.slice(0, 7) ? `من ${D(w.a).getDate()} لـ ${nice(w.b)}` : `من ${nice(w.a)} لـ ${nice(w.b)}`;
const days = n => cnt(n, "يوم واحد", "يومين", "أيام", "يوم");
const hasBudget = () => CATS.some(k => (MB().cats || {})[k] > 0);

/* the lines of one month. A note is left out on the days a statement covers. */
const kind = t => FCATS[t.cat] ? t.cat : catOf(t.desc);
function monthTx(w) {
  const accs = finAccounts(), inW = t => t.date >= w.a && t.date <= w.b;
  const bank = accs.filter(a => !a.manual).flatMap(a => a.txs).filter(inW), on = bank.map(t => t.date).sort(), from = on[0], to = on[on.length - 1];
  const notes = accs.filter(a => a.manual).flatMap(a => a.txs).filter(inW), kept = notes.filter(t => !from || t.date < from || t.date > to);
  return { lines: bank.concat(kept), has: bank.length > 0, skipped: notes.length - kept.length, from, to };
}
/* what went out in a month, in all and by kind, as the money tab counts it: a move between the person's own
   accounts is no spending, and a refund takes back what it refunds. has: a statement has lines in it, from..to,
   which is `span` days (a statement of a whole month spans most of it; one of a few days does not). */
function spent(w) {
  const x = monthTx(w), by = {}; let total = 0;
  x.lines.forEach(t => { if (t.internal) return;
    if (t.amount < 0) { const k = kind(t); by[k] = (by[k] || 0) - t.amount; total -= t.amount; }
    else if (t.cat === "refund") { const k = catOf(t.desc); by[k] = (by[k] || 0) - t.amount; total -= t.amount; } });
  Object.keys(by).forEach(k => { if (!(by[k] > 0) || !FCATS[k]) delete by[k]; });
  return { by, total: Math.max(0, total), has: x.has, skipped: x.skipped, from: x.from, to: x.to, span: x.has ? Math.round((D(x.to) - D(x.from)) / 864e5) + 1 : 0 };
}
/* What the limits are suggested from: last month, or this one when a statement tells more about it (a first
   statement read in the middle of a month is mostly about that month). */
const guide = s => { const last = spent(win(-1, s)), cur = spent(win(0, s)); return cur.span > last.span ? cur : last; };
/* A suggestion is made from a statement that spans twenty days or more, or from the person's own notes where no
   statement says anything. A few days of a statement are shown for what they are and suggest nothing. */
const fair = ref => ref.span >= 20 || (!ref.has && ref.total > 0);
/* the notes the money tab's own sums leave out when it shows every account: those a statement already holds */
window.__noteDup = () => { const accs = finAccounts(), man = new Set(accs.filter(a => a.manual).map(a => a.id));
  const on = accs.filter(a => !a.manual).flatMap(a => a.txs).map(t => t.date).sort(), from = on[0], to = on[on.length - 1];
  return t => !!from && man.has(t.acc) && t.date >= from && t.date <= to; };

/* The step is due in the first five days of a month, until it is done for that month. */
const due = () => { if (!A || !A.onboarded || !paid()) return null; const w = win(0);
  return MB().done !== w.a && Math.round((D(TODAY) - D(w.a)) / 864e5) < 5 ? w : null; };

/* ---------- the step: last month's statement, then a budget for each kind of spending ---------- */
let stage = 1, draft = null, asked = 0;
const digits = v => parseInt(String(v).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[^\d]/g, ""), 10) || 0;
const round50 = v => Math.ceil(v / 50) * 50;
const rowsFor = ref => { const saved = MB().cats || {}, r = CATS.filter(k => ref.by[k] > 0 || saved[k] > 0); return r.length ? r : MAIN; };
const sum = rows => rows.reduce((s, k) => s + (draft.b[k] || 0), 0);
/* what is kept: the limits of the rows on the sheet (every kind the person had a limit for is one of them) */
const keep = () => { const cats = {}; draft.rows.forEach(k => { if (draft.b[k] > 0) cats[k] = draft.b[k]; }); return cats; };

function openMonth(want) {
  if (!paid()) { window.__paywall && window.__paywall("money"); return; }
  if (location.hash !== "#money") location.hash = "#money"; /* the tab a statement is read into */
  draft = { start: startDay(), b: {}, own: {}, rows: [] }; /* own: the rows the person changed themselves */
  stage = want || (guide(draft.start).has ? 2 : 1);
  drawMonth(); sheet(true);
}
function drawMonth() {
  const s = draft.start, w = win(0, s), lw = win(-1, s), saved = MB().cats || {}, S = $("#sheetBody"), top = $("#sheet").scrollTop;
  const lastName = s === 1 ? MONTHS[D(lw.a).getMonth()] : "الشهر اللي راح";
  if (stage === 1) {
    S.innerHTML = `<h3><span>رتّب فلوس الشهر</span><button type="button" data-close>إلغاء</button></h3>
      <div class="card mstep"><b>كشف ${lastName}</b>
        <p>ارفع كشف حسابك ${mRange(lw)}، ونطلع لك وين راحت فلوسك ونقترح عليك ميزانية ${mTitle(w, s)}.</p>
        <button type="button" class="tap primary block" id="mUp">ارفع الكشف</button>
        <button type="button" class="quietbtn" id="mHow">كيف أطلع كشف حسابي؟</button>
        <div class="hint" style="text-align:center">الكشف يُقرأ على جوالك، والملف ما يطلع منه.</div></div>
      <button type="button" class="tap block" id="mSkip" style="background:transparent;color:var(--tint)">كمّل بدون كشف</button>`;
  } else {
    const ref = guide(s), sure = fair(ref), rows = draft.rows = rowsFor(ref);
    rows.forEach(k => { if (draft.b[k] == null) draft.b[k] = saved[k] != null ? saved[k] : sure && ref.by[k] ? round50(ref.by[k]) : 0; });
    S.innerHTML = `<h3><span>ميزانية ${mTitle(w, s)}</span><button type="button" data-close>إلغاء</button></h3>
      ${ref.total > 0 ? `<div class="card"><div class="label"><span>صرفت ${ref.has ? mRange({ a: ref.from, b: ref.to }) : "في " + lastName}</span><span class="r" style="white-space:nowrap">${ref.has ? "من كشفك" : "من ملاحظاتك"}</span></div>
        <div class="big"><span class="num">${fmt(ref.total)}</span><small>ريال</small></div></div>`
        : `<p class="hint" style="margin-top:-6px">ما عندنا صرفك الشهر اللي راح. حط الأرقام اللي تناسبك.</p>`}
      <div class="cgh">حد كل تصنيف${s === 1 ? "" : ` · ${mRange(w)}`}</div>
      <div class="group mbud">${rows.map(k => `<div class="gr"><span>${FCATS[k][0]}${ref.by[k] ? `<small class="bsub">صرفت <span class="num">${fmt(ref.by[k])}</span></small>` : ""}</span>
          <div class="stepper"><button type="button" data-bd="${k}" data-d="-50" aria-label="أقل">−</button><input inputmode="numeric" value="${draft.b[k] || 0}" data-bi="${k}" aria-label="حد ${FCATS[k][0]}"><span class="u">ريال</span><button type="button" data-bd="${k}" data-d="50" aria-label="أكثر">+</button></div></div>`).join("")}
        <div class="gr"><b>المجموع</b><b><span class="num" id="mSum">${fmt(sum(rows))}</span> ريال</b></div></div>
      <div class="group mbud"><div class="gr"><span>شهرك يبدأ يوم<small class="bsub">يوم راتبك مثلاً</small></span>
          <div class="stepper"><button type="button" data-sd="-1" aria-label="قبل">−</button><input value="${s}" readonly aria-label="اليوم اللي يبدأ فيه شهرك"><button type="button" data-sd="1" aria-label="بعد">+</button></div></div></div>
      ${spent(lw).has ? "" : `<button type="button" class="tap block" id="mBack" style="background:transparent;color:var(--tint)">ارفع كشف ${lastName}</button>`}
      <div class="msave"><button type="button" class="tap primary block" id="mSave">احفظ الميزانية</button></div>`;
    $("#sheet").scrollTop = top;
  }
  /* a typed limit: the sum follows the typing, and the field is tidied when it is left. Nothing is drawn again for
     it: the touch that takes the person out of the field may be the one on the save button. */
  const typed = t => { const k = t.dataset.bi; if (!k) return false; draft.b[k] = Math.min(999950, digits(t.value)); draft.own[k] = 1; const el = $("#mSum"); if (el) el.textContent = fmt(sum(draft.rows)); return true; };
  S.oninput = e => { typed(e.target); };
  S.onchange = e => { if (typed(e.target)) e.target.value = draft.b[e.target.dataset.bi]; };
  S.onclick = e => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.close !== undefined) sheet(false);
    else if (b.id === "mUp") upload();
    else if (b.id === "mHow") openHow(true);
    else if (b.id === "mSkip") { stage = 2; drawMonth(); }
    else if (b.id === "mBack") { stage = 1; drawMonth(); }
    else if (b.dataset.bd) { const k = b.dataset.bd; draft.b[k] = Math.max(0, (draft.b[k] || 0) + +b.dataset.d); draft.own[k] = 1; window.__haptic && window.__haptic("select"); drawMonth(); }
    /* the month's first day: 1 to 28, round and round (28 comes before 1, so the 27th is two touches away). The
       limits the person has not touched follow the new month's last-month sums. */
    else if (b.dataset.sd) { draft.start = (draft.start - 1 + +b.dataset.sd + 28) % 28 + 1; Object.keys(draft.b).forEach(k => { if (!draft.own[k]) delete draft.b[k]; }); window.__haptic && window.__haptic("select"); drawMonth(); }
    else if (b.id === "mSave") { const start = draft.start, cats = keep(); sheet(false);
      change(() => { A.budget = { start, cats }; A.budget.done = win(0).a; }, "انحفظت ميزانيتك"); } };
}
/* the statement is picked and read the way the money tab always does it; when it has been read, the step goes on */
const pick = () => { if (A.finance) openAccPick(); else { sheet(false); $("#stFile").click(); } };
function upload() { asked = Date.now(); pick(); }
const _change = change;
change = function (fn, label) { const r = _change.apply(this, arguments);
  if (asked && Date.now() - asked < 6e5 && typeof label === "string" && label.indexOf("حلّلنا") === 0) { asked = 0;
    setTimeout(() => { if (location.hash === "#money" && !$("#sheet").classList.contains("on")) openMonth(2); }, 1400); }
  return r; };

/* ---------- the guide: the road every bank's app shares, with the person's own dates ---------- */
function openHow(inStep) {
  const lw = win(-1, inStep && draft ? draft.start : startDay());
  const steps = ["افتح تطبيق بنكك وادخل حسابك.", "اختر الحساب أو البطاقة، واضغط «كشف الحساب».", `اختر الفترة ${mRange(lw)}.`, "نزّله PDF واحفظه في «الملفات»، وارجع هنا وارفعه."];
  $("#sheetBody").innerHTML = `<h3><span>كيف أطلع كشف حسابي؟</span><button type="button" data-close>${inStep ? "رجوع" : "تم"}</button></h3>
    <div class="group how">${steps.map((t, i) => `<div class="gr"><b class="num hown">${i + 1}</b><span>${t}</span></div>`).join("")}</div>
    <p class="hint">أسماء الأزرار تختلف شوي من بنك لبنك. وإذا بنكك يرسل الكشف على إيميلك، احفظ المرفق في «الملفات» أول.</p>
    <button type="button" class="tap primary block" id="hUp">ارفع الكشف</button>`;
  $("#sheetBody").onchange = $("#sheetBody").oninput = null;
  $("#sheetBody").onclick = e => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.close !== undefined) { if (inStep) drawMonth(); else sheet(false); }
    else if (b.id === "hUp") { if (inStep) upload(); else pick(); } };
  sheet(true);
}

/* ---------- the money tab: the month's budget, and the step when it is due ---------- */
function budgetCard() {
  const cats = MB().cats || {}, keys = CATS.filter(k => cats[k] > 0); if (!keys.length) return "";
  const w = win(0), sp = spent(w), total = keys.reduce((s, k) => s + cats[k], 0), used = keys.reduce((s, k) => s + (sp.by[k] || 0), 0), left = total - used;
  const n = Math.max(1, Math.round((D(w.next) - D(TODAY)) / 864e5));
  return `<div class="card" id="mBudget"><div class="label"><span>ميزانية ${mTitle(w)}</span><span class="r">${n === 1 ? "آخر يوم" : "باقي " + days(n)}</span></div>
    <div class="big"><span class="num"${left < 0 ? ' style="color:var(--bad)"' : ""}>${fmt(Math.abs(left))}</span><small>${left < 0 ? "ريال فوق الميزانية" : "ريال باقي"}</small></div>
    <div class="buds">${keys.map(k => { const v = sp.by[k] || 0, over = v > cats[k];
      return `<div class="bud"><div class="budh"><span>${FCATS[k][0]}</span><span class="num"${over ? ' style="color:var(--bad)"' : ""}>${fmt(v)} / ${fmt(cats[k])}</span></div><div class="bar"><span style="width:${Math.min(100, v / cats[k] * 100)}%;background:${over ? "var(--bad)" : FCATS[k][1]}"></span></div></div>`; }).join("")}</div>
    ${sp.skipped ? `<p class="hint" style="margin:0 0 8px">ملاحظاتك في الأيام اللي يغطيها الكشف ما انحسبت مرتين.</p>` : ""}
    <button type="button" class="quietbtn" id="budEdit">عدّل الميزانية</button></div>`;
}
const notice = (said, go) => `<button type="button" class="notice mv act" id="monthBtn">${ico("wallet", "var(--tint)")}<span>${said} <b style="color:var(--tint)">${go} ‹</b></span></button>`;
const _renderMoney = renderMoney;
renderMoney = function () {
  _renderMoney.apply(this, arguments);
  const B = $("#mBody"); if (!B || !paid()) return;
  const first = B.querySelector(".card.upload"), start = due() ? notice("بدأ شهر جديد.", "رتّب فلوسه") : "";
  if (first) { /* before the first statement: the guide sits under the button, and the month's step under the card */
    const hint = first.querySelector(".hint");
    if (hint) hint.insertAdjacentHTML("beforebegin", `<button type="button" class="quietbtn" id="howSt" style="margin-top:var(--s3)">كيف أطلع كشف حسابي؟</button>`);
    first.insertAdjacentHTML("afterend", start + budgetCard());
    return; }
  let at = B.querySelector(".accs"); if (!at || mAcc !== "all") return; /* one account opened on its own shows that account */
  while (at.nextElementSibling && at.nextElementSibling.classList.contains("notice")) at = at.nextElementSibling;
  at.insertAdjacentHTML("afterend", (start || (hasBudget() ? "" : notice("حط حد لصرف كل تصنيف.", "سوّ ميزانيتك"))) + budgetCard());
};
document.addEventListener("click", e => { const b = e.target.closest("button"); if (!b || b.closest("#sheetBody")) return;
  if (b.id === "monthBtn") openMonth(); else if (b.id === "budEdit") openMonth(2); else if (b.id === "howSt") openHow(false); });

/* ---------- the summary's «الحين» card, and the reminder, on the days the step is due ---------- */
const _cands = nowCands;
nowCands = function () { const out = _cands.apply(this, arguments), w = due();
  if (w && !((A.snooze || {}).month > Date.now())) { const s = startDay(), lw = win(-1);
    out.push({ k: "month", score: 56, t: "رتّب فلوس الشهر", sub: spent(lw).has ? "شف وين راحت فلوسك وحط ميزانيتك" : `ارفع كشف ${s === 1 ? MONTHS[D(lw.a).getMonth()] : "الشهر اللي راح"} وحط ميزانيتك`,
      btn: "رتّبها الحين", act: "month", why: "بداية الشهر أحسن وقت تشوف وين راحت فلوسك وتحط حد لكل تصنيف." }); }
  return out.sort((a, b) => b.score - a.score); };
const _go = nowGo;
nowGo = function (c) { if (c && c.act === "month") return openMonth(); return _go.apply(this, arguments); };
/* The phone rings once, on the evening of the month's first day (proto.js hands the week ahead to the phone).
   ahead: how many days are handed over. Nothing is said for a month whose step is already done. */
window.__monthRemind = ahead => { if (!A || !A.onboarded || !paid()) return null; const w = win(0);
  const day = w.a === TODAY && MB().done !== w.a ? w.a : w.next;
  if (Math.round((D(day) - D(TODAY)) / 864e5) >= ahead) return null;
  const d = D(day); d.setHours(20, 30, 0, 0); return d.getTime(); };
window.__month = { win, spent, guide, due, open: openMonth, how: openHow };
}
