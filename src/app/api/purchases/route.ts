import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManage, logAudit } from "@/lib/audit";
import { checkLowStockPush } from "@/lib/low-stock-push";

const itemSchema = z.object({
  productId: z.string().min(1),
  locationCode: z.string().min(1),
  quantity: z.number().int().positive(),
  unitCost: z.number().int().min(0),
});
const purchaseSchema = z.object({
  purchaseDate: z.coerce.date().default(new Date()),
  supplier: z.string().trim().min(1).optional(),
  invoiceNo: z.string().trim().optional(),
  notes: z.string().trim().optional(),
  items: z.array(itemSchema).min(1),
});

export async function GET() {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  // Staf tidak perlu riwayat pembelian (berisi harga modal).
  if (!canManage(context.user.role)) return NextResponse.json([]);
  return NextResponse.json(
    await db.purchase.findMany({
      where: { workspaceId: context.workspaceId },
      include: {
        supplier: { select: { id: true, name: true } },
        items: {
          select: {
            id: true,
            quantity: true,
            unitCost: true,
            product: { select: { id: true, name: true, unit: true } },
            location: { select: { id: true, code: true, name: true } },
          },
        },
      },
      orderBy: { purchaseDate: "desc" },
      take: 100,
    }),
  );
}

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  const parsed = purchaseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data pembelian tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  const canViewCost = canManage(context.user.role);
  const purchase = await db.$transaction(async (tx) => {
    let supplier = input.supplier
      ? await tx.supplier.findFirst({ where: { workspaceId: context.workspaceId, name: input.supplier } })
      : null;
    if (supplier?.archivedAt) {
      supplier = await tx.supplier.update({ where: { id: supplier.id }, data: { archivedAt: null } });
    }
    if (!supplier && input.supplier) {
      supplier = await tx.supplier.create({ data: { workspaceId: context.workspaceId, name: input.supplier } });
    }
    const created = await tx.purchase.create({ data: { workspaceId: context.workspaceId, purchaseDate: input.purchaseDate, invoiceNo: input.invoiceNo, notes: input.notes, totalCost: 0, supplierId: supplier?.id } });
    let actualTotal = 0;
    for (const item of input.items) {
      const location = await tx.location.findFirst({ where: { workspaceId: context.workspaceId, code: item.locationCode } });
      if (!location) throw new Error(`Lokasi ${item.locationCode} tidak ditemukan.`);
      const product = await tx.product.findFirst({
        where: { id: item.productId, workspaceId: context.workspaceId, archivedAt: null },
        select: {
          id: true,
          cost: true,
          stockLevels: { select: { quantity: true } },
          purchaseItems: { where: { purchase: { cancelledAt: null } }, select: { quantity: true, unitCost: true } },
        },
      });
      if (!product) throw new Error("Barang tidak ditemukan.");
      // Staf tidak boleh menentukan harga modal; server memakai rata-rata yang ada.
      const purchasedQty = product.purchaseItems.reduce((sum, entry) => sum + entry.quantity, 0);
      const purchasedCost = product.purchaseItems.reduce((sum, entry) => sum + entry.quantity * entry.unitCost, 0);
      const existingCost = product.cost > 0 ? product.cost : purchasedQty > 0 ? Math.round(purchasedCost / purchasedQty) : 0;
      const unitCost = canViewCost ? item.unitCost : existingCost;
      actualTotal += unitCost * item.quantity;
      const currentStock = product.stockLevels.reduce((sum, level) => sum + level.quantity, 0);
      await tx.purchaseItem.create({ data: { purchaseId: created.id, productId: item.productId, locationId: location.id, quantity: item.quantity, unitCost } });
      await tx.stockLevel.upsert({ where: { productId_locationId: { productId: item.productId, locationId: location.id } }, update: { quantity: { increment: item.quantity } }, create: { productId: item.productId, locationId: location.id, quantity: item.quantity } });
      if (canViewCost && unitCost > 0) {
        const nextCost = currentStock > 0 && existingCost > 0
          ? Math.round((currentStock * existingCost + item.quantity * unitCost) / (currentStock + item.quantity))
          : unitCost;
        await tx.product.update({ where: { id: product.id }, data: { cost: nextCost } });
      }
      await tx.stockMovement.create({ data: { productId: item.productId, locationId: location.id, type: "MASUK", quantity: item.quantity, referenceType: "PURCHASE", referenceId: created.id, userId: context.user.id } });
    }
    await tx.purchase.update({ where: { id: created.id }, data: { totalCost: actualTotal } });
    return { ...created, totalCost: actualTotal };
  });
  await logAudit({
    workspaceId: context.workspaceId,
    userId: context.user.id,
    action: "PURCHASE_CREATE",
    entity: "purchase",
    entityId: purchase.id,
    detail: `Mencatat pembelian ${input.items.length} jenis barang (total Rp${purchase.totalCost.toLocaleString("id-ID")}).`,
  });
  await Promise.all(input.items.map((item) => checkLowStockPush(item.productId).catch(() => undefined)));
  return NextResponse.json(purchase, { status: 201 });
}

const cancelSchema = z.object({ id: z.string().min(1) });

export async function PATCH(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa membatalkan pembelian." }, { status: 403 });

  const parsed = cancelSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Pembelian tidak dikenal." }, { status: 400 });

  const purchase = await db.purchase.findFirst({
    where: { id: parsed.data.id, workspaceId: context.workspaceId },
    include: {
      items: {
        include: {
          product: { select: { name: true, unit: true } },
          location: { select: { name: true } },
        },
      },
    },
  });
  if (!purchase) return NextResponse.json({ error: "Pembelian tidak ditemukan." }, { status: 404 });
  if (purchase.cancelledAt) return NextResponse.json({ error: "Pembelian ini sudah dibatalkan." }, { status: 400 });

  try {
    await db.$transaction(async (tx) => {
      const claimed = await tx.purchase.updateMany({
        where: { id: purchase.id, cancelledAt: null },
        data: { cancelledAt: new Date() },
      });
      if (claimed.count === 0) throw new Error("Pembelian ini sudah dibatalkan.");

      for (const item of purchase.items) {
        const level = await tx.stockLevel.findUnique({
          where: { productId_locationId: { productId: item.productId, locationId: item.locationId } },
        });
        const available = level?.quantity ?? 0;
        if (!level || available < item.quantity) {
          throw new Error(
            `Stok ${item.product.name} di ${item.location.name} tinggal ${available} ${item.product.unit}. Sesuaikan stok dulu sebelum membatalkan.`,
          );
        }
        await tx.stockLevel.update({ where: { id: level.id }, data: { quantity: { decrement: item.quantity } } });
        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            locationId: item.locationId,
            type: "KOREKSI",
            quantity: -item.quantity,
            reason: `Pembatalan pembelian ${purchase.invoiceNo ?? purchase.id}`,
            referenceType: "PURCHASE_CANCEL",
            referenceId: purchase.id,
            userId: context.user.id,
          },
        });
      }
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Pembelian gagal dibatalkan." },
      { status: 400 },
    );
  }

  await logAudit({
    workspaceId: context.workspaceId,
    userId: context.user.id,
    action: "PURCHASE_CANCEL",
    entity: "purchase",
    entityId: purchase.id,
    detail: `Membatalkan pembelian ${purchase.invoiceNo ? `nota ${purchase.invoiceNo}` : purchase.id} (${purchase.items.length} jenis barang, total Rp${purchase.totalCost.toLocaleString("id-ID")}). Stok dikurangi kembali.`,
  });

  return NextResponse.json({ success: true });
}
