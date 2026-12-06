/* صحة أبل (the Health app; «صحتي» on an Arabic phone) in a person's own iPhone app: steps, sleep and weight, read by the phone (HealthLink.swift)
   and shown in place of numbers the person would otherwise type.

   What the phone reads is shown and never written down. Each day's numbers from Health sit BEHIND that day's
   record, as its prototype: a screen that reads A.days[d].steps finds Health's number wherever the person typed
   none, and everything that writes the document down (the save, the phone's own copy of it, the backup file, undo)
   writes only what the person entered, because JSON takes an object's own properties and never its prototype's.
   So, with no bookkeeping that could go wrong:
   - what a person types themselves stays, and wins over Health for that day;
   - Health's numbers are not in the page's storage, in the phone's copy (Kept.swift) or in a backup file, and they
     are gone the moment the link is switched off;
   - they go nowhere else: the helper's context, the one place steps and sleep were sent to the AI, leaves them out
     while the link is on (build.py, section 28).
   What a person sees of it (build.py, section 28): the steps and sleep sheets offer the link, the tiles on "تقدمك"
   say when a number came from Health, the morning question about sleep is not asked when Health knows the answer,
   and the profile has a row that switches the link on and off. */
if (window.__phoneHealth) {
  const HP = window.__phoneHealth, FIELDS = ["steps", "sleep", "weight"], BACK = 120, plain = Object.prototype;
  /* available: this phone has a Health app. on: the person linked it here. behind: each day's numbers. empty: linked,
     and nothing came (the person left every switch off, or Health holds nothing yet). */
  const H = window.__health = { available: false, on: false, behind: {}, empty: false, at: 0 };
  let last = "", busy = null;

  /* a day with nothing of the person's own in it: no entry at all, or only the empty list every day starts with */
  const bare = r => !Object.keys(r).some(k => k !== "foods" || (Array.isArray(r.foods) && r.foods.length));
  /* One day's numbers from Health, as an object no loop sees: its properties are not enumerable, so for...in,
     Object.keys and {...spread} pass them by. They are writable, or the page could not put the person's own number
     over one (an assignment does not shadow a read-only property of the prototype: it is dropped). It also carries
     the rule for writing a day down: only the person's own entries, and nothing at all for a day that is in the
     document only because Health has numbers for it. */
  const dayBehind = v => { const o = {};
    for (const k of FIELDS) if (typeof v[k] === "number" && isFinite(v[k]) && v[k] >= 0) Object.defineProperty(o, k, { value: v[k], writable: true });
    Object.defineProperty(o, "toJSON", { value: function () { return this.__hk && bare(this) ? undefined : Object.assign({}, this); } });
    return o; };

  /* Put each day's numbers behind its record (or take them away). Run before every draw, because the page replaces
     the whole document when a change is undone or a backup is brought back, and a new document has none behind it. */
  const apply = () => { if (!A || !A.days) return;
    for (const d in A.days) { const r = A.days[d]; if (!r || typeof r !== "object") continue;
      const want = (H.on && H.behind[d]) || plain;
      if (want === plain && r.__hk && bare(r)) { delete A.days[d]; continue; } /* a day that was here for Health's numbers alone */
      if (Object.getPrototypeOf(r) !== want) Object.setPrototypeOf(r, want); }
    if (H.on) for (const d in H.behind) if (!A.days[d]) { const r = Object.create(H.behind[d]); r.foods = []; Object.defineProperty(r, "__hk", { value: true }); A.days[d] = r; } };
  const _render = render;
  render = function () { apply(); return _render.apply(this, arguments); };

  const ready = () => !!(A && A.onboarded && $("#ob").hidden);
  /* Draw again with what arrived. Not under a person's fingers: a draw empties the box they are writing in, so
     while a field has the keyboard the numbers are only put in place, and the next draw shows them. */
  const show = () => { if (!ready()) return; const el = document.activeElement;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) apply(); else render(); };

  const read = () => busy || (busy = (async () => {
    let r = null; try { r = await HP.read(BACK); } catch (e) {}
    if (!r || !r.on) { if (H.on) { H.on = false; H.behind = {}; last = ""; show(); } return false; }
    const text = JSON.stringify(r.days || {});
    if (H.on && text === last) return true; /* nothing new: no draw */
    const b = {}; for (const d in r.days || {}) if (/^\d{4}-\d\d-\d\d$/.test(d) && r.days[d]) b[d] = dayBehind(r.days[d]);
    H.behind = b; H.on = true; H.empty = !Object.keys(b).length; H.at = Date.now(); last = text; show(); return true;
  })().finally(() => { busy = null; }));

  /* The person asked for the link (a sheet's "اقرأها من صحة أبل", or the profile's row). The phone's own sheet of
     switches comes up the first time. A step count typed today would hide the live one, so it gives way to it. */
  H.link = async () => { let r = null; try { r = await HP.ask(); } catch (e) {}
    if (!r || !r.on) { toast(r && r.available === false ? "صحة أبل مو متوفرة على هالجهاز" : "ما قدرنا نربط صحة أبل. جرّب مرة ثانية"); return false; }
    H.available = true; H.on = true; last = ""; await read();
    if (ready() && H.behind[TODAY] && H.behind[TODAY].steps != null && mine(td(), "steps") !== undefined) { delete td().steps; save(); render(); }
    toast(H.empty ? "انربطت صحة أبل، بس ما وصلتنا أرقام. تأكد إنك سمحت لدبّر يقرأها" : "انربطت صحة أبل ✓"); return H.on; };
  H.unlink = async () => { try { await HP.off(); } catch (e) {}
    H.on = false; H.behind = {}; H.empty = false; last = ""; if (ready()) render(); toast("انفصلت صحة أبل"); };
  H.read = read;

  /* the offer inside a sheet (hkOffer, build.py): link, and close the sheet on the number that has just arrived */
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest("[data-hk]"); if (!b || b.disabled) return;
    b.disabled = true; H.link().then(ok => { b.disabled = false; if (ok && $(".sheet.on")) sheet(false); }); });

  /* as the app opens, when it comes back to the screen, and every two minutes while it is looked at: steps move */
  HP.state().then(s => { H.available = !!(s && s.available); if (s && s.on) { H.on = true; read(); } }, () => {});
  document.addEventListener("visibilitychange", () => { if (!document.hidden && H.on) read(); });
  setInterval(() => { if (!document.hidden && H.on) read(); }, 120000);
}
