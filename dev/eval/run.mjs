// Scores the voice-note router on 50 Najdi sentences against a real model. Costs a few cents.
// AI_KEY=... [AI_BASE=https://api.groq.com/openai/v1 AI_MODEL=openai/gpt-oss-120b] node dev/eval/run.mjs
// DEEPSEEK_API_KEY=... node dev/eval/run.mjs     (compare with today's model)
import fs from "node:fs";
import { routePrompt, normalizeRouted } from "../../lib/route.js";
const cases = JSON.parse(fs.readFileSync(new URL("./najdi-notes.json", import.meta.url)));
const P = process.env.AI_KEY
  ? { base: process.env.AI_BASE || "https://api.groq.com/openai/v1", key: process.env.AI_KEY, model: process.env.AI_MODEL || "openai/gpt-oss-120b" }
  : { base: process.env.DEEPSEEK_BASE || "https://api.deepseek.com", key: process.env.DEEPSEEK_API_KEY, model: process.env.DEEPSEEK_MODEL || "deepseek-chat" };
if (!P.key) { console.error("set AI_KEY or DEEPSEEK_API_KEY"); process.exit(1); }
const sys = routePrompt({ today: "2026-11-28", weekday: "Saturday" });
let ok = 0, inTok = 0, outTok = 0, ms = 0; const bad = [];
for (const c of cases) {
  const t0 = Date.now();
  const r = await fetch(P.base + "/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + P.key },
    body: JSON.stringify({ model: P.model, temperature: 0, max_tokens: 1300, ...(/gpt-oss/.test(P.model) ? { reasoning_effort: "low" } : {}), response_format: { type: "json_object" },
      messages: [{ role: "system", content: sys }, { role: "user", content: c.t }] }) });
  ms += Date.now() - t0;
  const j = await r.json(); inTok += j.usage?.prompt_tokens || 0; outTok += j.usage?.completion_tokens || 0;
  let out = {}; try { out = JSON.parse(j.choices[0].message.content); } catch {}
  const got = [...new Set(normalizeRouted(out, c.t).map(i => i.kind))].sort().join(","), want = [...c.k].sort().join(",");
  if (got === want) ok++; else bad.push(`${c.t}  →  ${got || "nothing"} (want ${want})`);
}
console.log(`${P.model}: ${ok}/${cases.length} right, avg ${Math.round(ms / cases.length)} ms, ${Math.round(inTok / cases.length)} in + ${Math.round(outTok / cases.length)} out tokens per note`);
bad.forEach(b => console.log("  ✗ " + b));
