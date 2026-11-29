/* Phone behaviour that CSS alone can't give. Loaded last, after the app's own script and proto.js.
   1. A sheet follows the finger and closes when it is pulled down by its handle or title.
   2. Inside the iPhone app, the phone gives a light tap where a native app would.
   3. A tap on the tab you are already on goes back to its top, as tab bars do on an iPhone. */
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
})();
