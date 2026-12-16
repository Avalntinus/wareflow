import type { AiCredentials } from "@/lib/ai/credentials";
import type { AssistantIntent } from "@/lib/ai/assistant";
import { generateText } from "@/lib/ai/provider";
import { DEFAULT_AI_MODEL } from "@/lib/ai/models";
import { sanitizeCategory } from "@/lib/ai/categories";
import { GEMINI_SLANG_HINT } from "@/lib/ai/vocabulary";

export type PlannerProduct = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  minStock: number;
  cost: number;
  aliases?: string;
  category?: { name: string } | null;
  stockLevels: { quantity: number; location: { code: string; name: string } }[];
};

export type PlannerLocation = { code: string; name: string };

export type ChatHistoryItem = { role: "user" | "assistant"; text: string };

export type AiPlan = { intent: AssistantIntent; args: Record<string, unknown> };

export type AiAssistantTurn =
  | { mode: "actions"; actions: AiPlan[]; reply: string }
  | { mode: "answer"; reply: string; productIds: string[] }
  | { mode: "clarify"; reply: string; suggestions: string[] };

const INTENTS: ReadonlySet<string> = new Set<AssistantIntent>([
  "add_product",
  "stock_out",
  "stock_in",
  "set_stock",
  "move_stock",
  "edit_product",
  "archive_product",
  "recategorize",
]);

function extractJson(text: string) {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) return cleaned.slice(start, end + 1);
  return cleaned;
}

