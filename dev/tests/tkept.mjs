// What stays after an account is deleted, and for how long: node dev/tests/tkept.mjs  (no server needed)
// One thing stays: the count of free notes, under a hash of the sign-in, for 12 months, so that deleting the account
// and making it again does not give the free notes twice. This runs the API and the scheduled worker against a real
// SQLite database made from migrations/, with a stand-in for the AI, and reads the table.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const REPO = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const sq = new DatabaseSync(":memory:");
for (const f of fs.readdirSync(REPO + "/migrations").sort()) sq.exec(fs.readFileSync(REPO + "/migrations/" + f, "utf8"));
const st = (sql, a = []) => ({ bind: (...x) => st(sql, x.map(v => v === undefined ? null : v)), first: async () => sq.prepare(sql).get(...a) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...a) }), run: async () => { sq.prepare(sql).run(...a); return {}; } });
const DB = { prepare: s => st(s), batch: async list => { for (const p of list) await p.run(); return []; } };
const KV = { get: async () => null, put: async () => {}, delete: async () => {} };

let asked = 0;
globalThis.fetch = async () => { asked++; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ items: [] }) } }] }), { headers: { "content-type": "application/json" } }); };
const { onRequest } = await import(REPO + "/functions/api/[[path]].js");
const cron = (await import(REPO + "/cron-worker/worker.js")).default;
const env = { DB, KV, AI_KEY: "g", ADMIN_KEY: "one-secret" };

const SUB = "000123.abcdef0123456789.0456", NAME_IN_KEY = /apple|000123|abcdef/i;
let seq = 0;
// Signing in: the account row and a session, as lib/auth.js makes them. The same Apple sign-in every time.
const signIn = () => { const id = "u" + (++seq), tok = "t".repeat(24) + seq, now = Date.now();
  sq.prepare("INSERT INTO users (id, provider, sub, email, name, created, last_seen) VALUES (?,?,?,?,?,?,?)").run(id, "apple", SUB, null, null, now, now);
  sq.prepare("INSERT INTO sessions (hash, user_id, created, expires, ua) VALUES (?,?,?,?,?)").run(createHash("sha256").update(tok).digest("hex"), id, now, now + 864e5, "t");
  return tok; };
const call = async (method, path, tok, body) => { const r = await onRequest({ env, params: { path: path.split("/") }, request: new Request("https://app.invalid/api/" + path, { method,
  headers: { "content-type": "application/json", authorization: "Bearer " + tok, "cf-connecting-ip": "203.0.113.7" }, body: body ? JSON.stringify(body) : undefined }) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const note = tok => call("POST", "note", tok, { text: "تغديت كبسة دجاج", today: "2026-12-06", weekday: "Sunday", ai: "groq" });
const free = () => sq.prepare("SELECT k, n, exp FROM rate WHERE k LIKE 'free:%'").all();
const DAY = 864e5, YEAR = 365 * DAY, near = (a, b) => Math.abs(a - b) < 60e3;

// 1. three free notes: one row, a hash and a number, and it lasts as long as the account does
let tok = signIn(), r;
for (let i = 1; i <= 3; i++) { r = await note(tok); assert.equal(r.status, 200, "note " + i + " " + JSON.stringify(r)); assert.equal(r.quota.used, i); }
let rows = free();
assert.equal(rows.length, 1, "one counter for the sign-in");
assert.ok(/^free:[0-9a-f]{64}$/.test(rows[0].k) && !NAME_IN_KEY.test(rows[0].k), "a hash, never the sign-in itself: " + rows[0].k);
assert.equal(rows[0].n, 3); assert.ok(rows[0].exp > Date.now() + 40 * YEAR, "no end date while the account lives");

// 2. the account is deleted: the person's rows go, the count stays with an end date 12 months away
r = await call("DELETE", "account", tok); assert.equal(r.status, 200, JSON.stringify(r));
assert.equal(sq.prepare("SELECT COUNT(*) n FROM users").get().n, 0, "the account is gone");
assert.equal(sq.prepare("SELECT COUNT(*) n FROM sessions").get().n, 0, "and its sessions");
rows = free(); assert.equal(rows.length, 1); assert.equal(rows[0].n, 3, "the count is kept");
assert.ok(near(rows[0].exp, Date.now() + YEAR), "for 12 months: " + Math.round((rows[0].exp - Date.now()) / DAY) + " days");
assert.equal((await note(tok)).status, 401, "the deleted account's session opens nothing");

// 3. back within the 12 months: the free notes are not given twice, and the end date comes off again
tok = signIn(); r = await note(tok);
assert.equal(r.status, 200); assert.equal(r.quota.used, 4, "the count goes on from where it was");
rows = free(); assert.equal(rows.length, 1); assert.equal(rows[0].n, 4); assert.ok(rows[0].exp > Date.now() + 40 * YEAR, "the account lives again, so no end date");

// 4. the same for someone whose free notes were all used: asking is enough to take the end date off
await call("DELETE", "account", tok); assert.ok(near(free()[0].exp, Date.now() + YEAR));
sq.prepare("UPDATE rate SET n = 10 WHERE k LIKE 'free:%'").run();
tok = signIn(); asked = 0; r = await note(tok);
assert.equal(r.status, 429); assert.equal(r.code, "quota", "used up stays used up"); assert.equal(asked, 0, "and the AI is not called");
assert.ok(free()[0].exp > Date.now() + 40 * YEAR, "no end date for a living account, used up or not");

// 5. deleted, and the 12 months pass: the count is nothing from that moment, before anything clears it away
await call("DELETE", "account", tok);
sq.prepare("UPDATE rate SET exp = ? WHERE k LIKE 'free:%'").run(Date.now() - 1000); // as if the 12 months had gone by
tok = signIn(); r = await note(tok);
assert.equal(r.status, 200, JSON.stringify(r)); assert.equal(r.quota.used, 1, "a new start after 12 months");
rows = free(); assert.equal(rows.length, 1); assert.equal(rows[0].n, 1, "the old number is not counted on"); assert.ok(rows[0].exp > Date.now() + 40 * YEAR);

// 6. the scheduled worker deletes what has passed its time, once a day, whether or not anyone calls the API
await call("DELETE", "account", tok);
sq.prepare("UPDATE rate SET exp = ? WHERE k LIKE 'free:%'").run(Date.now() - 1000);
sq.prepare("INSERT INTO rate (k, n, exp) VALUES ('pool:1000000123:1796000000000', 40, ?)").run(Date.now() - 5000); // a paid month that ended
sq.prepare("INSERT INTO rate (k, n, exp) VALUES ('pool:1000000456:1798000000000', 7, ?)").run(Date.now() + 20 * DAY); // one that is running
const run = at => new Promise(done => cron.scheduled({ scheduledTime: at }, { KV, DB }, { waitUntil: p => p.then(done) }));
await run(Date.UTC(2026, 11, 7, 13, 30));
assert.equal(sq.prepare("SELECT COUNT(*) n FROM rate WHERE exp < ?").get(Date.now()).n >= 2, true, "at any other minute it leaves the table alone");
await run(Date.UTC(2026, 11, 7, 0, 7));
assert.equal(sq.prepare("SELECT COUNT(*) n FROM rate WHERE exp < ?").get(Date.now()).n, 0, "at 00:07 UTC everything past its time is deleted");
assert.equal(free().length, 0, "the deleted account's count with it");
assert.equal(sq.prepare("SELECT n FROM rate WHERE k = 'pool:1000000456:1798000000000'").get().n, 7, "what is still running is kept");

console.log("kept ok: after an account is deleted only the free-notes count stays, for 12 months, then it is deleted");
