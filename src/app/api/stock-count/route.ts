import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { checkLowStockPush } from "@/lib/low-stock-push";

const countSchema = z.object({
  locationCode: z.string().min(1),
  items: z.array(z.object({ productId: z.string(), countedQty: z.number().int().min(0) })).min(1),
  notes: z.string().optional(),
});

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  const parsed = countSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data stock count tidak valid." }, { status: 400 });
  const location = await db.location.findFirst({ where: { workspaceId: context.workspaceId, code: parsed.data.locationCode } });
  if (!location) return NextResponse.json({ error: "Lokasi tidak ditemukan." }, { status: 400 });
  const changedProductIds: string[] = [];
  const count = await db.$transaction(async (tx) => {
    const created = await tx.stockCount.create({ data: { workspaceId: context.workspaceId, notes: parsed.data.notes, status: "SELESAI" } });
    for (const item of parsed.data.items) {
      const product = await tx.product.findFirst({ where: { id: item.productId, workspaceId: context.workspaceId, archivedAt: null } });
      if (!product) throw new Error("Barang tidak ditemukan.");
      const current = await tx.stockLevel.findUnique({ where: { productId_locationId: { productId: item.productId, locationId: location.id } } });
      const systemQty = current?.quantity ?? 0;
      const difference = item.countedQty - systemQty;
      await tx.stockCountItem.create({ data: { stockCountId: created.id, productId: item.productId, locationId: location.id, systemQty, countedQty: item.countedQty, difference } });
      if (difference !== 0) {
        await tx.stockLevel.upsert({ where: { productId_locationId: { productId: item.productId, locationId: location.id } }, update: { quantity: item.countedQty }, create: { productId: item.productId, locationId: location.id, quantity: item.countedQty } });
        await tx.stockMovement.create({ data: { productId: item.productId, locationId: location.id, type: "KOREKSI", quantity: difference, reason: `Hitung stok ${created.id}`, userId: context.user.id } });
        changedProductIds.push(item.productId);
      }
    }
    return created;
  });
  await logAudit({
    workspaceId: context.workspaceId,
    userId: context.user.id,
    action: "STOCK_COUNT",
    entity: "stockCount",
    entityId: count.id,
    detail: `Hitung stok di ${location.name}: ${parsed.data.items.length} barang.`,
  });
  await Promise.all(changedProductIds.map((productId) => checkLowStockPush(productId).catch(() => undefined)));
  return NextResponse.json(count, { status: 201 });
}
