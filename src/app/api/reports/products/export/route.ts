import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { canManage } from "@/lib/audit";
import { getProductMovementReport } from "@/lib/movement-report";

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

  const report = await getProductMovementReport({
    workspaceId: context.workspaceId,
    from: parsed.data.from,
    to: parsed.data.to,
    group: parsed.data.type,
    locationCode: parsed.data.location || undefined,
    q: parsed.data.q || undefined,
  });

  const rows: string[][] = [["barang", "sku", "satuan", "masuk", "keluar", "pindah", "koreksi", "selisih", "stok_sekarang", "jumlah_aktivitas"]];
  for (const item of report.items) {
    rows.push([
      item.name,
      item.sku ?? "",
      item.unit,
      String(item.masuk),
      String(item.keluar),
      String(item.pindah),
      String(item.koreksi),
      String(item.net),
      String(item.stock),
      String(item.count),
    ]);
  }

  const csv = rows
    .map((cells) =>
      cells
        .map((cell, index) => {
          // Kolom 0-2 berisi teks bebas; kolom angka tetap numerik di Excel.
          const text = index < 3 && /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
          return `"${text.replaceAll('"', '""')}"`;
        })
        .join(","),
    )
    .join("\n");

  return new NextResponse(`\ufeff${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="wareflow-ringkasan-mutasi.csv"',
    },
  });
}
