// Scores the code-only bank statement reader (lib/statement.js) on generated statements in the layouts
// Saudi bank apps export: date first or right-to-left, one amount column or debit/credit columns,
// signed amounts, CSV, a PDF that came out as one line, three date styles, times and reference numbers.
// node dev/eval/statements.mjs            (no network, no AI)
// node dev/eval/statements.mjs file.txt   (also prints what it reads from a real statement's text)
import fs from "node:fs";
import { parseStatement, merchantCat } from "../../lib/statement.js";

let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];
const MERCH = [["ستاربكس العليا", "coffee"], ["STARBUCKS RIYADH", "coffee"], ["DR.CAFE", "coffee"], ["دانكن", "coffee"], ["HALF MILLION", "coffee"],
  ["هنقرستيشن", "food"], ["JAHEZ", "food"], ["KUDU", "food"], ["البيك", "food"], ["PANDA RETAIL", "food"], ["التميمي", "food"], ["ALDANUBE", "food"], ["MCDONALDS", "food"], ["HERFY", "food"],
  ["UBER *TRIP", "transport"], ["CAREEM", "transport"], ["ARAMCO STATION", "transport"], ["ساسكو", "transport"], ["PETROMIN", "transport"],
  ["STC", "bills"], ["MOBILY", "bills"], ["سداد فاتورة الكهرباء", "bills"], ["NETFLIX.COM", "bills"], ["SHAHID", "bills"],
  ["NAHDI PHARMACY", "health"], ["صيدلية الدواء", "health"], ["NOON.COM", "shopping"], ["AMAZON.SA", "shopping"], ["JARIR BOOKSTORE", "shopping"], ["EXTRA", "shopping"],
  ["VOX CINEMAS", "fun"], ["PLAYSTATION NETWORK", "fun"], ["FITNESS TIME", "health"], ["مطعم الرومانسية", "food"], ["بقالة الحي", "food"]];
const PREFIX = ["POS ", "شراء ", "Mada Purchase ", "", "Apple Pay ", "شراء عبر الإنترنت "];
const IN = [["راتب", 6500], ["Salary ABC Co", 9000], ["تحويل وارد من خالد", 300], ["Refund NOON", 120]];
const money = v => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (d, style) => { const [y, m, dd] = d.split("-"); return style === 0 ? `${dd}/${m}/${y}` : style === 1 ? d : style === 2 ? `${dd}-${m}-${y}` : `${dd} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m - 1]} ${y}`; };

