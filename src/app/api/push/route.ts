import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { canManage } from "@/lib/audit";
import { db } from "@/lib/db";
import { getVapidKeys, isPushConfigured, sendPushToUser } from "@/lib/push";

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(10),
    auth: z.string().min(4),
  }),
});

const actionSchema = z.union([
  z.object({ action: z.literal("test") }),
  subscribeSchema,
]);

export async function GET() {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa mengatur notifikasi." }, { status: 403 });

  const count = await db.pushSubscription.count({ where: { userId: context.user.id } });
  return NextResponse.json({
    configured: isPushConfigured(),
    publicKey: getVapidKeys().publicKey,
    subscribed: count > 0,
    devices: count,
  });
}

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa mengatur notifikasi." }, { status: 403 });
  if (!isPushConfigured()) return NextResponse.json({ error: "Notifikasi HP belum diatur di server." }, { status: 503 });

  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data notifikasi tidak valid." }, { status: 400 });

  if ("action" in parsed.data) {
    const result = await sendPushToUser(context.user.id, {
      title: "Wareflow",
      body: "Notifikasi HP aktif. Kami akan memberi tahu saat stok barang menipis.",
      url: "/",
      tag: "wareflow-test",
    });
    if (result.sent === 0) {
      if (result.failed > 0) {
        return NextResponse.json(
          { error: "Notifikasi gagal dikirim ke perangkat ini. Matikan lalu aktifkan kembali, atau pakai browser lain." },
          { status: 502 },
        );
      }
      return NextResponse.json({ error: "Belum ada perangkat aktif. Aktifkan notifikasi dulu di perangkat ini." }, { status: 400 });
    }
    return NextResponse.json({ sent: result.sent });
  }

  await db.pushSubscription.upsert({
    where: { endpoint: parsed.data.endpoint },
    create: {
      userId: context.user.id,
      workspaceId: context.workspaceId,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
    },
    update: {
      userId: context.user.id,
      workspaceId: context.workspaceId,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
    },
  });

  const devices = await db.pushSubscription.count({ where: { userId: context.user.id } });
  return NextResponse.json({ subscribed: true, devices });
}

export async function DELETE(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa mengatur notifikasi." }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  if (!endpoint) return NextResponse.json({ error: "Perangkat tidak dikenal." }, { status: 400 });

  await db.pushSubscription.deleteMany({ where: { userId: context.user.id, endpoint } });
  return NextResponse.json({ subscribed: false, devices: 0 });
}
