import { db } from "@/lib/db";
import { sendPushToWorkspace } from "@/lib/push";

const REPEAT_AFTER_MS = 20 * 60 * 60 * 1000;

/**
 * Kirim notifikasi HP saat stok sebuah barang menyentuh batas minimum.
 * Dipanggil setelah aksi stok; tidak pernah menggagalkan aksi utama.
 */
export async function checkLowStockPush(productId: string) {
  const product = await db.product.findFirst({
    where: { id: productId },
    select: {
      id: true,
      name: true,
      unit: true,
      minStock: true,
      workspaceId: true,
      lowStockNotifiedAt: true,
      stockLevels: { select: { quantity: true } },
    },
  });
  if (!product?.workspaceId) return;

  const quantity = product.stockLevels.reduce((sum, level) => sum + level.quantity, 0);
  const isLow = product.minStock > 0 && quantity <= product.minStock;

  if (!isLow) {
    if (product.lowStockNotifiedAt) {
      await db.product.update({ where: { id: product.id }, data: { lowStockNotifiedAt: null } });
    }
    return;
  }

  if (product.lowStockNotifiedAt && Date.now() - product.lowStockNotifiedAt.getTime() < REPEAT_AFTER_MS) return;

  const result = await sendPushToWorkspace(product.workspaceId, {
    title: `Stok menipis: ${product.name}`,
    body: `Sisa ${quantity} ${product.unit}, minimum ${product.minStock} ${product.unit}. Segera catat pembelian atau sesuaikan stok.`,
    url: "/",
    tag: `low-stock-${product.id}`,
  });

  if (result.sent > 0) {
    await db.product.update({ where: { id: product.id }, data: { lowStockNotifiedAt: new Date() } });
  }
}
