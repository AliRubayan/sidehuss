/* What the app asks, and when. This file decides it once, and three places follow: the summary's «الحين» card, the
   phone's notifications and the widget. They ask the same question in the same words with the same two answers,
   and an answer given in one of them closes the question in the others.

   The rules:
   1. Never about what the app knows: a meal that is logged, a workout that is logged or was said, spending that
      was noted. (Steps and sleep come from صحة أبل and are not asked about once it is linked: health.js.)
   2. At the person's own time. A meal's time is learned from when they logged it over the last three weeks, and
      the question comes 45 minutes after it. «تمرّنت اليوم؟» comes half an hour after their workouts usually end.
      Never on a prayer's minutes, never at night, never during a focus session (reminders.js, phonePlan).
   3. The answer is on the notification itself, two buttons at most. The phone keeps the answer
      (PageReminders.swift) and the page takes it the next time it is on the screen: nothing needs the app opened.
   4. Three questions a day at most, one for each thing. A question left unanswered three times running goes
      quiet until the person logs that thing themselves. The words change from day to day.
   5. No amount, no weight and no number from صحة أبل in a notification, and never a question about prayer.

   The answers:
     «نفس المعتاد»   the meal that repeats at that time is logged (the button is only there when one does)
     «اكتب وش أكلت»  on the card, the note box; on a notification, a line typed there. That line waits on the card
                     («راجعها وسجّلها») and goes the way every note goes: sorted, shown, and kept only once confirmed
     «تمرّنت»        the day counts as a day at the gym, with no sets (day.gym, build.py section 30)
     «اليوم راحة»    a training day that is a rest day: nothing more is asked or rung for about it
     «ما صرفت»       no spending today
     «اكتب المبلغ»   like «اكتب وش أكلت», for a spending note (Plus and Pro)
     «خلّصتها»       the task is done           «بعد ساعة»  its reminder rings once more in an hour

   Kept in A.ask, which stays on this phone (LOCAL_ONLY): plan (the questions the phone was given, by day),
   asked (those whose time came, for thirty days: what "left unanswered" and a meal's usual time are worked out
   from), pend (lines typed on a notification, waiting to be looked at), later (a task's «بعد ساعة»), seen (answers
   already taken from the phone). Nothing here goes to a server. */
{
const paid = () => !!(window.__dabbir && window.__dabbir.quota().paid);
const LEARN = 21, MIN_DAYS = 3, AFTER_MEAL = 45, AFTER_GYM = 30, PROMPTED = 3600e3, CTX_LIFE = 180e3, KEEP_ASKED = 30;
const MEAL = { lunch: "l", dinner: "d" }, QS = ["lunch", "dinner", "gymq", "money"], RANK = { gymq: 88, lunch: 70, dinner: 65, money: 54 };
/* a meal's own hours: its usual time is kept inside them, so the question is never asked at an odd hour */
const SPAN = { lunch: [11 * 60, 15 * 60 + 10], dinner: [16 * 60 + 30, 22 * 60] };
const MONEY_AT = 21 * 60 + 30;
const TWO = { meal: [["same", "نفس المعتاد"], ["write", "اكتب وش أكلت"]], gymq: [["trained", "تمرّنت"], ["rest", "اليوم راحة"]],
  money: [["none", "ما صرفت"], ["amount", "اكتب المبلغ"]], pend: [["rev", "راجعها وسجّلها"], ["drop", "احذفها"]] };
const S = () => (A.ask = A.ask || {});
const stamp = (day, min) => { const d = D(day); d.setHours(0, min, 0, 0); return d.getTime(); };
const minuteOf = t => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
const dayOf = t => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const median = a => { a = a.slice().sort((x, y) => x - y); const n = a.length; return n % 2 ? a[(n - 1) / 2] : Math.floor((a[n / 2 - 1] + a[n / 2]) / 2); };
const askedOn = d => (S().asked || {})[d] || [];

/* What is learned is worked out from the days before today, so it holds until something is saved. */
let ver = 0, memo = {};
const cached = (k, f) => { const key = TODAY + "|" + ver + "|" + k; if (!(key in memo)) { if (Object.keys(memo).length > 60) memo = {}; memo[key] = f(); } return memo[key]; };

/* ---------- what the person usually does ---------- */
/* A meal's usual minute: the middle one of the first times it was logged, a day each, over three weeks. Three days
   at least. A log that only answered the question (within the hour after it, or from a notification) says when
   the question came, not when the person eats, and is left out: the time would creep later every day. */
const prompted = (d, q, t) => askedOn(d).some(([x, at]) => x === q && t >= at && t < at + PROMPTED);
const usualMinute = q => cached("um" + q, () => { const k = MEAL[q], mins = [];
  for (let i = 1; i <= LEARN; i++) { const d = addDays(TODAY, -i);
    const ts = ((A.days[d] || {}).items || []).filter(x => x.meal === k && x.t && !x.q && dayOf(x.t) === d && !prompted(d, q, x.t)).map(x => x.t);
    if (ts.length) mins.push(minuteOf(Math.min(...ts))); }
  return mins.length >= MIN_DAYS ? Math.max(SPAN[q][0], Math.min(SPAN[q][1], median(mins))) : null; });
/* the meal's minute on a day: the person's own, or the page's (after Dhuhr, after Maghrib) */
const mealMinute = (q, d) => { const u = usualMinute(q); if (u != null) return u;
  const p = P(); if (p.salah === false) return q === "lunch" ? 13 * 60 + 30 : 20 * 60;
  const t = prayerTimes(d, p.city || "riyadh"); return q === "lunch" ? hmToMin(t.Dhuhr) + 30 : hmToMin(t.Maghrib) + 45; };
/* The meal that repeats at that time: the same things on two days at least out of the last three weeks. */
const usualFoods = q => cached("uf" + q, () => { const k = MEAL[q], seen = {};
  for (let i = 1; i <= LEARN; i++) { const d = addDays(TODAY, -i), items = ((A.days[d] || {}).items || []).filter(x => x.meal === k);
    if (!items.length) continue; const sig = items.map(x => x.name).sort().join("|"), e = seen[sig] = seen[sig] || { n: 0, i, items }; e.n++; }
  const best = Object.values(seen).filter(e => e.n >= 2).sort((a, b) => b.n - a.n || a.i - b.i)[0]; if (!best) return null;
  const names = best.items.map(x => x.name), said = names.slice(0, 2).join(" و") + (names.length > 2 ? " وغيرها" : "");
  return { items: best.items, label: said.length > 44 ? said.slice(0, 43) + "…" : said }; });
/* when the person's workouts usually end: the middle one of the last set's time, a day each */
const usualGymEnd = () => cached("ge", () => { const last = {}, from = addDays(TODAY, -LEARN);
  A.log.forEach(r => { if (r.t && r.date < TODAY && r.date >= from && dayOf(r.t) === r.date) last[r.date] = Math.max(last[r.date] || 0, r.t); });
  const mins = Object.values(last).map(minuteOf); return mins.length >= MIN_DAYS ? median(mins) : null; });
const gymAskMinute = gymHm => Math.max(usualGymEnd() || 0, hmToMin(gymHm) + (P().sessMin || 60)) + AFTER_GYM;

/* ---------- what is known already ---------- */
const ate = (k, rec) => ((rec || {}).items || []).some(x => x.meal === k) || (k === "l" && ((rec || {}).kcal || 0) > 900); /* as the card counts it */
const spentOn = d => finAccounts().some(a => (a.txs || []).some(t => t.date === d && t.amount < 0));
const knew = (q, d) => { const rec = A.days[d] || {}; return q === "gymq" ? wentOn(d) || !!gymSaid(d) : q === "money" ? !!rec.nospend || spentOn(d) : ate(MEAL[q], rec); };
/* left unanswered three times running: going back from yesterday, a day the thing was logged or answered ends the
   count, and a day it was asked about and was not adds one */
const muted = () => cached("mu", () => QS.filter(q => { let n = 0;
  for (let i = 1; i <= LEARN && n < 3; i++) { const d = addDays(TODAY, -i); if (knew(q, d)) break; if (askedOn(d).some(([x]) => x === q)) n++; }
  return n >= 3; }));

/* ---------- the questions of a day, for the phone (proto.js, section 8) ---------- */
/* Today: what is still unanswered. A day ahead: all of them, since nothing is known about it yet. */
function dayAsks(d, gymHm) {
  const today = d === TODAY, rec = A.days[d] || {}, p = P(), out = [];
  for (const q of ["lunch", "dinner"]) { if (today && ate(MEAL[q], rec)) continue; const u = usualFoods(q);
    out.push({ q, at: stamp(d, mealMinute(q, d) + AFTER_MEAL), rank: RANK[q], usual: u ? u.label : null }); }
  if (p.days.includes(D(d).getDay()) && !(today && (wentOn(d) || gymSaid(d))))
    out.push({ q: "gymq", at: stamp(d, gymAskMinute(gymHm)), rank: RANK.gymq, sess: today ? nextSession() : gymSessionFor(d) });
  if (paid() && !(today && knew("money", d))) out.push({ q: "money", at: stamp(d, MONEY_AT), rank: RANK.money });
  return { ask: out, asked: today ? askedOn(d).length : 0 };
}
/* The questions whose time has come since the plan was made were asked: they move from plan to asked. Only while
   the phone lets notifications through: a question nobody was shown was not left unanswered. */
function roll() {
  const st = S(), plan = st.plan || {}, log = st.asked = st.asked || {}, now = Date.now(), on = window.__remindState === "on";
  for (const d of Object.keys(plan)) { for (const [q, at] of Object.entries(plan[d])) if (at <= now) { if (on) (log[d] = log[d] || []).push([q, at]); delete plan[d][q]; }
    if (d < TODAY || !Object.keys(plan[d]).length) delete plan[d]; }
  const old = addDays(TODAY, -KEEP_ASKED); for (const d of Object.keys(log)) if (d < old) delete log[d];
  for (const [id, at] of Object.entries(st.later || {})) if (!(at > now) || !A.tasks.some(t => String(t.id) === id && !t.done)) delete st.later[id];
  for (const [k, at] of Object.entries(st.seen || {})) if (at < now - 3 * 864e5) delete st.seen[k];
  ver++;
}
/* the phone took this list: its questions are the plan from now on */
function planned(list) {
  const st = S(), was = JSON.stringify(st.plan || {}), plan = {};
  for (const r of list || []) if (r.ask && r.ask.d && QS.includes(r.ask.q)) (plan[r.ask.d] = plan[r.ask.d] || {})[r.ask.q] = r.at;
  st.plan = plan; if (JSON.stringify(plan) !== was) save();
}

/* ---------- an answer ---------- */
/* What the next thing logged is about: a meal (and the day it was eaten on), or spending. Set when an answer is
   being written, and gone once it is saved, the sheet is left, or three minutes pass with nothing open. */
let ctx = null, ctxTimer = 0;
const setCtx = c => { clearTimeout(ctxTimer); ctx = c ? { ...c, at: Date.now() } : null; };
const live = () => { if (ctx && !$("#sheet").classList.contains("on") && Date.now() - ctx.at > CTX_LIFE) ctx = null; return ctx; };
window.__askCtx = () => live();
const _sheet = sheet;
sheet = function (on) { const r = _sheet.apply(this, arguments);
  if (ctx) { clearTimeout(ctxTimer); if (on) ctx.at = Date.now(); else ctxTimer = setTimeout(() => { ctx = null; }, 900); }
  return r; };
/* a meal logged with no meal named goes by the clock; in winter the person's dinner time comes before the clock's
   own (19:00), and a dinner logged then would be kept as a snack and asked about again */
const mealByTime = () => { const k = mealNow(); return k === "s" && nowMin() >= mealMinute("dinner", TODAY) - 30 ? "d" : k; };
const _pushFood = pushFood;
pushFood = function (t, f, meal) { const c = live();
  if (c && c.d && c.d !== TODAY && t === td()) t = day(c.d);
  const r = _pushFood.call(this, t, f, meal || (c && c.meal) || mealByTime()), it = t.items[t.items.length - 1];
  if (it && c && c.pend) it.q = 1; /* written on a notification: its time is not when the person eats */
  return r; };
const dropPend = id => { const st = S(); st.pend = (st.pend || []).filter(x => x.id !== id); };
/* whatever is saved while an answer is being written is that answer: its line stops waiting */
const _change = change;
change = function () { const c = live(), r = _change.apply(this, arguments);
  if (c && c.pend && (S().pend || []).some(x => x.id === c.pend)) { dropPend(c.pend); save(); if (location.hash === "#today" || !location.hash) renderToday(); }
  return r; };
const _save = save;
save = function () { ver++; return _save.apply(this, arguments); };

const dayWord = d => d === TODAY ? "اليوم" : d === addDays(TODAY, -1) ? "أمس" : nice(d);
const logUsual = (q, d, u) => { const rec = day(d); u.items.forEach(f => { _pushFood(rec, f, MEAL[q]); rec.items[rec.items.length - 1].q = 1; }); };
/* One answer, as what it does to the day and what the toast says. null: nothing to do (answered already, or the
   thing is known by now), so pressing a notification's button twice, or after logging it in the app, changes nothing. */
function act(q, a, o) {
  const d = o.d || TODAY;
  if (MEAL[q]) { if (a !== "same") return null; const u = usualFoods(q); if (!u || ate(MEAL[q], A.days[d])) return null;
    return { run: () => logUsual(q, d, u), label: `سجّلنا ${q === "lunch" ? "غداك" : "عشاك"} المعتاد: ${u.label}` }; }
  if (q === "gymq") { if (wentOn(d) || gymSaid(d) || (a !== "trained" && a !== "rest")) return null; const sess = nextSession();
    return a === "trained" ? { run: () => { const r = day(d); r.gym = "done"; r.gymSess = sess; }, label: "سجّلنا تمرين " + dayWord(d) } : { run: () => { day(d).gym = "rest"; }, label: d === TODAY ? "تمام، اليوم راحة" : "" }; }
  if (q === "money") return a === "none" && !knew("money", d) ? { run: () => { day(d).nospend = true; }, label: d === TODAY ? "تمام، ما صرفت اليوم" : "" } : null;
  if (q === "task") { const x = A.tasks.find(t => String(t.id) === String(o.t)); if (!x || x.done) return null;
    if (a === "done") return { run: () => { x.done = true; x.doneAt = TODAY; taskDoneHook(x); planAll(true); }, label: "أحسنت! خلصت مهمة" };
    if (a === "later") return { run: () => { const st = S(); (st.later = st.later || {})[String(x.id)] = (o.at || Date.now()) + 3600e3; }, label: "" }; }
  return null;
}

/* ---------- answers given on a notification ---------- */
/* The phone holds them until the page says it has them ("answered"). Each is taken once. */
let pulling = false;
async function pull() {
  const ph = window.__phoneRemind; if (pulling || !ph || !ph.answers) return;
  /* nobody is set up on this phone: an answer the phone still holds is nobody's, and is forgotten */
  if (!A || !A.onboarded) { try { await ph.answered(["*"]); } catch (e) {} return; }
  pulling = true;
  try {
    let list = []; try { list = (await ph.answers()) || []; } catch (e) { return; }
    if (!Array.isArray(list) || !list.length) return;
    const st = S(), seen = st.seen = st.seen || {}, fresh = list.filter(x => x && x.key && !seen[x.key]), acts = [], lines = [];
    for (const x of fresh) { const k = x.ask || {}, text = String(x.text || "").trim();
      if ((x.a === "write" && MEAL[k.q] || x.a === "amount" && k.q === "money") && text) lines.push({ id: x.key, q: k.q, d: k.d || TODAY, text: text.slice(0, 200), at: x.at });
      else { const one = act(k.q, x.a, { d: k.d, t: k.t, at: x.at }); if (one) acts.push(one); } }
    const apply = () => { fresh.forEach(x => { seen[x.key] = Date.now(); }); acts.forEach(x => x.run()); if (lines.length) st.pend = (st.pend || []).concat(lines).slice(-6); };
    const said = acts.map(x => x.label).filter(Boolean);
    if (said.length) _change(apply, said.join(" · ")); else if (fresh.length) { apply(); save(); render(); }
    try { await ph.answered(list.map(x => x.key).filter(Boolean)); } catch (e) {}
    /* a line that was typed is shown at once when the summary is what the person is looking at */
    if (lines.length && (location.hash === "#today" || !location.hash) && $("#ob").hidden && !F && !$(".sheet.on")) setTimeout(() => { const p = (S().pend || [])[0]; if (p && !$(".sheet.on")) reviewPend(p); }, 700);
  } finally { pulling = false; }
}
window.__answers = pull;

/* a spending line: one amount is read here and shown for a yes; anything else goes the way a note goes */
const MONEY_WORDS = /شريت|اشتريت|دفعت|سددت|سدّدت|حولت|حوّلت|صرفت|ريال/;
function moneyText(raw) {
  const text = AR_DIG(raw).trim(), nums = text.match(/\d+(?:\.\d+)?/g) || [];
  if (window.__review && nums.length <= 1 && (nums.length || aiOff())) {
    const what = text.replace(/\d+(?:\.\d+)?/g, " ").replace(/ريال|ر\.س|بـ(?=\s|$)|(^|\s)ب(?=\s|$)/g, " ").replace(/\s+/g, " ").trim().slice(0, 30) || "مصروف";
    window.__review([{ kind: "expense", what, amount: nums.length ? +nums[0] : null, said: raw }], raw); return; }
  _smartSubmit(MONEY_WORDS.test(text) ? raw : "صرفت " + raw);
}
function reviewPend(p) { setCtx({ pend: p.id, d: p.d, meal: MEAL[p.q] || null }); if (p.q === "money") moneyText(p.text); else _smartSubmit(p.text); }
/* the note box, while «اكتب المبلغ» on the card is what the person is answering */
const _smartSubmit = smartSubmit;
smartSubmit = function (raw) { const c = live();
  if (c && c.money && !c.pend && String(raw || "").trim() && !/[؟?]\s*$/.test(raw)) { const i = $("#smartIn"); if (i) i.value = ""; return moneyText(raw); }
  return _smartSubmit.apply(this, arguments); };

/* ---------- the summary's «الحين» card ---------- */
const box = (hint, c) => { const i = $("#smartIn"); if (i) { i.focus(); i.placeholder = hint; i.scrollIntoView({ block: "center", behavior: "smooth" }); } setCtx(c); };
function cardAnswer(k, a) {
  if (MEAL[k]) { if (a === "write") return box(k === "lunch" ? "وش تغدّيت؟" : "وش تعشّيت؟", { meal: MEAL[k] });
    const one = act(k, "same", {}); if (one) _change(one.run, one.label); return; }
  if (k === "money" && a === "amount") return box("كم صرفت، وعلى إيش؟", { money: true });
  if (k === "gymq" || k === "money") { const one = act(k, a, {}); if (one) _change(one.run, one.label); return; }
  if (k.indexOf("pend:") === 0) { const p = (S().pend || []).find(x => x.id === k.slice(5)); if (!p) return;
    if (a === "rev") reviewPend(p); else _change(() => dropPend(p.id), "حذفناها"); }
}
document.addEventListener("click", e => { const t = e.target.closest && e.target.closest("[data-nans],[data-pmeal]"); if (!t) return;
  if (t.dataset.nans) cardAnswer(t.dataset.nk || "", t.dataset.nans); else setCtx({ meal: t.dataset.pmeal }); });
/* a notification's own body was touched: the app opens on the summary with that question in front */
let front = null;
const _nowGo = nowGo;
nowGo = function (c) { if (c && c.act === "food" && MEAL[c.k]) setCtx({ meal: MEAL[c.k] }); return _nowGo.apply(this, arguments); };
const _mealTimes = mealTimes;
mealTimes = function () { const m = _mealTimes.apply(this, arguments), l = usualMinute("lunch"), d = usualMinute("dinner");
  return { l: l != null ? minToHm(l) : m.l, d: d != null ? minToHm(d) : m.d }; };
const _nowCands = nowCands;
nowCands = function () {
  let out = _nowCands.apply(this, arguments);
  const st = S(), now = Date.now(), m = nowMin(), snz = k => (A.snooze || {})[k] > now, today = D(TODAY);
  /* a meal: the day's words, and both answers when a meal repeats at that time */
  for (const c of out) { if (!MEAL[c.k]) continue; c.t = askWords(c.k, today); const u = usualFoods(c.k);
    if (u) { c.sub = "المعتاد: " + esc(u.label); c.two = TWO.meal; } }
  /* the gym: said already, nothing more about it; from the question's time on, the question takes the reminder's place */
  const said = gymSaid(TODAY), went = A.log.some(r => r.date === TODAY);
  if (said && !went) out = out.filter(c => c.k !== "gym");
  if (P().days.includes(today.getDay()) && !went && !said && m >= gymAskMinute(gymTimeToday())) { out = out.filter(c => c.k !== "gym");
    if (!snz("gymq")) out.push({ k: "gymq", score: RANK.gymq, t: askWords("gymq", today), sub: "تمرين " + esc(nextSession()), two: TWO.gymq, why: "اليوم من أيام تمرينك وما سجّلت مجموعات. جاوب بضغطة ونحسب لك اليوم." }); }
  if (paid() && m >= MONEY_AT && !snz("money") && !knew("money", TODAY)) out.push({ k: "money", score: RANK.money, t: askWords("money", today), sub: "سجّلها قبل تنساها", two: TWO.money, why: "مصاريف اليوم أول بأول تخلي ميزانيتك على حقيقتها." });
  /* a line typed on a notification, waiting to be looked at */
  for (const p of st.pend || []) if (!snz("pend:" + p.id)) out.push({ k: "pend:" + p.id, score: 95, t: "«" + esc(p.text.length > 40 ? p.text.slice(0, 39) + "…" : p.text) + "»", sub: "كتبتها على التنبيه. راجعها وسجّلها", two: TWO.pend, why: "ما نسجّل شي قبل ما تأكد منه." });
  if (front && front.until > now) {
    /* a meal's notification touched after its card's own hours (lunch's ends at four): it is still the question
       the person came to answer, as long as that meal's time has come today and it is not logged */
    if (MEAL[front.q] && !out.some(c => c.k === front.q) && !snz(front.q) && !knew(front.q, TODAY) && m >= mealMinute(front.q, TODAY)) { const u = usualFoods(front.q);
      out.push({ k: front.q, t: askWords(front.q, today), sub: u ? "المعتاد: " + esc(u.label) : "اكتب وش أكلت ونحسبها لك", why: "سألناك عنها في التنبيه، وتسجيل وجبتين باليوم أهم شي يفرق في النتيجة.",
        ...(u ? { two: TWO.meal } : { btn: front.q === "lunch" ? "سجّل الغدا" : "سجّل العشا", act: "food" }) }); }
    for (const c of out) if (c.k === front.q || (front.q === "gymq" && c.k === "gym")) c.score = 200;
  }
  return out.sort((a, b) => b.score - a.score);
};

window.__ask = { two: TWO, day: dayAsks, roll, planned, muted, later: () => ({ ...(S().later || {}) }), pull, usualMinute, usualFoods, usualGymEnd, knew, act,
  front: q => { front = { q, until: Date.now() + 120e3 }; nowI = 0; whyOn = false; if (location.hash === "#today" || !location.hash) renderToday(); } };
if (window.__phoneRemind && window.__phoneRemind.answers) {
  document.addEventListener("visibilitychange", () => { if (!document.hidden) pull(); });
  setTimeout(pull, 800);
}
if (A && A.onboarded && $("#ob").hidden) render();
}
