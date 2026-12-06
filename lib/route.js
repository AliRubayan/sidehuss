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
- Food: each food or drink is its own item, even with "و" or "مع". "تعشيت رز مع سلطة" = two food items. Keep count words with the food ("٣ حبات موز"). A number of dates or cups is food, never gym.
- Gym only when sets, reps or kg are said. "exercise" is the exercise word itself (سكوات، بنش، ديدلفت), never "تمرين".
- Task time: Saudi speech says "الساعة ٤" for 4 PM. Hours 1 to 6 without الصبح/الفجر are afternoon or evening; "الليل" or "المغرب" adds 12. A time with no day means today.
- One payment is one expense item, even if several things were bought.
- Numbers may be Arabic words or Arabic digits. Never invent things that were not said. If nothing fits, return {"items":[]}.
Examples:
"تعشيت برقر وبطاطس بـ٣٢" -> {"items":[{"kind":"food","what":"برقر","said":"تعشيت برقر"},{"kind":"food","what":"بطاطس","said":"بطاطس"},{"kind":"expense","amount":32,"what":"عشاء","cat":"food","said":"بـ٣٢"}]}
"سكوات ٤ جولات ١٠ عدات ١٠٠ كيلو" -> {"items":[{"kind":"gym","exercise":"سكوات","sets":4,"reps":10,"kg":100,"said":"..."}]}
"ذكرني اروح البنك الساعة ٣" -> {"items":[{"kind":"task","title":"اروح البنك","due":"${today}","time":"15:00","said":"..."}]}
"جرير ١٢٠ ريال" -> {"items":[{"kind":"expense","amount":120,"what":"جرير","cat":"shopping","said":"جرير ١٢٠ ريال"}]}`;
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

// The category of an expense is decided by code where it can be: a short label that names a known shop
// or thing wins; else the model's category; else the words that were said.
export function codeCat(what, said, aiCat) {
  const g = what.length <= 25 ? guessCat(what) : "other";
  if (g !== "other") return g;
  if (EXPENSE_CATS.includes(aiCat) && aiCat !== "other") return aiCat;
  return guessCat(said);
}
// Saudi speech says "الساعة ٤" for 4 PM: hours 1 to 6 with no morning word are afternoon or evening,
// and a night or evening word adds 12 to any morning hour.
const AM_WORDS = /الصبح|الصباح|صباحا|صباحاً|الفجر|الضحى|\bam\b/i, PM_WORDS = /الليل|بالليل|المغرب|العشا|العصر|المسا|مساء|\bpm\b/i;
export function fixTime(t, said) {
  if (!t) return t;
  let [h, m] = t.split(":").map(Number);
  if (h >= 1 && h < 12 && !AM_WORDS.test(said) && (h <= 6 || PM_WORDS.test(said))) h += 12;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
}

// Clean what the model returned, then apply the money guard: a "food" item that carries a price
// and no eating verb is an expense (this is the bug where "شريت قهوة بـ18" was logged as food).
// `today` (YYYY-MM-DD) is the day a task gets when a time was said with no day.
export function normalizeRouted(out, text, today) {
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
      items.push({ kind: "expense", amount: amount ? Math.round(amount * 100) / 100 : null, ...(amount ? {} : { needs: "amount" }), what, cat: codeCat(what, said, it.cat), said });
    } else if (it.kind === "gym") {
      const exercise = clip(it.exercise, 40); if (!exercise) continue;
      // sets, reps and weight are kept only when the person said that number
      const said1 = n => (n != null && saidAmount(n, said, text)) ? n : null;
      const g = { kind: "gym", exercise, sets: said1(num(it.sets, 1, 20)), reps: said1(num(it.reps, 1, 100)), kg: said1(num(it.kg, 0, 500)), said };
      // a gym item needs at least one said number, and a bare "تمرين" in a note about eating is not a workout
      if (g.sets == null && g.reps == null && g.kg == null) continue;
      if (/^تمرين$/.test(exercise) && ATE.test(said)) continue;
      items.push(g);
    } else if (it.kind === "task") {
      const title = clip(it.title, 80); if (!title) continue;
      const time = fixTime(timeOk(it.time), said + " " + text);
      items.push({ kind: "task", title, due: dateOk(it.due) || (time && today ? today : null), time, said });
    }
  }
  // one payment said once is one expense: drop a second expense with the same said amount
  for (let i = items.length - 1; i > 0; i--) if (items[i].kind === "expense" && items[i].amount != null && items.slice(0, i).some(x => x.kind === "expense" && x.amount === items[i].amount)) items.splice(i, 1);
  // The note says it ate something with a price, but the model only filed the food: add the expense too.
  const price = priceIn(text);
  if (price && !items.some(i => i.kind === "expense")) {
    const food = items.find(i => i.kind === "food");
    if (food) items.push({ kind: "expense", amount: price, what: food.what.slice(0, 40), cat: "food", said: clip(text, 160), fixed: "added_expense" });
  }
  return items;
}
