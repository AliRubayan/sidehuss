// Apple is told to forget a sign-in when its account is deleted: node dev/tests/trevoke.mjs  (no server needed)
// lib/applerevoke.js. This runs the API against a real SQLite database made from migrations/, with a stand-in for
// Apple's two endpoints that checks every field it is sent, as Apple's pages describe them (the client secret's
// signature included), and reads what is left in the database.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash, generateKeyPairSync, createVerify } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const REPO = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const sq = new DatabaseSync(":memory:");
for (const f of fs.readdirSync(REPO + "/migrations").sort()) sq.exec(fs.readFileSync(REPO + "/migrations/" + f, "utf8"));
const st = (sql, a = []) => ({ bind: (...x) => st(sql, x.map(v => v === undefined ? null : v)), first: async () => sq.prepare(sql).get(...a) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...a) }), run: async () => { sq.prepare(sql).run(...a); return {}; } });
const DB = { prepare: s => st(s), batch: async list => { for (const p of list) await p.run(); return []; } };
const KV = { get: async () => null, put: async () => {}, delete: async () => {} };

// the developer account's key, as its .p8 file holds it
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const P8 = privateKey.export({ type: "pkcs8", format: "pem" });
const KEYS = { APPLE_TEAM_ID: "DEF123GHIJ", APPLE_KEY_ID: "ABC123DEFG", APPLE_SIWA_KEY: P8 };
const SUB = "000123.abcdef0123456789.0456", CODE = "c0a1b2c3d4e5f6.0.rrxy.AbCdEfGhIjKlMnOp_-12", REFRESH = "r.refresh-token-from-apple", ACCESS = "a.access-token-from-apple";
const b64u = s => Buffer.from(s).toString("base64url"), idToken = sub => b64u('{"alg":"RS256"}') + "." + b64u(JSON.stringify({ iss: "https://appleid.apple.com", sub })) + ".sig";

