// End to end against dev/server.mjs: Sign in with Apple from the app, then a voice note. node dev/tests/tnote.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const B = "http://localhost:8788", raw = "n" + Math.random().toString(36).slice(2), hashed = createHash("sha256").update(raw).digest("hex");
const post = (p, b, h = {}) => fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) });
let r = await post("/api/note", { text: "شريت قهوة بـ18" }); assert.equal(r.status, 401, "note needs sign-in");
const tok = await (await fetch(`${B}/__mint?apple=1&sub=apple-001&nonce=${hashed}&email=a@privaterelay.appleid.com`)).text();
r = await post("/api/auth/apple-app", { token: tok, nonce: "wrong" }); assert.equal(r.status, 401, "wrong nonce refused");
r = await post("/api/auth/apple-app", { token: tok, nonce: raw, name: "علي" }); assert.equal(r.status, 200); const { token, user } = await r.json();
assert.ok(token && user.id); assert.equal(user.name, "علي");
r = await post("/api/note", { text: "شريت قهوة بـ18 وتغديت شاورما", today: "2026-11-28", weekday: "Saturday" }, { authorization: "Bearer " + token });
assert.equal(r.status, 200); const { items } = await r.json();
assert.equal(items[0].kind, "expense"); assert.equal(items[0].amount, 18);
r = await post("/api/auth/apple-app", { token: tok, nonce: raw }); assert.equal((await r.json()).user.id, user.id, "same account on second sign-in");
console.log("note e2e ok");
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
