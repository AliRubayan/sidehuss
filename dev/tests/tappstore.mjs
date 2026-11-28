// App Store purchase check, with a fake Apple-like chain (dev/tests/fixtures/appstore). node dev/tests/tappstore.mjs
import { readFileSync } from "node:fs";
import { createHash, createPrivateKey, sign } from "node:crypto";
import { verifyTransaction, APPLE_ROOT_G3 } from "../../lib/appstore.js";

const F = new URL("./fixtures/appstore/", import.meta.url);
const pemB64 = f => readFileSync(new URL(f, F), "utf8").replace(/-----[^-]+-----|\s/g, "");
const der = f => Buffer.from(pemB64(f), "base64");
const ROOT = createHash("sha256").update(der("root.pem")).digest("hex");
const u = b => Buffer.from(b).toString("base64url");
const now = Date.now(), DAY = 864e5;

function jws(body, { keyFile = "leaf.p8", chain = ["leaf.pem", "int.pem", "root.pem"], alg = "ES256" } = {}) {
  const head = u(JSON.stringify({ alg, x5c: chain.map(pemB64) }));
  const pay = u(JSON.stringify(body));
  const sig = sign("sha256", Buffer.from(head + "." + pay), { key: createPrivateKey(readFileSync(new URL(keyFile, F))), dsaEncoding: "ieee-p1363" });
  return head + "." + pay + "." + u(sig);
}
const tx = o => ({ bundleId: "com.dabbir.app", productId: "dabbir.plus.monthly", originalTransactionId: "1000", transactionId: "1001",
  purchaseDate: now - 3 * DAY, expiresDate: now + 27 * DAY, signedDate: now, ...o });
const check = (j, o = {}) => verifyTransaction(j, { bundleId: "com.dabbir.app", root: ROOT, now, ...o });

let fails = 0;
const t = (name, ok) => { if (!ok) { fails++; console.log("FAIL", name); } };

const plus = await check(jws(tx()));
t("plus is read", plus && plus.tier === "plus" && plus.notes === 100 && plus.original === "1000" && plus.start === now - 3 * DAY);
const pro = await check(jws(tx({ productId: "dabbir.pro.monthly" })));
t("pro is read", pro && pro.tier === "pro" && pro.notes === 300);
t("expired", (await check(jws(tx({ expiresDate: now - 1 })))) === null);
t("revoked (refund)", (await check(jws(tx({ revocationDate: now - DAY })))) === null);
t("other app", (await check(jws(tx({ bundleId: "com.other.app" })))) === null);
t("unknown product", (await check(jws(tx({ productId: "dabbir.gold" })))) === null);
t("signed with another key", (await check(jws(tx(), { keyFile: "other.p8" }))) === null);
t("chain not from Apple root", (await check(jws(tx()), { root: APPLE_ROOT_G3 })) === null);
t("chain out of order", (await check(jws(tx(), { chain: ["leaf.pem", "root.pem", "int.pem"] }))) === null);
t("short chain", (await check(jws(tx(), { chain: ["leaf.pem", "int.pem"] }))) === null);
t("alg none", (await check(jws(tx(), { alg: "none" }))) === null);
const [h, , s] = jws(tx()).split(".");
t("body changed after signing", (await check(h + "." + u(JSON.stringify(tx({ productId: "dabbir.pro.monthly" }))) + "." + s)) === null);
t("signed before the certificate existed", (await check(jws(tx({ signedDate: now - 30 * DAY })))) === null);
t("garbage", (await check("a.b.c")) === null && (await check("")) === null && (await check(null)) === null);

if (fails) { console.log(fails + " failed"); process.exit(1); }
console.log("appstore ok: 14 checks");
