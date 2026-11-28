// Arabic number words (Saudi/Najdi and formal) -> numbers. Pure, no network.
// "خمسة وعشرين" = 25, "ثلاثمية وخمسين" = 350, "ألفين وخمسمية" = 2500, "ريالين" = 2.

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const norm = t => String(t ?? "")
  .replace(/[٠-٩]/g, d => AR_DIGITS.indexOf(d)).replace(/٫/g, ".").replace(/٬/g, ",")
  .replace(/[أإآ]/g, "ا").replace(/ة(?=\s|$)/g, "ه").replace(/ى/g, "ي").replace(/[ًٌٍَُِّْـ]/g, "");

const ONES = { "واحد": 1, "واحده": 1, "وحده": 1, "اثنين": 2, "اثنان": 2, "ثنتين": 2, "ثلاث": 3, "ثلاثه": 3, "ثلث": 3, "اربع": 4, "اربعه": 4, "خمس": 5, "خمسه": 5, "ست": 6, "سته": 6, "سبع": 7, "سبعه": 7, "ثمان": 8, "ثمانيه": 8, "ثمن": 8, "ثماني": 8, "تسع": 9, "تسعه": 9 };
const TEENS = { "عشر": 10, "عشره": 10, "احدعش": 11, "حدعش": 11, "اثنعش": 12, "اطنعش": 12, "ثلطعش": 13, "ثلاثطعش": 13, "ثلاثتعش": 13, "اربعطعش": 14, "اربعتعش": 14, "خمسطعش": 15, "خمستعش": 15, "ستطعش": 16, "ستعش": 16, "سبعطعش": 17, "سبعتعش": 17, "ثمنطعش": 18, "ثمانطعش": 18, "ثمنتعش": 18, "تسعطعش": 19, "تسعتعش": 19 };
const TENS = { "عشرين": 20, "عشرون": 20, "ثلاثين": 30, "ثلاثون": 30, "اربعين": 40, "اربعون": 40, "خمسين": 50, "خمسون": 50, "ستين": 60, "ستون": 60, "سبعين": 70, "سبعون": 70, "ثمانين": 80, "ثمانون": 80, "تسعين": 90, "تسعون": 90 };
const HUNDREDS = { "ميه": 100, "مية": 100, "مئه": 100, "مائه": 100, "ميتين": 200, "مئتين": 200, "ميتان": 200, "مئتان": 200, "ثلاثميه": 300, "ثلثميه": 300, "اربعميه": 400, "خمسميه": 500, "ستميه": 600, "سبعميه": 700, "ثمانميه": 800, "ثمنميه": 800, "تسعميه": 900 };
const THOUSANDS = { "الف": 1000, "الفين": 2000, "الفان": 2000 };

// value of one word, after dropping a leading و / ب / بـ ; null if it is not a number word
function wordValue(w) {
  for (const cand of [w, w.replace(/^و/, ""), w.replace(/^ب/, ""), w.replace(/^وب/, "")]) {
    if (/^\d+(\.\d+)?$/.test(cand)) return { v: +cand };
    if (cand in ONES) return { v: ONES[cand] };
    if (cand in TEENS) return { v: TEENS[cand] };
    if (cand in TENS) return { v: TENS[cand] };
    if (cand in HUNDREDS) return { v: HUNDREDS[cand] };
    if (cand in THOUSANDS) return { v: THOUSANDS[cand], k: true };
    if (cand === "الاف" || cand === "آلاف") return { mul: 1000 };
    if (cand === "ريالين" || cand === "ريالان") return { v: 2, done: true };
  }
  return null;
}

// every number said in the text (digits or words), as a list of numbers
export function numbersIn(text) {
  const t = norm(text);
  const out = [];
  // digits, with 1,234.50 style grouping
  for (const m of t.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)) out.push(+m[0].replace(/,/g, ""));
  // words
  const words = t.split(/[\s،,.:؛]+/).filter(Boolean);
  let total = 0, cur = 0, any = false;
  const flush = () => { if (any) out.push(total + cur); total = 0; cur = 0; any = false; };
  for (let i = 0; i < words.length; i++) {
    const r = wordValue(words[i]);
    if (!r) { flush(); continue; }
    if (r.done) { flush(); out.push(r.v); continue; }
    if (r.mul) { if (any) { total += (cur || 1) * 1000; cur = 0; } continue; }
    // a digit token is handled by the digit pass; only join it when words follow ("3 آلاف")
    if (/^\d/.test(words[i].replace(/^[وب]+/, ""))) { flush(); continue; }
    if (r.k) { total += r.v === 1000 ? (cur || 1) * 1000 : 2000; cur = 0; any = true; continue; }
    cur += r.v; any = true;
  }
  flush();
  return [...new Set(out.filter(n => n > 0))];
}

// a word or digit amount said as a price: "بثلاثمية وخمسين", "دفعت خمسين", "أربعين ريال", "بريالين"
const PAYKW = new Set(["كلفني", "كلفتني", "دفعت", "حولت", "سددت", "صرفت", "بقيمه", "حق"]);
const isNum = w => !!w && (/^\d/.test(w) || !!wordValue(w));
export function priceWords(text) {
  const w = norm(text).split(/[\s،,:؛]+/).filter(Boolean);
  const run = j => { const r = []; for (let k = j; k < w.length && isNum(k === j ? w[k] : w[k]); k++) r.push(w[k]); return r.length ? numbersIn(r.join(" ")) : []; };
  for (let i = 0; i < w.length; i++) {
    const t = w[i];
    if (t === "ريالين" || t === "بريالين") return 2;
    let n = [];
    if ((t === "ب" || t === "بـ") && isNum(w[i + 1])) n = run(i + 1);
    else if (/^بـ?/.test(t) && t.length > 1 && isNum(t.replace(/^بـ?/, ""))) n = run(i).length ? numbersIn([t.replace(/^بـ?/, ""), ...w.slice(i + 1)].join(" ").split(" ").filter((x, k) => k === 0 || isNum(x)).join(" ")) : [];
    else if (PAYKW.has(t) && isNum(w[i + 1])) n = run(i + 1);
    else if ((t === "ريال" || t === "sar") && i > 0 && isNum(w[i - 1])) { let j = i - 1; while (j > 0 && isNum(w[j - 1])) j--; n = numbersIn(w.slice(j, i).join(" ")); }
    if (n.length) return Math.max(...n);
  }
  return null;
}
