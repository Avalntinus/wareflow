import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { db } from "@/lib/db";
import { consumeRateLimit, tooManyRequests } from "@/lib/rate-limit";
import { OWNER_ONLY_INTENTS, type AssistantIntent } from "@/lib/ai/assistant";
import { AssistantActionError, executeAssistantAction } from "@/lib/ai/assistant-service";
import { canManage, logAudit } from "@/lib/audit";
import { checkLowStockPush } from "@/lib/low-stock-push";

const intentEnum = z.enum([
  "add_product",
  "stock_out",
  "stock_in",
  "set_stock",
  "move_stock",
  "edit_product",
  "archive_product",
  "recategorize",
]);

const singleActionSchema = z.object({
  intent: intentEnum,
  args: z.record(z.string(), z.unknown()),
});

const requestSchema = z.union([
  z.object({ actions: z.array(singleActionSchema).min(1).max(15) }),
  singleActionSchema,
]);

const STOCK_AFFECTING_INTENTS: ReadonlySet<AssistantIntent> = new Set([
  "stock_out",
  "stock_in",
  "set_stock",
  "move_stock",
]);

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });

  const limit = await consumeRateLimit(`ai-exec:${context.workspaceId}`, 30, 10 * 60);
  if (!limit.allowed) return tooManyRequests(limit.retryAfter);

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Aksi tidak valid." }, { status: 400 });

  const actions = "actions" in parsed.data ? parsed.data.actions : [parsed.data];
  const isOwner = canManage(context.user.role);

  for (const item of actions) {
    if (!isOwner && OWNER_ONLY_INTENTS.has(item.intent)) {
      return NextResponse.json(
        { error: "Hanya pemilik yang bisa menambah, mengubah, mengarsipkan, atau mengelompokkan barang." },
        { status: 403 },
      );
    }
    if (!isOwner && item.intent === "stock_in") {
      delete item.args.unitCost;
    }
  }

  const results: { intent: AssistantIntent; ok: boolean; message: string; productId?: string }[] = [];
  const lowStockCheckIds = new Set<string>();
  const sideEffects: Promise<unknown>[] = [];

  for (const item of actions) {
    try {
      const result = await executeAssistantAction(
        context.workspaceId,
        {
          intent: item.intent,
          args: item.args,
          summary: "",
          details: [],
        },
        context.user.id,
        { canViewCost: isOwner },
      );
      results.push({ intent: item.intent, ok: true, message: result.message, productId: result.productId });
      sideEffects.push(
        Promise.resolve(
          db.aiUsageLog.create({ data: { workspaceId: context.workspaceId, feature: "AKSI_AI", status: "BERHASIL" } }),
        ).catch(() => undefined),
        Promise.resolve(
          logAudit({
            workspaceId: context.workspaceId,
            userId: context.user.id,
            action: "AI_ACTION",
            entity: "product",
            entityId: result.productId,
            detail: `Asisten: ${result.message}`,
          }),
        ).catch(() => undefined),
      );
      if (result.productId && STOCK_AFFECTING_INTENTS.has(item.intent)) {
        lowStockCheckIds.add(result.productId);
      }
    } catch (error) {
      const message = error instanceof AssistantActionError ? error.message : "Aksi gagal dijalankan.";
      results.push({ intent: item.intent, ok: false, message });
      sideEffects.push(
        Promise.resolve(
          db.aiUsageLog.create({
            data: {
              workspaceId: context.workspaceId,
              feature: "AKSI_AI",
              status: "GAGAL",
              errorCode: message.slice(0, 120),
            },
          }),
        ).catch(() => undefined),
      );
    }
  }

  for (const productId of lowStockCheckIds) {
    sideEffects.push(checkLowStockPush(productId).catch(() => undefined));
  }
  await Promise.all(sideEffects);

  const succeeded = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);

  if (!succeeded.length) {
    return NextResponse.json(
      { ok: false, error: failed[0]?.message ?? "Aksi gagal dijalankan.", results },
      { status: 400 },
    );
  }

  const combinedMessage =
    results.length === 1
      ? succeeded[0].message
      : failed.length === 0
        ? `${succeeded.length} aksi berhasil dijalankan: ${succeeded.map((r) => r.message).join(" • ")}`
        : `${succeeded.length} berhasil, ${failed.length} gagal. ${results.map((r) => (r.ok ? `✓ ${r.message}` : `✕ ${r.message}`)).join(" • ")}`;

  return NextResponse.json({
    ok: failed.length === 0,
    partial: failed.length > 0,
    message: combinedMessage,
    productId: succeeded[0]?.productId,
    results,
  });
}
