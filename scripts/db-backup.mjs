import "dotenv/config";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";

function timestamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function hasPgDump() {
  try {
    execFileSync("pg_dump", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

async function backupJson(outputDir, stamp) {
  const db = new PrismaClient();
  try {
    const [
      workspaces,
      categories,
      locations,
      suppliers,
      products,
      stockLevels,
      purchases,
      purchaseItems,
      stockMovements,
      stockCounts,
      stockCountItems,
      importBatches,
    ] = await Promise.all([
      db.workspace.findMany({ select: { id: true, name: true, createdAt: true, updatedAt: true } }),
      db.category.findMany(),
      db.location.findMany(),
      db.supplier.findMany(),
      db.product.findMany(),
      db.stockLevel.findMany(),
      db.purchase.findMany(),
      db.purchaseItem.findMany(),
      db.stockMovement.findMany(),
      db.stockCount.findMany(),
      db.stockCountItem.findMany(),
      db.importBatch.findMany(),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      format: "wareflow-inventory-snapshot-v1",
      counts: {
        workspaces: workspaces.length,
        categories: categories.length,
        locations: locations.length,
        suppliers: suppliers.length,
        products: products.length,
        stockLevels: stockLevels.length,
        purchases: purchases.length,
        stockMovements: stockMovements.length,
        stockCounts: stockCounts.length,
      },
      data: {
        workspaces,
        categories,
        locations,
        suppliers,
        products,
        stockLevels,
        purchases,
        purchaseItems,
        stockMovements,
        stockCounts,
        stockCountItems,
        importBatches,
      },
    };

    const outPath = join(outputDir, `wareflow-${stamp}.json`);
    writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
    console.log(`Backup JSON inventaris tersimpan: ${outPath}`);
    console.log("Ringkasan:", JSON.stringify(payload.counts));
  } finally {
    await db.$disconnect();
  }
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error("DATABASE_URL tidak ditemukan. Pastikan .env sudah diisi.");
    process.exit(1);
  }

  const forceJson = process.argv.includes("--json");
  const outputDir = join(process.cwd(), "backups");
  mkdirSync(outputDir, { recursive: true });
  const stamp = timestamp();

  if (!forceJson && hasPgDump()) {
    const outPath = join(outputDir, `wareflow-${stamp}.sql`);
    execFileSync("pg_dump", ["--no-owner", "--no-privileges", "-f", outPath, databaseUrl], {
      stdio: "inherit",
    });
    console.log(`Backup SQL PostgreSQL tersimpan: ${outPath}`);
    return;
  }

  if (!forceJson) {
    console.warn("pg_dump tidak ditemukan di sistem; beralih ke backup snapshot JSON via Prisma.");
  }
  await backupJson(outputDir, stamp);
}

main().catch((error) => {
  console.error("Backup gagal:", error instanceof Error ? error.message : error);
  process.exit(1);
});
