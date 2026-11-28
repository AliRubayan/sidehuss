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

function measures(food) {
  const own = (food && Array.isArray(food.pp) ? food.pp : []).map(p => ({ name: norm(p.n), g: +p.g }));
  const shared = Object.entries(PORTIONS).filter(([, v]) => v.g).map(([k, v]) => ({ name: norm(k), g: v.g }));
  // the food's own measures first (a "قطعة" of this food beats the generic one), then longest name first
  return [...own, ...shared].filter(m => m.name && m.g > 0)
    .sort((a, b) => b.name.length - a.name.length);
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
  const t = norm(said);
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
  grams = Math.round(grams);
  return grams >= 1 && grams <= 5000 ? grams : null;
}

/** Nutrition for `grams` of a food, rounded once at the end. */
export function nutritionFor(food, grams) {
  const k = grams / food.g;
  const r = v => Math.max(0, Math.round((+v || 0) * k));
  return { kcal: r(food.kcal), protein: r(food.p), carbs: r(food.c), fat: r(food.f) };
}