export async function planOrAnswerWithAi(
  message: string,
  credentials: AiCredentials,
  products: PlannerProduct[],
  locations: PlannerLocation[],
  options: {
    history?: ChatHistoryItem[];
    canManage?: boolean;
  } = {},
): Promise<{
  turn: AiAssistantTurn;
  model: string;
  usedFallbackModel: boolean;
  inputTokens?: number;
  outputTokens?: number;
}> {
  const canManage = options.canManage ?? true;
  const history = (options.history ?? [])
    .slice(-6)
    .map((item) => ({ role: item.role, text: item.text.slice(0, 260) }));

  let totalUnits = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let inventoryValue = 0;

  const catalog = products.slice(0, 150).map((product) => {
    const stock = product.stockLevels.reduce((sum, level) => sum + level.quantity, 0);
    totalUnits += stock;
    if (stock === 0) outOfStockCount += 1;
    if (stock <= product.minStock) lowStockCount += 1;
    inventoryValue += stock * product.cost;

    return {
      id: product.id,
      name: product.name,
      sku: product.sku,
      category: product.category?.name ?? "Umum",
      unit: product.unit,
      stock,
      minStock: product.minStock,
      ...(product.aliases && product.aliases !== "[]" ? { aliases: product.aliases } : {}),
      ...(canManage ? { cost: product.cost } : {}),
      locations: product.stockLevels
        .filter((level) => level.quantity > 0)
        .map((level) => `${level.location.code}:${level.quantity}`),
    };
  });

  const summary = {
    productCount: products.length,
    totalUnits,
    lowStockCount,
    outOfStockCount,
    ...(canManage ? { inventoryValue } : {}),
  };

  const allowedIntentsText = canManage
    ? `- add_product: args {name, category?, unit?, stock?, cost?, minStock?, locationCode?, sku?}
- edit_product: args {productId?, productName?, fields:{name?, category?, unit?, sku?, minStock?, cost?}}
- set_stock: args {productId?, productName?, quantity, locationCode?, reason?}  (mengubah/koreksi stok langsung menjadi angka quantity)
- stock_in: args {productId?, productName?, quantity, locationCode?, unitCost?}  (menambah stok masuk/restok sebanyak quantity)
- stock_out: args {productId?, productName?, quantity, locationCode?, reason?}  (mengeluarkan/mengurangi stok sebanyak quantity)
- move_stock: args {productId?, productName?, quantity, fromLocationCode?, toLocationCode, reason?}  (memindahkan stok antar lokasi)
- archive_product: args {productId?, productName?}  (menghapus/mengarsipkan barang)
- recategorize: args {scope?: "umum" | "semua"}`
    : `- set_stock: args {productId?, productName?, quantity, locationCode?, reason?}
- stock_in: args {productId?, productName?, quantity, locationCode?}  (JANGAN sertakan unitCost)
- stock_out: args {productId?, productName?, quantity, locationCode?, reason?}
- move_stock: args {productId?, productName?, quantity, fromLocationCode?, toLocationCode, reason?}
(Pengguna adalah STAF: tidak boleh add_product, edit_product, archive_product, recategorize, atau melihat/mengubah harga modal.)`;

  const prompt = `Kamu adalah Asisten Inventaris Wareflow yang membantu pemilik toko mengelola stok secara cepat dan alami dalam Bahasa Indonesia.
Balas HANYA JSON valid (tanpa markdown).

Pilih salah satu dari 3 mode berikut:
1. mode "actions": jika pengguna meminta perubahan data (tambah barang, ubah harga/nama/kategori/minimum, ubah/set stok, tambah/kurangi stok, pindah rak, hapus/arsip barang, atau kategorikan otomatis).
   - Boleh menghasilkan LEBIH DARI SATU aksi dalam array "actions" (maksimal 10) jika pengguna menyebut beberapa perubahan sekaligus (contoh: "ubah harga X jadi 25rb dan stoknya jadi 10" -> [edit_product, set_stock]; atau tambah beberapa barang sekaligus).
   - Format: {"mode":"actions","reply":"Ringkasan singkat rencana aksi","actions":[{"intent":"...","args":{...}}]}
2. mode "answer": jika pengguna bertanya soal stok, lokasi, harga, daftar barang menipis/habis, isi rak, atau ringkasan inventaris.
   - Jawab singkat (maksimal 4 kalimat), akurat 100% dari data katalog & ringkasan di bawah, JANGAN mengarang.
   - Sertakan "productIds" (maksimal 6 ID produk yang relevan dari katalog) agar kartu produk tampil di layar.
   - Format: {"mode":"answer","reply":"...","productIds":["..."]}
3. mode "clarify": jika permintaan perubahan ambigu (mis. ada beberapa barang mirip atau data wajib belum disebut).
   - Berikan pertanyaan singkat + "suggestions" berisi 2-5 pilihan kalimat/jawaban singkat yang bisa langsung diklik pengguna.
   - Format: {"mode":"clarify","reply":"...","suggestions":["..."]}

Intent aksi yang diizinkan:
${allowedIntentsText}

Aturan penting:
- Gunakan productId persis dari katalog jika cocok. Gunakan locationCode persis dari daftar lokasi (contoh: "RAK-1", "GUDANG").
- Bedakan dengan teliti: "ubah/set/koreksi stok jadi 10" -> set_stock (quantity=10); "tambah stok 10" -> stock_in (quantity=10); "kurangi/keluarkan/terjual 2" -> stock_out (quantity=2); "pindah 5 dari A ke B" -> move_stock.
- Pahami format angka Indonesia: 25rb / 25k / 25.000 = 25000; 1,5jt = 1500000; selusin = 12; sekodi = 20.
- Pahami typo ringan, singkatan WhatsApp, dan bahasa santai toko elektronik. ${GEMINI_SLANG_HINT}
- Manfaatkan riwayat chat untuk memahami jawaban lanjutan (misalnya pengguna baru menjawab nama barang atau lokasi dari pertanyaan sebelumnya).
- Jangan pernah mengarang produk atau lokasi yang tidak ada di data (kecuali nama barang baru untuk add_product).
- Semua teks balasan wajib Bahasa Indonesia yang ramah dan ringkas.

Ringkasan workspace:
${JSON.stringify(summary)}

Lokasi (kode & nama):
${JSON.stringify(locations)}

Katalog barang:
${JSON.stringify(catalog)}

Riwayat chat terakhir:
${JSON.stringify(history)}

Pesan pengguna saat ini:
${JSON.stringify(message)}`;

  const result = await generateText(prompt, credentials, {
    fallbackModel: DEFAULT_AI_MODEL,
    timeoutMs: 18000,
    generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
  });

  const parsed = JSON.parse(extractJson(result.text)) as {
    mode?: unknown;
    reply?: unknown;
    actions?: unknown;
    intent?: unknown;
    args?: unknown;
    productIds?: unknown;
    suggestions?: unknown;
  };

  const reply = typeof parsed?.reply === "string" && parsed.reply.trim() ? parsed.reply.trim() : "";

  // Kompatibel dengan format single-action maupun multi-action
  const rawActions = Array.isArray(parsed?.actions)
    ? parsed.actions
    : parsed?.intent && INTENTS.has(String(parsed.intent))
      ? [{ intent: parsed.intent, args: parsed.args }]
      : [];

  const validActions: AiPlan[] = [];
  for (const item of rawActions.slice(0, 10)) {
    if (!item || typeof item !== "object") continue;
    const entry = item as { intent?: unknown; args?: unknown };
    if (typeof entry.intent !== "string" || !INTENTS.has(entry.intent)) continue;
    const args =
      entry.args && typeof entry.args === "object" && !Array.isArray(entry.args)
        ? (entry.args as Record<string, unknown>)
        : {};
    validActions.push({ intent: entry.intent as AssistantIntent, args });
  }

  let turn: AiAssistantTurn;
  if (parsed?.mode === "actions" || validActions.length > 0) {
    if (validActions.length > 0) {
      turn = {
        mode: "actions",
        actions: validActions,
        reply: reply || "Berikut rencana perubahan data. Periksa lalu klik Jalankan.",
      };
    } else {
      turn = {
        mode: "clarify",
        reply: reply || "Bisa perjelas barang dan perubahan yang diinginkan?",
        suggestions: [],
      };
    }
  } else if (parsed?.mode === "clarify") {
    const suggestions = Array.isArray(parsed.suggestions)
      ? parsed.suggestions.filter((s): s is string => typeof s === "string" && s.trim().length > 0).slice(0, 6)
      : [];
    turn = {
      mode: "clarify",
      reply: reply || "Bisa perjelas maksudnya?",
      suggestions,
    };
  } else {
    const knownIds = new Set(products.map((p) => p.id));
    const productIds = Array.isArray(parsed?.productIds)
      ? parsed.productIds.filter((id): id is string => typeof id === "string" && knownIds.has(id)).slice(0, 6)
      : [];
    turn = {
      mode: "answer",
      reply: reply || "Permintaan diproses.",
      productIds,
    };
  }

  return {
    turn,
    model: result.model,
    usedFallbackModel: result.usedFallbackModel,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
  };
}

