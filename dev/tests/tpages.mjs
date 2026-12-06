// Dabbir's three pages for the web (privacy, terms, support): node dev/tests/tpages.mjs (no network, needs python3)
// The pages in public/dabbir are what their texts in data/ build to, each links the other two, none is published
// with a blank in it, and the builder stops at a blank it does not know.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("../../", import.meta.url).pathname, tmp = mkdtempSync(join(tmpdir(), "dabbir-pages-"));
const build = (src, out) => spawnSync("python3", [join(root, "scripts/build-dabbir-page.py"), src, out], { encoding: "utf8" });
const pages = ["privacy", "terms", "support"];
for (const p of pages) {
  const r = build(join(root, `data/dabbir-${p}.md`), join(tmp, `${p}.html`));
  assert.equal(r.status, 0, `${p} builds: ${r.stderr}`);
  const made = readFileSync(join(tmp, `${p}.html`), "utf8"), kept = readFileSync(join(root, `public/dabbir/${p}.html`), "utf8");
  assert.equal(made, kept, `public/dabbir/${p}.html is what data/dabbir-${p}.md builds to (run the builder and commit the page)`);
  assert.ok(!made.includes("____"), `${p}: no blank is published`);
  for (const o of pages.filter(x => x !== p)) assert.ok(made.includes(`<a href="${o}">`), `${p} links ${o}`);
  assert.ok(!made.includes(`<a href="${p}">`), `${p} does not link itself`);
  assert.ok(/<html lang="ar" dir="rtl">/.test(made) && /<section id="en" lang="en" dir="ltr">/.test(made), `${p}: Arabic first, then English`);
  assert.ok(!/<script|<img|<link|@import|url\(/i.test(made), `${p}: nothing is loaded from anywhere`);
  // while the facts are missing the build says so, line by line
  const waiting = r.stdout.split("\n").filter(l => l.startsWith("DRAFT, still waiting for:"));
  const blanks = readFileSync(join(root, `data/dabbir-${p}.md`), "utf8").split("\n").filter(l => l.includes("____"));
  assert.equal(waiting.length, blanks.length, `${p}: every blank in the text is listed as waiting`);
}
// the texts say the same in both languages, section for section (the builder checks it; here it is seen to refuse)
const src = readFileSync(join(root, "data/dabbir-terms.md"), "utf8");
writeFileSync(join(tmp, "one-less.md"), src.replace("## Licence\n", ""));
assert.notEqual(build(join(tmp, "one-less.md"), join(tmp, "terms.html")).status, 0, "a section missing in one language stops the build");
writeFileSync(join(tmp, "blank.md"), src.replace("## وش هو دبّر\n", "## وش هو دبّر\nسعره ____ ريال.\n"));
const blank = build(join(tmp, "blank.md"), join(tmp, "terms.html"));
assert.notEqual(blank.status, 0, "a blank the builder does not know stops the build");
assert.match(blank.stderr, /a blank this script does not know/);
assert.notEqual(build(join(root, "data/dabbir-terms.md"), join(tmp, "other.html")).status, 0, "a page it does not know stops the build");
// the support page is where the App Store's support link leads: how to cancel, to restore, to get money back, to delete
const support = readFileSync(join(root, "public/dabbir/support.html"), "utf8");
for (const w of ["إلغاء الاشتراك", "استرجع اشتراكي", "reportaproblem.apple.com", "آخر زر فيه", "أرسل ملاحظاتك", "Cancel Subscription"]) assert.ok(support.includes(w), "support says: " + w);
// the terms say what the app's own terms sheet says about the plans, and no price that could go out of date
const terms = readFileSync(join(root, "public/dabbir/terms.html"), "utf8");
for (const w of ["١٠ ملاحظات ذكية", "١٠٠ ملاحظة ذكية", "٣٠٠ ملاحظة ذكية", "10 smart notes in total", "stdeula",
  // the three sections legal added on 6 Dec: the AI and prayer times, responsibility, governing law
  "أم القرى", "Umm al-Qura", "ممكن يخطئ", "can make mistakes", "في حدود ما يسمح به النظام", "To the extent the law allows", "المحاكم المختصة في المملكة", "competent courts in the Kingdom"]) assert.ok(terms.includes(w), "terms say: " + w);
assert.ok(!/ريال|SAR|9\.99|14\.99|٩٫٩٩|١٤٫٩٩/.test(terms), "no price on the terms page");
execFileSync("rm", ["-rf", tmp]);
console.log("tpages ok");
