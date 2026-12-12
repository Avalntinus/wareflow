import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth";
import { db } from "@/lib/db";
import { assertAiQuota } from "@/lib/ai/quota";
import { getAiCredentials } from "@/lib/ai/credentials";
import { canManage } from "@/lib/audit";
import { AiProviderError, generateParts } from "@/lib/ai/provider";
import { DEFAULT_AI_MODEL } from "@/lib/ai/models";

export const maxDuration = 30;

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa memakai Scan Nota." }, { status: 403 });
  try {
    await assertAiQuota("SCAN_NOTA", context.workspaceId);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Foto atau PDF nota wajib dipilih." }, { status: 400 });
    if (file.size > 1_500_000) return NextResponse.json({ error: "Ukuran nota maksimal 1,5 MB. Kompres foto sebelum mengirim." }, { status: 400 });
    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: "Format nota harus JPG, PNG, WEBP, atau PDF." }, { status: 400 });
    }
    const credentials = await getAiCredentials(context.workspaceId);
    if (!credentials) return NextResponse.json({ error: "AI belum dikonfigurasi. Pasang key di Pengaturan atau gunakan input manual.", fallback: true }, { status: 503 });
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const result = await generateParts(
      [
        {
          text: "Baca nota ini dan keluarkan JSON valid dengan bentuk {supplier:string,date:string,invoiceNo:string,items:[{name:string,quantity:number,unit:string,unitCost:number,subtotal:number,confidence:number}],total:number}. Jangan menambahkan markdown.",
        },
        { inline_data: { mime_type: file.type || "image/jpeg", data: base64 } },
      ],
      credentials,
      { fallbackModel: DEFAULT_AI_MODEL, timeoutMs: 25000 },
    );
    let extracted: unknown;
    try {
      extracted = JSON.parse(result.text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim());
    } catch {
      throw new SyntaxError("RECEIPT_JSON");
    }
    await db.aiUsageLog.create({ data: { workspaceId: context.workspaceId, feature: "SCAN_NOTA", status: "BERHASIL" } });
    return NextResponse.json({
      extracted,
      reviewRequired: true,
      model: result.model,
      modelFallback: result.usedFallbackModel,
    });
  } catch (error) {
    const code = error instanceof AiProviderError ? error.code : error instanceof SyntaxError ? "parsing" : "provider";
    const responses = {
      quota: { status: 429, message: "Kuota Gemini habis/dibatasi (429). Coba lagi nanti atau pakai key/proyek lain." },
      unavailable: { status: 503, message: "Model AI sedang sibuk (503). Klik lagi, atau pilih model ringan Flash-Lite di Pengaturan." },
      unauthorized: { status: 400, message: "Key AI ditolak Google. Periksa key di Pengaturan → AI." },
      model: { status: 400, message: "Model AI tidak tersedia untuk key ini. Pilih gemini-3.5-flash-lite di Pengaturan." },
      network: { status: 504, message: "Tidak bisa menghubungi Google. Periksa koneksi lalu coba lagi." },
      parsing: { status: 422, message: "Nota terbaca, tetapi datanya tidak bisa diproses. Coba foto yang lebih jelas atau input manual." },
      provider: { status: 502, message: "Layanan AI sedang bermasalah. Coba lagi atau input manual." },
    } as const;
    const response = responses[code as keyof typeof responses] ?? responses.provider;
    await db.aiUsageLog.create({
      data: { workspaceId: context.workspaceId, feature: "SCAN_NOTA", status: "GAGAL", errorCode: `AI_${code.toUpperCase()}` },
    });
    return NextResponse.json({ error: response.message, code, fallback: true }, { status: response.status });
  }
}
