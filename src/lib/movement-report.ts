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