function makeStatement(layout) {
  const n = 12 + Math.floor(rnd() * 20), dstyle = Math.floor(rnd() * 4);
  let bal = 2000 + Math.round(rnd() * 3000), rows = [];
  for (let i = 0; i < n; i++) {
    const d = `2026-11-${String(1 + Math.floor(i * 28 / n)).padStart(2, "0")}`;
    if (rnd() < .12) { const [desc, v] = pick(IN); bal += v; rows.push({ d, desc, amt: v, bal, cat: null }); }
    else { const [m, cat] = pick(MERCH), v = Math.round((5 + rnd() * (rnd() < .1 ? 900 : 180)) * 100) / 100; bal = Math.round((bal - v) * 100) / 100; rows.push({ d, desc: pick(PREFIX) + m, amt: -v, bal, cat }); }
  }
  const open = Math.round((rows[0].bal - rows[0].amt) * 100) / 100, ref = () => String(100000000 + Math.floor(rnd() * 8e8)), time = () => `${String(Math.floor(rnd() * 24)).padStart(2, "0")}:${String(Math.floor(rnd() * 60)).padStart(2, "0")}`;
  const D = r => fmtDate(r.d, dstyle); let lines = [];
  const head = pick(["كشف حساب - مصرف الراجحي", "Statement of Account - Saudi National Bank", "بنك الرياض كشف حساب", "Alinma Bank Account Statement", "stc bank statement"]);
  if (layout === "ltr") lines = [head, "Date Description Amount Balance", `${D(rows[0])} Opening balance ${money(open)}`, ...rows.map(r => `${D(r)} ${time()} ${r.desc} ${money(Math.abs(r.amt))} ${money(r.bal)}`)];
  if (layout === "debit-credit") lines = [head, "Date Description Debit Credit Balance", `${D(rows[0])} الرصيد الافتتاحي ${money(open)}`, ...rows.map(r => `${D(r)} ${r.desc} ${r.amt < 0 ? money(-r.amt) + " 0.00" : "0.00 " + money(r.amt)} ${money(r.bal)}`)];
  if (layout === "signed") lines = [head, ...rows.map(r => `${D(r)} Ref ${ref()} ${r.desc} ${r.amt < 0 ? "-" : "+"}${money(Math.abs(r.amt))} SAR`)];
  if (layout === "rtl") lines = [head, `${money(open)} الرصيد الافتتاحي ${D(rows[0])}`, ...rows.map(r => `${money(r.bal)} ${money(Math.abs(r.amt))} ${r.desc} ${D(r)}`)];
  if (layout === "csv") lines = ["Date,Description,Debit,Credit,Balance", `${D(rows[0])},Opening balance,,,"${money(open)}"`, ...rows.map(r => `${D(r)},"${r.desc}",${r.amt < 0 ? `"${money(-r.amt)}"` : ""},${r.amt > 0 ? `"${money(r.amt)}"` : ""},"${money(r.bal)}"`)];
  if (layout === "one-line") lines = [[head, `${D(rows[0])} Opening balance ${money(open)}`, ...rows.map(r => `${D(r)} ${r.desc} ${money(Math.abs(r.amt))} ${money(r.bal)}`)].join("   ")];
  if (layout === "words") lines = [head, ...rows.map(r => `${D(r)} ${r.desc} ${money(Math.abs(r.amt))} ${r.amt < 0 ? "مدين" : "دائن"}`)];
  return { text: lines.join("\n"), rows };
}

if (process.argv[2]) { const st = parseStatement(fs.readFileSync(process.argv[2], "utf8")); console.log(st.bank, st.txs.length, "rows"); st.txs.forEach(t => console.log(t.date, t.amount, t.desc, "→", merchantCat(t.desc) || "?")); process.exit(0); }

const LAYOUTS = ["ltr", "debit-credit", "signed", "rtl", "csv", "one-line", "words"];
let allRows = 0, allFound = 0, allExact = 0, wrongSign = 0, cats = 0, catRight = 0, catKnown = 0;
for (const L of LAYOUTS) {
  let rows = 0, found = 0, exact = 0;
  for (let k = 0; k < 30; k++) {
    const { text, rows: truth } = makeStatement(L), got = parseStatement(text).txs;
    rows += truth.length; found += Math.min(got.length, truth.length);
    truth.forEach((r, i) => { const g = got[i]; if (g && g.date === r.d && Math.abs(g.amount - r.amt) < .005) exact++; else if (g && Math.abs(Math.abs(g.amount) - Math.abs(r.amt)) < .005) wrongSign++;
      if (r.cat && g) { cats++; const c = merchantCat(g.desc); if (c) { catKnown++; if (c === r.cat) catRight++; } } });
  }
  allRows += rows; allFound += found; allExact += exact;
  console.log(`${L.padEnd(13)} rows read ${(found / rows * 100).toFixed(1)}%   date+amount+sign right ${(exact / rows * 100).toFixed(1)}%`);
}
console.log(`ALL: ${allRows} rows, ${(allExact / allRows * 100).toFixed(1)}% fully right, ${wrongSign} wrong sign`);
console.log(`Categories in code: ${(catKnown / cats * 100).toFixed(1)}% of shop rows matched our merchant list, ${(catRight / Math.max(1, catKnown) * 100).toFixed(1)}% of those right (the test shops come from the same list, so real coverage needs real statements). Unmatched names would go to the AI as a name only.`);
