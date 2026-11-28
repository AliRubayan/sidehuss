// Bank statement reader: plain code, no AI. The iPhone app runs the same rules in Swift, on the phone.
// Input: text from a statement (PDF text layer, CSV or pasted). Output: {bank, txs:[{date, desc, amount}]}
// amount < 0 = money out. Only unknown shop names may later go to the AI for a category; never amounts.
import { EXPENSE_CATS, guessCat, normDigits } from "./route.js";
/* ---------- bank statement, parsed by code (no AI) ---------- */
export const BANKS = [["الراجحي", /راجحي|rajhi/i], ["الأهلي", /الأهلي|الاهلي|snb|ahli/i], ["بنك الرياض", /بنك الرياض|riyad ?bank/i], ["الإنماء", /الإنماء|الانماء|alinma/i], ["البلاد", /البلاد|albilad/i], ["ساب", /ساب\b|sab\b|sabb/i], ["العربي", /العربي|anb\b/i], ["الجزيرة", /الجزيرة|bajazira|aljazira/i], ["stc bank", /stc ?bank|اس تي سي/i], ["D360", /d360/i], ["بنك تجريبي", /بنك تجريبي/]];
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, "0");
function findDate(s) {
  let m = s.match(/\b(20\d{2})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/); if (m) return { d: `${m[1]}-${pad(m[2])}-${pad(m[3])}`, at: m.index, len: m[0].length };
  m = s.match(/\b(\d{1,2})[-\/.](\d{1,2})[-\/.](20\d{2})\b/); if (m) return { d: `${m[3]}-${pad(m[2])}-${pad(m[1])}`, at: m.index, len: m[0].length };
  m = s.match(/\b(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s-](20\d{2})\b/); if (m && MONTHS[m[2].toLowerCase()]) return { d: `${m[3]}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(m[1])}`, at: m.index, len: m[0].length };
  return null;
}
const OUTW = /مدين|خصم|شراء|سحب|مشتريات|رسوم|سداد|تحويل صادر|debit|purchase|pos|withdraw|fee|payment|dr\b/i;
const INW = /دائن|إيداع|ايداع|راتب|تحويل وارد|استرداد|credit|deposit|salary|refund|cr\b/i;
export function parseStatement(text) {
  const t = normDigits(text).replace(/‏|‎/g, "");
  const DATE_G = /(?:20\d{2}[-\/.]\d{1,2}[-\/.]\d{1,2}|\d{1,2}[-\/.]\d{1,2}[-\/.]20\d{2}|\d{1,2}[\s-](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s-]20\d{2})\b/gi;
    let lines = t.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    // a PDF that came out as one long line: cut it before each date
    if (lines.length < (t.match(DATE_G) || []).length) lines = t.replace(new RegExp("\\s(?=" + DATE_G.source + ")", "gi"), "\n").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const bank = (BANKS.find(([, re]) => re.test(t)) || [""])[0];
  const txs = []; let prevBal = null;
  for (const ln of lines) {
    const dt = findDate(ln); if (!dt) continue;
    const rest = (ln.slice(0, dt.at) + " " + ln.slice(dt.at + dt.len)).replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, " ");
    let nums = [...rest.matchAll(/([-+−]?)\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d+)(?!\d)/g)].map(m => ({ sign: m[1], v: +m[2].replace(/,/g, ""), raw: m[0], money: /[.,]/.test(m[2]), sv: (m[1] === "-" || m[1] === "−" ? -1 : 1) * +m[2].replace(/,/g, "") }));
      const allNums = nums; nums = nums.filter(n => n.v > 0);
    const money = nums.filter(n => n.money); const pool = money.length ? money : nums.filter(n => n.sign);
    if (!pool.length) continue;
    if (/opening|closing|رصيد (افتتاحي|سابق|ختامي)|الرصيد الافتتاحي|brought forward/i.test(rest)) { prevBal = pool[pool.length - 1].sv; continue; }
    // balance is the last number when the date leads the line, the first when the line came out right-to-left
    const rtl = dt.at > ln.length / 2, bi = pool.length > 1 ? (rtl ? 0 : pool.length - 1) : -1;
    const others = pool.filter((_, k) => k !== bi);
    let a = rtl ? others[others.length - 1] : others[0], bal = bi >= 0 ? pool[bi].sv : null, sign = 0;
    if (prevBal != null && bal != null) for (const x of others) {
      if (Math.abs(prevBal - x.v - bal) < .02) { a = x; sign = -1; break; }
      if (Math.abs(prevBal + x.v - bal) < .02) { a = x; sign = 1; break; } }
    if (!sign) sign = a.sign === "-" || a.sign === "−" ? -1 : a.sign === "+" ? 1 : 0;
    if (!sign) sign = INW.test(rest) && !OUTW.test(rest) ? 1 : -1;
    if (bal != null && pool.length > 1) prevBal = bal;
    let desc = rest; for (const n of allNums) desc = desc.replace(n.raw, " ");
    desc = desc.replace(/(^|\s)(SAR|ر\.\s?س|ريال)(?=\s|$)/gi, " ").replace(/[|،,;]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "عملية";
    txs.push({ date: dt.d, desc, amount: Math.round(sign * a.v * 100) / 100 });
  }
  return { bank, txs };
}

