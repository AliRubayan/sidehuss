// Food amounts by code, not by the AI. "صحنين كبسة" = 2 × 350 g, "نص دجاج" = 360 g, "٣ بيض" = 150 g,
// "200 غرام رز" = 200 g. The AI only picks WHICH food it is; how much comes from here when the words say it.
// Pure, no network: node dev/tests/tportion.mjs
import { PORTIONS } from "./foods.js";
import { numbersIn } from "./arnum.js";

const norm = t => String(t ?? "").toLowerCase()
  .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ًٌٍَُِّْـ]/g, "")
  .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/٫/g, ".");

// a word that is the dual of a measure: صحن → صحنين, بيضه → بيضتين, رغيف → رغيفين
const duals = w => { const b = w.replace(/ه$/, ""); return [w + "ين", b + "تين", b + "ين"]; };
const FRACTION = { "نص": 0.5, "نصف": 0.5, "ربع": 0.25 };
const GRAMS = /(\d+(?:\.\d+)?)\s*(?:غرام|غم|جرام|جم|غ|g|gram|grams)(?![a-z؀-ۿ])/;
const ML = /(\d+(?:\.\d+)?)\s*(?:مل|ml)(?![a-z؀-ۿ])/;
const MULT = Object.entries(PORTIONS).filter(([, v]) => v.x).map(([k, v]) => [norm(k), v.x]);

// one measure from a unit name: "علبة مصفاة" 120 g also answers to "علبة"; "نص كوب" 40 g means a كوب is 80 g
function fromUnit(n, g) {
  const name = norm(n).trim(); if (!name || !(g > 0) || /^\d/.test(name)) return [];
  const w = name.split(/\s+/), out = [{ name, g }];
  if (w[0] in FRACTION && w[1]) out.push({ name: w[1], g: g / FRACTION[w[0]] });
  else if (w.length > 1 && !/^\d/.test(w[0])) out.push({ name: w[0], g });
  return out;
}

function measures(food) {
  const byLen = (a, b) => b.name.length - a.name.length;
  // the food's own unit and measures always win over the shared ones (a tuna "علبة" is 120 g, not a 330 g can)
  const own = [...(food && food.unit ? fromUnit(food.unit, +food.g) : []),
    ...(food && Array.isArray(food.pp) ? food.pp : []).flatMap(p => fromUnit(p.n, +p.g))].sort(byLen);
  // a drink sold by the pack ("كوب 250 مل"): its علبة is that pack, not a 330 ml can
  if (food && /مل/.test(norm(food.unit)) && !own.some(m => m.name === "علبه")) own.push({ name: "علبه", g: +food.g });
  const seen = new Set(own.map(m => m.name));
  const shared = Object.entries(PORTIONS).filter(([, v]) => v.g).map(([k, v]) => ({ name: norm(k), g: v.g }))
    .filter(m => !seen.has(m.name)).sort(byLen);
  return [...own, ...shared].filter(m => m.name && m.g > 0);
}

// how many: the number said just before the measure ("٣ صحون", "ثلاث بيض"), "نص"/"ربع" before it, else 1
function countBefore(text, at) {
  const before = text.slice(0, at).trim().split(/\s+/).slice(-2);
  const last = before[before.length - 1];
  if (last in FRACTION) return FRACTION[last];
  const nums = numbersIn(before.join(" "));
  if (nums.length) { const n = nums[nums.length - 1]; if (n > 0 && n <= 50) return n; }
  return 1;
}

const hasWord = (text, w) => {
  const i = text.indexOf(w); if (i < 0) return -1;
  const okL = i === 0 || /[\s،,+]/.test(text[i - 1]) || /^[وب]$/.test(text[i - 1]);
  return okL ? i : -1;
};

/** Grams for one food item from the user's own words, or null when the words don't say an amount. */
export function gramsFromWords(said, food) {
  // the food's own name is not an amount ("بيض مسلوق", "لبن كوب"): take it out first
  const orig = norm(said);
  let t = " " + orig + " ";
  const names = (food && Array.isArray(food.ar) ? food.ar : []).map(norm).filter(n => n.length > 1).sort((a, b) => b.length - a.length);
  // "٣ بيض" for a food counted in pieces = 3 of its unit
  if (food && food.g && !/^\s*100\s*(غ|g|مل)/.test(String(food.unit || ""))) {
    for (const n of names) {
      const at = hasWord(orig, n);
      if (at > 0) { const before = orig.slice(0, at).trim().split(/\s+/).slice(-2).join(" "); const nums = numbersIn(before);
        if (nums.length && nums[nums.length - 1] <= 50) return Math.round(nums[nums.length - 1] * food.g); break; }
    }
  }
  // "بيضتين مقلية" for a food counted in pieces = 2 of its own piece, not 2 shared eggs
  if (food && food.g && /^حبه/.test(norm(food.unit))) {
    const heads = [...new Set(names.map(n => n.split(" ")[0]))];
    for (const h of heads) for (const d of duals(h)) if (d !== h && hasWord(orig, d) >= 0) return Math.round(2 * food.g * 10) / 10;
  }
  for (const n of names)
    t = t.split(" " + n + " ").join("  ");
  t = t.trim();
  if (!t) return null;
  let grams = null;
  const g = t.match(GRAMS);
  if (g) grams = +g[1];
  else {
    const ml = t.match(ML);
    if (ml) grams = +ml[1]; // drinks: 1 ml ≈ 1 g, close enough for milk, laban, juice
  }
  if (grams == null) {
    for (const m of measures(food)) {
      for (const d of duals(m.name)) {
        if (d !== m.name && hasWord(t, d) >= 0) { grams = 2 * m.g; break; }
      }
      if (grams != null) break;
      const at = hasWord(t, m.name);
      if (at >= 0) { grams = countBefore(t, at) * m.g; break; }
    }
  }
  if (grams == null) return null;
  for (const [w, x] of MULT) if (hasWord(t, w) >= 0) grams *= x;
  grams = Math.round(grams * 10) / 10; // 2 × 4.2 g of sugar is 8.4 g, not 8
  return grams >= 1 && grams <= 5000 ? grams : null;
}

/** Nutrition for `grams` of a food, not rounded (add these up, then round once). */
export function nutritionRaw(food, grams) {
  const k = grams / food.g, v = x => Math.max(0, (+x || 0) * k);
  return { kcal: v(food.kcal), protein: v(food.p), carbs: v(food.c), fat: v(food.f) };
}

const round = n => Object.fromEntries(Object.entries(n).map(([k, v]) => [k, Math.round(v)]));

/** Nutrition for `grams` of a food, rounded. */
export function nutritionFor(food, grams) { return round(nutritionRaw(food, grams)); }

/** A meal's total: the parts' exact values added up, rounded once (so 3 × 0.4 g is 1 g, not 0). */
export function mealTotal(raws) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const r of raws) for (const k in t) t[k] += r[k] || 0;
  return round(t);
}
