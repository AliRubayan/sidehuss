// Router checks: node dev/tests/troute.mjs  (no network). Covers the money-logged-as-food bug.
import { normalizeRouted, priceIn, saysAte } from "../../lib/route.js";
import assert from "node:assert/strict";
const kinds = r => r.map(i => i.kind).join(",");
// model mistakenly files a purchase as food -> becomes expense
let r = normalizeRouted({ items: [{ kind: "food", what: "قهوة", said: "شريت قهوة بـ18" }] }, "شريت قهوة بـ18");
assert.equal(kinds(r), "expense"); assert.equal(r[0].amount, 18); assert.equal(r[0].cat, "coffee");
// Arabic digits + ريال
assert.equal(priceIn("دفعت ٢٥ ريال بنزين"), 25);
// ate with a price -> food + expense even if the model forgot the expense
r = normalizeRouted({ items: [{ kind: "food", what: "شاورما", said: "تغديت شاورما بـ25" }] }, "تغديت شاورما بـ25");
assert.equal(kinds(r), "food,expense"); assert.equal(r[1].amount, 25);
// plain meal stays food
r = normalizeRouted({ items: [{ kind: "food", what: "كبسة دجاج", said: "تغديت كبسة دجاج" }] }, "تغديت كبسة دجاج");
assert.equal(kinds(r), "food");
// gym + task + bad values dropped
r = normalizeRouted({ items: [{ kind: "gym", exercise: "سكوات", sets: 3, reps: "٨", kg: 80 }, { kind: "task", title: "تسليم التقرير", due: "2026-11-29", time: "9am" }, { kind: "expense", amount: -4 }, { kind: "x" }] }, "سكوات ٣ جولات ٨ عدات ٨٠ كيلو وذكرني");
assert.equal(kinds(r), "gym,task"); assert.equal(r[0].reps, 8); assert.equal(r[1].time, null);
assert.ok(saysAte("شربت موية")); assert.ok(!saysAte("شريت قهوة"));
console.log("route ok");
// gym numbers nobody said are dropped (the AI never invents a number the user sees)
r = normalizeRouted({ items: [{ kind: "gym", exercise: "سكوات", sets: 3, reps: 10, kg: 60, said: "لعبت سكوات ثلاث جولات" }] }, "لعبت سكوات ثلاث جولات");
assert.equal(r[0].sets, 3); assert.equal(r[0].reps, null); assert.equal(r[0].kg, null);
r = normalizeRouted({ items: [{ kind: "gym", exercise: "بنش", sets: 4, reps: 8, kg: 80, said: "بنش ٤ جولات ٨ عدات ثمانين كيلو" }] }, "بنش ٤ جولات ٨ عدات ثمانين كيلو");
assert.equal(r[0].sets, 4); assert.equal(r[0].reps, 8); assert.equal(r[0].kg, 80);
console.log("gym numbers ok");
