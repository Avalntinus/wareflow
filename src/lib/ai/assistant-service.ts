import { db } from "@/lib/db";
import type { AssistantIntent, ParsedCommand } from "@/lib/ai/assistant";
import type { AiCredentials } from "@/lib/ai/credentials";
import { guessCategory, sanitizeCategory } from "@/lib/ai/categories";
import { type AiPlan, suggestCategoriesWithAi, suggestCategoryWithAi } from "@/lib/ai/assistant-ai";
import { replaceSimpleNumberWords, scoreTokenAgainstWords } from "@/lib/ai/vocabulary";

export type AssistantAction = {
  intent: AssistantIntent;
  args: Record<string, unknown>;
  summary: string;
  details: string[];
};

export type ResolvedAssistant =
  | { kind: "action"; reply: string; action: AssistantAction; source: "local" | "ai" }
  | { kind: "clarify"; reply: string; quickReplies?: string[]; source: "local" | "ai" };

export type ResolvedAssistantBatch =
  | { kind: "actions"; reply: string; actions: AssistantAction[]; warnings?: string[]; source: "local" | "ai" }
  | { kind: "clarify"; reply: string; quickReplies?: string[]; source: "local" | "ai" };

export type AssistantProductRow = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  minStock: number;
  cost: number;
  normalizedName: string;
  aliases?: string;
  category: { name: string } | null;
  purchaseItems: { quantity: number; unitCost: number }[];
  stockLevels: { quantity: number; location: { code: string; name: string } }[];
};

type ProductRow = AssistantProductRow;

export type AssistantLocationRow = { code: string; name: string; type: string };
type LocationRow = AssistantLocationRow;

export type LoadedAssistantContext = {
  products: AssistantProductRow[];
  locations: AssistantLocationRow[];
  categoryNames: string[];
};

const rupiah = (value: number) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

function normalizeKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
}

function compactLocationKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function effectiveCost(product: ProductRow) {
  if (product.cost > 0) return product.cost;
  const totalQty = product.purchaseItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalCost = product.purchaseItems.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
  return totalQty > 0 ? Math.round(totalCost / totalQty) : 0;
}

function stockOf(product: ProductRow) {
  return product.stockLevels.reduce((sum, level) => sum + level.quantity, 0);
}

async function loadProducts(workspaceId: string): Promise<ProductRow[]> {
  return db.product.findMany({
    where: { workspaceId, archivedAt: null },
    include: {
      stockLevels: { include: { location: true } },
      purchaseItems: { where: { purchase: { cancelledAt: null } }, select: { quantity: true, unitCost: true } },
      category: true,
    },
    orderBy: { name: "asc" },
    take: 300,
  });
}

async function loadLocations(workspaceId: string): Promise<LocationRow[]> {
  return db.location.findMany({
    where: { workspaceId, archivedAt: null },
    select: { code: true, name: true, type: true },
    orderBy: { name: "asc" },
  });
}

function defaults(locations: LocationRow[]) {
  return locations.find((location) => location.code === "GUDANG") ?? locations.find((location) => location.type !== "SISTEM") ?? locations[0];
}

export function matchLocation(locations: LocationRow[], ref: string) {
  const normalizedRef = replaceSimpleNumberWords(ref);
  const target = normalizedRef.toLowerCase().trim();
  const compact = compactLocationKey(normalizedRef);
  if (!compact) return undefined;
  return locations.find(
    (location) =>
      location.code.toLowerCase() === target ||
      location.name.toLowerCase() === target ||
      compactLocationKey(location.code) === compact ||
      compactLocationKey(location.name) === compact,
  );
}

function productLabel(product: ProductRow) {
  return `${product.name}${product.sku ? ` (${product.sku})` : ""}`;
}

type ProductResolution = { kind: "product"; product: ProductRow } | { kind: "options"; options: ProductRow[] };

