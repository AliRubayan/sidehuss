/* Smart reminders, same rules as the iPhone app (ios/DabbirCore/Sources/DabbirCore/Reminders.swift).
   Pure: planReminders(state, now) -> [{time, kind, text, body}] and remindersMuted(sent, history, now).
   state = { history:[{kind:"food|gym|task|expense", at}], tasks:[{title, due, hasTime}], prayers:[time], muted:["lunch",...], isPro }
   Times are Date or milliseconds, in the device's own time zone. No AI, no server.

   Also pure: phoneReminders(state, now) -> [{id, at, title, body, go}], what the iPhone app asks the phone to
   ring for in the days ahead. It is what the last screen of setup promises: the prayer ten minutes before its
   adhan, the gym on a training day, a task before it is due (by the rules above), plus the study time after a
   prayer when one was chosen, and the end of a focus session. */
(function () {
  const MAX_PER_DAY = 4, QUIET_FROM = 23 * 60, QUIET_UNTIL = 6 * 60, PRAYER_BEFORE = 5 * 60e3, PRAYER_AFTER = 20 * 60e3;
  const NUDGE_AFTER = 45, LEARN_DAYS = 21, MIN_DAYS = 3, DAY = 864e5;
  const RULES = ["task", "breakfast", "lunch", "dinner", "gym", "money"];
  const KIND = { breakfast: "food", lunch: "food", dinner: "food", gym: "gym", money: "expense" };
  const MEALS = [["breakfast", 240, 660], ["lunch", 660, 960], ["dinner", 960, 1440]];
  const TEXT = { breakfast: ["فطرت؟", "قلها بصوتك وأحسبها لك"], lunch: ["تغدّيت؟", "قلها بصوتك وأحسبها لك"], dinner: ["تعشّيت؟", "قلها بصوتك وأحسبها لك"],
    gym: ["اليوم يوم نادي", "تمرّنت؟ قل وش لعبت"], money: ["صرفت شي اليوم؟", "قلها بصوتك قبل تنساها"] };

  const ms = t => +new Date(t);
  const startOfDay = t => { const d = new Date(ms(t)); d.setHours(0, 0, 0, 0); return +d; };
  const addDays = (t, n) => { const d = new Date(ms(t)); d.setDate(d.getDate() + n); return +d; };
  const minute = t => { const d = new Date(ms(t)); return d.getHours() * 60 + d.getMinutes(); };
  const atMinute = (day, m) => { const d = new Date(startOfDay(day)); d.setMinutes(m); return +d; };
  const sameDay = (a, b) => startOfDay(a) === startOfDay(b);
  const key = d => { const x = new Date(d); return x.getFullYear() + String(x.getMonth() + 1).padStart(2, "0") + String(x.getDate()).padStart(2, "0"); };

  function usualMinute(events) {
    const first = {};
    for (const e of events) { const k = startOfDay(e.at); first[k] = Math.min(first[k] ?? Infinity, ms(e.at)); }
    const mins = Object.values(first).map(minute).sort((a, b) => a - b), n = mins.length;
    if (n < MIN_DAYS) return null;
    return n % 2 ? mins[(n - 1) / 2] : Math.floor((mins[n / 2 - 1] + mins[n / 2]) / 2);
  }

  function place(r, prayers) {
    let at = r.at;
    for (let i = 0; i < 3; i++) {
      const p = prayers.find(p => at >= p - PRAYER_BEFORE && at < p + PRAYER_AFTER);
      if (p == null) break; at = p + PRAYER_AFTER;
    }
    const m = minute(at);
    if (m >= QUIET_FROM || m < QUIET_UNTIL) {
      if (r.rule !== "task") return null;
      const due = r.at + 3600e3, six = atMinute(at, QUIET_UNTIL);
      // early-morning task: at 6:00 if still before it is due; else (midnight deadline) 22:30 the evening before
      if (m < QUIET_UNTIL && six < due) at = six;
      else at = atMinute(m >= QUIET_FROM ? at : addDays(startOfDay(at), -1), QUIET_FROM - 30);
    }
    return { ...r, at };
  }

  function planReminders(state, now) {
    now = ms(now ?? Date.now());
    const history = (state.history || []).map(e => ({ kind: e.kind, at: ms(e.at) }));
    const tasks = (state.tasks || []).map(t => ({ title: t.title, due: ms(t.due), hasTime: !!t.hasTime }));
    const prayers = (state.prayers || []).map(ms), muted = new Set(state.muted || []);
    const out = [], taskPicks = [];
    // tasks due today, tomorrow or the day after (a midnight deadline is said the evening before)
    for (let off = 0; off < 3; off++) {
      const day = addDays(startOfDay(now), off);
      for (const t of tasks) if (sameDay(t.due, day)) { const r = place({ id: "task-" + key(day) + "-" + t.title, rule: "task", at: t.hasTime ? t.due - 3600e3 : atMinute(day, 540), title: t.title, body: t.hasTime ? "بعد ساعة" : "اليوم" }, prayers); if (r) taskPicks.push(r); }
    }
    for (let off = 0; off < 2; off++) {
      const day = addDays(startOfDay(now), off), picks = taskPicks.filter(r => sameDay(r.at, day));
      const past = history.filter(e => e.at < day && e.at >= day - LEARN_DAYS * DAY), onDay = history.filter(e => sameDay(e.at, day));
      const make = (rule, m) => ({ id: rule + "-" + key(day), rule, at: atMinute(day, m), title: TEXT[rule][0], body: TEXT[rule][1] });
      for (const [rule, from, to] of MEALS) {
        if (muted.has(rule)) continue;
        const inW = e => e.kind === "food" && minute(e.at) >= from && minute(e.at) < to;
        if (onDay.some(inW)) continue;
        const u = usualMinute(past.filter(inW)); if (u != null) picks.push(make(rule, Math.min(u + NUDGE_AFTER, to - 1)));
      }
      if (!muted.has("gym") && !onDay.some(e => e.kind === "gym")) {
        const gym = past.filter(e => e.kind === "gym"), wd = new Date(day).getDay();
        const days = new Set(gym.filter(e => new Date(e.at).getDay() === wd).map(e => startOfDay(e.at)));
        const u = usualMinute(gym); if (days.size >= 2 && u != null) picks.push(make("gym", u + 60));
      }
      if (state.isPro && !muted.has("money") && !onDay.some(e => e.kind === "expense")) {
        const wk = new Set(history.filter(e => e.kind === "expense" && e.at < day && e.at >= day - 7 * DAY).map(e => startOfDay(e.at)));
        if (wk.size >= MIN_DAYS) picks.push(make("money", 21 * 60 + 30));
      }
      const kept = picks.map(r => r.rule === "task" ? r : place(r, prayers)).filter(r => r && r.at > now + 60e3)
        .sort((a, b) => RULES.indexOf(a.rule) - RULES.indexOf(b.rule) || a.at - b.at).slice(0, MAX_PER_DAY);
      out.push(...kept);
    }
    return out.sort((a, b) => a.at - b.at).map(r => ({ time: new Date(r.at), kind: r.rule, text: r.title, body: r.body, id: r.id }));
  }

  /* rules ignored the last 3 times (no log of that kind within 3 hours after) */
  function remindersMuted(sent, history, now) {
    now = ms(now ?? Date.now()); const out = [];
    for (const rule of RULES) {
      const kind = KIND[rule]; if (!kind) continue;
      const past = (sent || []).filter(s => s.rule === rule && ms(s.at) + 3 * 3600e3 <= now).sort((a, b) => ms(b.at) - ms(a.at)).slice(0, 3);
      if (past.length < 3) continue;
      if (past.every(s => !(history || []).some(e => e.kind === kind && ms(e.at) >= ms(s.at) && ms(e.at) <= ms(s.at) + 3 * 3600e3))) out.push(rule);
    }
    return out;
  }

  /* state = { days: [{ day, prayers: { Fajr: time, ... } | null, gym: time | null, gymText, study: time | null, studyText }],
               tasks: [{ title, due, hasTime }], focusEnd: time | null, month: time | null }
     days: today first, one entry a day. A time that is null is not rung for (no prayer times wanted, not a gym
     day, already trained today). go: the tab the app opens on when the reminder is touched.
     The phone holds 64 at most: the soonest 60 are kept. */
  const PRAYER_NAMES = [["Fajr", "الفجر"], ["Dhuhr", "الظهر"], ["Asr", "العصر"], ["Maghrib", "المغرب"], ["Isha", "العشاء"]];
  const BEFORE_ADHAN = 10 * 60e3, PHONE_MAX = 60;
  const clock = t => { const d = new Date(ms(t)), h = d.getHours(); return (h % 12 || 12) + ":" + String(d.getMinutes()).padStart(2, "0") + " " + (h >= 12 ? "م" : "ص"); };

  function phoneReminders(state, now) {
    now = ms(now ?? Date.now());
    const days = state.days || [], out = [], prayers = [];
    for (const d of days) {
      const k = key(d.day);
      if (d.prayers) for (const [p, name] of PRAYER_NAMES) if (d.prayers[p] != null) {
        const t = ms(d.prayers[p]); prayers.push(t);
        out.push({ id: "salah-" + k + "-" + p, at: t - BEFORE_ADHAN, title: "أذان " + name + " بعد عشر دقايق", body: clock(t), go: "today" });
      }
      if (d.gym != null) out.push({ id: "gym-" + k, at: ms(d.gym), title: "وقت النادي", body: d.gymText || "تمرينك ينتظرك", go: "workout" });
      if (d.study != null) out.push({ id: "study-" + k, at: ms(d.study), title: "وقت المذاكرة", body: d.studyText || "ركّز ٢٥ دقيقة", go: "focus" });
    }
    // tasks by the rules above, day by day (planReminders looks two days ahead of the moment it is given)
    const seen = new Set(), quiet = RULES.filter(r => r !== "task");
    for (const d of days) for (const r of planReminders({ tasks: state.tasks, prayers, muted: quiet }, Math.max(now, startOfDay(d.day)))) {
      if (r.kind !== "task" || seen.has(r.id)) continue;
      seen.add(r.id); out.push({ id: r.id, at: +r.time, title: r.text, body: r.body, go: "calendar" });
    }
    if (state.focusEnd != null) out.push({ id: "focus", at: ms(state.focusEnd), title: "خلصت جلسة التركيز", body: "نخلتك كبرت. قم خذ استراحة بدون جوال.", go: "focus" });
    // the start of a month: once, in the evening, never on a prayer's own minutes. Its words carry no figure.
    if (state.month != null) { const r = place({ rule: "month", at: ms(state.month) }, prayers);
      if (r) out.push({ id: "month-" + key(state.month), at: r.at, title: "رتّب فلوس الشهر", body: "ارفع كشف الشهر اللي راح وحط ميزانيتك", go: "money" }); }
    return out.filter(r => r.at > now + 30e3).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(0, PHONE_MAX);
  }

  const api = { planReminders, remindersMuted, phoneReminders };
  if (typeof window !== "undefined") Object.assign(window, api);
  if (typeof module !== "undefined") module.exports = api;
})();
