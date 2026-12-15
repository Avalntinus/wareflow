import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManage, logAudit } from "@/lib/audit";

const productSchema = z.object({
  name: z.string().trim().min(1),
  sku: z.string().trim().max(60).optional(),
  barcode: z.string().trim().max(64).optional(),
  category: z.string().trim().min(1).default("Umum"),
  unit: z.string().trim().min(1).default("pcs"),
  minStock: z.number().int().min(0).default(0),
  stock: z.number().int().min(0).default(0),
  cost: z.number().int().min(0).default(0),
  locationCode: z.string().trim().default("BELUM-DITEMPATKAN"),
});

export async function GET(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  const canViewCost = canManage(context.user.role);
  const search = new URL(request.url).searchParams.get("search")?.trim().toLowerCase();
  const products = await db.product.findMany({
    where: { workspaceId: context.workspaceId, archivedAt: null, ...(search ? { OR: [{ normalizedName: { contains: search } }, { sku: { contains: search } }] } : {}) },
    include: {
      category: true,
      stockLevels: { include: { location: true } },
      purchaseItems: { where: { purchase: { cancelledAt: null } }, select: { quantity: true, unitCost: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json(
    products.map(({ purchaseItems, ...product }) => {
      const totalPurchased = purchaseItems.reduce((sum, item) => sum + item.quantity, 0);
      const totalCost = purchaseItems.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
      const effectiveCost = product.cost > 0 ? product.cost : totalPurchased > 0 ? Math.round(totalCost / totalPurchased) : 0;
      return {
        ...product,
        cost: canViewCost ? effectiveCost : 0,
        avgCost: canViewCost ? effectiveCost : 0,
        totalStock: product.stockLevels.reduce((sum, level) => sum + level.quantity, 0),
      };
    }),
  );
}

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa menambah barang." }, { status: 403 });
  const parsed = productSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data barang tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  const normalizedName = input.name.toLowerCase().replace(/\s+/g, " ").trim();
  const duplicate = await db.product.findFirst({
    where: {
      workspaceId: context.workspaceId,
      archivedAt: null,
      OR: [
        { normalizedName },
        ...(input.sku ? [{ sku: input.sku }] : []),
        ...(input.barcode ? [{ barcode: input.barcode }] : []),
      ],
    },
  });
  if (duplicate) return NextResponse.json({ error: "Nama, SKU, atau barcode barang sudah digunakan." }, { status: 409 });
  const category = await db.category.findFirst({ where: { workspaceId: context.workspaceId, name: input.category } }) ?? await db.category.create({ data: { workspaceId: context.workspaceId, name: input.category } });
  const location = await db.location.findFirst({ where: { workspaceId: context.workspaceId, code: input.locationCode } });
  if (!location) return NextResponse.json({ error: "Lokasi tidak ditemukan." }, { status: 400 });
  const product = await db.$transaction(async (tx) => {
    const created = await tx.product.create({
      data: {
        workspaceId: context.workspaceId,
        name: input.name,
        normalizedName,
        sku: input.sku || null,
        barcode: input.barcode || null,
        unit: input.unit,
        minStock: input.minStock,
        cost: input.cost,
        categoryId: category.id,
      },
    });
    if (input.stock > 0) {
      await tx.stockLevel.create({ data: { productId: created.id, locationId: location.id, quantity: input.stock } });
      await tx.stockMovement.create({ data: { productId: created.id, locationId: location.id, type: "SALDO_AWAL", quantity: input.stock, reason: "Saldo awal", userId: context.user.id } });
    }
    return created;
  });
  await logAudit({
    workspaceId: context.workspaceId,
    userId: context.user.id,
    action: "PRODUCT_CREATE",
    entity: "product",
    entityId: product.id,
    detail: `Menambah barang ${product.name}.`,
  });
  return NextResponse.json(product, { status: 201 });
}

export async function PATCH(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa mengubah barang." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : "";
  const parsed = productSchema.pick({ name: true, sku: true, barcode: true, category: true, unit: true, minStock: true, cost: true }).safeParse(body);
  if (!id || !parsed.success) return NextResponse.json({ error: "Data barang tidak valid.", details: parsed.success ? undefined : parsed.error.flatten() }, { status: 400 });

  const input = parsed.data;
  const existingProduct = await db.product.findFirst({ where: { id, workspaceId: context.workspaceId, archivedAt: null } });
  if (!existingProduct) return NextResponse.json({ error: "Barang tidak ditemukan." }, { status: 404 });
  const normalizedName = input.name.toLowerCase().replace(/\s+/g, " ").trim();
  const duplicate = await db.product.findFirst({
    where: {
      workspaceId: context.workspaceId,
      archivedAt: null,
      id: { not: id },
      OR: [
        { normalizedName },
        ...(input.sku ? [{ sku: input.sku }] : []),
        ...(input.barcode ? [{ barcode: input.barcode }] : []),
      ],
    },
  });
  if (duplicate) return NextResponse.json({ error: "Nama, SKU, atau barcode barang sudah digunakan." }, { status: 409 });

  const category = await db.category.findFirst({ where: { workspaceId: context.workspaceId, name: input.category } }) ?? await db.category.create({ data: { workspaceId: context.workspaceId, name: input.category } });
  const product = await db.product.update({
    where: { id },
    data: {
      name: input.name,
      normalizedName,
      sku: input.sku || null,
      barcode: input.barcode || null,
      unit: input.unit,
      minStock: input.minStock,
      cost: input.cost,
      categoryId: category.id,
    },
  });
  await logAudit({
    workspaceId: context.workspaceId,
    userId: context.user.id,
    action: "PRODUCT_UPDATE",
    entity: "product",
    entityId: product.id,
    detail: `Mengubah barang ${product.name}.`,
  });
  return NextResponse.json(product);
}

export async function DELETE(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa menghapus barang." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "ID barang tidak valid." }, { status: 400 });

  const product = await db.product.findFirst({ where: { id, workspaceId: context.workspaceId, archivedAt: null }, select: { id: true, name: true } });
  if (!product) return NextResponse.json({ error: "Barang tidak ditemukan." }, { status: 404 });
  await db.product.update({ where: { id }, data: { archivedAt: new Date() } });
  await logAudit({
    workspaceId: context.workspaceId,
    userId: context.user.id,
    action: "PRODUCT_DELETE",
    entity: "product",
    entityId: product.id,
    detail: `Menghapus barang ${product.name}.`,
  });
  return NextResponse.json({ success: true });
}
