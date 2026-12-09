// 验证 OpenRouter 与 NVIDIA NIM 上的新默认模型：JSON 行协议、首字延迟、思考 token 占用。
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const env = Object.fromEntries(
  fs.readFileSync(path.join(ROOT, ".env"), "utf8").split("\n").filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);

const SYS =
  "You are a professional translator inside a browser extension. Input lines are numbered segments separated by a TAB. " +
  "Translate every segment into Simplified Chinese. Never merge, split, reorder or drop segments. " +
  'Output one JSON object per line and nothing else: {"i":<index>,"t":"<translation>"}';
const SEGS = [
  "Chrome extensions are built on web technologies such as HTML, CSS, and JavaScript.",
  "A content script runs in the context of the page and can read and modify the DOM.",
  "The service worker handles network requests without blocking the user interface.",
  "Translation quality depends on how much context the model receives.",
  "Users should be able to keep scrolling while the page is being translated.",
  "If a segment fails, the extension retries it exactly once before giving up.",
];
const user = SEGS.map((s, i) => `${i}\t${s}`).join("\n");

async function run(label, baseUrl, key, model, extra = {}) {
  const t0 = Date.now();
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: SYS }, { role: "user", content: user }],
      temperature: 1,
      max_tokens: 1200,
      stream: true,
      ...extra,
    }),
  });
  if (!res.ok) {
    console.log(`[${label}] HTTP ${res.status} ${(await res.text()).slice(0, 160)}`);
    return;
  }
  let content = "";
  let reasoning = "";
  let firstContent = null;
  let usage = null;
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const parts = buf.split("\n");
    buf = parts.pop();
    for (const line of parts) {
      const s = line.trim();
      if (!s.startsWith("data:")) continue;
      const body = s.slice(5).trim();
      if (!body || body === "[DONE]") continue;
      let j;
      try { j = JSON.parse(body); } catch { continue; }
      if (j.usage) usage = j.usage;
      const d = j.choices?.[0]?.delta;
      if (!d) continue;
      if (d.reasoning) reasoning += d.reasoning;
      if (d.content) {
        if (firstContent === null) firstContent = Date.now() - t0;
        content += d.content;
      }
    }
  }
  const lines = content.split("\n").map((l) => l.trim()).filter(Boolean);
  let ok = 0;
  for (const l of lines) {
    try { const o = JSON.parse(l); if (typeof o.i === "number" && typeof o.t === "string") ok++; } catch {}
  }
  console.log(`[${label}] 首字 ${firstContent}ms 总耗时 ${Date.now() - t0}ms 合法 ${ok}/${SEGS.length} 思考字数 ${reasoning.length}`);
  console.log(`  用量 ${JSON.stringify(usage)}`);
  if (ok < SEGS.length) console.log("  原始输出:", JSON.stringify(content.slice(0, 260)));
}

await run("OR 主选 super-vl:free", env.OPENROUTER_BASE_URL, env.OPENROUTER_API_KEY, "nvidia/nemotron-3.5-super-vl:free");
await run("OR 主选 关闭思考", env.OPENROUTER_BASE_URL, env.OPENROUTER_API_KEY, "nvidia/nemotron-3.5-super-vl:free", { reasoning: { enabled: false } });
await run("OR 备用 lightning:free", env.OPENROUTER_BASE_URL, env.OPENROUTER_API_KEY, "nvidia/nemotron-3.5-lightning:free");
await run("NIM 备用 super-vl", env.NVIDIA_BASE_URL, env.NVIDIA_API_KEY, "nvidia/nemotron-3.5-super-vl-120b-a12b");
