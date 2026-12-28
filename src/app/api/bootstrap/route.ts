import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManage } from "@/lib/audit";

/**
 * Endpoint gabungan untuk pemuatan awal dan refresh dashboard:
 * menggantikan 4 request terpisah (/products, /locations, /dashboard, /account)
 * menjadi 1 request HTTP dengan 1 kali autentikasi dan 1 kali query produk.
 */
export async function GET() {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });

  const canViewCost = canManage(context.user.role);

  const [rawProducts, rawLocations, workspace] = await Promise.all([
    db.product.findMany({
      where: { workspaceId: context.workspaceId, archivedAt: null },
      include: {
        category: { select: { name: true } },
        stockLevels: {
          include: { location: { select: { id: true, code: true, name: true } } },
        },
        purchaseItems: {
          where: { purchase: { cancelledAt: null } },
          select: { quantity: true, unitCost: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.location.findMany({
      where: { workspaceId: context.workspaceId, archivedAt: null },
      include: { stockLevels: { select: { quantity: true } } },
      orderBy: { name: "asc" },
    }),
    db.workspace.findUnique({
      where: { id: context.workspaceId },
      select: { name: true },
    }),
  ]);

  const categories = new Map<string, { name: string; units: number; productCount: number }>();
  let totalUnits = 0;
  let lowStock = 0;
  let inventoryValue = 0;
  const locationsWithStock = new Set<string>();

  const products = rawProducts.map(({ purchaseItems, ...product }) => {
    const totalPurchased = purchaseItems.reduce((sum, item) => sum + item.quantity, 0);
    const totalPurchasedCost = purchaseItems.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
    const effectiveCost =
      product.cost > 0 ? product.cost : totalPurchased > 0 ? Math.round(totalPurchasedCost / totalPurchased) : 0;

    const quantity = product.stockLevels.reduce((sum, level) => sum + level.quantity, 0);
    totalUnits += quantity;
    if (quantity <= product.minStock) lowStock += 1;
    for (const level of product.stockLevels) {
      if (level.quantity > 0) locationsWithStock.add(level.locationId);
    }
    inventoryValue += quantity * effectiveCost;

    const catName = product.category?.name ?? "Lainnya";
    const entry = categories.get(catName) ?? { name: catName, units: 0, productCount: 0 };
    entry.units += quantity;
    entry.productCount += 1;
    categories.set(catName, entry);

    return {
      ...product,
      cost: canViewCost ? effectiveCost : 0,
      avgCost: canViewCost ? effectiveCost : 0,
      totalStock: quantity,
    };
  });

  const locations = rawLocations.map(({ stockLevels, ...location }) => ({
    ...location,
    productCount: stockLevels.filter((level) => level.quantity > 0).length,
    unitCount: stockLevels.reduce((sum, level) => sum + level.quantity, 0),
  }));

  const account = {
    name: context.user.name,
    email: context.user.email,
    role: context.user.role,
    createdAt: context.user.createdAt,
    workspaceName: workspace?.name ?? "Workspace",
  };

  const summary = {
    productCount: rawProducts.length,
    totalUnits,
    lowStock,
    inventoryValue: canViewCost ? Math.round(inventoryValue) : 0,
    locationCount: locationsWithStock.size,
    categories: Array.from(categories.values()).sort((a, b) => b.units - a.units),
    user: {
      name: context.user.name,
      email: context.user.email,
      role: context.user.role,
      createdAt: context.user.createdAt,
    },
  };

  return NextResponse.json({ products, locations, summary, account });
}
