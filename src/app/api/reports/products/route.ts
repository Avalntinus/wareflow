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
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa melihat laporan." }, { status: 403 });

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    from: url.searchParams.get("from") ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
    to: url.searchParams.get("to") ?? new Date().toISOString(),
    type: url.searchParams.get("type") ?? "all",
    location: url.searchParams.get("location") ?? "",
    q: url.searchParams.get("q") ?? "",
  });
  if (!parsed.success) return NextResponse.json({ error: "Filter laporan tidak valid." }, { status: 400 });

  return NextResponse.json(
    await getProductMovementReport({
      workspaceId: context.workspaceId,
      from: parsed.data.from,
      to: parsed.data.to,
      group: parsed.data.type,
      locationCode: parsed.data.location || undefined,
      q: parsed.data.q || undefined,
    }),
  );
}
