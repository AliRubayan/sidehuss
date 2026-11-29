/* The widgets (home screen and lock screen), in the iPhone app: what they show is worked out here, where the day
   is worked out, and handed to the phone, which keeps it in the folder the app shares with its widgets
   (WidgetStore in Swift). Two widgets read it: «الصلاة الجاية» and «يومك». Nothing here leaves the phone.

   What is handed over (window.__widget.snap()):
     set      the person has finished setup
     day      "2026-11-29", the day the rings and the lines are for
     rings    { gym, study, food }, each 0..1: the three rings the summary draws, by the same sums
     now      [{ at, t, s }]: the summary's «الحين» card for the rest of today, as it would read at each quarter of
              an hour if nothing more were logged (when something is, this is handed over again). at: milliseconds
     gymDays  the weekdays the person trains (0 = Sunday), so a day the app was not opened on still knows a rest day
     salah    prayer times are switched on
     prayers  [{ at, n }]: every prayer from yesterday to a fortnight ahead, by the page's own times, so the widget
              and the app never disagree by a minute and the widget goes on without the app being opened

   A widget on the lock screen can be read by anyone who picks the phone up, so nothing of money, weight or the
   Health app's numbers is in here at all: the lines are the summary's own, and those say none of them. */
if (window.__phoneWidget) {
  const QUARTER = 15 * 60000, AHEAD = 14;
  const plain = h => { const d = document.createElement("div"); d.innerHTML = h == null ? "" : String(h); return d.textContent.replace(/\s+/g, " ").trim(); };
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
    const rings = { gym: clamp(!gymDay && !done ? 1 : total ? done / total : 0), study: clamp(studyMin(TODAY) / share), food: clamp((t.protein || 0) / g.protein) };
    /* «الحين», now and at each quarter of an hour left in the day; quarters that read the same are one line */
    const first = Math.floor(Date.now() / QUARTER) * QUARTER, end = stamp(addDays(TODAY, 1), "00:00"), now = [];
    for (let at = first; at < end; at += QUARTER) {
      const c = asAt(at, () => nowCands()[0]);
      const one = c ? { t: plain(c.t), s: plain(c.sub) } : { t: "يومك تمام", s: "ما فيه شي مستعجل الحين" };
      const last = now[now.length - 1];
      if (!last || last.t !== one.t || last.s !== one.s) now.push({ at, t: one.t, s: one.s });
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
