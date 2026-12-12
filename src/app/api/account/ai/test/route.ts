import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth";
import { consumeRateLimit, tooManyRequests } from "@/lib/rate-limit";
import { getAiCredentials } from "@/lib/ai/credentials";
import { canManage } from "@/lib/audit";
import { testAiCredentials } from "@/lib/ai/provider";

export async function POST() {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa menguji AI." }, { status: 403 });

  const limit = await consumeRateLimit(`ai-test:${context.workspaceId}`, 6, 10 * 60);
  if (!limit.allowed) return tooManyRequests(limit.retryAfter);

  const credentials = await getAiCredentials(context.workspaceId);
  if (!credentials) {
    return NextResponse.json({ ok: false, error: "Belum ada key AI. Simpan key terlebih dahulu." });
  }

  const result = await testAiCredentials(credentials);
  return NextResponse.json({ ...result, source: credentials.source, model: credentials.model });
}
