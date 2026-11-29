import type { AiCredentials } from "@/lib/ai/credentials";

export type AiResult = { text: string; inputTokens?: number; outputTokens?: number };

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

function apiUrl(model: string) {
  return `${API_BASE}/${encodeURIComponent(model)}:generateContent`;
}

/** Key dikirim lewat header, bukan query string, agar tidak muncul di log/proxy. */
function apiHeaders(apiKey: string) {
  return { "Content-Type": "application/json", "x-goog-api-key": apiKey };
}

export async function generateText(prompt: string, credentials: AiCredentials): Promise<AiResult> {
  const response = await fetch(apiUrl(credentials.model), {
    method: "POST",
    headers: apiHeaders(credentials.apiKey),
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(response.status === 429 ? "AI_QUOTA" : "AI_PROVIDER");
  const data = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return { text: data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "" };
}

export async function testAiCredentials(credentials: AiCredentials) {
  try {
    const response = await fetch(apiUrl(credentials.model), {
      method: "POST",
      headers: apiHeaders(credentials.apiKey),
      body: JSON.stringify({ contents: [{ parts: [{ text: "Balas dengan satu kata: OK" }] }] }),
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) return { ok: true as const };
    if (response.status === 400) {
      return { ok: false as const, error: "Kunci API ditolak Google (400). Pastikan key benar dan Gemini API aktif di project Anda." };
    }
    if (response.status === 401 || response.status === 403) {
      return { ok: false as const, error: "Kunci API ditolak Google (401/403). Periksa kembali key Anda." };
    }
    if (response.status === 404) {
      return { ok: false as const, error: "Model tidak tersedia untuk kunci ini. Coba gemini-3.8-flash." };
    }
    if (response.status === 429) {
      return { ok: false as const, error: "Kunci valid, tetapi kuota Gemini sedang habis/dibatasi (429)." };
    }
    return { ok: false as const, error: `Google membalas status ${response.status}.` };
  } catch {
    return { ok: false as const, error: "Tidak bisa menghubungi Google. Periksa jaringan server." };
  }
}
