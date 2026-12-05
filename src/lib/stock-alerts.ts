import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";

export type LowStockItem = {
  name: string;
  quantity: number;
  minStock: number;
  unit: string;
};

const DIGEST_LIMIT = 40;

/** Barang dengan batas minimum yang sudah menyentuh atau melewati batas. */
export async function getLowStockItems(workspaceId: string): Promise<LowStockItem[]> {
  const products = await db.product.findMany({
    where: { workspaceId, archivedAt: null, minStock: { gt: 0 } },
    select: { name: true, unit: true, minStock: true, stockLevels: { select: { quantity: true } } },
    orderBy: { name: "asc" },
  });

  return products
    .map((product) => ({
      name: product.name,
      unit: product.unit,
      minStock: product.minStock,
      quantity: product.stockLevels.reduce((sum, level) => sum + level.quantity, 0),
    }))
    .filter((item) => item.quantity <= item.minStock)
    .sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name));
}

export async function getOwnerEmail(workspaceId: string): Promise<string | null> {
  const owner = await db.user.findFirst({
    where: { workspaceId, role: "OWNER" },
    select: { email: true },
    orderBy: { createdAt: "asc" },
  });
  return owner?.email ?? null;
}

export async function resolveAlertEmail(workspace: {
  id: string;
  lowStockEmail: string | null;
}): Promise<string | null> {
  if (workspace.lowStockEmail?.trim()) return workspace.lowStockEmail.trim();
  return getOwnerEmail(workspace.id);
}

function digestBody(workspaceName: string, items: LowStockItem[], appUrl: string) {
  const shown = items.slice(0, DIGEST_LIMIT);
  const lines = shown.map(
    (item) => `- ${item.name}: sisa ${item.quantity} ${item.unit} (minimum ${item.minStock} ${item.unit})`,
  );
  if (items.length > shown.length) lines.push(`- dan ${items.length - shown.length} barang lain`);

  const text = [
    `Stok menipis di ${workspaceName}.`,
    "",
    ...lines,
    "",
    `Buka Wareflow untuk mencatat pembelian atau menyesuaikan stok: ${appUrl}`,
    "",
    "Email ini dikirim otomatis sekali sehari. Matikan di Pengaturan → Notifikasi stok.",
  ].join("\n");

  const rows = shown
    .map(
      (item) =>
        `<tr><td style="padding:6px 10px;border-bottom:1px solid #eef0f2">${escapeHtml(item.name)}</td>` +
        `<td style="padding:6px 10px;border-bottom:1px solid #eef0f2;text-align:right;white-space:nowrap">${item.quantity} ${escapeHtml(item.unit)}</td>` +
        `<td style="padding:6px 10px;border-bottom:1px solid #eef0f2;text-align:right;white-space:nowrap;color:#8b959d">${item.minStock} ${escapeHtml(item.unit)}</td></tr>`,
    )
    .join("");

  const html = `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#27333c;max-width:560px">
    <p style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#20897b;margin:0 0 6px">Wareflow</p>
    <h2 style="margin:0 0 8px;font-size:18px">Stok menipis di ${escapeHtml(workspaceName)}</h2>
    <p style="margin:0 0 16px;font-size:13px;color:#69757e">${items.length} barang sudah menyentuh batas minimum. Segera catat pembelian atau sesuaikan stok.</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr><th style="text-align:left;padding:6px 10px;color:#8b959d;font-size:11px">Barang</th><th style="text-align:right;padding:6px 10px;color:#8b959d;font-size:11px">Sisa</th><th style="text-align:right;padding:6px 10px;color:#8b959d;font-size:11px">Minimum</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${items.length > shown.length ? `<p style="font-size:12px;color:#8b959d">dan ${items.length - shown.length} barang lain.</p>` : ""}
    <p style="margin:18px 0 6px"><a href="${appUrl}" style="display:inline-block;background:#1f8f80;color:#fff;text-decoration:none;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:600">Buka Wareflow</a></p>
    <p style="font-size:11px;color:#9aa3aa">Email otomatis sekali sehari. Matikan di Pengaturan → Notifikasi stok menipis.</p>
  </div>`;

  return { text, html };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

export type DigestResult =
  | { sent: true; count: number; to: string }
  | { sent: false; reason: "NO_ITEMS" | "NO_RECIPIENT" };

export async function sendLowStockDigest(
  workspaceId: string,
  options: { appUrl: string; test?: boolean },
): Promise<DigestResult> {
  const workspace = await db.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, name: true, lowStockEmail: true },
  });
  if (!workspace) return { sent: false, reason: "NO_RECIPIENT" };

  const to = await resolveAlertEmail(workspace);
  if (!to) return { sent: false, reason: "NO_RECIPIENT" };

  const found = await getLowStockItems(workspace.id);
  const items =
    found.length > 0
      ? found
      : options.test
        ? [{ name: "Contoh barang (stok aman)", quantity: 2, minStock: 5, unit: "pcs" }]
        : [];
  if (items.length === 0) return { sent: false, reason: "NO_ITEMS" };

  const body = digestBody(workspace.name, items, options.appUrl);
  await sendEmail({
    to,
    subject: options.test
      ? `Contoh pengingat stok — ${workspace.name}`
      : `${items.length} barang stok menipis — ${workspace.name}`,
    text: body.text,
    html: body.html,
  });

  return { sent: true, count: found.length, to };
}