// Apple, standing in: /auth/token and /auth/revoke. Each call's fields are checked here.
let apple = [], mode = "ok";
const secretOk = (jwt, at) => { const [h, p, s] = jwt.split("."), head = JSON.parse(Buffer.from(h, "base64url")), c = JSON.parse(Buffer.from(p, "base64url"));
  assert.deepEqual(head, { alg: "ES256", kid: "ABC123DEFG" }, "the secret's header: ES256 and the key's id");
  assert.equal(c.iss, "DEF123GHIJ", "issued by the team"); assert.equal(c.aud, "https://appleid.apple.com"); assert.equal(c.sub, "com.dabbir.app", "for the app's own id");
  assert.ok(Math.abs(c.iat - at / 1000) < 60, "issued now"); assert.ok(c.exp > c.iat && c.exp - c.iat <= 15777000, "ends within what Apple allows");
  assert.ok(c.exp - c.iat <= 600, "and is short-lived");
  const v = createVerify("SHA256"); v.update(h + "." + p);
  assert.ok(v.verify({ key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")), "signed with the developer account's key"); };
globalThis.fetch = async (url, init) => { const u = new URL(String(url)); assert.equal(u.origin, "https://appleid.apple.com", "nothing but Apple is called: " + u.origin);
  assert.equal(init.method, "POST"); assert.equal(init.headers["content-type"], "application/x-www-form-urlencoded");
  const f = Object.fromEntries(new URLSearchParams(init.body)); apple.push(u.pathname);
  assert.equal(f.client_id, "com.dabbir.app"); secretOk(f.client_secret, Date.now());
  if (mode === "down") throw new Error("network");
  if (u.pathname === "/auth/token") { assert.equal(f.grant_type, "authorization_code"); assert.equal(f.code, CODE); assert.ok(!("redirect_uri" in f), "an app sends no redirect address");
    if (mode === "badcode") return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
    return new Response(JSON.stringify({ access_token: ACCESS, token_type: "Bearer", expires_in: 3600, ...(mode === "accessonly" ? {} : { refresh_token: REFRESH }), id_token: idToken(mode === "other" ? "000999.someone-else.0001" : SUB) })); }
  if (u.pathname === "/auth/revoke") { assert.equal(f.token, mode === "accessonly" ? ACCESS : REFRESH); assert.equal(f.token_type_hint, mode === "accessonly" ? "access_token" : "refresh_token");
    return new Response(null, { status: mode === "refused" ? 400 : 200 }); }
  throw new Error("unexpected path " + u.pathname); };

const { onRequest } = await import(REPO + "/functions/api/[[path]].js");
let seq = 0;
const signIn = (provider = "apple", sub = SUB) => { const id = "u" + (++seq), tok = "t".repeat(24) + seq, now = Date.now();
  sq.prepare("INSERT INTO users (id, provider, sub, email, name, created, last_seen) VALUES (?,?,?,?,?,?,?)").run(id, provider, sub, null, null, now, now);
  sq.prepare("INSERT INTO sessions (hash, user_id, created, expires, ua) VALUES (?,?,?,?,?)").run(createHash("sha256").update(tok).digest("hex"), id, now, now + 864e5, "");
  return tok; };
const del = async (env, tok, code) => { apple = [];
  const r = await onRequest({ env: { DB, KV, ADMIN_KEY: "one-secret", ...env }, params: { path: ["account"] }, request: new Request("https://app.invalid/api/account", { method: "DELETE",
    headers: { authorization: "Bearer " + tok, "cf-connecting-ip": "203.0.113.7", ...(code === undefined ? {} : { "x-apple-code": code }) } }) });
  return { status: r.status, ...(await r.json()), apple: [...apple], users: sq.prepare("SELECT COUNT(*) n FROM users").get().n, sessions: sq.prepare("SELECT COUNT(*) n FROM sessions").get().n }; };
const gone = (r, why) => { assert.equal(r.status, 200, why + " " + JSON.stringify(r)); assert.equal(r.ok, true); assert.equal(r.users, 0, why + ": the account is deleted"); assert.equal(r.sessions, 0, why + ": and its sessions"); };
// nothing of Apple's is anywhere in the database
const nothingKept = () => { for (const t of sq.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) for (const row of sq.prepare(`SELECT * FROM ${t.name}`).all())
  for (const v of Object.values(row)) assert.ok(!String(v).includes(REFRESH) && !String(v).includes(ACCESS) && !String(v).includes(CODE), "Apple's code or token kept in " + t.name); };

// 1. the key is set and the phone sent a fresh code: validated, revoked, and nothing kept
mode = "ok"; let r = await del(KEYS, signIn(), CODE);
gone(r, "revoked"); assert.equal(r.revoked, true, "Apple confirmed"); assert.deepEqual(r.apple, ["/auth/token", "/auth/revoke"], "the code is validated, then its token revoked"); nothingKept();

// 2. Apple gave an access token and no refresh token: that one is revoked
mode = "accessonly"; r = await del(KEYS, signIn(), CODE); gone(r, "access only"); assert.equal(r.revoked, true); assert.deepEqual(r.apple, ["/auth/token", "/auth/revoke"]);

// 3. no key on the server yet (the developer account is not there): Apple is not called, the account still goes
mode = "ok"; r = await del({}, signIn(), CODE); gone(r, "no key"); assert.equal(r.revoked, false, "and the app is told it was not revoked"); assert.deepEqual(r.apple, []);
r = await del({ ...KEYS, APPLE_SIWA_KEY: "" }, signIn(), CODE); gone(r, "half a key"); assert.equal(r.revoked, false); assert.deepEqual(r.apple, []);

// 4. the person closed Apple's sheet, so there is no code: the account still goes
r = await del(KEYS, signIn()); gone(r, "no code"); assert.equal(r.revoked, false); assert.deepEqual(r.apple, []);
for (const bad of ["", "short", "has spaces in it 0123456789", "x".repeat(1100), "<script>0123456789"]) { r = await del(KEYS, signIn(), bad); gone(r, "a code that is not one"); assert.equal(r.revoked, false); assert.deepEqual(r.apple, [], "not sent to Apple: " + bad.slice(0, 20)); }

// 5. Apple refuses the code (used, or older than five minutes): no revoke, the account still goes
mode = "badcode"; r = await del(KEYS, signIn(), CODE); gone(r, "refused code"); assert.equal(r.revoked, false); assert.deepEqual(r.apple, ["/auth/token"]);

// 6. the code is another Apple account's sign-in: that sign-in is left alone
mode = "other"; r = await del(KEYS, signIn(), CODE); gone(r, "another sign-in"); assert.equal(r.revoked, false); assert.deepEqual(r.apple, ["/auth/token"], "nothing of theirs is revoked");

// 7. Apple refuses the revoke, or cannot be reached: the account still goes, and the answer is honest
mode = "refused"; r = await del(KEYS, signIn(), CODE); gone(r, "revoke refused"); assert.equal(r.revoked, false);
mode = "down"; r = await del(KEYS, signIn(), CODE); gone(r, "Apple unreachable"); assert.equal(r.revoked, false);

// 8. a key that is not a key does not stop a deletion either
mode = "ok"; r = await del({ ...KEYS, APPLE_SIWA_KEY: "not a key" }, signIn(), CODE); gone(r, "a broken key"); assert.equal(r.revoked, false); assert.deepEqual(r.apple, []);
// the key as a secret store may hand it over: one line, with \n written out
r = await del({ ...KEYS, APPLE_SIWA_KEY: P8.replace(/\n/g, "\\n") }, signIn(), CODE); gone(r, "a key on one line"); assert.equal(r.revoked, true);

// 9. an account from the web app's Google sign-in: Apple has nothing to do with it
r = await del(KEYS, signIn("google", "g-1029384756"), CODE); gone(r, "google"); assert.equal(r.revoked, false); assert.deepEqual(r.apple, []);
nothingKept();

console.log("revoke ok: deleting an account made with Apple tells Apple to forget the sign-in, keeps nothing of Apple's, and never waits on it");
