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
// --- note-routing fixes from the model loop (Nov 2026) ---
import { codeCat, fixTime } from "../../lib/route.js";
// the category: a short label that names a known thing wins over the model; else the model; else the said words
assert.equal(codeCat("قهوة", "شريت قهوة بـ18", "food"), "coffee");
assert.equal(codeCat("هدية", "شريت هدية بـ200", "shopping"), "shopping");
assert.equal(codeCat("مصروف", "عبيت بنزين بـ60", "other"), "transport");
// task times: hours 1 to 6 with no morning word are PM; a night word adds 12; morning words and midnight stay
assert.equal(fixTime("03:00", "ذكرني اروح البنك الساعة ٣"), "15:00");
assert.equal(fixTime("08:00", "اتصل على ابوي الساعة ٨ بالليل"), "20:00");
assert.equal(fixTime("05:00", "اصحى الساعة ٥ الفجر"), "05:00");
assert.equal(fixTime("09:00", "الدوام الساعة ٩"), "09:00");
assert.equal(fixTime("16:00", "الساعة ٤"), "16:00");
assert.equal(fixTime("00:00", "التسليم الساعة ١٢ بالليل"), "00:00");
assert.equal(fixTime(null, "x"), null);
// a time with no day gets today
r = normalizeRouted({ items: [{ kind: "task", title: "اروح البنك", due: null, time: "03:00", said: "ذكرني اروح البنك الساعة ٣" }] }, "ذكرني اروح البنك الساعة ٣", "2026-11-29");
assert.equal(r[0].time, "15:00"); assert.equal(r[0].due, "2026-11-29");
r = normalizeRouted({ items: [{ kind: "task", title: "اذاكر", due: null, time: null, said: "لازم اذاكر" }] }, "لازم اذاكر", "2026-11-29");
assert.equal(r[0].due, null);
// a gym item with no said number is dropped, and a bare "تمرين" in a note about eating is not a workout
r = normalizeRouted({ items: [{ kind: "gym", exercise: "تمرين", sets: 3, said: "أكلت ٣ تمرات" }, { kind: "gym", exercise: "سكوات", said: "لعبت سكوات" }, { kind: "food", what: "٣ تمرات", said: "أكلت ٣ تمرات" }] }, "أكلت ٣ تمرات ولعبت سكوات");
assert.equal(kinds(r), "food");
// one payment said once is one expense; two expenses with no amount are both kept (the app asks "كم؟" for each)
r = normalizeRouted({ items: [{ kind: "expense", amount: 32, what: "برقر", said: "تعشيت برقر وبطاطس بـ32" }, { kind: "expense", amount: 32, what: "بطاطس", said: "تعشيت برقر وبطاطس بـ32" }] }, "تعشيت برقر وبطاطس بـ32");
assert.equal(r.filter(i => i.kind === "expense").length, 1);
r = normalizeRouted({ items: [{ kind: "expense", what: "قهوة", said: "شريت قهوة" }, { kind: "expense", what: "فاتورة", said: "دفعت الفاتورة" }] }, "شريت قهوة ودفعت الفاتورة");
assert.equal(r.filter(i => i.kind === "expense").length, 2);
console.log("loop fixes ok");
