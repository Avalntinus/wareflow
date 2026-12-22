import type { AiCredentials } from "@/lib/ai/credentials";
import { DEFAULT_AI_MODEL } from "@/lib/ai/models";

export type AiResult = { text: string; inputTokens?: number; outputTokens?: number };

export type AiFailure = "quota" | "unavailable" | "unauthorized" | "model" | "provider" | "network";

export class AiProviderError extends Error {
  constructor(readonly code: AiFailure) {
    super(code);
    this.name = "AiProviderError";
  }
}

export function mapGeminiStatus(status: number): AiFailure {
  if (status === 429) return "quota";
  if (status === 503) return "unavailable";
  if (status === 404) return "model";
  if (status === 400 || status === 401 || status === 403) return "unauthorized";
  return "provider";
}

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

function apiUrl(model: string) {
  return `${API_BASE}/${encodeURIComponent(model)}:generateContent`;
}

/** Key dikirim lewat header, bukan query string, agar tidak muncul di log/proxy. */
function apiHeaders(apiKey: string) {
  return { "Content-Type": "application/json", "x-goog-api-key": apiKey };
}

type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };

async function request(parts: GeminiPart[], credentials: AiCredentials, timeoutMs: number, generationConfig?: Record<string, unknown>) {
  let response: Response;
  try {
    response = await fetch(apiUrl(credentials.model), {
      method: "POST",
      headers: apiHeaders(credentials.apiKey),
      body: JSON.stringify({ contents: [{ parts }], ...(generationConfig ? { generationConfig } : {}) }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new AiProviderError("network");
  }
  if (!response.ok) throw new AiProviderError(mapGeminiStatus(response.status));
  const data = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  return {
    text: data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "",
    inputTokens: data.usageMetadata?.promptTokenCount,
    outputTokens: data.usageMetadata?.candidatesTokenCount,
  };
}

/**
 * Model pilihan user dicoba dulu. Kalau model sedang sibuk (503) atau tidak
 * tersedia (404), otomatis ulang sekali dengan model ringan.
 */
export async function generateParts(
  parts: GeminiPart[],
  credentials: AiCredentials,
  options: { fallbackModel?: string; timeoutMs?: number; generationConfig?: Record<string, unknown> } = {},
) {
  const timeoutMs = options.timeoutMs ?? 8000;
  try {
    const result = await request(parts, credentials, timeoutMs, options.generationConfig);
    return { ...result, model: credentials.model, usedFallbackModel: false };
  } catch (error) {
    const fallbackModel = options.fallbackModel ?? DEFAULT_AI_MODEL;
    const canRetry =
      error instanceof AiProviderError &&
      (error.code === "unavailable" || error.code === "model") &&
      credentials.model !== fallbackModel;
    if (!canRetry) throw error;

    const retryTimeout = Math.min(timeoutMs, 6000);
    const result = await request(parts, { ...credentials, model: fallbackModel }, retryTimeout, options.generationConfig);
    return { ...result, model: fallbackModel, usedFallbackModel: true };
  }
}

export async function generateText(
  prompt: string,
  credentials: AiCredentials,
  options: { fallbackModel?: string; timeoutMs?: number; generationConfig?: Record<string, unknown> } = {},
) {
  return generateParts([{ text: prompt }], credentials, options);
}

export async function testAiCredentials(credentials: AiCredentials) {
  try {
    await request([{ text: "Balas dengan satu kata: OK" }], credentials, 10000);
    return { ok: true as const, model: credentials.model };
  } catch (error) {
    if (!(error instanceof AiProviderError)) {
      return { ok: false as const, error: "Tes koneksi gagal." };
    }
    const messages: Record<AiFailure, string> = {
      quota: "Kuota Gemini habis/dibatasi (429). Tunggu beberapa saat atau pakai key/proyek lain.",
      unavailable: "Model sedang sibuk (503). Coba model ringan gemini-3.5-flash-lite.",
      unauthorized: "Kunci API ditolak Google (400/401/403). Periksa key Anda atau buat key baru.",
      model: "Model tidak tersedia untuk key ini (404). Pilih gemini-3.5-flash-lite.",
      network: "Tidak bisa menghubungi Google. Periksa jaringan server.",
      provider: "Layanan Gemini sedang bermasalah. Coba lagi nanti.",
    };
    return { ok: false as const, error: messages[error.code] };
  }
}
