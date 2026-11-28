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
r = normalizeRouted({ items: [{ kind: "gym", exercise: "سكوات", sets: 3, reps: "٨", kg: 80 }, { kind: "task", title: "تسليم التقرير", due: "2026-11-29", time: "9am" }, { kind: "expense", amount: -4 }, { kind: "x" }] }, "سكوات وذكرني");
assert.equal(kinds(r), "gym,task"); assert.equal(r[0].reps, 8); assert.equal(r[1].time, null);
assert.ok(saysAte("شربت موية")); assert.ok(!saysAte("شريت قهوة"));
console.log("route ok");
