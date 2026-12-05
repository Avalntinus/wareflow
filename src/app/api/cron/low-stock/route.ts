import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getLowStockItems, sendLowStockDigest } from "@/lib/stock-alerts";

const MIN_GAP_MS = 20 * 60 * 60 * 1000;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorized = secret
    ? request.headers.get("authorization") === `Bearer ${secret}`
    : process.env.NODE_ENV !== "production";

  if (!authorized) {
    return NextResponse.json({ error: "Tidak diizinkan." }, { status: 401 });
  }

  const workspaces = await db.workspace.findMany({
    where: { lowStockAlert: true },
    select: { id: true, lowStockSentAt: true },
  });
  const appUrl = process.env.APP_URL?.trim() || "https://wareflow-inventory.vercel.app";
  const now = Date.now();
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const workspace of workspaces) {
    if (workspace.lowStockSentAt && now - workspace.lowStockSentAt.getTime() < MIN_GAP_MS) {
      skipped += 1;
      continue;
    }
    const items = await getLowStockItems(workspace.id);
    if (items.length === 0) {
      skipped += 1;
      continue;
    }
    try {
      const result = await sendLowStockDigest(workspace.id, { appUrl });
      if (!result.sent) {
        skipped += 1;
        continue;
      }
      await db.workspace.update({ where: { id: workspace.id }, data: { lowStockSentAt: new Date() } });
      sent += 1;
    } catch {
      failed += 1;
    }
  }

  return NextResponse.json({ workspaces: workspaces.length, sent, skipped, failed });
}
