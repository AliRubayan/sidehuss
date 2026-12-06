// Telling Apple to forget a sign-in when its account is deleted.
// Apple asks this of every app that uses Sign in with Apple (App Review 5.1.1(v), technote TN3194): revoke the
// person's tokens with the Sign in with Apple REST API as the account goes.
//
// Dabbir stores nothing of Apple's but the person's id. So at the moment of deletion the phone asks Apple for a
// fresh authorization code and sends it with the request. The server validates the code (Apple answers with a
// refresh token), revokes that token at once, and keeps neither. Apple's own page on the revoke endpoint describes
// this path: "If you don't have either token for the user, you can generate tokens when validating an authorization
// code."
//
// It needs the Sign in with Apple key of the Apple developer account, as three secrets:
//   APPLE_TEAM_ID   the 10-character Team ID
//   APPLE_KEY_ID    the 10-character id of the key
//   APPLE_SIWA_KEY  the text of the key's .p8 file
// Without them, without a code (the person closed Apple's sheet), or when Apple refuses, the account is deleted all
// the same and the answer says the sign-in was not revoked, so the app can tell the person how to remove it by hand
// (Apple's fallback in TN3194).
const APPLE = "https://appleid.apple.com";
const enc = new TextEncoder();
const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const clientId = env => env.APP_BUNDLE_ID || "com.dabbir.app";

export const appleKeySet = env => !!(env && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_SIWA_KEY);

/** The client secret Apple asks for with each call: a token signed with the developer account's key (ES256), good
    for five minutes. Apple allows up to six months; nothing here needs more than the two calls that follow. */
export async function appleClientSecret(env, now = Date.now()) {
  const pem = String(env.APPLE_SIWA_KEY).replace(/\\n/g, "\n");
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const iat = Math.floor(now / 1000), part = o => b64u(enc.encode(JSON.stringify(o)));
  const signed = part({ alg: "ES256", kid: String(env.APPLE_KEY_ID).trim() }) + "." +
    part({ iss: String(env.APPLE_TEAM_ID).trim(), iat, exp: iat + 300, aud: APPLE, sub: clientId(env) });
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(signed)));
  return signed + "." + b64u(sig);
}

/** Whose sign-in a code was, as Apple says in the identity token it returns with the tokens. It came from Apple
    over TLS in answer to our own call, so it is read, not verified again. */
function whose(idToken) {
  try { return JSON.parse(atob(String(idToken).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub || null; } catch (e) { return null; }
}

/** -> true when Apple confirmed the revoke. `sub` is the account's own Apple id: a code from any other sign-in is
    left alone. Never throws and never waits long: deleting the account does not depend on Apple. */
export async function appleRevoke(env, code, sub) {
  if (!appleKeySet(env) || !code || !sub) return false;
  try {
    const client_id = clientId(env), client_secret = await appleClientSecret(env);
    const form = o => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o).toString(), signal: AbortSignal.timeout(8000) });
    const t = await fetch(APPLE + "/auth/token", form({ client_id, client_secret, code, grant_type: "authorization_code" }));
    if (!t.ok) { console.log("apple token", t.status); return false; }
    const tok = await t.json();
    if (whose(tok.id_token) !== sub) { console.log("apple token: another sign-in's code"); return false; }
    const token = tok.refresh_token || tok.access_token; if (!token) return false;
    const r = await fetch(APPLE + "/auth/revoke", form({ client_id, client_secret, token, token_type_hint: tok.refresh_token ? "refresh_token" : "access_token" }));
    if (!r.ok) console.log("apple revoke", r.status);
    return r.ok;
  } catch (e) { console.log("apple revoke", e && e.message); return false; }
}
