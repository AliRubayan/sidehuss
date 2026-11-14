// Routine email worker: receives forwarded university (Blackboard) emails at t-<code>@<domain>,
// asks DeepSeek to pull out assignments and due dates, and keeps ONLY those tasks in KV
// for the app to pick up. The email itself is not stored.
import PostalMime from "postal-mime";

export default {
  async email(message, env, ctx) {
    const to = (message.to || "").toLowerCase();
    const m = to.match(/^t-([a-z0-9]{10})@/);
    if (!m) { message.setReject("Unknown address"); return; }
    const code = m[1];
    if (!(await env.KV.get(`mail:${code}`))) { message.setReject("Unknown address"); return; }

    const raw = await new Response(message.raw).arrayBuffer();
    const mail = await PostalMime.parse(raw);

    // Gmail asks to confirm a new forwarding address: hand the link to the app so the user can tap it.
    const from = (mail.from?.address || message.from || "").toLowerCase();
    if (from.includes("forwarding-noreply@google.com")) {
      const body = (mail.text || "") + " " + (mail.html || "");
      const link = (body.match(/https:\/\/(?:mail-settings|mail)\.google\.com\/mail\/[^\s"'<>]+/) || [])[0];
      if (link) await push(env, code, [{ id: crypto.randomUUID().slice(0, 8), kind: "verify", link: link.replace(/&amp;/g, "&"), at: Date.now() }]);
      return;
    }
    const text = ((mail.subject || "") + "\n\n" + (mail.text || stripHtml(mail.html || ""))).slice(0, 12000);
    if (!text.trim() || !env.DEEPSEEK_API_KEY) return;

    const sent = mail.date ? new Date(mail.date) : new Date();
    const out = await ask(env, text, sent.toISOString().slice(0, 10));
    const tasks = (out.tasks || []).slice(0, 10).map(t => ({
      id: crypto.randomUUID().slice(0, 8),
      title: String(t.title || "").trim().slice(0, 80),
      course: String(t.course || "").trim().slice(0, 40),
      due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || "") ? t.due : null,
      kind: ["assignment", "quiz", "exam", "announcement"].includes(t.kind) ? t.kind : "assignment",
      at: Date.now()
    })).filter(t => t.title && t.kind !== "announcement");
    if (!tasks.length) return;

    await push(env, code, tasks);
  }
};

async function push(env, code, items) {
  const key = `inbox:${code}`;
  const old = (await env.KV.get(key, "json")) || [];
  const seen = new Set(old.map(x => (x.title || x.link) + "|" + x.due));
  const merged = [...old, ...items.filter(t => !seen.has((t.title || t.link) + "|" + t.due))].slice(-100);
  await env.KV.put(key, JSON.stringify(merged), { expirationTtl: 60 * 60 * 24 * 60 });
}

async function ask(env, text, sentDate) {
  const base = (env.DEEPSEEK_BASE || "https://api.deepseek.com").replace(/\/$/, "");
  const r = await fetch(base + "/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + env.DEEPSEEK_API_KEY },
    body: JSON.stringify({
      model: env.DEEPSEEK_MODEL || "deepseek-flash", temperature: 0.1, max_tokens: 700, response_format: { type: "json_object" },
      messages: [
        { role: "system", content: `You read university LMS notification emails (Blackboard, Arabic or English) for a Saudi student.
Return JSON only: {"tasks":[{"title":"short Arabic title","course":"course name","due":"YYYY-MM-DD or null","kind":"assignment|quiz|exam|announcement"}]}
Only include things the student must do or attend. The email was sent on ${sentDate}; resolve relative dates from that. Never invent dates.` },
        { role: "user", content: text }
      ]
    })
  });
  if (!r.ok) return { tasks: [] };
  const j = await r.json();
  try { return JSON.parse(j.choices?.[0]?.message?.content || "{}"); } catch { return { tasks: [] }; }
}
const stripHtml = h => h.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
