export type AssistantIntent = "add_product" | "stock_out" | "stock_in" | "edit_product" | "recategorize";

export type ParsedCommand =
  | { kind: "action"; intent: AssistantIntent; args: Record<string, unknown> }
  | { kind: "clarify"; reply: string };

function tidy(value: string) {
  return value.replace(/\s+/g, " ").replace(/^[\s,.;:]+|[\s,.;:]+$/g, "").trim();
}

function cut(text: string, pattern: RegExp) {
  const match = text.match(pattern);
  if (!match || match.index === undefined) return { text, value: undefined as string | undefined };
  const rest = `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`;
  return { text: tidy(rest), value: match[1] };
}

function parseNumber(raw?: string) {
  if (!raw) return undefined;
  const value = raw.toLowerCase().replace(/\s+/g, "");
  const multiplier = /(rb|ribu|k)$/.test(value) ? 1000 : 1;
  const cleaned = value.replace(/(rb|ribu|k)$/, "").replace(/\./g, "").replace(",", ".");
  const number = Number(cleaned);
  return Number.isFinite(number) ? Math.round(number * multiplier) : undefined;
}

function parseAddProduct(text: string): ParsedCommand {
  let rest = tidy(text.replace(/^(?:tolong\s+)?(?:tambah(?:kan)?|masukkan|catat)\b/i, ""));
  rest = rest.replace(/^(barang|produk)\s+/i, "");

  const category = cut(rest, /\bkategori\s+(.+?)(?=\s+(?:stok|harga|satuan|unit|minimum|min|lokasi|sku)\b|$)/i);
  rest = category.text;
  const minimum = cut(rest, /\b(?:stok\s+)?minimum\s+(\d+)\b/i);
  rest = minimum.text;
  const stock = cut(rest, /\bstok(?:\s+awal)?\s+(\d+)\b/i);
  rest = stock.text;
  const cost = cut(rest, /\bharga(?:\s+modal)?\s+(?:rp\s*)?([\d.,]+(?:rb|ribu|k)?)\b/i);
  rest = cost.text;
  const unit = cut(rest, /\b(?:satuan|unit)\s+([a-zA-Z]+)\b/i);
  rest = unit.text;
  const location = cut(rest, /\b(?:lokasi|di)\s+([\w-]+)\b/i);
  rest = location.text;
  const sku = cut(rest, /\bsku\s+([\w-]+)\b/i);
  rest = sku.text;

  const name = tidy(rest);
  if (!name) {
    return {
      kind: "clarify",
      reply:
        "Nama barangnya apa? Contoh: tambah barang Lampu LED 12W kategori Lampu stok 5 harga 25000 lokasi RAK-1.",
    };
  }

  return {
    kind: "action",
    intent: "add_product",
    args: {
      name,
      category: category.value,
      unit: unit.value,
      minStock: parseNumber(minimum.value),
      cost: parseNumber(cost.value),
      stock: parseNumber(stock.value),
      location: location.value,
      sku: sku.value,
    },
  };
}

function parseStockOut(text: string): ParsedCommand {
  let rest = tidy(text.replace(/^(?:tolong\s+)?(?:keluar(?:kan)?|kurangi|ambil|pakai)\b/i, ""));
  rest = rest.replace(/^stok\s+/i, "");

  const reason = cut(rest, /\b(?:alasan|karena)\s+(.+)$/i);
  rest = reason.text;
  const location = cut(rest, /\b(?:dari|di)\s+([\w-]+(?:\s+\d+)?)\s*$/i);
  rest = location.text;
  const quantity = cut(rest, /\b(\d+)\b/);
  rest = quantity.text;

  const name = tidy(rest);
  if (!name) return { kind: "clarify", reply: "Barang apa yang mau dikeluarkan? Contoh: keluarkan 2 Lampu LED dari RAK-2." };
  const amount = parseNumber(quantity.value);
  if (!amount || amount <= 0) {
    return { kind: "clarify", reply: `Berapa jumlah ${name} yang mau dikeluarkan?` };
  }

  return {
    kind: "action",
    intent: "stock_out",
    args: { product: name, quantity: amount, location: location.value, reason: reason.value ?? "Barang keluar" },
  };
}

