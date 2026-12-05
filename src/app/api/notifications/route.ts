import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { canManage, logAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email";
import { getLowStockItems, getOwnerEmail, resolveAlertEmail, sendLowStockDigest } from "@/lib/stock-alerts";

const settingsSchema = z.object({
  enabled: z.boolean().optional(),
  email: z.union([z.string().trim().email(), z.literal(""), z.null()]).optional(),
});

export async function GET() {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa melihat notifikasi." }, { status: 403 });

  const workspace = await db.workspace.findUnique({
    where: { id: context.workspaceId },
    select: { lowStockAlert: true, lowStockEmail: true, lowStockSentAt: true },
  });
  if (!workspace) return NextResponse.json({ error: "Ruang kerja tidak ditemukan." }, { status: 404 });

  const [items, ownerEmail, recipient] = await Promise.all([
    getLowStockItems(context.workspaceId),
    getOwnerEmail(context.workspaceId),
    resolveAlertEmail({ id: context.workspaceId, lowStockEmail: workspace.lowStockEmail }),
  ]);

  return NextResponse.json({
    enabled: workspace.lowStockAlert,
    email: workspace.lowStockEmail ?? "",
    ownerEmail: ownerEmail ?? "",
    recipient: recipient ?? "",
    lastSentAt: workspace.lowStockSentAt,
    lowStockCount: items.length,
    emailConfigured: isEmailConfigured(),
  });
}

export async function PATCH(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa mengatur notifikasi." }, { status: 403 });

  const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Pengaturan tidak valid." }, { status: 400 });
  if (parsed.data.enabled === undefined && parsed.data.email === undefined) {
    return NextResponse.json({ error: "Tidak ada perubahan." }, { status: 400 });
  }

  const email = parsed.data.email?.trim() || null;
  const workspace = await db.workspace.update({
    where: { id: context.workspaceId },
    data: {
      ...(parsed.data.enabled !== undefined ? { lowStockAlert: parsed.data.enabled } : {}),
      ...(email !== undefined ? { lowStockEmail: email } : {}),
    },
    select: { lowStockAlert: true, lowStockEmail: true, lowStockSentAt: true },
  });

  await logAudit({
    workspaceId: context.workspaceId,
    userId: context.user.id,
    action: "NOTIFICATION_UPDATE",
    entity: "workspace",
    entityId: context.workspaceId,
    detail: `Notifikasi stok menipis ${workspace.lowStockAlert ? "diaktifkan" : "dimatikan"}${email ? ` ke ${email}` : ""}.`,
  });

  return NextResponse.json({
    enabled: workspace.lowStockAlert,
    email: workspace.lowStockEmail ?? "",
    lastSentAt: workspace.lowStockSentAt,
  });
}

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa mengirim notifikasi." }, { status: 403 });
  if (!isEmailConfigured()) {
    return NextResponse.json({ error: "Email belum diatur di server. Hubungi admin." }, { status: 503 });
  }

  const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
  if (body?.action !== "test") return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });

  try {
    const origin = new URL(request.url).origin;
    const result = await sendLowStockDigest(context.workspaceId, { appUrl: origin, test: true });
    if (!result.sent) {
      return NextResponse.json({ error: "Email penerima belum diisi." }, { status: 400 });
    }
    await logAudit({
      workspaceId: context.workspaceId,
      userId: context.user.id,
      action: "NOTIFICATION_TEST",
      entity: "workspace",
      entityId: context.workspaceId,
      detail: `Mengirim contoh email stok menipis ke ${result.to}.`,
    });
    return NextResponse.json({ sent: true, to: result.to, count: result.count });
  } catch {
    return NextResponse.json({ error: "Email gagal dikirim. Periksa pengaturan email server." }, { status: 502 });
  }
}