// known Saudi merchants, matched in code on the phone (no AI)
const MERCHANTS = [["coffee", /starbucks|ستاربكس|dunkin|دانكن|barns|بارنز|tim hortons|تيم هورتنز|half million|هاف مليون|dr\.? ?cafe|د\.? ?كيف|caribou|كاريبو|كوفي|coffee|cafe|كافيه/i],
  ["food", /kudu|كودو|albaik|البيك|mcdonald|ماكدونالدز|burger king|برجر كنج|kfc|كنتاكي|herfy|هرفي|shawarmer|شاورمر|maestro|مايسترو|domino|دومينوز|pizza hut|بيتزا هت|hungerstation|هنقرستيشن|jahez|جاهز|mrsool|مرسول|keeta|كيتا|toyou|تويو|chefz|ذا شفز|panda|بنده|tamimi|التميمي|danube|الدانوب|othaim|العثيم|carrefour|كارفور|lulu|لولو|nesto|نستو|farm|المزرعة|restaurant|مطعم|بقالة|سوبرماركت|grocery|ninja|نينجا/i],
  ["transport", /uber|أوبر|اوبر|careem|كريم|bolt|بولت|aramco|أرامكو|ارامكو|sasco|ساسكو|petromin|بترومين|aldrees|الدريس|naft|نفط|بنزين|fuel|parking|مواقف|saptco|سابتكو|metro|مترو|riyadh bus/i],
  ["bills", /stc\b(?! ?pay)|اس تي سي|mobily|موبايلي|zain|زين|salam|سلام|virgin|فيرجن|sec\b|الكهرباء|electricity|water|المياه|nwc|سداد|sadad|اشتراك|subscription|netflix|نتفلكس|shahid|شاهد|spotify|سبوتيفاي|icloud|apple\.com|google|youtube|rent|إيجار|ايجار|ejar|إيجار/i],
  ["health", /nahdi|النهدي|dawaa|الدواء|pharmacy|صيدلية|hospital|مستشفى|clinic|عيادة|dr sulaiman|الحبيب|habib|mouwasat|المواساة/i],
  ["shopping", /noon|نون|amazon|أمازون|امازون|jarir|جرير|extra|اكسترا|ikea|ايكيا|centrepoint|سنتربوينت|max\b|ماكس|h&m|zara|زارا|shein|شي ان|namshi|نمشي|ounass|أناس/i],
  ["fun", /cinema|سينما|vox|ڤوكس|muvi|موفي|amc|playstation|بلايستيشن|steam|ستيم|xbox|webook|ويبوك|boulevard|بوليفارد/i],
  ["gym", /fitness time|وقت اللياقة|فتنس تايم|gym|نادي|armah|ارمه|body ?masters|بودي ماسترز|leejam|لجام/i]];
export function merchantCat(desc) { for (const [c, re] of MERCHANTS) if (re.test(desc)) return c === "gym" ? "health" : c; const g = guessCat(desc); return g === "other" ? null : g; }
export const CAT_PROMPT = names => `Saudi shop or payee names from a bank statement. Give each one category: ${EXPENSE_CATS.join("|")}. Return JSON only: {"cats":{"name":"category"}}. Names: ${JSON.stringify(names)}`;