function resolveProduct(products: ProductRow[], ref: string): ProductResolution {
  const query = ref.trim();
  if (/^c[a-z0-9]{20,}$/i.test(query)) {
    const byId = products.find((product) => product.id === query);
    if (byId) return { kind: "product", product: byId };
  }
  const target = normalizeKey(query);
  if (!target) return { kind: "options", options: [] };

  const exact = products.filter(
    (product) => product.normalizedName === target || (product.sku ?? "").toLowerCase() === target,
  );
  if (exact.length === 1) return { kind: "product", product: exact[0] };
  if (exact.length > 1) return { kind: "options", options: exact.slice(0, 6) };

  const tokens = target.split(" ").filter((token) => token.length > 1);
  const scored = products
    .map((product) => {
      const haystack = normalizeKey(`${product.name} ${product.sku ?? ""} ${product.aliases ?? ""}`);
      const words = haystack.split(" ").filter(Boolean);
      let score = 0;
      for (const token of tokens) {
        score += scoreTokenAgainstWords(token, haystack, words);
      }
      return { product, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name));

  if (!scored.length) return { kind: "options", options: [] };
  const topScore = scored[0].score;
  const best = scored.filter((entry) => entry.score >= topScore - 0.1).map((entry) => entry.product);
  if (best.length === 1) return { kind: "product", product: best[0] };
  return { kind: "options", options: best.slice(0, 6) };
}

function optionList(products: ProductRow[]) {
  return products.map((product) => `• ${productLabel(product)}`).join("\n");
}

function clarify(reply: string, source: "local" | "ai", quickReplies?: string[]): ResolvedAssistant {
  return { kind: "clarify", reply, ...(quickReplies?.length ? { quickReplies } : {}), source };
}

async function resolveWithLoadedContext(
  products: ProductRow[],
  locations: LocationRow[],
  categoryNames: string[],
  parsed: ParsedCommand,
  source: "local" | "ai",
  credentials: AiCredentials | null,
  options: { canViewCost?: boolean } = {},
): Promise<ResolvedAssistant> {
  const canViewCost = options.canViewCost ?? true;
  if (parsed.kind === "clarify") return clarify(parsed.reply, source, parsed.quickReplies);

  const fallbackLocation = defaults(locations);
  const args = parsed.args;

  if (parsed.intent === "add_product") {
    const name = String(args.name ?? "").trim();
    if (!name) return clarify("Nama barangnya apa?", source);
    if (name.length > 120) return clarify("Nama barang terlalu panjang (maksimal 120 karakter).", source);

    const normalized = normalizeKey(name);
    const duplicate = products.find((product) => product.normalizedName === normalized);
    if (duplicate) {
      return clarify(
        `Barang "${duplicate.name}" sudah ada. Untuk menambah stok, pilih saran di bawah atau tulis perintah stok masuk.`,
        source,
        [`Tambah stok ${duplicate.name} 5`, `Ubah stok ${duplicate.name} jadi 10`],
      );
    }

    const locationRef = String(args.locationCode ?? args.location ?? "");
    const location = locationRef ? matchLocation(locations, locationRef) : fallbackLocation;
    if (!location) {
      return clarify(
        `Lokasi "${locationRef}" tidak ditemukan. Pilih lokasi yang tersedia:`,
        source,
        locations.slice(0, 6).map((item) => item.name),
      );
    }

    const stock = Math.max(0, Math.round(Number(args.stock ?? 0) || 0));
    const providedCategory = typeof args.category === "string" ? args.category.trim() : "";
    let category = providedCategory ? sanitizeCategory(providedCategory) : "";
    let categoryAuto = false;
    if (!category) {
      const guessed = guessCategory(name, categoryNames);
      category = guessed.category;
      categoryAuto = true;
      if (!guessed.confident && credentials) {
        const aiCategory = await suggestCategoryWithAi(name, categoryNames, credentials);
        if (aiCategory) category = aiCategory;
      }
    }
    const unit = String(args.unit ?? "pcs").trim() || "pcs";
    const minStock = Math.max(0, Math.round(Number(args.minStock ?? 0) || 0));
    const cost = Math.max(0, Math.round(Number(args.cost ?? 0) || 0));
    const sku = typeof args.sku === "string" ? args.sku.trim() : "";

    return {
      kind: "action",
      source,
      reply: `Siap menambahkan "${name}". Periksa atau ubah detailnya bila perlu, lalu klik Jalankan.`,
      action: {
        intent: "add_product",
        summary: `Tambah barang ${name}`,
        args: { name, category, unit, stock, minStock, cost, sku, locationCode: location.code, locationName: location.name },
        details: [
          `Kategori: ${category}${categoryAuto ? " (otomatis)" : ""}`,
          `Satuan: ${unit}`,
          `Stok awal: ${stock} ${unit} di ${location.name}`,
          `Harga modal: ${rupiah(cost)}`,
          `Stok minimum: ${minStock}`,
          ...(sku ? [`SKU: ${sku}`] : []),
        ],
      },
    };
  }

  if (parsed.intent === "recategorize") {
    const scope = args.scope === "semua" ? "semua" : "umum";
    const candidates = products.filter(
      (product) => scope === "semua" || (product.category?.name ?? "Umum").toLowerCase() === "umum",
    );
    const localTargets = new Map<string, string>();
    const unmatched: string[] = [];
    for (const product of candidates) {
      const guessed = guessCategory(product.name, categoryNames);
      if (guessed.confident) localTargets.set(product.id, guessed.category);
      else unmatched.push(product.name);
    }

    let aiTargets: Record<string, string> = {};
    if (credentials && unmatched.length) {
      aiTargets = await suggestCategoriesWithAi(unmatched.slice(0, 25), categoryNames, credentials);
    }

    const changes: { productId: string; name: string; from: string; to: string }[] = [];
    for (const product of candidates) {
      const current = product.category?.name ?? "Umum";
      const target = localTargets.get(product.id) ?? aiTargets[product.name] ?? "Umum";
      if (!target || target === "Umum" || target.toLowerCase() === current.toLowerCase()) continue;
      changes.push({ productId: product.id, name: product.name, from: current, to: target });
      if (changes.length >= 200) break;
    }

    if (!changes.length) {
      return clarify(
        scope === "umum"
          ? "Tidak ada barang berkategori Umum yang bisa dikelompokkan."
          : "Semua barang sudah punya kategori yang sesuai.",
        source,
        scope === "umum" ? ["Kategorikan semua barang"] : undefined,
      );
    }

    const details = changes.slice(0, 8).map((change) => `${change.name}: ${change.from} → ${change.to}`);
    if (changes.length > 8) details.push(`… dan ${changes.length - 8} barang lainnya`);

    return {
      kind: "action",
      source,
      reply: `Saya menemukan ${changes.length} barang yang bisa dikelompokkan. Periksa daftarnya, lalu klik Jalankan.`,
      action: {
        intent: "recategorize",
        summary: `Kategorikan ulang ${changes.length} barang`,
        args: { scope, changes: changes.map((change) => ({ productId: change.productId, category: change.to })) },
        details,
      },
    };
  }

  if (parsed.intent === "archive_product") {
    const ref = String(args.productId ?? args.productName ?? args.product ?? "");
    const resolved = resolveProduct(products, ref);
    if (resolved.kind === "options") {
      if (!resolved.options.length) return clarify(`Barang "${ref}" tidak ditemukan. Sebutkan nama atau SKU yang lebih lengkap.`, source);
      return clarify(
        `Ada beberapa barang yang mirip:\n${optionList(resolved.options)}\nPilih barang yang dimaksud:`,
        source,
        resolved.options.map((item) => `Hapus barang ${item.name}`),
      );
    }
    const product = resolved.product;
    const totalStock = stockOf(product);
    return {
      kind: "action",
      source,
      reply: `Siap mengarsipkan ${product.name}. Riwayat transaksi tetap tersimpan.`,
      action: {
        intent: "archive_product",
        summary: `Arsipkan barang ${product.name}`,
        args: { productId: product.id, productName: product.name },
        details: [
          `Barang: ${productLabel(product)}`,
          `Stok saat ini: ${totalStock} ${product.unit}`,
          "Barang disembunyikan dari daftar aktif; riwayat stok tetap aman.",
        ],
      },
    };
  }

  if (parsed.intent === "edit_product") {
    const ref = String(args.productId ?? args.productName ?? args.product ?? "");
    const resolved = resolveProduct(products, ref);
    if (resolved.kind === "options") {
      if (!resolved.options.length) return clarify(`Barang "${ref}" tidak ditemukan. Sebutkan nama atau SKU yang lebih lengkap.`, source);
      return clarify(
        `Ada beberapa barang yang mirip:\n${optionList(resolved.options)}\nPilih barang yang dimaksud:`,
        source,
        resolved.options.map((item) => item.name),
      );
    }
    const product = resolved.product;
    const rawFields = (args.fields ?? {}) as Record<string, unknown>;
    const fields: Record<string, string | number | null> = {};
    const details: string[] = [];

    if (typeof rawFields.name === "string" && rawFields.name.trim()) {
      const nextName = rawFields.name.trim().slice(0, 120);
      const normalized = normalizeKey(nextName);
      const duplicate = products.find((item) => item.normalizedName === normalized && item.id !== product.id);
      if (duplicate) return clarify(`Nama "${nextName}" sudah dipakai barang lain.`, source);
      fields.name = nextName;
      details.push(`Nama: ${product.name} → ${nextName}`);
    }
    if (typeof rawFields.category === "string" && rawFields.category.trim()) {
      fields.category = rawFields.category.trim().slice(0, 60);
      details.push(`Kategori: ${product.category?.name ?? "Umum"} → ${fields.category}`);
    }
    if (typeof rawFields.unit === "string" && rawFields.unit.trim()) {
      fields.unit = rawFields.unit.trim().slice(0, 20);
      details.push(`Satuan: ${product.unit} → ${fields.unit}`);
    }
    if (rawFields.sku !== undefined) {
      fields.sku = String(rawFields.sku).trim().slice(0, 60);
      details.push(`SKU: ${product.sku ?? "—"} → ${fields.sku || "—"}`);
    }
    if (rawFields.minStock !== undefined) {
      const value = Number(rawFields.minStock);
      if (!Number.isFinite(value) || value < 0) return clarify("Stok minimum harus angka 0 atau lebih.", source);
      fields.minStock = Math.round(value);
      details.push(`Stok minimum: ${product.minStock} → ${fields.minStock}`);
    }
    if (rawFields.cost !== undefined) {
      const value = Number(rawFields.cost);
      if (!Number.isFinite(value) || value < 0) return clarify("Harga modal harus angka 0 atau lebih.", source);
      fields.cost = Math.round(value);
      details.push(`Harga modal: ${rupiah(effectiveCost(product))} → ${rupiah(fields.cost)}`);
    }
    if (!Object.keys(fields).length) {
      return clarify("Bagian apa yang mau diubah? Sebutkan misalnya harga modal, stok minimum, kategori, atau satuan.", source);
    }

    return {
      kind: "action",
      source,
      reply: `Siap mengubah ${product.name}. Periksa lalu klik Jalankan.`,
      action: {
        intent: "edit_product",
        summary: `Ubah ${product.name}`,
        args: { productId: product.id, productName: product.name, fields },
        details,
      },
    };
  }

  const ref = String(args.productId ?? args.productName ?? args.product ?? "");
  const resolved = resolveProduct(products, ref);
  if (resolved.kind === "options") {
    if (!resolved.options.length) return clarify(`Barang "${ref}" tidak ditemukan. Sebutkan nama atau SKU yang lebih lengkap.`, source);
    return clarify(
      `Ada beberapa barang yang mirip:\n${optionList(resolved.options)}\nPilih barang yang dimaksud:`,
      source,
      resolved.options.map((item) => item.name),
    );
  }
  const product = resolved.product;

  if (parsed.intent === "set_stock") {
    const quantity = Number(args.quantity);
    if (!Number.isFinite(quantity) || quantity < 0) return clarify("Jumlah stok baru harus angka 0 atau lebih.", source);
    const targetQty = Math.round(quantity);

    const locationRef = String(args.locationCode ?? args.location ?? "");
    let location = locationRef ? matchLocation(locations, locationRef) : undefined;
    if (locationRef && !location) {
      return clarify(
        `Lokasi "${locationRef}" tidak ditemukan. Pilih lokasi yang tersedia:`,
        source,
        locations.slice(0, 6).map((item) => `Ubah stok ${product.name} jadi ${targetQty} di ${item.name}`),
      );
    }
    if (!location) {
      const filled = product.stockLevels.filter((level) => level.quantity > 0);
      if (filled.length === 1) location = locations.find((item) => item.code === filled[0].location.code);
      else if (filled.length > 1) {
        return clarify(
          `Stok ${product.name} tersebar di beberapa lokasi:\n${filled.map((level) => `• ${level.location.name} (${level.quantity} ${product.unit})`).join("\n")}\nPilih lokasi yang stoknya mau diubah:`,
          source,
          filled.map((level) => `Ubah stok ${product.name} jadi ${targetQty} di ${level.location.name}`),
        );
      } else {
        location = fallbackLocation;
      }
    }
    if (!location) return clarify("Lokasi tidak ditemukan. Buat lokasi terlebih dahulu.", source);

    const currentLevel = product.stockLevels.find((entry) => entry.location.code === location.code);
    const currentQty = currentLevel?.quantity ?? 0;
    const diff = targetQty - currentQty;
    const reason = String(args.reason ?? "Koreksi stok lewat asisten").slice(0, 120);

    return {
      kind: "action",
      source,
      reply: `Siap mengubah stok ${product.name} di ${location.name} menjadi ${targetQty} ${product.unit}.`,
      action: {
        intent: "set_stock",
        summary: `Ubah stok ${product.name} jadi ${targetQty} ${product.unit}`,
        args: {
          productId: product.id,
          productName: product.name,
          unit: product.unit,
          quantity: targetQty,
          currentQuantity: currentQty,
          locationCode: location.code,
          locationName: location.name,
          reason,
        },
        details: [
          `Lokasi: ${location.name} (${location.code})`,
          `Stok: ${currentQty} → ${targetQty} ${product.unit} (${diff >= 0 ? `+${diff}` : diff})`,
          `Alasan: ${reason}`,
        ],
      },
    };
  }

  const quantity = Math.round(Number(args.quantity ?? 0));
  if (!Number.isFinite(quantity) || quantity <= 0) return clarify("Jumlahnya harus angka lebih dari 0.", source);

  if (parsed.intent === "move_stock") {
    const fromRef = String(args.fromLocationCode ?? args.fromLocation ?? "");
    const toRef = String(args.toLocationCode ?? args.toLocation ?? "");

    let fromLocation = fromRef ? matchLocation(locations, fromRef) : undefined;
    if (fromRef && !fromLocation) {
      return clarify(
        `Lokasi asal "${fromRef}" tidak ditemukan.`,
        source,
        locations.slice(0, 6).map((item) => `dari ${item.name}`),
      );
    }
    if (!fromLocation) {
      const filled = product.stockLevels.filter((level) => level.quantity > 0);
      if (filled.length === 1) fromLocation = locations.find((item) => item.code === filled[0].location.code);
      else if (!filled.length) return clarify(`${product.name} belum punya stok di lokasi mana pun untuk dipindahkan.`, source);
      else {
        return clarify(
          `Stok ${product.name} ada di beberapa lokasi:\n${filled.map((level) => `• ${level.location.name} (${level.quantity} ${product.unit})`).join("\n")}\nPilih lokasi asalnya:`,
          source,
          filled.map((level) => `Pindah ${quantity} ${product.name} dari ${level.location.name}${toRef ? ` ke ${toRef}` : ""}`),
        );
      }
    }
    if (!fromLocation) return clarify("Lokasi asal tidak ditemukan.", source);

    const toLocation = toRef ? matchLocation(locations, toRef) : undefined;
    if (!toLocation) {
      const choices = locations.filter((item) => item.code !== fromLocation.code).slice(0, 6);
      return clarify(
        toRef
          ? `Lokasi tujuan "${toRef}" tidak ditemukan. Pilih lokasi tujuan:`
          : `Mau dipindahkan ke lokasi mana?`,
        source,
        choices.map((item) => `Pindah ${quantity} ${product.name} dari ${fromLocation.name} ke ${item.name}`),
      );
    }
    if (toLocation.code === fromLocation.code) {
      return clarify(`Lokasi asal dan tujuan sama (${fromLocation.name}). Pilih lokasi tujuan lain.`, source);
    }

    const level = product.stockLevels.find((entry) => entry.location.code === fromLocation.code);
    const available = level?.quantity ?? 0;
    if (available < quantity) {
      return clarify(`Stok ${product.name} di ${fromLocation.name} hanya ${available} ${product.unit}.`, source);
    }

    const reason = String(args.reason ?? "Pindah lokasi lewat asisten").slice(0, 120);
    return {
      kind: "action",
      source,
      reply: `Siap memindahkan ${quantity} ${product.unit} ${product.name} dari ${fromLocation.name} ke ${toLocation.name}.`,
      action: {
        intent: "move_stock",
        summary: `Pindah ${quantity} ${product.unit} ${product.name}`,
        args: {
          productId: product.id,
          productName: product.name,
          unit: product.unit,
          quantity,
          fromLocationCode: fromLocation.code,
          fromLocationName: fromLocation.name,
          toLocationCode: toLocation.code,
          toLocationName: toLocation.name,
          reason,
        },
        details: [
          `Dari: ${fromLocation.name} (sisa ${available - quantity} ${product.unit})`,
          `Ke: ${toLocation.name}`,
          `Alasan: ${reason}`,
        ],
      },
    };
  }

  if (parsed.intent === "stock_out") {
    const locationRef = String(args.locationCode ?? args.location ?? "");
    let location = locationRef ? matchLocation(locations, locationRef) : undefined;
    if (locationRef && !location) {
      return clarify(
        `Lokasi "${locationRef}" tidak ditemukan. Pilih lokasi yang tersedia:`,
        source,
        locations.slice(0, 6).map((item) => `Keluarkan ${quantity} ${product.name} dari ${item.name}`),
      );
    }
    if (!location) {
      const filled = product.stockLevels.filter((level) => level.quantity > 0);
      if (filled.length === 1) location = locations.find((item) => item.code === filled[0].location.code);
      else if (!filled.length) return clarify(`${product.name} tidak punya stok di lokasi mana pun.`, source);
      else {
        return clarify(
          `Stok ${product.name} ada di beberapa lokasi:\n${filled.map((level) => `• ${level.location.name} (${level.quantity} ${product.unit})`).join("\n")}\nPilih lokasi asalnya:`,
          source,
          filled.map((level) => `Keluarkan ${quantity} ${product.name} dari ${level.location.name}`),
        );
      }
    }
    if (!location) return clarify("Lokasi asal tidak ditemukan.", source);

    const level = product.stockLevels.find((entry) => entry.location.code === location.code);
    const available = level?.quantity ?? 0;
    if (available < quantity) {
      return clarify(`Stok ${product.name} di ${location.name} hanya ${available} ${product.unit}.`, source);
    }

    const reason = String(args.reason ?? "Barang keluar").slice(0, 120);
    return {
      kind: "action",
      source,
      reply: `Siap mengeluarkan ${quantity} ${product.unit} ${product.name} dari ${location.name}.`,
      action: {
        intent: "stock_out",
        summary: `Keluarkan ${quantity} ${product.unit} ${product.name}`,
        args: {
          productId: product.id,
          productName: product.name,
          unit: product.unit,
          quantity,
          locationCode: location.code,
          locationName: location.name,
          reason,
        },
        details: [
          `Lokasi asal: ${location.name} (${location.code})`,
          `Stok saat ini: ${available} ${product.unit}`,
          `Sisa setelah aksi: ${available - quantity} ${product.unit}`,
          `Alasan: ${reason}`,
        ],
      },
    };
  }

  // stock_in
  const locationRef = String(args.locationCode ?? args.location ?? "");
  let location = locationRef ? matchLocation(locations, locationRef) : undefined;
  if (locationRef && !location) {
    return clarify(
      `Lokasi "${locationRef}" tidak ditemukan. Pilih lokasi tujuan:`,
      source,
      locations.slice(0, 6).map((item) => `Tambah stok ${product.name} ${quantity} di ${item.name}`),
    );
  }
  if (!location) {
    const filled = product.stockLevels.filter((level) => level.quantity > 0);
    location = filled.length === 1 ? locations.find((item) => item.code === filled[0].location.code) : fallbackLocation;
  }
  if (!location) return clarify("Lokasi tujuan tidak ditemukan. Buat lokasi terlebih dahulu.", source);

  const unitCost = Math.max(0, Math.round(Number(args.unitCost ?? effectiveCost(product)) || 0));
  const currentStock = stockOf(product);
  return {
    kind: "action",
    source,
    reply: `Siap menambah ${quantity} ${product.unit} ${product.name} ke ${location.name}.`,
    action: {
      intent: "stock_in",
      summary: `Tambah stok ${quantity} ${product.unit} ${product.name}`,
      args: {
        productId: product.id,
        productName: product.name,
        unit: product.unit,
        quantity,
        locationCode: location.code,
        locationName: location.name,
        ...(canViewCost ? { unitCost } : {}),
      },
      details: [
        `Lokasi tujuan: ${location.name} (${location.code})`,
        `Stok saat ini: ${currentStock} ${product.unit} → ${currentStock + quantity} ${product.unit}`,
        ...(canViewCost ? [`Harga modal satuan: ${rupiah(unitCost)}`, `Total: ${rupiah(unitCost * quantity)}`] : []),
      ],
    },
  };
}

export async function resolveAssistantPlan(
  workspaceId: string,
  parsed: ParsedCommand,
  source: "local" | "ai",
  credentials: AiCredentials | null = null,
  options: { canViewCost?: boolean; preloaded?: LoadedAssistantContext } = {},
): Promise<ResolvedAssistant> {
  if (parsed.kind === "clarify") return clarify(parsed.reply, source, parsed.quickReplies);
  const loaded = options.preloaded
    ? options.preloaded
    : await Promise.all([
        loadProducts(workspaceId),
        loadLocations(workspaceId),
        db.category.findMany({ where: { workspaceId }, select: { name: true } }),
      ]).then(([products, locations, categoryRows]) => ({
        products,
        locations,
        categoryNames: categoryRows.map((c) => c.name),
      }));

  return resolveWithLoadedContext(
    loaded.products,
    loaded.locations,
    loaded.categoryNames,
    parsed,
    source,
    credentials,
    options,
  );
}

export async function resolveAssistantBatch(
  workspaceId: string,
  plans: AiPlan[],
  source: "local" | "ai",
  credentials: AiCredentials | null = null,
  options: { canViewCost?: boolean; replyHint?: string; preloaded?: LoadedAssistantContext } = {},
): Promise<ResolvedAssistantBatch> {
  const loaded = options.preloaded
    ? options.preloaded
    : await Promise.all([
        loadProducts(workspaceId),
        loadLocations(workspaceId),
        db.category.findMany({ where: { workspaceId }, select: { name: true } }),
      ]).then(([products, locations, categoryRows]) => ({
        products,
        locations,
        categoryNames: categoryRows.map((c) => c.name),
      }));
  const { products, locations, categoryNames } = loaded;

  const resolvedActions: AssistantAction[] = [];
  const warnings: string[] = [];
  let firstClarify: { reply: string; quickReplies?: string[] } | null = null;

  for (const plan of plans.slice(0, 10)) {
    const resolved = await resolveWithLoadedContext(
      products,
      locations,
      categoryNames,
      { kind: "action", intent: plan.intent, args: plan.args },
      source,
      credentials,
      options,
    );
    if (resolved.kind === "action") {
      resolvedActions.push(resolved.action);
    } else {
      if (!firstClarify) firstClarify = { reply: resolved.reply, quickReplies: resolved.quickReplies };
      warnings.push(resolved.reply);
    }
  }

  if (!resolvedActions.length) {
    return {
      kind: "clarify",
      reply: firstClarify?.reply ?? "Permintaan belum bisa dijalankan. Bisa diperjelas lagi?",
      quickReplies: firstClarify?.quickReplies,
      source,
    };
  }

  const defaultReply =
    resolvedActions.length === 1
      ? options.replyHint || `Siap menjalankan: ${resolvedActions[0].summary}. Periksa lalu klik Jalankan.`
      : options.replyHint || `Siap menjalankan ${resolvedActions.length} aksi sekaligus. Periksa detailnya lalu klik Jalankan.`;

  return {
    kind: "actions",
    reply: warnings.length ? `${defaultReply}\n\nCatatan: ${warnings.join(" ")}` : defaultReply,
    actions: resolvedActions,
    ...(warnings.length ? { warnings } : {}),
    source,
  };
}

export class AssistantActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssistantActionError";
  }
}

