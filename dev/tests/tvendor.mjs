// Text for the AI goes to the provider the person agreed to, or to no one: node dev/tests/tvendor.mjs  (no server needed)
// The Dabbir app sends, with every text meant for the AI, the name of the provider on its first screen (`ai`).
// This calls the API itself with a stand-in for the network and reads which host, if any, was given the text.
import assert from "node:assert/strict";
import { onRequest } from "../../functions/api/[[path]].js";

const asked = [];
globalThis.fetch = async (url, init) => { asked.push(new URL(String(url)).hostname);
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ reply: "تمام", actions: [], items: [] }) } }] }), { headers: { "content-type": "application/json" } }); };
const DB = { prepare: () => ({ bind: () => ({ first: async () => ({ n: 1 }), run: async () => ({}), all: async () => ({ results: [] }) }) }) };
const call = async (env, path, body) => { asked.length = 0;
  const r = await onRequest({ env: { DB, ADMIN_KEY: "one-secret", ...env }, params: { path: path.split("/") }, request: new Request("https://app.invalid/api/" + path, { method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.7" }, body: JSON.stringify(body) }) });
  return { status: r.status, code: (await r.json().catch(() => ({}))).code || null, hosts: [...asked] }; };
const chat = ai => ({ messages: [{ role: "user", content: "وش أتعشى الليلة؟" }], context: "هدفه تنشيف", ...(ai === undefined ? {} : { ai }) });
const parse = ai => ({ text: "واجب فيزياء الخميس، واختبار رياضيات الأحد", today: "2026-12-06", weekday: "Sunday", defDate: "2026-12-06", courses: [], ...(ai === undefined ? {} : { ai }) });
const refused = r => r.status === 503 && r.code === "ai_vendor" && r.hosts.length === 0;

// a server that is still on DeepSeek
const DS = { DEEPSEEK_API_KEY: "d" };
let r = await call(DS, "ai/chat", chat("groq"));
assert.ok(refused(r), "a person who agreed to Groq: a server on DeepSeek passes the text to no one " + JSON.stringify(r));
r = await call(DS, "ai/parse", parse("groq")); assert.ok(refused(r), "the same for a list of tasks " + JSON.stringify(r));
r = await call(DS, "ai/food", { text: "كبسة دجاج", ai: "groq" }); assert.ok(refused(r), "and for a food " + JSON.stringify(r));
r = await call(DS, "ai/coach", { data: { level: "mid" }, ai: "groq" }); assert.ok(refused(r), "and for the coach " + JSON.stringify(r));
r = await call(DS, "note", { text: "تغديت كبسة بـ35", today: "2026-12-06", weekday: "Sunday", ai: "groq" });
assert.ok(refused(r), "and for a note, before anything else is looked at " + JSON.stringify(r));
r = await call(DS, "merchants", { names: ["PANDA 123"], ai: "groq" }); assert.ok(refused(r), "and for shop names " + JSON.stringify(r));
r = await call(DS, "ai/chat", chat());
assert.ok(r.status === 200 && r.hosts.join() === "api.deepseek.com", "a caller that names no provider (the older web app) is served as before " + JSON.stringify(r));
r = await call(DS, "ai/chat", chat("deepseek")); assert.ok(r.status === 200 && r.hosts.join() === "api.deepseek.com", "one that names DeepSeek is served by it " + JSON.stringify(r));

// a server on Groq (AI_KEY)
const GQ = { AI_KEY: "g" };
r = await call(GQ, "ai/chat", chat("groq")); assert.ok(r.status === 200 && r.hosts.join() === "api.groq.com", "agreed to Groq, served by Groq " + JSON.stringify(r));
r = await call(GQ, "ai/chat", chat(" GROQ ")); assert.ok(r.status === 200 && r.hosts.join() === "api.groq.com", "however the name is written " + JSON.stringify(r));
r = await call(GQ, "ai/parse", parse("groq")); assert.ok(r.status === 200 && r.hosts.join() === "api.groq.com", "tasks too, with no DeepSeek key on the server " + JSON.stringify(r));
r = await call(GQ, "ai/chat", chat("deepseek")); assert.ok(refused(r), "and a caller that agreed to another provider is refused " + JSON.stringify(r));
r = await call({ ...GQ, ...DS }, "ai/chat", chat("groq")); assert.ok(r.status === 200 && r.hosts.join() === "api.groq.com", "both keys on the server: Groq answers " + JSON.stringify(r));

// the app asks the server whether it has an AI at all before it offers one: a server on Groq alone says yes
const health = async env => (await (await onRequest({ env: { DB, ...env }, params: { path: ["health"] }, request: new Request("https://app.invalid/api/health") })).json()).ai;
assert.equal(await health(GQ), true, "a server with the Groq key and no other has an AI");
assert.equal(await health(DS), true); assert.equal(await health({}), false, "and one with no key has none");

// one task sent elsewhere: that task is refused, the others are not
const MIX = { AI_KEY: "g", AI_CHAT_KEY: "x", AI_CHAT_BASE: "https://llm.example.invalid/v1" };
r = await call(MIX, "ai/chat", chat("groq")); assert.ok(refused(r), "a task set up for another host is not given the text " + JSON.stringify(r));
r = await call(MIX, "ai/parse", parse("groq")); assert.ok(r.status === 200 && r.hosts.join() === "api.groq.com", "the other tasks still are " + JSON.stringify(r));

// a host the server cannot name by itself (a regional address, a test stand-in) is whose the operator says it is
const HOSTED = { AI_KEY: "g", AI_BASE: "https://ksa.llm.example.invalid/openai/v1" };
r = await call(HOSTED, "ai/chat", chat("groq")); assert.ok(refused(r), "an unknown host is not taken for Groq " + JSON.stringify(r));
r = await call({ ...HOSTED, AI_VENDOR: "groq" }, "ai/chat", chat("groq"));
assert.ok(r.status === 200 && r.hosts.join() === "ksa.llm.example.invalid", "unless the server is told whose it is (AI_VENDOR) " + JSON.stringify(r));

console.log("vendor ok: text for the AI goes to the provider the person agreed to, or to no one");
