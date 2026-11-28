// Bank statement reader: plain code, no AI. The iPhone app runs the same rules in Swift, on the phone.
// Input: text from a statement (PDF text layer, CSV or pasted). Output: {bank, txs:[{date, desc, amount}]}
// amount < 0 = money out. Only unknown shop names may later go to the AI for a category; never amounts.
import { EXPENSE_CATS, guessCat, normDigits } from "./route.js";
/* ---------- bank statement, parsed by code (no AI) ---------- */
export const BANKS = [["الراجحي", /راجحي|rajhi/i], ["الأهلي", /الأهلي|الاهلي|snb|ahli/i], ["بنك الرياض", /بنك الرياض|riyad ?bank/i], ["الإنماء", /الإنماء|الانماء|alinma/i], ["البلاد", /البلاد|albilad/i], ["ساب", /ساب\b|sab\b|sabb/i], ["العربي", /العربي|anb\b/i], ["الجزيرة", /الجزيرة|bajazira|aljazira/i], ["stc bank", /stc ?bank|اس تي سي/i], ["D360", /d360/i], ["بنك تجريبي", /بنك تجريبي/]];
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, "0");
function findDate(s) {
  let m = s.match(/\b(20\d{2})[-\/.](\d{1,2})[-\/.](\d{1,2})(?!\d)/); if (m) return { d: `${m[1]}-${pad(m[2])}-${pad(m[3])}`, at: m.index, len: m[0].length };
  m = s.match(/\b(\d{1,2})[-\/.](\d{1,2})[-\/.](20\d{2})\b/); if (m) return { d: `${m[3]}-${pad(m[2])}-${pad(m[1])}`, at: m.index, len: m[0].length };
  m = s.match(/\b(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s-](20\d{2})\b/); if (m && MONTHS[m[2].toLowerCase()]) return { d: `${m[3]}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(m[1])}`, at: m.index, len: m[0].length };
  m = s.match(/(?<![\d.,:\/-])(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2})(?![\d.,:\/-])/);
  if (m && +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 15) return { d: `20${m[3]}-${pad(m[2])}-${pad(m[1])}`, at: m.index, len: m[0].length };
  return null;
}
const OUTW = /مدين|خصم|شراء|سحب|مشتريات|رسوم|سداد|تحويل صادر|debit|purchase|pos|withdraw|fee|payment|dr\b/i;
const INW = /دائن|إيداع|ايداع|راتب|تحويل وارد|حوالة واردة|استرداد|credit|deposit|salary|refund|transfer in|incoming|received|cr\b/i;
export function parseStatement(text) {
  const t = normDigits(text).replace(/‏|‎/g, "");
  const DATE_G = /(?:20\d{2}[-\/.]\d{1,2}[-\/.]\d{1,2}(?=T|\b)|\d{1,2}[-\/.]\d{1,2}[-\/.](?:20)?\d{2}(?![\d.,:\/])|\d{1,2}[\s-](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s-]20\d{2})\b/gi;
    let lines = t.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    // a PDF that came out as one long line: cut it before each date
    if (lines.length < (t.match(DATE_G) || []).length) lines = t.replace(new RegExp("\\s(?=" + DATE_G.source + ")", "gi"), "\n").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const bank = (BANKS.find(([, re]) => re.test(t)) || [""])[0];
  const txs = []; let prevBal = null;
  for (const ln of lines) {
    const dt = findDate(ln); if (!dt) continue;
    if (/available balance|current balance|statement period|printed on|الرصيد المتاح|الرصيد الحالي|فترة الكشف|تاريخ الطباعة|كشف الفترة/i.test(ln)) continue;
    let rest0 = ln.slice(0, dt.at) + " " + ln.slice(dt.at + dt.len);
    for (let more = findDate(rest0); more; more = findDate(rest0)) rest0 = rest0.slice(0, more.at) + " " + rest0.slice(more.at + more.len);
    const rest = rest0.replace(/T(?=\d{1,2}:\d{2})/g, " ").replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, " ");
    let nums = [...rest.matchAll(/((?<![\d\p{L}])[-+−]?)(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d+)(?!\d)(?!(?!SAR|CR|DR)[A-Za-z])(−|-(?![\d]))?/gu)].map((m) => ({ sign: m[1] || m[3] || "", str: m[2], v: +m[2].replace(/,/g, ""), raw: m[0], money: /[.,]/.test(m[2]), sv: (/[-−]/.test(m[1] || m[3] || "") ? -1 : 1) * +m[2].replace(/,/g, "") }));
      const allNums = nums; nums = nums.filter(n => n.v > 0);
    let money = nums.filter((n) => n.money);
    if (money.some((n) => /\.\d\d$|,\d{3}$/.test(n.str))) money = money.filter((n) => /\.\d\d$|,\d{3}$/.test(n.str));
    const CUR = /(?:SAR|ر\.?\s?س|ريال|﷼)/i, curNum = (n) => new RegExp("(?:" + CUR.source + ")\\s*" + n.raw.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?!\\d)|" + n.raw.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*(?:" + CUR.source + ")", "i").test(rest);
    const pool = money.length ? money : nums.filter((n) => n.sign || curNum(n));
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
export const MERCHANTS = [
  ["coffee", /seattle'?s best|brew|elixir|bunn|arabica|أرابيكا|costa|كوستا|قهوة|coffee|camel step|كامل ستيب|overdose|اوفردوز|joffrey|espresso|roaster|محمصة|محامص|starbucks|ستاربكس|dunkin|دانكن|barns|بارنز|tim hortons|تيم هورتنز|half million|هاف مليون|dr\.? ?cafe|د\.? ?كيف|caribou|كاريبو|كوفي|coffee|cafe|كافيه/i],
  ["food", /uber ?eats|careem food|noon food|coca cola|pepsi|hardee'?s|هارديز|little caesars|popeyes|بوبايز|al taza|nando'?s|applebee'?s|chili'?s|vending|romansiah|الرومانسية|rest\b|restaurant|pizza ?hut|tazaj|طازج|bin dawood|بن داود|sushi|سوشي|(?:^|\s)بيك(?:\s|$)|spar|سبار|manuel|مانويل|othaim|mandi|مندي|al ?baik|hunger ?station|nana\b|نعناع|mc ?donald|five guys|فايف قايز|subway|صب واي|shake shack|jollibee|texas chicken|cheesecake|chicken|burger|grill|kitchen|shawarma|شاورما|bakery|مخبز|food|sweets|حلويات|مطاعم|hyper|هايبر|market|ماركت|تموينات|kudu|كودو|albaik|البيك|mcdonald|ماكدونالدز|burger king|برجر كنج|kfc|كنتاكي|herfy|هرفي|shawarmer|شاورمر|maestro|مايسترو|domino|دومينوز|pizza hut|بيتزا هت|hungerstation|هنقرستيشن|jahez|جاهز|mrsool|مرسول|keeta|كيتا|toyou|تويو|chefz|ذا شفز|panda|بنده|tamimi|التميمي|danube|الدانوب|othaim|العثيم|carrefour|كارفور|lulu|لولو|nesto|نستو|farm|المزرعة|restaurant|مطعم|بقالة|سوبرماركت|grocery|ninja|نينجا/i],
  ["transport", /petro rabigh|بترو رابغ|railway|سكة الحديد|riyadh bus|حافلات|adnoc|أدنوك|sahel|ساهل|petrol|gas station|jeeny|جيني|saudia|السعودية للطيران|flynas|طيران ناس|flyadeal|طيران أديل|airlines|airways|طيران|\btrain\b|sar rail|قطار|mawaqif|موقف|uber|أوبر|اوبر|careem|كريم|bolt|بولت|aramco|أرامكو|ارامكو|sasco|ساسكو|petromin|بترومين|aldrees|الدريس|naft|نفط|بنزين|fuel|parking|مواقف|saptco|سابتكو|metro|مترو|riyadh bus/i],
  ["bills", /amazon prime|prime video|microsoft|adobe|bupa|بوبا|medgulf|ميدغلف|osn|anghami|أنغامي|starzplay|disney|chatgpt|openai|tawuniya|التعاونية|insurance|تأمين|absher|أبشر|muqeem|مقيم|traffic|المرور|stc\b(?! ?pay)|اس تي سي|mobily|موبايلي|zain|زين|salam|سلام|virgin mobile|فيرجن موبايل|sec\b|الكهرباء|electricity|water|المياه|nwc|سداد|sadad|اشتراك|subscription|netflix|نتفلكس|shahid|شاهد|spotify|سبوتيفاي|icloud|apple\.com|apple services|itunes|(?:^|\s)(?:ابل|أبل)(?:\s|$)|google|youtube|rent|إيجار|ايجار|ejar|إيجار/i],
  ["health", /hospital|medical|dental|أسنان|lab|مختبر|optic|نظارات|nahdi|النهدي|dawaa|الدواء|pharmacy|صيدلية|hospital|مستشفى|clinic|عيادة|dr sulaiman|الحبيب|habib|mouwasat|المواساة/i],
  ["shopping", /apple store|levi'?s|virgin megastore|sephora|سيفورا|bath (?:and|&) body|nike|نايكي|adidas|أديداس|saco|ساكو|abyat|أبيات|fashion|tabby|تابي|tamara|تمارا|centerpoint|home ?centre|هوم سنتر|virgin megastore|مكتبة|noon|نون|amazon|أمازون|امازون|jarir|جرير|extra|اكسترا|ikea|ايكيا|centrepoint|سنتربوينت|max\b|ماكس|h&m|zara|زارا|shein|شي ان|namshi|نمشي|ounass|أناس/i],
  ["fun", /nintendo|نينتندو|snow city|سنو سيتي|stadium|ملعب|tickets|تذاكر|bowling|بولينج|riyadh season|موسم الرياض|game|ألعاب|cinema|سينما|vox|ڤوكس|muvi|موفي|amc|playstation|بلايستيشن|steam|ستيم|xbox|webook|ويبوك|boulevard|بوليفارد/i],
  ["gym", /fitness time|وقت اللياقة|فتنس تايم|gym|نادي|armah|ارمه|body ?masters|بودي ماسترز|leejam|لجام/i]];
export function merchantCat(desc) { for (const [c, re] of MERCHANTS) if (re.test(desc)) return c === "gym" ? "health" : c; const g = guessCat(desc); return g === "other" ? null : g; }
export const CAT_PROMPT = names => `Saudi shop or payee names from a bank statement. Give each one category: ${EXPENSE_CATS.join("|")}. Return JSON only: {"cats":{"name":"category"}}. Names: ${JSON.stringify(names)}`;