export type AssistantActionResult = { message: string; productId?: string };

export async function executeAssistantAction(
  workspaceId: string,
  action: AssistantAction,
  userId?: string,
  options: { canViewCost?: boolean } = {},
): Promise<AssistantActionResult> {
  const canViewCost = options.canViewCost ?? true;
  const args = action.args;

  if (action.intent === "recategorize") {
    const changes = Array.isArray(args.changes) ? args.changes : [];
    if (!changes.length) throw new AssistantActionError("Tidak ada perubahan kategori.");
    let updated = 0;
    for (const raw of changes.slice(0, 200)) {
      const change = raw as { productId?: unknown; category?: unknown };
      const productId = String(change.productId ?? "");
      const rawCategory = String(change.category ?? "").trim();
      if (!productId || !rawCategory) continue;
      const product = await db.product.findFirst({
        where: { id: productId, workspaceId, archivedAt: null },
        select: { id: true, categoryId: true },
      });
      if (!product) continue;
      const categoryName = sanitizeCategory(rawCategory);
      const category =
        (await db.category.findFirst({ where: { workspaceId, name: categoryName } })) ??
        (await db.category.create({ data: { workspaceId, name: categoryName } }));
      if (category.id === product.categoryId) continue;
      await db.product.update({ where: { id: product.id }, data: { categoryId: category.id } });
      updated += 1;
    }
    if (!updated) throw new AssistantActionError("Tidak ada barang yang berubah kategorinya.");
    return { message: `${updated} barang dikelompokkan ulang.` };
  }

  if (action.intent === "add_product") {
    const name = String(args.name ?? "").trim();
    if (!name) throw new AssistantActionError("Nama barang wajib diisi.");
    const normalizedName = name.toLowerCase().replace(/\s+/g, " ").trim();
    const duplicate = await db.product.findFirst({ where: { workspaceId, normalizedName, archivedAt: null } });
    if (duplicate) throw new AssistantActionError(`Barang "${duplicate.name}" sudah ada.`);

    const locationCode = String(args.locationCode ?? "");
    const location = await db.location.findFirst({ where: { workspaceId, code: locationCode } });
    if (!location) throw new AssistantActionError("Lokasi tidak ditemukan.");

    const categoryName = String(args.category ?? "Umum").trim() || "Umum";
    const category =
      (await db.category.findFirst({ where: { workspaceId, name: categoryName } })) ??
      (await db.category.create({ data: { workspaceId, name: categoryName } }));

    const stock = Math.max(0, Math.round(Number(args.stock ?? 0)));
    const unit = String(args.unit ?? "pcs").trim() || "pcs";
    const created = await db.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          workspaceId,
          name,
          normalizedName,
          sku: typeof args.sku === "string" && args.sku.trim() ? args.sku.trim() : null,
          categoryId: category.id,
          unit,
          minStock: Math.max(0, Math.round(Number(args.minStock ?? 0))),
          cost: Math.max(0, Math.round(Number(args.cost ?? 0))),
        },
      });
      if (stock > 0) {
        await tx.stockLevel.create({ data: { productId: product.id, locationId: location.id, quantity: stock } });
        await tx.stockMovement.create({
          data: { productId: product.id, locationId: location.id, type: "SALDO_AWAL", quantity: stock, reason: "Ditambahkan lewat asisten", userId },
        });
      }
      return product;
    });

    return {
      productId: created.id,
      message: `${name} ditambahkan${stock > 0 ? ` dengan stok ${stock} ${unit} di ${location.name}` : " tanpa stok awal"}.`,
    };
  }

  if (action.intent === "archive_product") {
    const productId = String(args.productId ?? "");
    const product = await db.product.findFirst({ where: { id: productId, workspaceId, archivedAt: null } });
    if (!product) throw new AssistantActionError("Barang tidak ditemukan.");
    await db.product.update({ where: { id: product.id }, data: { archivedAt: new Date() } });
    return { productId: product.id, message: `${product.name} telah diarsipkan.` };
  }

  if (action.intent === "edit_product") {
    const productId = String(args.productId ?? "");
    const product = await db.product.findFirst({ where: { id: productId, workspaceId, archivedAt: null } });
    if (!product) throw new AssistantActionError("Barang tidak ditemukan.");

    const fields = (args.fields ?? {}) as Record<string, unknown>;
    const data: Record<string, unknown> = {};
    const changes: string[] = [];

    if (typeof fields.name === "string" && fields.name.trim() && fields.name !== product.name) {
      const name = fields.name.trim();
      const normalizedName = name.toLowerCase().replace(/\s+/g, " ").trim();
      const duplicate = await db.product.findFirst({
        where: { workspaceId, normalizedName, archivedAt: null, id: { not: product.id } },
      });
      if (duplicate) throw new AssistantActionError(`Nama "${name}" sudah dipakai barang lain.`);
      data.name = name;
      data.normalizedName = normalizedName;
      changes.push("nama");
    }
    if (typeof fields.unit === "string" && fields.unit.trim()) {
      data.unit = fields.unit.trim();
      changes.push("satuan");
    }
    if (fields.sku !== undefined) {
      data.sku = String(fields.sku).trim() || null;
      changes.push("SKU");
    }
    if (fields.minStock !== undefined) {
      const value = Number(fields.minStock);
      if (!Number.isFinite(value) || value < 0) throw new AssistantActionError("Stok minimum tidak valid.");
      data.minStock = Math.round(value);
      changes.push("stok minimum");
    }
    if (fields.cost !== undefined) {
      const value = Number(fields.cost);
      if (!Number.isFinite(value) || value < 0) throw new AssistantActionError("Harga modal tidak valid.");
      data.cost = Math.round(value);
      changes.push(`harga modal ${rupiah(Math.round(value))}`);
    }
    if (typeof fields.category === "string" && fields.category.trim()) {
      const categoryName = fields.category.trim();
      const category =
        (await db.category.findFirst({ where: { workspaceId, name: categoryName } })) ??
        (await db.category.create({ data: { workspaceId, name: categoryName } }));
      data.categoryId = category.id;
      changes.push("kategori");
    }

    if (!changes.length) throw new AssistantActionError("Tidak ada perubahan yang dikenali.");
    const updated = await db.product.update({ where: { id: product.id }, data });
    return { productId: updated.id, message: `${updated.name} diperbarui (${changes.join(", ")}).` };
  }

  const productId = String(args.productId ?? "");
  const product = await db.product.findFirst({
    where: { id: productId, workspaceId, archivedAt: null },
    include: {
      stockLevels: true,
      purchaseItems: { where: { purchase: { cancelledAt: null } }, select: { quantity: true, unitCost: true } },
    },
  });
  if (!product) throw new AssistantActionError("Barang tidak ditemukan.");

  if (action.intent === "set_stock") {
    const locationCode = String(args.locationCode ?? "");
    const location = await db.location.findFirst({ where: { workspaceId, code: locationCode } });
    if (!location) throw new AssistantActionError("Lokasi tidak ditemukan.");
    const targetQty = Math.round(Number(args.quantity));
    if (!Number.isFinite(targetQty) || targetQty < 0) throw new AssistantActionError("Jumlah stok baru harus 0 atau lebih.");

    const reason = String(args.reason ?? "Koreksi stok lewat asisten").slice(0, 120);
    const diff = await db.$transaction(async (tx) => {
      const current = await tx.stockLevel.findUnique({
        where: { productId_locationId: { productId: product.id, locationId: location.id } },
      });
      const currentQty = current?.quantity ?? 0;
      const delta = targetQty - currentQty;
      await tx.stockLevel.upsert({
        where: { productId_locationId: { productId: product.id, locationId: location.id } },
        update: { quantity: targetQty },
        create: { productId: product.id, locationId: location.id, quantity: targetQty },
      });
      if (delta !== 0) {
        await tx.stockMovement.create({
          data: {
            productId: product.id,
            locationId: location.id,
            type: "KOREKSI",
            quantity: delta,
            reason,
            userId,
          },
        });
      }
      return delta;
    });

    return {
      productId: product.id,
      message:
        diff === 0
          ? `Stok ${product.name} di ${location.name} sudah ${targetQty} ${product.unit}.`
          : `Stok ${product.name} di ${location.name} diubah jadi ${targetQty} ${product.unit} (${diff > 0 ? `+${diff}` : diff}).`,
    };
  }

  if (action.intent === "move_stock") {
    const fromCode = String(args.fromLocationCode ?? "");
    const toCode = String(args.toLocationCode ?? "");
    const quantity = Math.round(Number(args.quantity ?? 0));
    if (!Number.isFinite(quantity) || quantity <= 0) throw new AssistantActionError("Jumlah pindah harus lebih dari 0.");
    if (!fromCode || !toCode || fromCode === toCode) throw new AssistantActionError("Lokasi asal dan tujuan harus berbeda.");

    const [fromLocation, toLocation] = await Promise.all([
      db.location.findFirst({ where: { workspaceId, code: fromCode } }),
      db.location.findFirst({ where: { workspaceId, code: toCode } }),
    ]);
    if (!fromLocation) throw new AssistantActionError("Lokasi asal tidak ditemukan.");
    if (!toLocation) throw new AssistantActionError("Lokasi tujuan tidak ditemukan.");

    const reason = String(args.reason ?? "Pindah lokasi lewat asisten").slice(0, 120);
    await db.$transaction(async (tx) => {
      const source = await tx.stockLevel.findUnique({
        where: { productId_locationId: { productId: product.id, locationId: fromLocation.id } },
      });
      if (!source || source.quantity < quantity) {
        throw new AssistantActionError(`Stok di ${fromLocation.name} hanya ${source?.quantity ?? 0} ${product.unit}.`);
      }
      await tx.stockLevel.update({ where: { id: source.id }, data: { quantity: { decrement: quantity } } });
      await tx.stockMovement.create({
        data: { productId: product.id, locationId: fromLocation.id, type: "PINDAH_KELUAR", quantity, reason, userId },
      });
      await tx.stockLevel.upsert({
        where: { productId_locationId: { productId: product.id, locationId: toLocation.id } },
        update: { quantity: { increment: quantity } },
        create: { productId: product.id, locationId: toLocation.id, quantity },
      });
      await tx.stockMovement.create({
        data: {
          productId: product.id,
          locationId: toLocation.id,
          fromLocationId: fromLocation.id,
          type: "PINDAH_MASUK",
          quantity,
          reason,
          userId,
        },
      });
    });

    return {
      productId: product.id,
      message: `${quantity} ${product.unit} ${product.name} dipindahkan dari ${fromLocation.name} ke ${toLocation.name}.`,
    };
  }

  const locationCode = String(args.locationCode ?? "");
  const location = await db.location.findFirst({ where: { workspaceId, code: locationCode } });
  if (!location) throw new AssistantActionError("Lokasi tidak ditemukan.");
  const quantity = Math.round(Number(args.quantity ?? 0));
  if (!Number.isFinite(quantity) || quantity <= 0) throw new AssistantActionError("Jumlah harus lebih dari 0.");

  if (action.intent === "stock_out") {
    const level = await db.stockLevel.findUnique({
      where: { productId_locationId: { productId: product.id, locationId: location.id } },
    });
    const available = level?.quantity ?? 0;
    if (available < quantity) throw new AssistantActionError(`Stok di ${location.name} hanya ${available} ${product.unit}.`);

    await db.$transaction([
      db.stockLevel.update({ where: { id: level!.id }, data: { quantity: { decrement: quantity } } }),
      db.stockMovement.create({
        data: {
          productId: product.id,
          locationId: location.id,
          type: "KELUAR",
          quantity,
          reason: String(args.reason ?? "Barang keluar").slice(0, 120),
          userId,
        },
      }),
    ]);

    return {
      productId: product.id,
      message: `${quantity} ${product.unit} ${product.name} dikeluarkan dari ${location.name}. Sisa ${available - quantity}.`,
    };
  }

  // stock_in
  const purchasedQty = product.purchaseItems.reduce((sum, entry) => sum + entry.quantity, 0);
  const purchasedCost = product.purchaseItems.reduce((sum, entry) => sum + entry.quantity * entry.unitCost, 0);
  const existingCost = product.cost > 0 ? product.cost : purchasedQty > 0 ? Math.round(purchasedCost / purchasedQty) : 0;
  const unitCost = canViewCost ? Math.max(0, Math.round(Number(args.unitCost ?? existingCost))) : existingCost;
  const totalCost = unitCost * quantity;
  const currentTotalStock = product.stockLevels.reduce((sum, level) => sum + level.quantity, 0);

  await db.$transaction(async (tx) => {
    const purchase = await tx.purchase.create({
      data: {
        workspaceId,
        purchaseDate: new Date(),
        notes: "Ditambahkan lewat asisten",
        totalCost,
      },
    });
    await tx.purchaseItem.create({
      data: { purchaseId: purchase.id, productId: product.id, locationId: location.id, quantity, unitCost },
    });
    await tx.stockLevel.upsert({
      where: { productId_locationId: { productId: product.id, locationId: location.id } },
      update: { quantity: { increment: quantity } },
      create: { productId: product.id, locationId: location.id, quantity },
    });
    if (canViewCost && unitCost > 0) {
      const nextCost = currentTotalStock > 0 && existingCost > 0
        ? Math.round((currentTotalStock * existingCost + quantity * unitCost) / (currentTotalStock + quantity))
        : unitCost;
      await tx.product.update({ where: { id: product.id }, data: { cost: nextCost } });
    }
    await tx.stockMovement.create({
      data: {
        productId: product.id,
        locationId: location.id,
        type: "MASUK",
        quantity,
        referenceType: "PURCHASE",
        referenceId: purchase.id,
        userId,
      },
    });
  });

  return {
    productId: product.id,
    message: `${quantity} ${product.unit} ${product.name} ditambahkan ke ${location.name}.`,
  };
}
