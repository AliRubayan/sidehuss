import { numbersIn, priceWords } from "./arnum.js";
import { MERCHANTS } from "./statement.js";

// Voice-note router for the Dabbir iPhone app.
// One short note (already turned into text on the phone) -> a list of items, each one of:
// food, gym, task, expense. Pure functions only, so they can be tested without the network.

export const EXPENSE_CATS = ["food", "coffee", "transport", "shopping", "bills", "health", "fun", "other"];

export function routePrompt({ today, weekday }) {
  return `You file what a Saudi student or employee said (Najdi/Saudi Arabic or English, may hold several things) into a personal app.
Today is ${today} (${weekday}). Week starts Sunday. A weekday word means the next such day (today if it is that day). "بكرة" = tomorrow, "بعد بكرة" = in 2 days.
Return JSON only: {"items":[...]} where each item is ONE of:
{"kind":"expense","amount":number,"what":"short Arabic label","cat":"${EXPENSE_CATS.join("|")}","said":"the words for this item"}
{"kind":"food","what":"the food words, one dish per item, with any amount words","said":"..."}
{"kind":"gym","exercise":"exercise name in Arabic","sets":int|null,"reps":int|null,"kg":number|null,"said":"..."}
{"kind":"task","title":"short Arabic title without the date words","due":"YYYY-MM-DD"|null,"time":"HH:MM"|null,"said":"..."}
Rules:
- Money: any price or paying (ريال، ر.س، بـ18، دفعت، شريت بـ، حوّلت، فاتورة، اشتراك) is an EXPENSE. Buying food or coffee with a price is an expense, NOT food.
- Food only when they say they ate or drank it (أكلت، تغديت، تعشيت، فطرت، شربت، تسحرت). "تغديت شاورما بـ25" = one food item AND one expense item.
- Gym: exercises, sets, reps, weights (كيلو). "ثلاث جولات" = 3 sets. "ثمانين كيلو" = 80.
- Task: something to do later, a reminder, a deadline (ذكرني، لازم، عندي ... يوم ...).
- Numbers may be Arabic words or Arabic digits. Never invent things that were not said. If nothing fits, return {"items":[]}.`;
}

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export const normDigits = t => String(t ?? "").replace(/[٠-٩]/g, d => AR_DIGITS.indexOf(d)).replace(/٫/g, ".");
const clip = (v, n) => (typeof v === "string" ? v : v == null ? "" : String(v)).trim().slice(0, n);
const num = (v, lo, hi) => { const x = +normDigits(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
const dateOk = d => (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) ? d : null;
const timeOk = t => (typeof t === "string" && /^\d{2}:\d{2}$/.test(t)) ? t : null;

// A price in the words: "بـ18", "18 ريال", "١٨ ر.س", "SAR 18", "دفعت 18".
const PRICE = /(?:بـ\s*|ب\s+)?(\d+(?:\.\d+)?)\s*(?:ريال|ر\.?\s?س|sar|﷼)|(?:بـ|بــ)\s*(\d+(?:\.\d+)?)|(?:دفعت|حولت|حوّلت|sar)\s*(\d+(?:\.\d+)?)/i;
const ATE = /(أكلت|اكلت|تغديت|تغدّيت|تعشيت|تعشّيت|فطرت|فطّرت|شربت|تسحرت|تسحّرت|ate|drank|had)/i;
export function priceIn(text) { const m = normDigits(text).replace(/(\d)[,٬](\d{3})/g, "$1$2").match(PRICE); if (m) { const v = +(m[1] || m[2] || m[3]); if (v > 0) return v; } 
  const w = priceWords(text);
  if (w) return w;
  if (PAYS.test(text) || /كلفني|كلفتني|سددت|سدّدت|حوّلت|حولت|فاتورة|paid|spent|for\b/i.test(text)) {
  const t = normDigits(text).replace(/(\d)[,٬](\d{3})/g, "$1$2");
  const ns = [...t.matchAll(/(\d+(?:\.\d+)?)(?!\s*(?:كيلو|كغ|kg|جول|عد|مر|ساع|دقي|خط|لتر|مل|جرام|غ\b|م\b|ص\b|:|\d))/g)].map((m) => +m[1]).filter((v) => v > 0);
  if (ns.length === 1) return ns[0];
  }
  const last = normDigits(text).trim().match(/(?:^|\s)(\d+(?:\.\d+)?)$/);
  if (last && +last[1] >= 5 && !/ساع|يوم|موعد|بكر|الصبح|المسا|العصر|الظهر|الفجر|خميس|جمع|سبت|أحد|احد|اثنين|ثلاثاء|أربعاء|اربعاء|ذكرني|لازم/.test(text) && (text.trim().split(/\s+/).length > 1) && guessCat(text) !== "other") return +last[1];
  return null;
}
// an amount is only kept when the person actually said that number (digits or words)
const saidAmount = (amount, ...texts) => amount != null && texts.some(t => numbersIn(t).some(n => Math.abs(n - amount) < 0.01));
const PAYS = /شريت|اشتريت|دفعت|سددت|سدّدت|حولت|حوّلت|صرفت|عبيت|فاتور|اشتراك|ايجار|إيجار|طلبت|paid|bought|bill/i;
export const saysAte = text => ATE.test(text || "");

export function guessCat(what) {
  const w = String(what || "");
  if (/قهوة|كوفي|لاتيه|كابتشينو|كرك|شاي|coffee|tea\b|starbucks|ستاربكس|دانكن|بارنز/i.test(w)) return "coffee";
  if (/بنزين|وقود|عبيت|عبّيت|اوبر|أوبر|كريم|تاكسي|uber|careem|مواقف|موقف/i.test(w)) return "transport";
  if (/فاتورة|كهرباء|جوال|نت|انترنت|internet|اشتراك|إيجار|ايجار|bill/i.test(w)) return "bills";
  if (/صيدلية|دواء|علاج|دكتور|مستشفى|بروتين|مكملات/i.test(w)) return "health";
  if (/سينما|تذكرة|تذاكر|مباراة|لعبة|العاب|ألعاب|بلايستيشن/i.test(w)) return "fun";
  if (/مطعم|غدا|عشا|فطور|فول|تميس|خضار|فواكه|grocer|تغديت|تغدّيت|تعشيت|تعشّيت|فطرت|lunch|dinner|breakfast|شاورما|برقر|بيتزا|كبسة|مندي|هنقرستيشن|جاهز|مرسول|طلبات|بقالة|سوبرماركت|بنده|التميمي|الدانوب/i.test(w)) return "food";
  if (/ملابس|جزمة|شنطة|امازون|أمازون|نون|سوق/i.test(w)) return "shopping";
  for (const [c, re] of MERCHANTS) if (re.test(w)) return c === "gym" ? "health" : c;
  return "other";
}

// Clean what the model returned, then apply the money guard: a "food" item that carries a price
// and no eating verb is an expense (this is the bug where "شريت قهوة بـ18" was logged as food).
export function normalizeRouted(out, text) {
  const items = [];
  for (const it of (Array.isArray(out?.items) ? out.items : []).slice(0, 12)) {
    if (!it || typeof it !== "object") continue;
    const said = clip(it.said, 160) || clip(text, 160);
    if (it.kind === "food") {
      const price = priceIn(said);
      if (price && !saysAte(said)) { items.push({ kind: "expense", amount: price, what: clip(it.what, 40) || said.slice(0, 40), cat: guessCat(it.what || said), said, fixed: "money_not_food" }); continue; }
      const what = clip(it.what, 120); if (what) items.push({ kind: "food", what, said });
    } else if (it.kind === "expense") {
      let amount = num(it.amount, 0.01, 1e6);
      if (!saidAmount(amount, said, text)) amount = priceIn(said);
      if (!amount && !PAYS.test(said)) continue;
      const what = clip(it.what, 40) || "مصروف";
      // never keep a number nobody said: an expense with no sure amount stays, and the app asks "كم؟"
      items.push({ kind: "expense", amount: amount ? Math.round(amount * 100) / 100 : null, ...(amount ? {} : { needs: "amount" }), what, cat: EXPENSE_CATS.includes(it.cat) ? it.cat : guessCat(what + " " + said), said });
    } else if (it.kind === "gym") {
      const exercise = clip(it.exercise, 40); if (!exercise) continue;
      // sets, reps and weight are kept only when the person said that number
      const said1 = n => (n != null && saidAmount(n, said, text)) ? n : null;
      items.push({ kind: "gym", exercise, sets: said1(num(it.sets, 1, 20)), reps: said1(num(it.reps, 1, 100)), kg: said1(num(it.kg, 0, 500)), said });
    } else if (it.kind === "task") {
      const title = clip(it.title, 80); if (!title) continue;
      items.push({ kind: "task", title, due: dateOk(it.due), time: timeOk(it.time), said });
    }
  }
  // The note says it ate something with a price, but the model only filed the food: add the expense too.
  const price = priceIn(text);
  if (price && !items.some(i => i.kind === "expense")) {
    const food = items.find(i => i.kind === "food");
    if (food) items.push({ kind: "expense", amount: price, what: food.what.slice(0, 40), cat: "food", said: clip(text, 160), fixed: "added_expense" });
  }
  return items;
}
