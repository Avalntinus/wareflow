import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { canManage, logAudit } from "@/lib/audit";
import { db } from "@/lib/db";

const supplierSchema = z.object({
  name: z.string().trim().min(1, "Nama pemasok wajib diisi.").max(120),
  phone: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

const updateSchema = supplierSchema.partial().extend({ id: z.string().min(1) });

export async function GET() {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa melihat pemasok." }, { status: 403 });

  const suppliers = await db.supplier.findMany({
    where: { workspaceId: context.workspaceId, archivedAt: null },
    include: {
      purchases: { where: { cancelledAt: null }, select: { totalCost: true, purchaseDate: true } },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(
    suppliers.map((supplier) => ({
      id: supplier.id,
      name: supplier.name,
      phone: supplier.phone,
      notes: supplier.notes,
      purchaseCount: supplier.purchases.length,
      totalSpend: supplier.purchases.reduce((sum, purchase) => sum + purchase.totalCost, 0),
      lastPurchaseAt: supplier.purchases.reduce<Date | null>(
        (latest, purchase) => (!latest || purchase.purchaseDate > latest ? purchase.purchaseDate : latest),
        null,
      ),
    })),
  );
}

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa menambah pemasok." }, { status: 403 });

  const parsed = supplierSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data pemasok tidak valid." }, { status: 400 });

  const existing = await db.supplier.findFirst({
    where: { workspaceId: context.workspaceId, name: parsed.data.name },
    select: { id: true, archivedAt: true },
  });
  if (existing && !existing.archivedAt) {
    return NextResponse.json({ error: "Nama pemasok sudah dipakai." }, { status: 409 });
  }

  const supplier = existing
    ? await db.supplier.update({
        where: { id: existing.id },
        data: { archivedAt: null, phone: parsed.data.phone ?? null, notes: parsed.data.notes ?? null },
      })
    : await db.supplier.create({
        data: {
          workspaceId: context.workspaceId,
          name: parsed.data.name,
          phone: parsed.data.phone ?? null,
          notes: parsed.data.notes ?? null,
        },
      });

  await logAudit({
    workspaceId: context.workspaceId,
    userId: context.user.id,
    action: "SUPPLIER_CREATE",
    entity: "supplier",
    entityId: supplier.id,
    detail: `Menambah pemasok ${supplier.name}.`,
  });

  return NextResponse.json({ id: supplier.id, name: supplier.name, phone: supplier.phone, notes: supplier.notes }, { status: 201 });
}

export async function PATCH(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa mengubah pemasok." }, { status: 403 });

  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data pemasok tidak valid." }, { status: 400 });

  const supplier = await db.supplier.findFirst({
    where: { id: parsed.data.id, workspaceId: context.workspaceId, archivedAt: null },
    select: { id: true, name: true },
  });
  if (!supplier) return NextResponse.json({ error: "Pemasok tidak ditemukan." }, { status: 404 });

  if (parsed.data.name && parsed.data.name !== supplier.name) {
    const duplicate = await db.supplier.findFirst({
      where: { workspaceId: context.workspaceId, name: parsed.data.name, archivedAt: null, id: { not: supplier.id } },
      select: { id: true },
    });
    if (duplicate) return NextResponse.json({ error: "Nama pemasok sudah dipakai." }, { status: 409 });
  }

  const updated = await db.supplier.update({
    where: { id: supplier.id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone ?? null } : {}),
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes ?? null } : {}),
    },
    select: { id: true, name: true, phone: true, notes: true },
  });

  await logAudit({
    workspaceId: context.workspaceId,
    userId: context.user.id,
    action: "SUPPLIER_UPDATE",
    entity: "supplier",
    entityId: updated.id,
    detail: `Mengubah pemasok ${updated.name}.`,
  });

  return NextResponse.json(updated);
}

export async function DELETE(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa menghapus pemasok." }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "Pemasok tidak dikenal." }, { status: 400 });

  const supplier = await db.supplier.findFirst({
    where: { id, workspaceId: context.workspaceId, archivedAt: null },
    select: { id: true, name: true },
  });
  if (!supplier) return NextResponse.json({ error: "Pemasok tidak ditemukan." }, { status: 404 });

  await db.supplier.update({ where: { id: supplier.id }, data: { archivedAt: new Date() } });
  await logAudit({
    workspaceId: context.workspaceId,
    userId: context.user.id,
    action: "SUPPLIER_DELETE",
    entity: "supplier",
    entityId: supplier.id,
    detail: `Mengarsipkan pemasok ${supplier.name}.`,
  });

  return NextResponse.json({ success: true });
}
