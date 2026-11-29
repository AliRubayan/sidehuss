// The daily counters never hold a caller's address: node dev/tests/trate.mjs  (no server needed)
// A count is kept under a keyed hash (rateKey in functions/api/[[path]].js). This calls the API itself with a
// stand-in database and reads what was written to it.
import assert from "node:assert/strict";
import { onRequest } from "../../functions/api/[[path]].js";

const rows = new Map(), kvStore = new Map();
const DB = { prepare: sql => ({ bind: (...a) => ({
  first: async () => { if (/INSERT INTO rate/.test(sql)) { const n = (rows.get(a[0]) || 0) + 1; rows.set(a[0], n); return { n }; } return null; },
  run: async () => ({}), all: async () => ({ results: [] }) }) }) };
const KV = { get: async k => kvStore.get(k) ?? null, put: async (k, v) => { kvStore.set(k, v); } };
const feedback = (env, ip) => onRequest({ env, params: { path: ["feedback"] }, request: new Request("https://app.invalid/api/feedback", { method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify({ text: "ملاحظة للتجربة", kind: "idea" }) }) });

const A = "203.0.113.7", B = "2001:db8::17", env = { DB, KV, ADMIN_KEY: "one-secret" };
let r = await feedback(env, A); assert.equal(r.status, 200, "a note to us is taken");
r = await feedback(env, A); assert.equal(r.status, 200);
r = await feedback(env, B); assert.equal(r.status, 200);
const keys = [...rows.keys()];
assert.equal(keys.length, 2, "one counter for each caller: " + keys.join(" "));
assert.deepEqual([...rows.values()].sort(), [1, 2], "the same caller counts on under the same key");
for (const k of [...keys, ...kvStore.keys(), ...kvStore.values()]) { assert.ok(!k.includes(A) && !k.includes(B) && !k.includes("203.0") && !k.includes("2001:"), "no address in what is kept: " + k); }
assert.ok(keys.every(k => /^feedback:\d{4}-\d\d-\d\d:[0-9a-f]{32}$/.test(k)), "bucket, day and a hash, nothing else: " + keys.join(" "));

// another secret, other keys: a hash cannot be found again by someone who does not hold the server's secret
const before = new Set(keys); rows.clear();
await feedback({ DB, KV, ADMIN_KEY: "another-secret" }, A);
assert.ok(![...rows.keys()].some(k => before.has(k)), "the key depends on the server's secret");

// the limit still holds: 20 notes to us a day from one caller, then no more
rows.clear();
for (let i = 0; i < 20; i++) assert.equal((await feedback(env, A)).status, 200, "note " + (i + 1));
assert.equal((await feedback(env, A)).status, 429, "the twenty-first is refused");
assert.equal((await feedback(env, B)).status, 200, "another caller is not");

// without a database the counter lives in KV, under a hash as well
kvStore.clear();
r = await feedback({ KV, ADMIN_KEY: "one-secret" }, A); assert.equal(r.status, 200);
const kvKeys = [...kvStore.keys()].filter(k => k.startsWith("rl:"));
assert.equal(kvKeys.length, 1); assert.ok(/^rl:feedback:\d{4}-\d\d-\d\d:[0-9a-f]{32}$/.test(kvKeys[0]) && !kvKeys[0].includes(A), kvKeys[0]);
console.log("rate keys ok: no caller's address is kept");