export async function suggestCategoryWithAi(
  name: string,
  existing: string[],
  credentials: AiCredentials,
): Promise<string | null> {
  const prompt = `Pilih SATU kategori inventaris paling tepat untuk barang berikut.
Gunakan kategori yang sudah ada jika cocok; jika tidak, usulkan kategori baru 1-2 kata dalam Bahasa Indonesia.
Kategori yang sudah ada: ${JSON.stringify(existing)}
Barang: "${name}"
Balas HANYA JSON: {"category":"..."}`;
  try {
    const result = await generateText(prompt, credentials, {
      fallbackModel: DEFAULT_AI_MODEL,
      timeoutMs: 10000,
      generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
    });
    const data = JSON.parse(extractJson(result.text)) as { category?: unknown };
    return typeof data.category === "string" ? sanitizeCategory(data.category) : null;
  } catch {
    return null;
  }
}

export async function suggestCategoriesWithAi(
  names: string[],
  existing: string[],
  credentials: AiCredentials,
): Promise<Record<string, string>> {
  if (!names.length) return {};
  const prompt = `Kelompokkan nama barang inventaris berikut ke kategori yang tepat.
Gunakan kategori yang sudah ada bila cocok; jika tidak, buat kategori baru 1-2 kata dalam Bahasa Indonesia.
Kategori yang sudah ada: ${JSON.stringify(existing)}
Nama barang: ${JSON.stringify(names.slice(0, 25))}
Balas HANYA JSON: {"items":[{"name":"...","category":"..."}]}`;
  try {
    const result = await generateText(prompt, credentials, {
      fallbackModel: DEFAULT_AI_MODEL,
      timeoutMs: 15000,
      generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
    });
    const data = JSON.parse(extractJson(result.text)) as {
      items?: { name?: unknown; category?: unknown }[];
    };
    const wanted = new Set(names);
    const map: Record<string, string> = {};
    for (const item of data.items ?? []) {
      if (typeof item.name !== "string" || typeof item.category !== "string") continue;
      if (!wanted.has(item.name)) continue;
      map[item.name] = sanitizeCategory(item.category);
    }
    return map;
  } catch {
    return {};
  }
}
