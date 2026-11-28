// AI note limits per plan, kept on the server (the phone only shows them).
// Free: FREE_NOTES_TOTAL in total, ever (default 10). Plus: 100 a month. Pro: 300 a month.
// The free count is tied to the Apple/Google sign-in (a hash of it), so reinstalling or deleting
// and re-making the account doesn't start it again. It is only a hash and a number.
// A paid month starts on the App Store renewal date, so the pool resets when the user pays again.
// The pool belongs to the Apple subscription, not the account, so one purchase can't feed many accounts.
// Everything done by code (calories, workouts, prayer, reminders, money totals) has no limit.
import { verifyTransaction, APPLE_ROOT_G3 } from "./appstore.js";

const FOREVER = 50 * 365 * 864e5;
const sha = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");

/** Which plan this request is on, and which counter it uses. */
/** `user` is { provider, sub } from the sign-in. */
export async function planFor(env, user, jws, now = Date.now()) {
  if (jws) {
    const root = env.DEV === "1" && env.APPLE_ROOT_SHA256 ? env.APPLE_ROOT_SHA256 : APPLE_ROOT_G3;
    const sub = await verifyTransaction(jws, { bundleId: env.APP_BUNDLE_ID || "com.dabbir.app", now, root });
    if (sub) return { tier: sub.tier, limit: sub.notes, key: `pool:${sub.original}:${sub.start}`, resets: sub.expires, exp: sub.expires + 2 * 864e5 };
  }
  const free = Math.max(0, parseInt(env.FREE_NOTES_TOTAL ?? "10", 10) || 0);
  return { tier: "free", limit: free, key: "free:" + (await sha(`${user.provider}:${user.sub}`)), resets: null, exp: now + FOREVER };
}

async function count(env, key) {
  if (!env.DB) return 0;
  const r = await env.DB.prepare("SELECT n FROM rate WHERE k = ?").bind(key).first();
  return r ? r.n : 0;
}

/** -> { tier, limit, used, left, resets } */
export async function quota(env, plan) {
  const used = await count(env, plan.key);
  return { tier: plan.tier, limit: plan.limit, used, left: Math.max(0, plan.limit - used), resets: plan.resets };
}

/** Count one note, after the AI has answered (a failed note costs nothing). */
export async function useNote(env, plan) {
  if (!env.DB) return;
  await env.DB.prepare("INSERT INTO rate (k, n, exp) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1").bind(plan.key, plan.exp).run();
}

/** The fixed Arabic line for "used up". The phone shows its own upgrade button for Free and Plus. */
export function usedUpText(q) {
  if (q.tier === "free") return "خلصت ملاحظاتك المجانية";
  if (q.tier === "plus") return "خلصت ملاحظاتك لهالشهر. رقّ لبرو وكمّل الحين";
  return "خلصت ملاحظاتك لهالشهر، وترجع مع التجديد";
}
