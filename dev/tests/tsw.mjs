// The old web app's offline copy (public/sw.js): node dev/tests/tsw.mjs (no network)
// Opening the app keeps a copy of it for when there is no network. Opening another page of the site (privacy, terms,
// Dabbir's pages) must not replace that copy, and neither must an answer that failed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const code = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
const run = async ({ path, mode = "navigate", answer, offline = false, kept = "the app" }) => {
  const store = new Map([["./index.html", kept]]), on = {};
  const caches = { open: async () => ({ put: async (k, v) => { store.set(typeof k === "string" ? k : k.url, v.body); }, addAll: async () => {} }), match: async k => { const v = store.get(typeof k === "string" ? k : k.url); return v === undefined ? undefined : { body: v, cached: true }; }, keys: async () => [], delete: async () => true };
  const fetched = [];
  const fetch = async req => { fetched.push(req.url); if (offline) throw new Error("offline"); return { ok: answer.ok, body: answer.body, clone() { return this; } }; };
  const self = { addEventListener: (n, f) => { on[n] = f; }, skipWaiting() {}, clients: { claim() {} }, registration: {} };
  new Function("self", "caches", "fetch", "location", code)(self, caches, fetch, { origin: "https://app.test" });
  let reply; const e = { request: { url: "https://app.test" + path, method: "GET", mode }, respondWith(p) { reply = p; } };
  on.fetch(e);
  const got = reply === undefined ? undefined : await reply;
  await new Promise(r => setTimeout(r, 5)); // the copy is written after the answer goes
  return { handled: reply !== undefined, got: got && got.body, kept: store.get("./index.html"), fetched };
};

let r = await run({ path: "/", answer: { ok: true, body: "the app, newer" } });
assert.deepEqual([r.handled, r.got, r.kept], [true, "the app, newer", "the app, newer"], "opening the app keeps its newest copy");
r = await run({ path: "/index.html", answer: { ok: true, body: "the app, newer" } });
assert.equal(r.kept, "the app, newer", "by its file name too");
r = await run({ path: "/", offline: true });
assert.deepEqual([r.handled, r.got], [true, "the app"], "no network: the app opens from its copy");
r = await run({ path: "/", answer: { ok: false, body: "error page" } });
assert.deepEqual([r.got, r.kept], ["error page", "the app"], "an answer that failed is shown, and is not kept as the app");
for (const path of ["/dabbir/privacy", "/dabbir/terms", "/dabbir/support", "/privacy.html", "/terms.html"]) {
  r = await run({ path, answer: { ok: true, body: "another page" } });
  assert.deepEqual([r.handled, r.kept, r.fetched.length], [false, "the app", 0], path + ": left to the browser, and the app's copy is untouched");
}
r = await run({ path: "/api/me", answer: { ok: true, body: "{}" } });
assert.equal(r.handled, false, "the API is never answered from here");
r = await run({ path: "/icons/icon-192.png", mode: "no-cors", answer: { ok: true, body: "png" } });
assert.deepEqual([r.handled, r.got, r.kept], [true, "png", "the app"], "a static file is still fetched and kept under its own name");
console.log("tsw ok");
