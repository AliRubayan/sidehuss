// Food amounts are calculated by code: node dev/tests/tportion.mjs (no network)
import assert from "node:assert/strict";
import { gramsFromWords, nutritionFor } from "../../lib/portion.js";
import { FOODS } from "../../lib/foods.js";

const kabsa = { g: 100, kcal: 150, p: 7, c: 20, f: 5, unit: "100 غ" };
const egg = { g: 50, kcal: 72, p: 6.3, c: 0.4, f: 4.8, unit: "حبة" };

// plates and their size words
assert.equal(gramsFromWords("صحن كبسة", kabsa), 350);
assert.equal(gramsFromWords("صحنين كبسة", kabsa), 700, "dual");
assert.equal(gramsFromWords("٣ صحن كبسة", kabsa), 1050, "Arabic digits");
assert.equal(gramsFromWords("ثلاث صحن كبسة", kabsa), 1050, "number words");
assert.equal(gramsFromWords("نص صحن كبسة", kabsa), 175, "half plate is its own entry");
assert.equal(gramsFromWords("صحن كبير كبسة", kabsa), 500, "longest name wins");
assert.equal(gramsFromWords("صحن كبسة كثير", kabsa), 525, "multiplier");
// chicken and eggs
assert.equal(gramsFromWords("ربع دجاج", kabsa), 180);
assert.equal(gramsFromWords("نص دجاج", kabsa), 360);
assert.equal(gramsFromWords("بيضتين", egg), 100, "dual of بيضة");
assert.equal(gramsFromWords("٣ بيضة مسلوقة", egg), 150);
// grams and ml said outright
assert.equal(gramsFromWords("200 غرام رز", kabsa), 200);
assert.equal(gramsFromWords("٢٥٠ مل لبن", kabsa), 250);
// nothing said → null, so the app falls back to one normal portion
assert.equal(gramsFromWords("كبسة دجاج", kabsa), null);
assert.equal(gramsFromWords("", kabsa), null);
// a price is not an amount of food
assert.equal(gramsFromWords("كبسة بـ35", kabsa), null);

// the food's own household measure beats the generic one
const withPP = { g: 100, kcal: 200, p: 10, c: 10, f: 10, pp: [{ n: "قطعة", g: 20 }] };
assert.equal(gramsFromWords("قطعتين", withPP), 40);
assert.equal(gramsFromWords("قطعة", withPP), 20);

// nutrition: scaled from the food's own numbers, rounded once
assert.deepEqual(nutritionFor(kabsa, 350), { kcal: 525, protein: 25, carbs: 70, fat: 18 });
assert.deepEqual(nutritionFor(egg, 100), { kcal: 144, protein: 13, carbs: 1, fat: 10 });

// every food in the list gives finite, non-negative numbers for a normal plate
for (const f of FOODS) {
  const n = nutritionFor(f, 350);
  for (const v of Object.values(n)) assert.ok(Number.isFinite(v) && v >= 0, f.id);
}
console.log("portion ok:", FOODS.length, "foods checked");
// a meal is added up before rounding: three parts of 0.4 g protein = 1 g, not 0
import { nutritionRaw, mealTotal } from "../../lib/portion.js";
const tiny = { g: 100, kcal: 10, p: 0.4, c: 0, f: 0 };
assert.equal(mealTotal([nutritionRaw(tiny, 100), nutritionRaw(tiny, 100), nutritionRaw(tiny, 100)]).protein, 1);
console.log("meal total ok");
// the food's own name is not an amount
const eggFood = { ar: ["بيضة مسلوقة", "بيض"], g: 50, kcal: 72, p: 6, c: 0, f: 5 };
assert.equal(gramsFromWords("بيضة مسلوقة", eggFood), null);
assert.equal(gramsFromWords("بيضتين", eggFood), 100);
assert.equal(gramsFromWords("٣ بيضة مسلوقة", { ...eggFood, unit: "حبة" }), 150, "3 pieces");
assert.equal(gramsFromWords("٣ كبسة", { ar: ["كبسة"], g: 100, unit: "100 غ", kcal: 1, p: 0, c: 0, f: 0 }), null, "not 300 g");
console.log("name is not an amount ok");
