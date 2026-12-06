import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export type MovementGroup = "all" | "in" | "out" | "move" | "adjust";

export const MOVEMENT_GROUPS: Record<Exclude<MovementGroup, "all">, string[]> = {
  in: ["MASUK", "SALDO_AWAL"],
  out: ["KELUAR"],
  move: ["PINDAH_MASUK", "PINDAH_KELUAR"],
  adjust: ["KOREKSI"],
};

export type MovementFilter = {
  workspaceId: string;
  from: Date;
  to: Date;
  group: MovementGroup;
  locationCode?: string;
  q?: string;
  rowLimit?: number;
};

const ROW_LIMIT = 500;

function buildWhere(filter: MovementFilter): Prisma.StockMovementWhereInput {
  const and: Prisma.StockMovementWhereInput[] = [];

  if (filter.q) {
    and.push({
      OR: [
        { product: { name: { contains: filter.q, mode: "insensitive" } } },
        { product: { sku: { contains: filter.q, mode: "insensitive" } } },
      ],
    });
  }

  if (filter.locationCode) {
    and.push({
      OR: [{ location: { code: filter.locationCode } }, { fromLocation: { code: filter.locationCode } }],
    });
  }

  return {
    createdAt: { gte: filter.from, lte: filter.to },
    product: { workspaceId: filter.workspaceId },
    ...(filter.group !== "all" ? { type: { in: MOVEMENT_GROUPS[filter.group] } } : {}),
    ...(and.length ? { AND: and } : {}),
  };
}

export async function getMovementReport(filter: MovementFilter) {
  const where = buildWhere(filter);

  const [grouped, rows, total] = await Promise.all([
    db.stockMovement.groupBy({ by: ["type"], where, _sum: { quantity: true } }),
    db.stockMovement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: filter.rowLimit ?? ROW_LIMIT,
      select: {
        id: true,
        type: true,
        quantity: true,
        reason: true,
        createdAt: true,
        userId: true,
        product: { select: { name: true, sku: true, unit: true } },
        location: { select: { name: true, code: true } },
        fromLocation: { select: { name: true, code: true } },
      },
    }),
    db.stockMovement.count({ where }),
  ]);

  const sums = new Map(grouped.map((entry) => [entry.type, entry._sum.quantity ?? 0]));
  const totals = {
    masuk: (sums.get("MASUK") ?? 0) + (sums.get("SALDO_AWAL") ?? 0),
    keluar: sums.get("KELUAR") ?? 0,
    pindah: sums.get("PINDAH_MASUK") ?? 0,
    koreksi: sums.get("KOREKSI") ?? 0,
  };

  const userIds = [...new Set(rows.map((row) => row.userId).filter((id): id is string => Boolean(id)))];
  const users = userIds.length
    ? await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
    : [];
  const userNames = new Map(users.map((user) => [user.id, user.name]));

  return {
    totals,
    total,
    shown: rows.length,
    rows: rows.map((row) => ({
      id: row.id,
      type: row.type,
      quantity: row.quantity,
      reason: row.reason,
      createdAt: row.createdAt,
      product: row.product,
      location: row.location,
      fromLocation: row.fromLocation,
      user: row.userId ? { name: userNames.get(row.userId) ?? "Pengguna" } : null,
    })),
  };
}

export type ProductMovementSummary = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  stock: number;
  masuk: number;
  keluar: number;
  pindah: number;
  koreksi: number;
  net: number;
  count: number;
};

export async function getProductMovementReport(filter: MovementFilter) {
  const where = buildWhere(filter);

  const grouped = await db.stockMovement.groupBy({
    by: ["productId", "type"],
    where,
    _sum: { quantity: true },
    _count: { _all: true },
  });

  const aggregates = new Map<string, Omit<ProductMovementSummary, "id" | "name" | "sku" | "unit" | "stock">>();
  for (const row of grouped) {
    const entry =
      aggregates.get(row.productId) ?? { masuk: 0, keluar: 0, pindah: 0, koreksi: 0, net: 0, count: 0 };
    const quantity = row._sum.quantity ?? 0;
    if (row.type === "MASUK" || row.type === "SALDO_AWAL") entry.masuk += quantity;
    else if (row.type === "KELUAR") entry.keluar += quantity;
    else if (row.type === "PINDAH_MASUK") entry.pindah += quantity;
    else if (row.type === "KOREKSI") entry.koreksi += quantity;
    entry.count += row._count._all;
    aggregates.set(row.productId, entry);
  }

  const ids = [...aggregates.keys()];
  if (ids.length === 0) {
    return { items: [] as ProductMovementSummary[], totals: { products: 0, masuk: 0, keluar: 0, net: 0 } };
  }

  const products = await db.product.findMany({
    where: { id: { in: ids }, workspaceId: filter.workspaceId },
    select: {
      id: true,
      name: true,
      sku: true,
      unit: true,
      stockLevels: { select: { quantity: true } },
    },
  });

  const items: ProductMovementSummary[] = products.map((product) => {
    const aggregate = aggregates.get(product.id)!;
    const stock = product.stockLevels.reduce((sum, level) => sum + level.quantity, 0);
    return {
      id: product.id,
      name: product.name,
      sku: product.sku,
      unit: product.unit,
      stock,
      masuk: aggregate.masuk,
      keluar: aggregate.keluar,
      pindah: aggregate.pindah,
      koreksi: aggregate.koreksi,
      net: aggregate.masuk - aggregate.keluar + aggregate.koreksi,
      count: aggregate.count,
    };
  });

  items.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    items,
    totals: {
      products: items.length,
      masuk: items.reduce((sum, item) => sum + item.masuk, 0),
      keluar: items.reduce((sum, item) => sum + item.keluar, 0),
      net: items.reduce((sum, item) => sum + item.net, 0),
    },
  };
}
