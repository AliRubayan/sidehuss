/* Phone behaviour that CSS alone can't give. Loaded last, after the app's own script and proto.js.
   1. A sheet follows the finger and closes when it is pulled down by its handle or title.
   2. Inside the iPhone app, the phone gives a light tap where a native app would.
   3. A tap on the tab you are already on goes back to its top, as tab bars do on an iPhone.
   4. The keyboard leaves when the person is done with it, and a number field reads what an Arabic number pad types.
   5. In the iPhone app, date and time fields read like the rest of the screens.
   6. In the iPhone app, the strip under the clock stays there while the keyboard is up, the tab bar is put away,
      and what the keyboard covers is plain page behind its glass. */
(function () {
  "use strict";

  /* ---------- 1. pull a sheet down to close it ---------- */
  const el = document.getElementById("sheet");
  if (el && window.PointerEvent) {
    let id = null, y0 = 0, t0 = 0, dy = 0;
    const grip = t => t.closest && t.closest(".grab, #sheetBody > h3") && !t.closest("button, a, input, select, textarea");
    el.addEventListener("pointerdown", e => {
      if (id !== null || e.button > 0 || !el.classList.contains("on") || el.scrollTop > 0 || !grip(e.target)) return;
      id = e.pointerId; y0 = e.clientY; t0 = e.timeStamp; dy = 0;
    });
    el.addEventListener("pointermove", e => {
      if (e.pointerId !== id) return;
      dy = Math.max(0, e.clientY - y0);
      if (dy > 4 && !el.classList.contains("drag")) { el.classList.add("drag"); try { el.setPointerCapture(id); } catch (x) {} }
      if (el.classList.contains("drag")) el.style.transform = "translateY(" + dy + "px)";
    });
    const end = e => {
      if (e.pointerId !== id) return;
      const speed = dy / Math.max(1, e.timeStamp - t0), was = el.classList.contains("drag"); /* px per ms */
      id = null; el.classList.remove("drag"); el.style.transform = "";
      /* far enough, or a quick flick: close it the same way a tap outside does. Otherwise it settles back. */
      if (was && e.type === "pointerup" && (dy > 110 || (dy > 24 && speed > 0.5)) && typeof sheet === "function") sheet(false);
      dy = 0;
    };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  }

  /* ---------- 2. haptics, only where a native app has them ---------- */
  if (window.__APP && window.__haptic) {
    /* a switch flips, a choice is picked */
    document.addEventListener("click", e => {
      const t = e.target.closest && e.target.closest(".sw, .seg button, .pseg button, .opick, .odays button, .ochips button, .rpe button, .wd");
      if (t && !t.disabled) window.__haptic("select");
    }, true);
    /* a change was saved (the toast that offers "undo"); a toast with another button is a refusal (the mic is off) */
    if (typeof toast === "function") { const show = toast; toast = function (msg, undo, label) { if (undo) window.__haptic(label ? "warn" : "ok"); return show.apply(this, arguments); }; }
  }

  /* ---------- 3. the tab you are on: a tap goes to its top ---------- */
  const tabs = document.querySelector("nav.tabs");
  if (tabs) tabs.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("a.on");
    /* the same tab: no page change happens, so nothing else would move. The page's own scroll rule keeps it
       smooth, and instant when the phone asks for less motion. */
    if (a && (location.hash || "#today") === a.getAttribute("href")) { e.preventDefault(); window.scrollTo(0, 0); const sc = document.getElementById("scroller"); if (sc && sc.scrollTo) sc.scrollTo(0, 0); }
  });

  /* ---------- 4. the keyboard leaves when the person is done with it ----------
     A phone's keyboard stays up for as long as its field has the focus. After "تم" on a note it would sit on
     top of the review sheet, and on a field outside a form the key would do nothing at all. The helper is a
     conversation: its keyboard stays for the next question. (A sheet that opens or closes: see sheet() in build.py.) */
  const typing = () => { const a = document.activeElement; return a && a !== document.body && a.blur ? a : null; };
  document.addEventListener("submit", e => { const a = typing(); if (a && e.target.id !== "sanadForm" && e.target.contains(a)) a.blur(); }, true);
  document.addEventListener("keydown", e => { const t = e.target; if (e.key === "Enter" && !e.isComposing && t && t.matches && t.matches("input") && !t.form) t.blur(); });
  /* The key says what it does: "تم" where it closes the keyboard, "بحث" on a search. The phone reads this as the
     field takes the focus, before the page hears of it, so it is written when the finger lands on the field. (And
     at the focus too, for a field reached with the arrows above the keyboard: right from its second time on.) */
  const hint = t => { if (t && t.matches && t.matches("input:not([type=date]):not([type=time]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range])") && !t.getAttribute("enterkeyhint")) t.setAttribute("enterkeyhint", t.type === "search" ? "search" : "done"); };
  document.addEventListener("pointerdown", e => hint(e.target), true);
  document.addEventListener("focusin", e => hint(e.target));
  /* the helper's own send button does what the keyboard's send key does: the keyboard stays for the next
     question. (A press on a button takes the focus away from the field; held back here, it stays where it is.) */
  document.addEventListener("mousedown", e => { const b = e.target.closest && e.target.closest("#sanadForm button[type=submit]"), a = document.activeElement;
    if (b && a && a.id === "sanadIn") e.preventDefault(); });
  /* another tab: nothing is being typed there */
  window.addEventListener("hashchange", () => { const a = typing(); if (a && !(el && el.contains(a))) a.blur(); });
  /* A number field (weight, reps, calories, steps, balance, barcode). A tap on it picks the whole number, so
     what is typed next replaces it instead of landing in front of it; a second tap puts the cursor as usual. */
  const NUM = "input[inputmode=numeric],input[inputmode=decimal]";
  let fresh = null;
  const whole = t => { if (fresh !== t || document.activeElement !== t) return; try { t.setSelectionRange(0, t.value.length); } catch (x) {} };
  document.addEventListener("focusin", e => { const t = e.target; fresh = t && t.matches && t.matches(NUM) && t.value ? t : null;
    /* now, and once more after the phone has put its own cursor where the finger was */
    if (fresh) { setTimeout(() => whole(t), 0); setTimeout(() => { whole(t); if (fresh === t) fresh = null; }, 120); } });
  /* An Arabic number pad types ٠١٢٣ and ٫ for the point. The screens count in 0123, and their sums only read
     those: before this, a weight typed as ٨٢٫٥ was saved as 0. The field is put right as each key lands, ahead
     of the screen's own reading of it (this listener runs first: it is on the way down, theirs on the way up). */
  const western = s => s.replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776).replace(/٫/g, ".").replace(/٬/g, "");
  document.addEventListener("input", e => { const t = e.target; fresh = null; /* typing has started: the cursor is theirs */
    if (!t || !t.matches || !t.matches(NUM)) return;
    let v = t.value; const at = t.selectionStart;
    /* a decimal pad has one key for the point, and on some keyboards that key types a comma */
    if (e.inputType === "insertText" && e.data === "," && t.getAttribute("inputmode") === "decimal" && at > 0 && v[at - 1] === ",") v = v.slice(0, at - 1) + "." + v.slice(at);
    const w = western(v); if (w === t.value) return;
    const caret = at == null ? null : western(v.slice(0, at)).length;
    t.value = w; if (caret != null) try { t.setSelectionRange(caret, caret); } catch (x) {} }, true);

  /* ---------- 5. date and time fields read like the rest of the screens (the iPhone app) ----------
     The phone writes these fields in its own calendar and digits: on an iPhone set to Arabic and Saudi Arabia
     that is the Hijri date and ٤:٠٠ م, inside an app that says 6 ديسمبر and 4:00 م everywhere else. The phone's
     own picker still opens on a tap; only the words in the field are ours (data-show, drawn by ds/polish.css). */
  if (window.__APP && typeof t12p === "function" && typeof MONTHS === "object" && typeof DAYS === "object") {
    const FIELDS = "input[type=date],input[type=time]";
    const words = i => { const v = i.value; if (!v) return "";
      if (i.type === "time") return t12p(v.slice(0, 5));
      const [y, m, d] = v.split("-").map(Number), now = new Date();
      if (!y || !m || !d) return "";
      /* this year: the day's name and the date, as the screens' headers say it. Another year: the year instead. */
      return y === now.getFullYear() ? DAYS[new Date(y, m - 1, d).getDay()] + " " + d + " " + MONTHS[m - 1] : d + " " + MONTHS[m - 1] + " " + y; };
    const show = i => { let w; try { w = words(i); } catch (x) { i.removeAttribute("data-show"); return; } if (i.getAttribute("data-show") !== w) i.setAttribute("data-show", w); };
    const all = root => { if (root.matches && root.matches(FIELDS)) show(root); else if (root.querySelectorAll) root.querySelectorAll(FIELDS).forEach(show); };
    new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) all(n); }).observe(document.documentElement, { childList: true, subtree: true });
    ["input", "change", "focusout"].forEach(ev => document.addEventListener(ev, e => { const t = e.target; if (t && t.matches && t.matches(FIELDS)) show(t); }, true));
    window.__showField = show; /* a redraw that keeps the field (motion.js) asks for its words again */
    all(document);
  }

  /* ---------- 6. the keyboard is up: what is pinned to the page's edges (the iPhone app) ----------
     With the keyboard up, the phone slides the whole page up to bring the field into view, and what is pinned to
     the page's edges moves with it. The strip behind the clock and battery (ds/polish.css) and any message leave
     through the top: the page is told how far it has slid (--slid), and those two come back down by that much.
     The tab bar is pinned to the bottom, so it rides up and sits on top of the keyboard: while the keyboard is
     up (html.keys) it is put away, as the keyboard covers the tab bar in any iPhone app.
     Since iOS 26 the keyboard and the bar above it are glass, and the page shows through: a saffron button under
     the keys reads as a lit row of the keyboard, and lines of the page stand beside the "done" capsule. So what
     the keyboard covers is given a plain piece of the page's own background (#under, from the bottom edge of
     what can be seen down: html.under, ds/polish.css). It is there once the keyboard has settled and gone the
     moment the field is left, before the keyboard has slid away, so the page under it is never seen missing. */
  if (window.__APP && window.visualViewport) {
    const vv = window.visualViewport, root = document.documentElement; let last = 0, keys = false, edge = -1;
    const under = document.createElement("div"); under.id = "under"; under.setAttribute("aria-hidden", "true"); document.body.appendChild(under);
    const field = () => { const a = document.activeElement; return !!(a && a.matches && a.matches("input,textarea,[contenteditable]")); };
    const follow = () => {
      const top = Math.max(0, Math.round(vv.offsetTop));
      if (top !== last) { last = top; root.style.setProperty("--slid", top + "px"); root.classList.toggle("slid", top > 0); }
      /* the keyboard takes a third of the screen or more: what can be seen is that much shorter than the page's
         own window. (A pinch to zoom shows less too, but at a bigger scale: times the scale it is the same height.) */
      const up = root.clientHeight - vv.height * vv.scale > 120;
      if (up !== keys) { keys = up; root.classList.toggle("keys", up); }
      const end = Math.round(vv.offsetTop + vv.height);
      if (end !== edge) { edge = end; root.style.setProperty("--seen", end + "px"); }
      root.classList.toggle("under", up && field() && vv.scale <= 1.01);
    };
    vv.addEventListener("scroll", follow); vv.addEventListener("resize", follow);
    document.addEventListener("focusout", () => setTimeout(() => { if (!field()) root.classList.remove("under"); }, 0));
  }
})();
