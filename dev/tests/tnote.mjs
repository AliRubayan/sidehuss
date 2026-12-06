// End to end against dev/server.mjs: Sign in with Apple from the app, then a voice note. node dev/tests/tnote.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const B = "http://localhost:8788", raw = "n" + Math.random().toString(36).slice(2), hashed = createHash("sha256").update(raw).digest("hex");
const post = (p, b, h = {}) => fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) });
let r = await post("/api/note", { text: "شريت قهوة بـ18" }); assert.equal(r.status, 401, "note needs sign-in");
const tok = await (await fetch(`${B}/__mint?apple=1&sub=apple-001&nonce=${hashed}&email=a@privaterelay.appleid.com`)).text();
r = await post("/api/auth/apple-app", { token: tok, nonce: "wrong" }); assert.equal(r.status, 401, "wrong nonce refused");
r = await post("/api/auth/apple-app", { token: tok, nonce: raw, name: "علي" }); assert.equal(r.status, 200); const { token, user } = await r.json();
assert.ok(token && user.id);
// the token carried an email and the caller sent a name: the account made by the app holds neither
assert.equal(user.name, undefined, "no name comes back");
r = await fetch(B + "/api/me", { headers: { authorization: "Bearer " + token } }); const kept = (await r.json()).user;
assert.equal(kept.email, null, "no email is kept"); assert.equal(kept.name, null, "no name is kept");
// the app names the provider its person agreed to. The local stand-in is declared as Groq (AI_VENDOR in dev/server.mjs):
// a note for another provider is refused and costs nothing, a note for Groq is sorted
r = await post("/api/note", { text: "شريت قهوة بـ18", ai: "another" }, { authorization: "Bearer " + token });
assert.equal(r.status, 503); assert.equal((await r.json()).code, "ai_vendor", "text is not passed to a provider the person did not agree to");
r = await post("/api/note", { text: "شريت قهوة بـ18 وتغديت شاورما", today: "2026-11-28", weekday: "Saturday", ai: "groq" }, { authorization: "Bearer " + token });
assert.equal(r.status, 200); const { items } = await r.json();
assert.equal(items[0].kind, "expense"); assert.equal(items[0].amount, 18);
r = await post("/api/auth/apple-app", { token: tok, nonce: raw }); assert.equal((await r.json()).user.id, user.id, "same account on second sign-in");
console.log("note e2e ok");
// plans: Free 10 ever (per sign-in, survives account delete), Plus 100 / Pro 300 per paid month, checked on the server
const auth = { authorization: "Bearer " + token }, note = (b = {}) => post("/api/note", { text: "شريت قهوة بـ18", ...b }, auth);
const sub = async q => (await fetch(`${B}/__mintsub?${new URLSearchParams(q)}`)).text();
r = await note(); let j = await r.json(); assert.equal(j.quota.tier, "free"); assert.equal(j.quota.left, 8, "2 of 10 used");
for (let i = 0; i < 8; i++) assert.equal((await note()).status, 200);
r = await note(); j = await r.json(); assert.equal(r.status, 429); assert.equal(j.code, "quota"); assert.equal(j.quota.tier, "free"); assert.equal(j.quota.left, 0);
r = await note({ sub: "forged.jws.value" }); assert.equal(r.status, 429, "a fake purchase doesn't unlock");
const plusJws = await sub({ product: "dabbir.plus.monthly", orig: "p1", start: Date.now() - 864e5 });
r = await note({ sub: plusJws }); j = await r.json(); assert.equal(r.status, 200); assert.equal(j.quota.tier, "plus"); assert.equal(j.quota.limit, 100); assert.equal(j.quota.left, 99);
r = await note({ sub: await sub({ product: "dabbir.plus.monthly", orig: "p1", start: Date.now() - 2 * 864e5, exp: Date.now() - 1000 }) });
assert.equal(r.status, 429, "an expired month falls back to free");
// upgrade to Pro: Apple starts a new period now, so a fresh pool of 300
r = await note({ sub: await sub({ product: "dabbir.pro.monthly", orig: "p1", start: Date.now() }) }); j = await r.json();
assert.equal(j.quota.tier, "pro"); assert.equal(j.quota.left, 299);
// each paid period has its own pool, keyed by the purchase and its start date
r = await post("/api/note", { text: "x", sub: plusJws }, auth); assert.equal((await r.json()).quota.left, 98, "same Plus period keeps counting");
// delete the account and sign in again with the same Apple ID: free notes don't come back
r = await fetch(B + "/api/account", { method: "DELETE", headers: auth }); assert.ok(r.status < 300, "account deleted " + r.status);
const n2 = "n" + Math.random().toString(36).slice(2), tok2 = await (await fetch(`${B}/__mint?apple=1&sub=apple-001&nonce=${createHash("sha256").update(n2).digest("hex")}&email=a@privaterelay.appleid.com`)).text();
const again = await (await post("/api/auth/apple-app", { token: tok2, nonce: n2 })).json();
r = await post("/api/note", { text: "x" }, { authorization: "Bearer " + again.token }); assert.equal(r.status, 429, "free notes stay used after re-making the account");
console.log("plans ok");
// test builds: no sign-in, per-install header, capped
r = await post("/api/note", { text: "شريت قهوة بـ18" }, { "x-dabbir-demo": "install-1" }); assert.equal(r.status, 200, "demo note ok");
assert.equal((await r.json()).items[0].kind, "expense");
for (let i = 0; i < 40; i++) await post("/api/note", { text: "x" }, { "x-dabbir-demo": "install-2" });
r = await post("/api/note", { text: "x" }, { "x-dabbir-demo": "install-2" }); assert.equal(r.status, 429, "per-install demo cap");
console.log("demo ok");
// shop names only -> categories (the statement itself is read on the phone)
r = await post("/api/merchants", { names: ["HUNGERSTATION 1234", "PANDA", "شي غريب"] }, { "x-dabbir-demo": "install-3" });
assert.equal(r.status, 200); const mc = (await r.json()).cats;
assert.ok(mc["HUNGERSTATION"] && mc["PANDA"], "digits stripped, names categorised");
r = await post("/api/merchants", { names: ["x"] }); assert.equal(r.status, 401, "merchants needs sign-in or test build");
r = await post("/api/statement", { text: "x" }); assert.equal(r.status, 404, "raw statements are no longer accepted");
console.log("merchants ok");
