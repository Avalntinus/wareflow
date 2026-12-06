import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { canManage } from "@/lib/audit";
import { getMovementReport } from "@/lib/movement-report";

const TYPE_LABEL: Record<string, string> = {
  SALDO_AWAL: "Stok awal",
  MASUK: "Masuk",
  KELUAR: "Keluar",
  PINDAH_KELUAR: "Pindah keluar",
  PINDAH_MASUK: "Pindah masuk",
  KOREKSI: "Koreksi",
};

const querySchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
  type: z.enum(["all", "in", "out", "move", "adjust"]).default("all"),
  location: z.string().trim().default(""),
  q: z.string().trim().default(""),
});

export async function GET(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa mengekspor laporan." }, { status: 403 });

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    from: url.searchParams.get("from") ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
    to: url.searchParams.get("to") ?? new Date().toISOString(),
    type: url.searchParams.get("type") ?? "all",
    location: url.searchParams.get("location") ?? "",
    q: url.searchParams.get("q") ?? "",
  });
  if (!parsed.success) return NextResponse.json({ error: "Filter laporan tidak valid." }, { status: 400 });

  const report = await getMovementReport({
    workspaceId: context.workspaceId,
    from: parsed.data.from,
    to: parsed.data.to,
    group: parsed.data.type,
    locationCode: parsed.data.location || undefined,
    q: parsed.data.q || undefined,
    rowLimit: 5000,
  });

  const rows: string[][] = [
    ["tanggal", "barang", "sku", "jenis", "jumlah", "satuan", "lokasi", "lokasi_asal", "keterangan", "oleh"],
  ];
  const dateFormat = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });

  for (const row of report.rows) {
    rows.push([
      dateFormat.format(row.createdAt),
      row.product.name,
      row.product.sku ?? "",
      TYPE_LABEL[row.type] ?? row.type,
      String(row.quantity),
      row.product.unit,
      row.location.name,
      row.fromLocation?.name ?? "",
      row.reason ?? "",
      row.user?.name ?? "",
    ]);
  }

  const csv = rows
    .map((cells) =>
      cells
        .map((cell, index) => {
          // Kolom 4 adalah jumlah (angka); kolom lain teks bebas.
          const guard = index !== 4 && /^[=+\-@\t\r]/.test(cell);
          const text = guard ? `'${cell}` : cell;
          return `"${text.replaceAll('"', '""')}"`;
        })
        .join(","),
    )
    .join("\n");

  return new NextResponse(`\ufeff${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="wareflow-mutasi-stok.csv"',
    },
  });
}
