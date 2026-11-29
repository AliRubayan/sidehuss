/* The iPhone app only. The phone runs this before the page's first line, after setting window.__KEPT
   (ios/Dabbir/Support/Kept.swift). It is not part of the artifact.

   The screens keep what a person logged in the page's own storage, as the approved prototype does. A web view's
   storage is the system's to manage, so the phone keeps a second copy in the app's own files:
   - every save to one of the kept keys is handed to the phone, with the moment it was made;
   - when the app opens, the later of the two copies wins. If the page's storage was emptied, or lost its last
     saves, it is filled again from the phone's copy before the page reads it. If the page's copy is the later
     one, the phone is given it;
   - "امسح كل شي", signing out and deleting the account remove the phone's copy too. */
(function () {
  "use strict";
  var kept = window.__KEPT || {};
  try { delete window.__KEPT; } catch (e) {}
  var bridge = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.dabbir;
  var S;
  try { S = window.localStorage; } catch (e) {}
  if (!bridge || !S) return;

  var KEYS = Object.keys(kept), P = Storage.prototype, set = P.setItem, del = P.removeItem, clear = P.clear;
  var ours = function (k) { return KEYS.indexOf(k) >= 0; };
  // the moment of the last save or removal of a key, as this page knows it
  var stamp = function (k) { try { return +S.getItem(k + ".at") || 0; } catch (e) { return 0; } };

  var wait = {}, timer = 0, last = {}; // last: each key's text as the phone has it (null: it has none)
  function send() {
    clearTimeout(timer); timer = 0;
    var w = wait; wait = {};
    Object.keys(w).forEach(function (k) {
      try { var p = bridge.postMessage({ op: "keep", key: k, at: w[k].at, text: w[k].text }); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    });
  }
  // text: what was saved, or null when the key was removed
  function note(k, text) {
    if (last[k] === text) return; // the page saves again as it opens, with nothing changed: the phone already has this
    last[k] = text;
    var at = Math.max(Date.now(), stamp(k) + 1); // always later than the one before, whatever the clock says
    try { set.call(S, k + ".at", String(at)); } catch (e) {}
    wait[k] = { at: at, text: text };
    if (text === null) send(); // a removal is followed by a reload: tell the phone now
    else if (!timer) timer = setTimeout(send, 300); // a burst of saves is one write
  }

  // 1. the later copy wins (window.__restored: what was filled from the phone's copy this time, for the checks)
  var restored = window.__restored = [];
  KEYS.forEach(function (k) {
    var c = kept[k], at = stamp(k), mine = null;
    try { mine = S.getItem(k); } catch (e) {}
    if (c && (c.at > at || (c.at === at && mine === null))) { try { set.call(S, k, c.text); set.call(S, k + ".at", String(c.at)); restored.push(k); } catch (e) {} last[k] = c.text; }
    else if (c ? at > c.at : mine !== null) note(k, mine);
    else last[k] = mine;
  });

  // 2. from here on, every save and removal reaches the phone
  P.setItem = function (k, v) { try { return set.apply(this, arguments); } finally { if (this === S && ours(String(k))) note(String(k), String(v)); } };
  P.removeItem = function (k) { try { return del.apply(this, arguments); } finally { if (this === S && ours(String(k))) note(String(k), null); } };
  P.clear = function () { try { return clear.apply(this, arguments); } finally { if (this === S) KEYS.forEach(function (k) { note(k, null); }); } };

  // 3. nothing waits once the app leaves the screen (the phone also calls this as it goes to the background)
  function now() { if (timer) send(); }
  window.__keepNow = now;
  document.addEventListener("visibilitychange", function () { if (document.hidden) now(); });
  window.addEventListener("pagehide", now);
})();
