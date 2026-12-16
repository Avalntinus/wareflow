import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { db } from "@/lib/db";
import { assertAiQuota } from "@/lib/ai/quota";
import { getAiCredentials } from "@/lib/ai/credentials";
import { canManage } from "@/lib/audit";
import { AiProviderError, generateParts } from "@/lib/ai/provider";
import { DEFAULT_AI_MODEL } from "@/lib/ai/models";
import {
  extractReceiptJson,
  parseAndValidateReceipt,
  RECEIPT_EXTRACTION_PROMPT,
  resolveReceiptMimeType,
} from "@/lib/ai/receipt";

export const maxDuration = 30;

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa memakai Scan Nota." }, { status: 403 });

  try {
    await assertAiQuota("SCAN_NOTA", context.workspaceId);
  } catch {
    return NextResponse.json(
      { error: "Kuota Scan Nota harian sudah habis. Gunakan input pembelian manual.", code: "quota", fallback: true },
      { status: 429 },
    );
  }

  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Foto atau PDF nota wajib dipilih." }, { status: 400 });
    if (file.size === 0) return NextResponse.json({ error: "File nota kosong." }, { status: 400 });
    if (file.size > 1_500_000) return NextResponse.json({ error: "Ukuran nota maksimal 1,5 MB. Kompres foto sebelum mengirim." }, { status: 400 });

    const mimeType = resolveReceiptMimeType({ type: file.type, name: file.name });
    if (!mimeType) {
      return NextResponse.json({ error: "Format nota harus JPG, PNG, WEBP, HEIC, atau PDF." }, { status: 400 });
    }

    const credentials = await getAiCredentials(context.workspaceId);
    if (!credentials) {
      return NextResponse.json(
        { error: "AI belum dikonfigurasi. Pasang key di Pengaturan atau gunakan input manual.", fallback: true },
        { status: 503 },
      );
    }

    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const callModel = async (extraInstruction = "") =>
      generateParts(
        [
          { text: extraInstruction ? `${RECEIPT_EXTRACTION_PROMPT}\n${extraInstruction}` : RECEIPT_EXTRACTION_PROMPT },
          { inline_data: { mime_type: mimeType, data: base64 } },
        ],
        credentials,
        {
          fallbackModel: DEFAULT_AI_MODEL,
          timeoutMs: 22000,
          generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
        },
      );

    // PRD FR-15: validasi keluaran dengan Zod; bila tidak valid, ulangi sekali lalu tampilkan error ramah.
    let result = await callModel();
    let extracted;
    try {
      extracted = parseAndValidateReceipt(extractReceiptJson(result.text));
    } catch {
      result = await callModel("Respons sebelumnya bukan JSON valid sesuai skema. Kembalikan HANYA objek JSON valid.");
      try {
        extracted = parseAndValidateReceipt(extractReceiptJson(result.text));
      } catch {
        throw new SyntaxError("RECEIPT_JSON");
      }
    }

    await db.aiUsageLog.create({
      data: {
        workspaceId: context.workspaceId,
        feature: "SCAN_NOTA",
        status: "BERHASIL",
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      },
    });

    return NextResponse.json({
      extracted,
      reviewRequired: true,
      model: result.model,
      modelFallback: result.usedFallbackModel,
    });
  } catch (error) {
    const code =
      error instanceof AiProviderError
        ? error.code
        : error instanceof SyntaxError || error instanceof ZodError
          ? "parsing"
          : "provider";
    const responses = {
      quota: { status: 429, message: "Kuota Gemini habis/dibatasi (429). Coba lagi nanti atau gunakan input manual." },
      unavailable: { status: 503, message: "Model AI sedang sibuk (503). Klik lagi, atau pilih model ringan Flash-Lite di Pengaturan." },
      unauthorized: { status: 400, message: "Key AI ditolak Google. Periksa key di Pengaturan → AI." },
      model: { status: 400, message: "Model AI tidak tersedia untuk key ini. Pilih Flash-Lite di Pengaturan." },
      network: { status: 504, message: "Tidak bisa menghubungi Google. Periksa koneksi lalu coba lagi." },
      parsing: { status: 422, message: "Nota terbaca, tetapi datanya belum valid. Coba foto yang lebih jelas/terang atau input manual." },
      provider: { status: 502, message: "Layanan AI sedang bermasalah. Coba lagi atau input manual." },
    } as const;
    const response = responses[code as keyof typeof responses] ?? responses.provider;
    await db.aiUsageLog.create({
      data: { workspaceId: context.workspaceId, feature: "SCAN_NOTA", status: "GAGAL", errorCode: `AI_${code.toUpperCase()}` },
    });
    return NextResponse.json({ error: response.message, code, fallback: true }, { status: response.status });
  }
}
