import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { consumeRateLimit, tooManyRequests } from "@/lib/rate-limit";
import { deleteAiConfig, getAiStatus, saveAiConfig } from "@/lib/ai/credentials";
import { hasAiSecret } from "@/lib/ai/secret";
import { normalizeApiKey } from "@/lib/ai/key-format";
import { DEFAULT_AI_MODEL } from "@/lib/ai/models";

const saveSchema = z.object({
  // AI Studio kini menerbitkan auth key `AQ.Ab...` (mengandung titik), jadi
  // jangan batasi charset. Normalisasi dulu, validasi sebenarnya lewat Tes koneksi.
  apiKey: z
    .string()
    .trim()
    .min(20, "API key terlalu pendek.")
    .max(300, "API key terlalu panjang.")
    .regex(/^\S+$/, "Format API key tidak valid."),
  model: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "Nama model tidak valid.")
    .default(DEFAULT_AI_MODEL),
});

export async function GET() {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  return NextResponse.json(await getAiStatus(context.workspaceId));
}

export async function PATCH(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });

  if (!hasAiSecret()) {
    return NextResponse.json(
      { error: "Fitur key pribadi belum diaktifkan admin (AI_KEY_SECRET belum diatur di server)." },
      { status: 503 },
    );
  }

  const limit = await consumeRateLimit(`ai-key:${context.workspaceId}`, 10, 10 * 60);
  if (!limit.allowed) return tooManyRequests(limit.retryAfter);

  const body = (await request.json().catch(() => null)) as { apiKey?: unknown; model?: unknown } | null;
  if (body && typeof body.apiKey === "string") body.apiKey = normalizeApiKey(body.apiKey);
  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data key AI tidak valid." }, { status: 400 });
  }

  await saveAiConfig(context.workspaceId, parsed.data.apiKey, parsed.data.model);
  return NextResponse.json(await getAiStatus(context.workspaceId));
}

export async function DELETE() {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  await deleteAiConfig(context.workspaceId);
  return NextResponse.json(await getAiStatus(context.workspaceId));
}
