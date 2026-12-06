// Scores the voice-note router against a real model on dev/eval/notes-v2.json (106 Najdi/Saudi notes with
// the right kinds, amounts, sets/reps/kg and due dates). Costs a few cents.
// DEEPSEEK_API_KEY=... node dev/eval/run.mjs                       (today's model)
// AI_KEY=... [AI_BASE=https://api.groq.com/openai/v1 AI_MODEL=openai/gpt-oss-120b] node dev/eval/run.mjs
// Add a second argument to save the raw answers: node dev/eval/run.mjs out.json
import fs from "node:fs";
import { routePrompt, normalizeRouted } from "../../lib/route.js";
const cases = JSON.parse(fs.readFileSync(new URL("./notes-v2.json", import.meta.url)));
const P = process.env.AI_KEY
  ? { base: process.env.AI_BASE || "https://api.groq.com/openai/v1", key: process.env.AI_KEY, model: process.env.AI_MODEL || "openai/gpt-oss-120b" }
  : { base: process.env.DEEPSEEK_BASE || "https://api.deepseek.com", key: process.env.DEEPSEEK_API_KEY, model: process.env.DEEPSEEK_MODEL || "deepseek-chat" };
const sys = routePrompt({ today: "2026-11-28", weekday: "Saturday" });

export function score(c, items) {
  const want = c.want, got = items.map(i => ({ ...i }));
  const kinds = a => a.map(i => i.kind).sort().join(",");
  const kindsOk = kinds(want) === kinds(got);
  let fieldsOk = kindsOk, wrongAmount = 0, moneyAsFood = 0, amountsWanted = 0, amountsRight = 0;
  for (const w of want) {
    const g = got.find(i => i.kind === w.kind && !i._used); if (g) g._used = true;
    if (w.kind === "expense") { amountsWanted++; if (!g) { fieldsOk = false; continue; }
      if ((w.amount ?? null) === (g.amount ?? null) || (w.amount != null && g.amount != null && Math.abs(w.amount - g.amount) < .01)) amountsRight++;
      else { fieldsOk = false; if (g.amount != null) wrongAmount++; } }
    if (!g) continue;
    if (w.kind === "gym") for (const k of ["sets", "reps", "kg"]) if (w[k] != null && g[k] !== w[k]) fieldsOk = false;
    if (w.kind === "task" && w.due && g.due !== w.due) fieldsOk = false;
  }
  if (want.some(w => w.kind === "expense") && !got.some(g => g.kind === "expense") && got.some(g => g.kind === "food")) moneyAsFood++;
  return { kindsOk, fieldsOk, wrongAmount, moneyAsFood, amountsWanted, amountsRight };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!P.key) { console.error("set AI_KEY or DEEPSEEK_API_KEY"); process.exit(1); }
  const T = { kinds: 0, full: 0, wrongAmount: 0, moneyAsFood: 0, aw: 0, ar: 0 }, bad = [], raw = [];
  let inTok = 0, outTok = 0, ms = 0; const errs = {};
  for (const c of cases) {
    const t0 = Date.now(); let out = {}, j = {};
    for (let tries = 0; tries < 3; tries++) {
      try {
        const r = await fetch(P.base + "/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + P.key },
          body: JSON.stringify({ model: P.model, temperature: 0, max_tokens: 1300, ...(/gpt-oss/.test(P.model) ? { reasoning_effort: "low" } : {}), response_format: { type: "json_object" },
            messages: [{ role: "system", content: sys }, { role: "user", content: c.t }] }) });
        j = await r.json(); if (!r.ok) throw new Error(`HTTP ${r.status}: ${j.error?.message || JSON.stringify(j).slice(0, 160)}`);
        out = JSON.parse(j.choices[0].message.content); break;
      } catch (e) { if (tries === 2) errs[e.message] = (errs[e.message] || 0) + 1; await new Promise(r => setTimeout(r, 1500)); }
    }
    ms += Date.now() - t0; inTok += j.usage?.prompt_tokens || 0; outTok += j.usage?.completion_tokens || 0; raw.push({ t: c.t, out });
    const items = normalizeRouted(out, c.t), s = score(c, items);
    T.kinds += s.kindsOk; T.full += s.fieldsOk; T.wrongAmount += s.wrongAmount; T.moneyAsFood += s.moneyAsFood; T.aw += s.amountsWanted; T.ar += s.amountsRight;
    if (!s.fieldsOk) bad.push(`${c.t}\n      got  ${JSON.stringify(items.map(({ said, ...i }) => i))}\n      want ${JSON.stringify(c.want)}`);
  }
  const n = cases.length, pct = x => (x / n * 100).toFixed(1) + "%";
  if (Object.keys(errs).length) console.log("API errors:", JSON.stringify(errs));
  console.log(`${P.model} on ${n} notes: right type ${pct(T.kinds)}, fully right ${pct(T.full)}, money amounts right ${T.ar}/${T.aw}, wrong amounts saved ${T.wrongAmount}, money filed as food ${T.moneyAsFood}`);
  console.log(`avg ${Math.round(ms / n)} ms, ${Math.round(inTok / n)} in + ${Math.round(outTok / n)} out tokens per note`);
  bad.forEach(b => console.log("  ✗ " + b));
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(raw, null, 1));
}