function parseStockIn(text: string): ParsedCommand {
  let rest = tidy(text.replace(/^(?:tolong\s+)?(?:tambah(?:kan)?|masukkan)\s+stok\b/i, ""));

  const cost = cut(rest, /\bharga(?:\s+modal)?\s+(?:rp\s*)?([\d.,]+(?:rb|ribu|k)?)\b/i);
  rest = cost.text;
  const location = cut(rest, /\b(?:di|ke|lokasi)\s+([\w-]+(?:\s+\d+)?)\s*$/i);
  rest = location.text;
  const quantity = cut(rest, /\b(\d+)\b/);
  rest = quantity.text;

  const name = tidy(rest);
  if (!name) return { kind: "clarify", reply: "Barang apa yang mau ditambah stoknya? Contoh: tambah stok Lampu LED 5 di RAK-2." };
  const amount = parseNumber(quantity.value);
  if (!amount || amount <= 0) {
    return { kind: "clarify", reply: `Berapa jumlah stok ${name} yang mau ditambahkan?` };
  }

  return {
    kind: "action",
    intent: "stock_in",
    args: { product: name, quantity: amount, location: location.value, unitCost: parseNumber(cost.value) },
  };
}

function parseEditProduct(text: string): ParsedCommand {
  let rest = tidy(text.replace(/^(?:tolong\s+)?(?:edit|ubah|ganti|update)\b/i, ""));
  rest = rest.replace(/^(barang|produk)\s+/i, "");

  const field = rest.match(/\b(nama|kategori|satuan|unit|sku|harga(?:\s+modal)?|stok\s+minimum|minimum|min)\b/i);
  if (!field || field.index === undefined) {
    return {
      kind: "clarify",
      reply:
        "Bagian apa yang mau diubah? Contoh: ubah harga modal Lampu LED jadi 15000, atau ganti satuan Lampu LED jadi box.",
    };
  }

  let product = tidy(rest.slice(0, field.index));
  const tail = rest.slice(field.index + field[0].length);
  const valueMatch = tail.match(/\b(?:jadi|ke|menjadi)\s+(.+)$/i);
  let value = "";
  if (valueMatch && valueMatch.index !== undefined) {
    // Dukung dua urutan: "ubah <barang> harga jadi X" dan "ubah harga <barang> jadi X".
    const before = tidy(tail.slice(0, valueMatch.index));
    if (!product && before) product = before;
    value = tidy(valueMatch[1].replace(/^[=:]\s*/, ""));
  } else {
    value = tidy(tail.replace(/^[=:]\s*/, ""));
  }

  if (!product) return { kind: "clarify", reply: "Barang mana yang mau diubah? Sebutkan nama atau SKU-nya." };
  if (!value) return { kind: "clarify", reply: `Nilai baru untuk ${product} apa?` };

  const key = field[1].toLowerCase();
  let fields: Record<string, unknown>;
  if (key === "nama") fields = { name: value };
  else if (key === "kategori") fields = { category: value };
  else if (key === "satuan" || key === "unit") fields = { unit: value };
  else if (key === "sku") fields = { sku: value };
  else if (key.startsWith("harga")) {
    const cost = parseNumber(value);
    if (cost === undefined) return { kind: "clarify", reply: "Harga modalnya harus berupa angka, contoh 15000." };
    fields = { cost };
  } else {
    const minStock = parseNumber(value);
    if (minStock === undefined) return { kind: "clarify", reply: "Stok minimumnya harus berupa angka." };
    fields = { minStock };
  }

  return { kind: "action", intent: "edit_product", args: { product, fields } };
}

function parseRecategorize(text: string): ParsedCommand {
  const scope = /\b(semua|seluruh|semuanya)\b/i.test(text) ? "semua" : "umum";
  return { kind: "action", intent: "recategorize", args: { scope } };
}

/** Null berarti bukan perintah aksi; biarkan alur Tanya Stok biasa. */
export function parseLocalCommand(message: string): ParsedCommand | null {
  const text = tidy(message.replace(/^(?:tolong|mohon|bisa)\s+/i, ""));
  if (!text) return null;
  if (/^(?:catat|tambah(?:kan)?)\s+pembelian\b/i.test(text)) return null;
  if (/^(?:kategorikan|kelompokkan|rapikan|golongkan)\b/i.test(text)) return parseRecategorize(text);

  if (/^(?:tambah(?:kan)?|masukkan)\s+stok\b/i.test(text)) return parseStockIn(text);
  if (/^(?:tambah(?:kan)?|masukkan|catat)\b/i.test(text)) return parseAddProduct(text);
  if (/^(?:keluar(?:kan)?|kurangi|ambil|pakai)\b/i.test(text)) return parseStockOut(text);
  if (/^(?:edit|ubah|ganti|update)\b/i.test(text)) return parseEditProduct(text);
  return null;
}

export function looksLikeAction(message: string) {
  return /\b(tambah|tambahkan|masukkan|keluarkan|keluar|kurangi|edit|ubah|ganti|update|pindah|hapus|kategorikan|kelompokkan|rapikan|golongkan)\b/i.test(message);
}
