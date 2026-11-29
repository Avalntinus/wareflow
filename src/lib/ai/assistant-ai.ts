import type { AiCredentials } from "@/lib/ai/credentials";
import type { AssistantIntent } from "@/lib/ai/assistant";
import { generateText } from "@/lib/ai/provider";
import { DEFAULT_AI_MODEL } from "@/lib/ai/models";

type PlannerProduct = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  minStock: number;
  cost: number;
  stockLevels: { quantity: number; location: { code: string; name: string } }[];
};

type PlannerLocation = { code: string; name: string };

export type AiPlan = { intent: AssistantIntent; args: Record<string, unknown> };

const INTENTS: AssistantIntent[] = ["add_product", "stock_out", "stock_in", "edit_product"];

export async function planWithAi(
  message: string,
  credentials: AiCredentials,
  products: PlannerProduct[],
  locations: PlannerLocation[],
): Promise<AiPlan | null> {
  const catalog = products.slice(0, 120).map((product) => ({
    id: product.id,
    name: product.name,
    sku: product.sku,
    unit: product.unit,
    minStock: product.minStock,
    cost: product.cost,
    stock: product.stockLevels.reduce((sum, level) => sum + level.quantity, 0),
    locations: product.stockLevels
      .filter((level) => level.quantity > 0)
      .map((level) => `${level.location.code}:${level.quantity}`),
  }));

  const prompt = `Kamu adalah perencana aksi inventaris Wareflow. Ubah permintaan pengguna menjadi SATU aksi.
Balas HANYA JSON valid, tanpa markdown dan tanpa penjelasan.

Intent yang diizinkan:
- add_product: args {name, category?, unit?, stock?, cost?, minStock?, locationCode?, sku?}
- stock_out: args {productId?, productName?, quantity, locationCode?, reason?}
- stock_in: args {productId?, productName?, quantity, locationCode?, unitCost?}
- edit_product: args {productId?, productName?, fields:{name?, category?, unit?, sku?, minStock?, cost?}}
- none: args {} dan reply berisi pertanyaan singkat jika permintaan ambigu atau bukan aksi inventaris.

Aturan:
- Gunakan productId dari katalog jika yakin. Jangan mengarang produk atau lokasi.
- Jika ada lebih dari satu produk yang cocok, pakai intent none dan minta pengguna memilih.
- Jangan mengubah harga jual; cost adalah harga modal.
- Bahasa Indonesia, ringkas.

Format: {"intent":"stock_out","args":{...},"reply":"..."}

Katalog barang:
${JSON.stringify(catalog)}

Lokasi (kode/nama):
${JSON.stringify(locations)}

Permintaan pengguna: "${message}"`;

  try {
    const result = await generateText(prompt, credentials, {
      fallbackModel: DEFAULT_AI_MODEL,
      timeoutMs: 15000,
      generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
    });
    const raw = result.text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const data = JSON.parse(raw) as { intent?: string; args?: unknown };
    if (!data || typeof data !== "object") return null;
    if (!INTENTS.includes(data.intent as AssistantIntent)) return null;
    const args = data.args && typeof data.args === "object" && !Array.isArray(data.args) ? (data.args as Record<string, unknown>) : {};
    return { intent: data.intent as AssistantIntent, args };
  } catch {
    return null;
  }
}
