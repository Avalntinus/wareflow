import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth";
import { canManage } from "@/lib/audit";
import { db } from "@/lib/db";

export async function GET() {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa melihat daftar belanja." }, { status: 403 });

  const products = await db.product.findMany({
    where: { workspaceId: context.workspaceId, archivedAt: null, minStock: { gt: 0 } },
    select: {
      id: true,
      name: true,
      sku: true,
      unit: true,
      minStock: true,
      cost: true,
      category: { select: { name: true } },
      stockLevels: { select: { quantity: true } },
      purchaseItems: { where: { purchase: { cancelledAt: null } }, select: { quantity: true, unitCost: true } },
    },
    orderBy: { name: "asc" },
  });

  const items = products
    .map((product) => {
      const stock = product.stockLevels.reduce((sum, level) => sum + level.quantity, 0);
      const totalPurchased = product.purchaseItems.reduce((sum, item) => sum + item.quantity, 0);
      const totalCost = product.purchaseItems.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
      const unitCost = totalPurchased > 0 ? Math.round(totalCost / totalPurchased) : product.cost;
      return {
        id: product.id,
        name: product.name,
        sku: product.sku,
        unit: product.unit,
        stock,
        minStock: product.minStock,
        category: product.category?.name ?? "Lainnya",
        suggested: Math.max(product.minStock - stock + 1, 1),
        unitCost,
      };
    })
    .filter((item) => item.stock <= item.minStock)
    .sort((a, b) => a.stock / a.minStock - b.stock / b.minStock || a.name.localeCompare(b.name));

  return NextResponse.json({
    items,
    totals: {
      items: items.length,
      units: items.reduce((sum, item) => sum + item.suggested, 0),
      estimatedCost: items.reduce((sum, item) => sum + item.suggested * item.unitCost, 0),
    },
  });
}
