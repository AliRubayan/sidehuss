// AI note limits per plan, kept on the server (the phone only shows them).
// Free: FREE_NOTES_TOTAL in total, ever (default 10). Plus: 100 a month. Pro: 300 a month.
// The free count is tied to the Apple/Google sign-in (a hash of it), so reinstalling or deleting
// and re-making the account doesn't start it again. It is only a hash and a number.
// It lives as long as the account does. When the account is deleted it is kept 12 more months and then
// deleted (the privacy policy says so); someone who signs in again within that time finds it as they left it.
// A paid month starts on the App Store renewal date, so the pool resets when the user pays again.
// The pool belongs to the Apple subscription, not the account, so one purchase can't feed many accounts.
// Everything done by code (calories, workouts, prayer, reminders, money totals) has no limit.
import { verifyTransaction, APPLE_ROOT_G3 } from "./appstore.js";

const FOREVER = 50 * 365 * 864e5;
/** How long the free count outlives a deleted account. */
export const KEPT_AFTER_DELETE = 365 * 864e5;
/** The counter of a sign-in's free notes: a hash, never the sign-in itself. */
export const freeKey = async user => "free:" + (await sha(`${user.provider}:${user.sub}`));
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
  return { tier: "free", limit: free, key: await freeKey(user), resets: null, exp: now + FOREVER };
}

/** -> { tier, limit, used, left, resets } */
export async function quota(env, plan, now = Date.now()) {
  // a count whose time has passed counts for nothing, whether or not it has been cleared away yet
  const r = env.DB ? await env.DB.prepare("SELECT n, exp FROM rate WHERE k = ? AND exp > ?").bind(plan.key, now).first() : null, used = r ? r.n : 0;
  // Someone who deleted the account and is back within the 12 months: the count is theirs again for as long as the
  // account is, so the end date it was given on deletion comes off.
  if (r && plan.tier === "free" && r.exp < now + FOREVER / 2) await env.DB.prepare("UPDATE rate SET exp = ? WHERE k = ?").bind(plan.exp, plan.key).run();
  return { tier: plan.tier, limit: plan.limit, used, left: Math.max(0, plan.limit - used), resets: plan.resets };
}

/** Count one note, after the AI has answered (a failed note costs nothing). */
export async function useNote(env, plan, now = Date.now()) {
  if (!env.DB) return;
  // a count whose time has passed is not counted on: it starts again at one
  await env.DB.prepare("INSERT INTO rate (k, n, exp) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN rate.exp > ? THEN rate.n + 1 ELSE 1 END, exp = excluded.exp")
    .bind(plan.key, plan.exp, now).run();
}

/** An account is being deleted: its free count is kept 12 more months, then deleted. A statement for the same batch. */
export async function keepFreeCount(env, user, now = Date.now()) {
  return env.DB.prepare("UPDATE rate SET exp = ? WHERE k = ? AND exp > ?").bind(now + KEPT_AFTER_DELETE, await freeKey(user), now + KEPT_AFTER_DELETE);
}

/** The fixed Arabic line for "used up". The phone shows its own upgrade button for Free and Plus. */
export function usedUpText(q) {
  if (q.tier === "free") return "خلصت ملاحظاتك المجانية";
  if (q.tier === "plus") return "خلصت ملاحظاتك لهالشهر. رقّ لبرو وكمّل الحين";
  return "خلصت ملاحظاتك لهالشهر، وترجع مع التجديد";
}
