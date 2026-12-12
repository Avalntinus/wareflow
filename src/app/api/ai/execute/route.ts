import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { db } from "@/lib/db";
import { consumeRateLimit, tooManyRequests } from "@/lib/rate-limit";
import { AssistantActionError, executeAssistantAction } from "@/lib/ai/assistant-service";
import { canManage, logAudit } from "@/lib/audit";
import { checkLowStockPush } from "@/lib/low-stock-push";

const actionSchema = z.object({
  intent: z.enum(["add_product", "stock_out", "stock_in", "edit_product", "recategorize"]),
  args: z.record(z.string(), z.unknown()),
});

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });

  const limit = await consumeRateLimit(`ai-exec:${context.workspaceId}`, 30, 10 * 60);
  if (!limit.allowed) return tooManyRequests(limit.retryAfter);

  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Aksi tidak valid." }, { status: 400 });
  if (
    !canManage(context.user.role) &&
    (parsed.data.intent === "add_product" || parsed.data.intent === "edit_product" || parsed.data.intent === "recategorize")
  ) {
    return NextResponse.json({ error: "Hanya pemilik yang bisa menambah atau mengubah barang." }, { status: 403 });
  }
  if (!canManage(context.user.role) && parsed.data.intent === "stock_in") {
    delete parsed.data.args.unitCost;
  }

  try {
    const result = await executeAssistantAction(
      context.workspaceId,
      {
        intent: parsed.data.intent,
        args: parsed.data.args,
        summary: "",
        details: [],
      },
      context.user.id,
    );
    await db.aiUsageLog.create({
      data: { workspaceId: context.workspaceId, feature: "AKSI_AI", status: "BERHASIL" },
    });
    await logAudit({
      workspaceId: context.workspaceId,
      userId: context.user.id,
      action: "AI_ACTION",
      entity: "product",
      entityId: result.productId,
      detail: `Asisten: ${result.message}`,
    });
    if (result.productId && (parsed.data.intent === "stock_out" || parsed.data.intent === "stock_in")) {
      await checkLowStockPush(result.productId).catch(() => undefined);
    }
    return NextResponse.json({ ok: true, message: result.message, productId: result.productId });
  } catch (error) {
    const message = error instanceof AssistantActionError ? error.message : "Aksi gagal dijalankan.";
    await db.aiUsageLog.create({
      data: {
        workspaceId: context.workspaceId,
        feature: "AKSI_AI",
        status: "GAGAL",
        errorCode: message.slice(0, 120),
      },
    });
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
