// Checks an App Store purchase on the server, so the plan limits can't be faked from the phone.
// The app sends StoreKit 2's `Transaction.jwsRepresentation`. Apple signs it with a leaf certificate
// whose chain ends at Apple Root CA - G3. We check the chain, the signature, the app and the dates.
// No network, no keys from Apple needed. Test: node dev/tests/tappstore.mjs

// SHA-256 of Apple Root CA - G3 (support.apple.com/126047)
export const APPLE_ROOT_G3 = "63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179";
const LEAF_OID = "06 0a 2a 86 48 86 f7 63 64 06 0b 01";   // 1.2.840.113635.100.6.11.1 (App Store receipt signing)
const INTER_OID = "06 0a 2a 86 48 86 f7 63 64 06 02 01";  // 1.2.840.113635.100.6.2.1 (WWDR intermediate)

/** Plans, highest first. Pro is level 1 in the App Store group, Plus level 2. */
export const PLANS = {
  "dabbir.pro.monthly": { tier: "pro", notes: 300 },
  "dabbir.plus.monthly": { tier: "plus", notes: 100 },
};

const b64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = u => [...u].map(b => b.toString(16).padStart(2, "0")).join("");
const fromHex = h => Uint8Array.from(h.split(" ").map(x => parseInt(x, 16)));
const has = (hay, needle) => { outer: for (let i = 0; i + needle.length <= hay.length; i++) { for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer; return true; } return false; };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// minimal DER: one TLV at `at` -> { tag, start (of value), end, raw (whole TLV) }
function tlv(u, at) {
  const tag = u[at]; let len = u[at + 1], p = at + 2;
  if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = len * 256 + u[p++]; }
  if (p + len > u.length) throw new Error("der");
  return { tag, start: p, end: p + len, raw: u.subarray(at, p + len) };
}
function kids(u, node) { const out = []; for (let p = node.start; p < node.end;) { const k = tlv(u, p); out.push(k); p = k.end; } return out; }
const oidHex = (u, node) => hex(u.subarray(node.start, node.end));
const CURVES = { "2a8648ce3d030107": ["P-256", 32], "2b81040022": ["P-384", 48] };
const HASH = { "2a8648ce3d040302": "SHA-256", "2a8648ce3d040303": "SHA-384" };

function time(u, n) {
  const s = new TextDecoder().decode(u.subarray(n.start, n.end));
  const full = n.tag === 0x17 ? (+s.slice(0, 2) < 50 ? "20" : "19") + s : s; // UTCTime has a 2-digit year
  return Date.UTC(+full.slice(0, 4), +full.slice(4, 6) - 1, +full.slice(6, 8), +full.slice(8, 10), +full.slice(10, 12), +full.slice(12, 14));
}

function parseCert(der) {
  const cert = tlv(der, 0), [tbs, alg, sig] = kids(der, cert);
  const t = kids(der, tbs), o = t[0].tag === 0xa0 ? 1 : 0;
  const issuer = t[o + 2], validity = kids(der, t[o + 3]), subject = t[o + 4], spki = t[o + 5];
  const curve = CURVES[oidHex(der, kids(der, kids(der, spki)[0])[1])];
  return { der, tbs: tbs.raw, hash: HASH[oidHex(der, kids(der, alg)[0])], sig: der.subarray(sig.start + 1, sig.end),
    issuer: issuer.raw, subject: subject.raw, spki: spki.raw, curve, from: time(der, validity[0]), to: time(der, validity[1]) };
}

// ECDSA signature in DER (r, s) -> the raw r||s WebCrypto wants
function rawSig(der, size) {
  const seq = tlv(der, 0), [r, s] = kids(der, seq), fix = x => { let v = der.subarray(x.start, x.end); while (v.length > size && v[0] === 0) v = v.subarray(1); const o = new Uint8Array(size); o.set(v, size - v.length); return o; };
  const out = new Uint8Array(size * 2); out.set(fix(r)); out.set(fix(s), size); return out;
}
const key = c => crypto.subtle.importKey("spki", c.spki, { name: "ECDSA", namedCurve: c.curve[0] }, false, ["verify"]);
async function signedBy(child, parent) {
  if (!same(child.issuer, parent.subject) || !child.hash || !parent.curve) return false;
  return crypto.subtle.verify({ name: "ECDSA", hash: child.hash }, await key(parent), rawSig(child.sig, parent.curve[1]), child.tbs);
}

/**
 * The plan behind a signed transaction, or null when it is not a real, current purchase of this app.
 * -> { tier, notes, product, original, start, expires }
 */
export async function verifyTransaction(jws, { bundleId, now = Date.now(), root = APPLE_ROOT_G3 } = {}) {
  try {
    const parts = String(jws || "").split(".");
    if (parts.length !== 3) return null;
    const head = JSON.parse(new TextDecoder().decode(b64u(parts[0])));
    if (head.alg !== "ES256" || !Array.isArray(head.x5c) || head.x5c.length !== 3) return null;
    const [leaf, inter, top] = head.x5c.map(c => parseCert(b64(c)));
    if (hex(new Uint8Array(await crypto.subtle.digest("SHA-256", top.der))) !== root) return null;
    if (!has(leaf.der, fromHex(LEAF_OID)) || !has(inter.der, fromHex(INTER_OID))) return null;
    if (!(await signedBy(top, top)) || !(await signedBy(inter, top)) || !(await signedBy(leaf, inter))) return null;
    if (!leaf.curve || leaf.curve[0] !== "P-256") return null;
    const body = JSON.parse(new TextDecoder().decode(b64u(parts[1])));
    const at = +body.signedDate || now; // Apple: the chain must be valid when the transaction was signed
    if ([leaf, inter, top].some(c => at < c.from || at > c.to)) return null;
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, await key(leaf), b64u(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
    if (!ok) return null;
    const plan = PLANS[body.productId];
    if (!plan || body.bundleId !== bundleId || body.revocationDate) return null;
    if (!(+body.expiresDate > now)) return null;
    return { ...plan, product: body.productId, original: String(body.originalTransactionId), start: +body.purchaseDate, expires: +body.expiresDate };
  } catch { return null; }
}
