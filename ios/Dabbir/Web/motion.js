/* Smooth state changes. The app redraws parts of a screen by setting innerHTML. Inside the app's screens,
   onboarding and sheets, we update the nodes already on screen instead of throwing them away, so CSS
   transitions run (switches slide, rings fill, selections fade) and typing focus stays. Nodes that are
   really new fade in softly. Charts (canvas) keep the normal redraw. */
(function () {
  const desc = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
  const SCOPE = "#ob, section.view, #sheetBody";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  // what the phone layer (polish.js) puts on a field stays through a redraw: the words in a date or time field,
  // and what the keyboard's return key says
  const OURS = new Set(["data-show", "enterkeyhint"]);
  function syncAttrs(a, b) {
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !OURS.has(name)) a.removeAttribute(name);
    for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    if (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT") {
      if (a.type === "checkbox" || a.type === "radio") a.checked = b.hasAttribute("checked");
      else if (document.activeElement !== a && a.value !== (b.getAttribute("value") ?? a.value)) a.value = b.getAttribute("value") ?? "";
      // a date or time field's words follow its value (polish.js), also when a redraw is what changed it
      if (window.__showField && (a.type === "date" || a.type === "time")) window.__showField(a);
    }
  }
  // A sheet that is closed is drawn from nothing. Nobody sees it change, and a field in it must not keep what
  // was typed the last time the sheet was open: a balance typed for one account would be waiting under the next.
  const shut = el => { const s = el.closest("#sheet"); return !!s && !s.classList.contains("on"); };
  function fresh(n) { if (n.nodeType === 1 && !reduce.matches) n.classList.add("m-in"); return n; }
  function same(a, b) { return a.nodeType === b.nodeType && a.nodeName === b.nodeName; }
  function morphChildren(old, neu) {
    const oc = [...old.childNodes], nc = [...neu.childNodes];
    if (oc.length !== nc.length) {
      // keep the leading and trailing nodes that match, replace only the middle
      let s = 0; while (s < oc.length && s < nc.length && same(oc[s], nc[s])) { morph(oc[s], nc[s]); s++; }
      let e = 0; while (e < oc.length - s && e < nc.length - s && same(oc[oc.length - 1 - e], nc[nc.length - 1 - e])) { morph(oc[oc.length - 1 - e], nc[nc.length - 1 - e]); e++; }
      const ref = oc[oc.length - e] || null;
      oc.slice(s, oc.length - e).forEach(n => n.remove());
      nc.slice(s, nc.length - e).forEach(n => old.insertBefore(fresh(document.importNode(n, true)), ref));
      return;
    }
    for (let i = 0; i < oc.length; i++) {
      if (same(oc[i], nc[i])) morph(oc[i], nc[i]);
      else old.replaceChild(fresh(document.importNode(nc[i], true)), oc[i]);
    }
  }
  function morph(a, b) {
    if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    syncAttrs(a, b);
    morphChildren(a, b);
  }
  Object.defineProperty(Element.prototype, "innerHTML", {
    configurable: true, get() { return desc.get.call(this); },
    set(html) {
      html = String(html);
      if (!window.__noMorph && this.isConnected && this.firstChild && !/<canvas|<script/i.test(html) && this.matches && (this.matches(SCOPE) || this.closest(SCOPE)) && !shut(this)) {
        const t = document.createElement("template"); desc.set.call(t, html);
        try { morphChildren(this, t.content); return; } catch (e) { /* fall back to a normal redraw */ }
      }
      desc.set.call(this, html);
    }
  });
  // new nodes: drop the class once their fade has run, so a later redraw can't replay it
  document.addEventListener("animationend", e => { if (e.target.classList && e.target.classList.contains("m-in")) e.target.classList.remove("m-in"); }, true);
})();
