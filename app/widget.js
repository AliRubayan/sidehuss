/* The widgets (home screen and lock screen), in the iPhone app: what they show is worked out here, where the day
   is worked out, and handed to the phone, which keeps it in the folder the app shares with its widgets
   (WidgetStore in Swift). Two widgets read it: «الصلاة الجاية» and «يومك». Nothing here leaves the phone.

   What is handed over (window.__widget.snap()):
     set      the person has finished setup
     day      "2026-11-29", the day the rings and the lines are for
     rings    { gym, study, food }, each 0..1: the three rings the summary draws, by the same sums
     now      [{ at, t, s, k, a, b, ak }]: the summary's «الحين» card for the rest of today, as it would read at each
              quarter of an hour if nothing more were logged (when something is, this is handed over again). at:
              milliseconds. k: which card it is. When that card is a question a notification can answer, a and b
              are the title and line of the card that comes after it (ak: which one): what the widget shows from
              the moment the question is answered on the notification, until the app is opened again
     gymDays  the weekdays the person trains (0 = Sunday), so a day the app was not opened on still knows a rest day
     salah    prayer times are switched on
     prayers  [{ at, n }]: every prayer from yesterday to a fortnight ahead, by the page's own times, so the widget
              and the app never disagree by a minute and the widget goes on without the app being opened

   A widget on the lock screen can be read by anyone who picks the phone up, so nothing of money, weight or the
   Health app's numbers is in here at all: the lines are the summary's own, and those say none of them. */
if (window.__phoneWidget) {
  const QUARTER = 15 * 60000, AHEAD = 14;
  /* the cards a notification's button can answer (reminders.js: a question's keys, and a task's) */
  const ASKED = /^(lunch|dinner|gymq|gym|money)$|^(t|late)\d/;
  const plain = h => { const d = document.createElement("div"); d.innerHTML = h == null ? "" : String(h); return d.textContent.replace(/\s+/g, " ").trim(); };
  /* a card's title as a widget says it: without its greeting, which the small widget's one line has no room for */
  const title = h => { const t = plain(h); return t.replace(/^(?:صباح|مساء) الخير[!،.]?\s*/, "") || t; };
  /* The page's own functions read the clock themselves. `asAt` runs one of them as it would run at another moment:
     the clock is put forward for the length of that one call, which cannot be interrupted. */
  const asAt = (ms, fn) => {
    const Real = Date, ahead = ms - Real.now();
    if (ahead <= 0) return fn();
    const Then = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + ahead); } static now() { return Real.now() + ahead; } };
    window.Date = Then; try { return fn(); } finally { window.Date = Real; }
  };
  const clamp = x => Math.round(Math.max(0, Math.min(1, +x || 0)) * 100) / 100;
  const stamp = (day, hm) => { const d = D(day), [h, m] = hm.split(":").map(Number); d.setHours(h, m, 0, 0); return d.getTime(); };
  const snap = () => {
    if (!A || !A.onboarded) return { v: 1, set: false };
    const p = P(), t = td(), g = G();
    /* the three rings, as renderToday draws them */
    const total = exList(nextSession()).reduce((a, x) => a + x.sets, 0), done = A.log.filter(r => r.date === TODAY).length, gymDay = p.days.includes(D(TODAY).getDay());
    const share = (p.studyH || 10) * 60 / 7;
    const said = gymSaid(TODAY); /* «تمرّنت» or «اليوم راحة», said without logging a set (build.py, section 30) */
    const rings = { gym: clamp(said === "done" && done < total ? 1 : said === "rest" && !done ? 0 : !gymDay && !done ? 1 : total ? done / total : 0), study: clamp(studyMin(TODAY) / share), food: clamp((t.protein || 0) / g.protein) };
    /* «الحين», now and at each quarter of an hour left in the day; quarters that read the same are one line */
    const first = Math.floor(Date.now() / QUARTER) * QUARTER, end = stamp(addDays(TODAY, 1), "00:00"), now = [];
    for (let at = first; at < end; at += QUARTER) {
      const C = asAt(at, () => nowCands()), c = C[0], next = C[1];
      const one = c ? { t: title(c.t), s: plain(c.sub), k: String(c.k) } : { t: "يومك تمام", s: "ما فيه شي مستعجل الحين" };
      if (c && ASKED.test(one.k)) Object.assign(one, next ? { a: title(next.t), b: plain(next.sub), ak: String(next.k) } : { a: "يومك تمام", b: "ما فيه شي مستعجل الحين" });
      const last = now[now.length - 1];
      if (!last || last.t !== one.t || last.s !== one.s || last.a !== one.a || last.b !== one.b) now.push({ at, ...one });
    }
    const salah = p.salah !== false, city = p.city || "riyadh", prayers = [];
    if (salah) for (let i = -1; i <= AHEAD; i++) { const day = addDays(TODAY, i), times = prayerTimes(day, city); PRAYERS.forEach(k => prayers.push({ at: stamp(day, times[k]), n: PR_AR[k] })); }
    return { v: 1, set: true, day: TODAY, rings, now, gymDays: p.days.slice().sort(), salah, prayers };
  };
  let sent = "", timer = 0;
  const hand = () => {
    clearTimeout(timer); timer = 0;
    let s; try { s = snap(); } catch (e) { return; }
    const text = JSON.stringify(s);
    if (text === sent) return;
    sent = text;
    try { Promise.resolve(window.__phoneWidget.set(s)).catch(() => { sent = ""; }); } catch (e) { sent = ""; }
  };
  const soon = () => { if (!timer) timer = setTimeout(hand, 1500); };
  window.__widget = { snap, hand };
  const _save = save;
  save = function () { const r = _save.apply(this, arguments); soon(); return r; };
  /* leaving the app is when the widgets are looked at: nothing waits. Back on the screen: the clock has moved on */
  document.addEventListener("visibilitychange", () => { if (document.hidden) hand(); else soon(); });
  soon();
}
