import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManage } from "@/lib/audit";

export async function GET() {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa melihat aktivitas." }, { status: 403 });

  const logs = await db.auditLog.findMany({
    where: { workspaceId: context.workspaceId },
    include: { user: { select: { name: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json(
    logs.map((log) => ({
      id: log.id,
      action: log.action,
      entity: log.entity,
      detail: log.detail,
      createdAt: log.createdAt,
      user: log.user,
    })),
  );
}
