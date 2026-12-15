export type AssistantIntent =
  | "add_product"
  | "stock_out"
  | "stock_in"
  | "set_stock"
  | "move_stock"
  | "edit_product"
  | "archive_product"
  | "recategorize";

export const OWNER_ONLY_INTENTS: ReadonlySet<AssistantIntent> = new Set([
  "add_product",
  "edit_product",
  "archive_product",
  "recategorize",
]);

export type ParsedCommand =
  | { kind: "action"; intent: AssistantIntent; args: Record<string, unknown> }
  | { kind: "clarify"; reply: string; quickReplies?: string[] };

const UNIT_WORDS = "pcs|buah|box|dus|roll|meter|pack|set|unit|lembar|botol|batang|bungkus|lusin|pasang|kg|gram|liter";

function tidy(value: string) {
  return value.replace(/\s+/g, " ").replace(/^[\s,.;:]+|[\s,.;:]+$/g, "").trim();
}

function cut(text: string, pattern: RegExp) {
  const match = text.match(pattern);
  if (!match || match.index === undefined) return { text, value: undefined as string | undefined, match };
  const rest = `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`;
  return { text: tidy(rest), value: match[1], match };
}

export function parseIndonesianAmount(raw?: string) {
  if (!raw) return undefined;
  const value = raw.toLowerCase().replace(/^rp\.?\s*/i, "").replace(/\s+/g, "");
  let multiplier = 1;
  let core = value;
  if (/(juta|jt)$/.test(core)) {
    multiplier = 1_000_000;
    core = core.replace(/(juta|jt)$/, "");
  } else if (/(ribu|rb|k)$/.test(core)) {
    multiplier = 1_000;
    core = core.replace(/(ribu|rb|k)$/, "");
  }
  const normalized =
    multiplier > 1
      ? core.replace(",", ".")
      : core.replace(/\./g, "").replace(",", ".");
  const number = Number(normalized);
  return Number.isFinite(number) && number >= 0 ? Math.round(number * multiplier) : undefined;
}

function parseAddProduct(text: string): ParsedCommand {
  let rest = tidy(text.replace(/^(?:tolong\s+)?(?:tambah(?:kan)?|masukkan|catat|buat(?:kan)?)\b/i, ""));
  rest = rest.replace(/^(?:barang|produk)(?:\s+baru)?\s+/i, "");

  const category = cut(rest, /\bkategori\s+(.+?)(?=\s+(?:stok|harga|satuan|unit|minimum|min|lokasi|di|sku)\b|$)/i);
  rest = category.text;
  const minimum = cut(rest, /\b(?:stok\s+)?(?:minimum|min)\s+(\d+)\b/i);
  rest = minimum.text;
  const stockExplicit = cut(rest, /\bstok(?:\s+awal)?\s+(\d+)(?:\s+(?:pcs|buah|box|dus|roll|meter|pack|set|unit))?\b/i);
  rest = stockExplicit.text;
  const cost = cut(rest, /\bharga(?:\s+(?:modal|beli|satuan))?\s+(?:rp\.?\s*)?([\d.,]+(?:juta|jt|ribu|rb|k)?)\b/i);
  rest = cost.text;
  const unitExplicit = cut(rest, /\b(?:satuan|unit)\s+([a-zA-Z]+)\b/i);
  rest = unitExplicit.text;
  const sku = cut(rest, /\bsku\s+([\w-]+)\b/i);
  rest = sku.text;
  const location = cut(rest, /\b(?:lokasi|di|ke)\s+(rak[\s-]?\d+|gudang|[\w-]+)\b/i);
  rest = location.text;

  let stockValue = parseIndonesianAmount(stockExplicit.value);
  let unitValue = unitExplicit.value;

  // Dukung pola alami seperti "tambah barang Lampu LED 5 pcs" tanpa kata "stok"
  if (stockValue === undefined) {
    const qtyWithUnit = cut(rest, new RegExp(`\\b(\\d+)\\s+(${UNIT_WORDS})\\b`, "i"));
    if (qtyWithUnit.match) {
      rest = qtyWithUnit.text;
      stockValue = parseIndonesianAmount(qtyWithUnit.match[1]);
      if (!unitValue) unitValue = qtyWithUnit.match[2].toLowerCase();
    }
  }

  const name = tidy(rest);
  if (!name) {
    return {
      kind: "clarify",
      reply:
        "Nama barangnya apa? Contoh: tambah barang Lampu LED 12W 5 pcs harga 25rb di Rak 1.",
    };
  }

  return {
    kind: "action",
    intent: "add_product",
    args: {
      name,
      category: category.value,
      unit: unitValue,
      minStock: parseIndonesianAmount(minimum.value),
      cost: parseIndonesianAmount(cost.value),
      stock: stockValue,
      location: location.value,
      sku: sku.value,
    },
  };
}

function parseStockOut(text: string): ParsedCommand {
  let rest = tidy(text.replace(/^(?:tolong\s+)?(?:keluar(?:kan)?|kurangi|ambil|pakai|terjual|jual)\b/i, ""));
  rest = rest.replace(/^stok\s+/i, "");

  const reason = cut(rest, /\b(?:alasan|karena|buat|untuk)\s+(.+)$/i);
  rest = reason.text;
  const location = cut(rest, /\b(?:dari|di)\s+(rak[\s-]?\d+|gudang|[\w-]+(?:\s+\d+)?)\s*$/i);
  rest = location.text;
  const qtyWithUnit = cut(rest, new RegExp(`\\b(\\d+)\\s+(?:${UNIT_WORDS})\\b`, "i"));
  let quantityVal = qtyWithUnit.value;
  if (qtyWithUnit.match) {
    rest = qtyWithUnit.text;
  } else {
    const quantity = cut(rest, /\b(\d+)\b/);
    quantityVal = quantity.value;
    rest = quantity.text;
  }

  const name = tidy(rest);
  if (!name) return { kind: "clarify", reply: "Barang apa yang mau dikeluarkan? Contoh: keluarkan 2 Lampu LED dari Rak 2." };
  const amount = parseIndonesianAmount(quantityVal);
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
  let rest = tidy(
    text.replace(/^(?:tolong\s+)?(?:(?:tambah(?:kan)?|masukkan)\s+stok|stok\s+masuk|restok|restock)\b/i, ""),
  );

  const cost = cut(rest, /\bharga(?:\s+(?:modal|beli|satuan))?\s+(?:rp\.?\s*)?([\d.,]+(?:juta|jt|ribu|rb|k)?)\b/i);
  rest = cost.text;
  const location = cut(rest, /\b(?:di|ke|lokasi)\s+(rak[\s-]?\d+|gudang|[\w-]+(?:\s+\d+)?)\s*$/i);
  rest = location.text;
  const qtyWithUnit = cut(rest, new RegExp(`\\b(\\d+)\\s+(?:${UNIT_WORDS})\\b`, "i"));
  let quantityVal = qtyWithUnit.value;
  if (qtyWithUnit.match) {
    rest = qtyWithUnit.text;
  } else {
    const quantity = cut(rest, /\b(\d+)\b/);
    quantityVal = quantity.value;
    rest = quantity.text;
  }

  const name = tidy(rest);
  if (!name) return { kind: "clarify", reply: "Barang apa yang mau ditambah stoknya? Contoh: tambah stok Lampu LED 5 di Rak 2." };
  const amount = parseIndonesianAmount(quantityVal);
  if (!amount || amount <= 0) {
    return { kind: "clarify", reply: `Berapa jumlah stok ${name} yang mau ditambahkan?` };
  }

  return {
    kind: "action",
    intent: "stock_in",
    args: { product: name, quantity: amount, location: location.value, unitCost: parseIndonesianAmount(cost.value) },
  };
}

function parseSetStock(text: string): ParsedCommand {
  let rest = tidy(
    text.replace(/^(?:tolong\s+)?(?:(?:ubah|ganti|update|edit|set|atur|koreksi|sesuaikan)\s+stok|stok)\b/i, ""),
  );
  rest = rest.replace(/^(?:barang|produk)\s+/i, "");

  const reason = cut(rest, /\b(?:alasan|karena)\s+(.+)$/i);
  rest = reason.text;
  const location = cut(rest, /\b(?:di|lokasi)\s+(rak[\s-]?\d+|gudang|[\w-]+(?:\s+\d+)?)(?=\s+(?:jadi|ke|menjadi|sekarang|=|:|\d)|$)/i);
  rest = location.text;

  const targetMatch = rest.match(/\b(?:jadi|ke|menjadi|sekarang)\s+(\d+)(?:\s+[a-zA-Z]+)?\s*$/i)
    ?? rest.match(/[=:]\s*(\d+)(?:\s+[a-zA-Z]+)?\s*$/)
    ?? rest.match(/\s+(\d+)(?:\s+(?:pcs|buah|box|dus|roll|meter|pack|set|unit))?\s*$/i);

  if (!targetMatch || targetMatch.index === undefined) {
    return {
      kind: "clarify",
      reply: "Mau diubah jadi berapa stoknya? Contoh: ubah stok Kabel HDMI jadi 15 di Rak 1.",
    };
  }

  const product = tidy(rest.slice(0, targetMatch.index));
  const quantity = parseIndonesianAmount(targetMatch[1]);
  if (!product) {
    return { kind: "clarify", reply: "Stok barang mana yang mau diubah? Contoh: ubah stok Lampu LED jadi 10." };
  }
  if (quantity === undefined || quantity < 0) {
    return { kind: "clarify", reply: "Jumlah stok baru harus angka 0 atau lebih." };
  }

  return {
    kind: "action",
    intent: "set_stock",
    args: {
      product,
      quantity,
      location: location.value,
      reason: reason.value ?? "Koreksi stok lewat asisten",
    },
  };
}

function parseMoveStock(text: string): ParsedCommand {
  let rest = tidy(text.replace(/^(?:tolong\s+)?pindah(?:kan)?\b/i, ""));
  rest = rest.replace(/^stok\s+/i, "");

  const toMatch = cut(rest, /\bke\s+(rak[\s-]?\d+|gudang|[\w-]+(?:\s+\d+)?)(?=\s+(?:dari|karena|alasan)|$)/i);
  rest = toMatch.text;
  const fromMatch = cut(rest, /\bdari\s+(rak[\s-]?\d+|gudang|[\w-]+(?:\s+\d+)?)(?=\s+(?:ke|karena|alasan)|$)/i);
  rest = fromMatch.text;

  const qtyWithUnit = cut(rest, new RegExp(`\\b(\\d+)\\s+(?:${UNIT_WORDS})\\b`, "i"));
  let quantityVal = qtyWithUnit.value;
  if (qtyWithUnit.match) {
    rest = qtyWithUnit.text;
  } else {
    const quantity = cut(rest, /\b(\d+)\b/);
    quantityVal = quantity.value;
    rest = quantity.text;
  }

  const product = tidy(rest);
  if (!product) {
    return { kind: "clarify", reply: "Barang apa yang mau dipindahkan? Contoh: pindah 5 Lampu LED dari Gudang ke Rak 1." };
  }
  const amount = parseIndonesianAmount(quantityVal);
  if (!amount || amount <= 0) {
    return { kind: "clarify", reply: `Berapa jumlah ${product} yang mau dipindahkan?` };
  }
  if (!toMatch.value) {
    return { kind: "clarify", reply: `Mau dipindahkan ke lokasi mana? Contoh: ke Rak 1 atau ke Gudang.` };
  }

  return {
    kind: "action",
    intent: "move_stock",
    args: {
      product,
      quantity: amount,
      fromLocation: fromMatch.value,
      toLocation: toMatch.value,
      reason: "Pindah lokasi lewat asisten",
    },
  };
}

function parseArchiveProduct(text: string): ParsedCommand {
  let rest = tidy(text.replace(/^(?:tolong\s+)?(?:hapus(?:kan)?|arsip(?:kan)?)\b/i, ""));
  rest = rest.replace(/^(?:barang|produk)\s+/i, "");
  const product = tidy(rest);
  if (!product) {
    return { kind: "clarify", reply: "Barang mana yang mau diarsipkan/dihapus? Sebutkan nama atau SKU-nya." };
  }
  return { kind: "action", intent: "archive_product", args: { product } };
}

function parseEditProduct(text: string): ParsedCommand {
  let rest = tidy(text.replace(/^(?:tolong\s+)?(?:edit|ubah|ganti|update|set|atur)\b/i, ""));
  rest = rest.replace(/^(?:barang|produk)\s+/i, "");

  const field = rest.match(/\b(nama|kategori|satuan|unit|sku|harga(?:\s+(?:modal|beli|satuan))?|stok\s+minimum|stok\s+min|minimum|min)\b/i);
  if (!field || field.index === undefined) {
    return {
      kind: "clarify",
      reply:
        "Bagian apa yang mau diubah? Contoh: ubah harga modal Lampu LED jadi 15rb, ubah stok Lampu LED jadi 10, atau ganti satuan jadi box.",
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
  } else if (field[1].toLowerCase().startsWith("harga") && !product) {
    // Dukung pola singkat: "ubah harga Lampu LED 25rb"
    const trailingPrice = tail.match(/^(.*?)\s+(?:rp\.?\s*)?([\d.,]+(?:juta|jt|ribu|rb|k)?)\s*$/i);
    if (trailingPrice) {
      product = tidy(trailingPrice[1]);
      value = tidy(trailingPrice[2]);
    } else {
      value = tidy(tail.replace(/^[=:]\s*/, ""));
    }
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
    const cost = parseIndonesianAmount(value);
    if (cost === undefined) return { kind: "clarify", reply: "Harga modalnya harus berupa angka, contoh 15000 atau 15rb." };
    fields = { cost };
  } else {
    const minStock = parseIndonesianAmount(value);
    if (minStock === undefined) return { kind: "clarify", reply: "Stok minimumnya harus berupa angka." };
    fields = { minStock };
  }

  return { kind: "action", intent: "edit_product", args: { product, fields } };
}

function parseRecategorize(text: string): ParsedCommand {
  const scope = /\b(semua|seluruh|semuanya)\b/i.test(text) ? "semua" : "umum";
  return { kind: "action", intent: "recategorize", args: { scope } };
}

/** Null berarti bukan perintah aksi lokal; biarkan alur Asisten/pencarian menangani. */
export function parseLocalCommand(message: string): ParsedCommand | null {
  const text = tidy(message.replace(/^(?:tolong|mohon|bisa)\s+/i, ""));
  if (!text) return null;
  if (/^(?:catat|tambah(?:kan)?)\s+pembelian\b/i.test(text)) return null;
  if (/^(?:kategorikan|kelompokkan|rapikan|golongkan)\b/i.test(text)) return parseRecategorize(text);

  if (/^pindah(?:kan)?\b/i.test(text)) return parseMoveStock(text);
  if (/^(?:hapus(?:kan)?|arsip(?:kan)?)\b/i.test(text)) return parseArchiveProduct(text);
  if (/^(?:(?:ubah|ganti|update|edit|set|atur|koreksi|sesuaikan)\s+stok(?!\s+(?:minimum|min)\b)|stok\s+.+\s+(?:jadi|sekarang|menjadi)\s+\d)/i.test(text)) {
    return parseSetStock(text);
  }
  if (/^(?:(?:tambah(?:kan)?|masukkan)\s+stok|stok\s+masuk|restok|restock)\b/i.test(text)) return parseStockIn(text);
  if (/^(?:tambah(?:kan)?|masukkan|catat|buat(?:kan)?)\b/i.test(text)) return parseAddProduct(text);
  if (/^(?:keluar(?:kan)?|kurangi|ambil|pakai|terjual|jual)\b/i.test(text)) return parseStockOut(text);
  if (/^(?:edit|ubah|ganti|update|set|atur)\b/i.test(text)) return parseEditProduct(text);
  if (/^harga(?:\s+modal)?\s+.+\s+(?:jadi|ke|menjadi)\s+/i.test(text)) return parseEditProduct(`ubah ${text}`);
  return null;
}

export function looksLikeAction(message: string) {
  return /\b(tambah|tambahkan|masukkan|buat|keluarkan|keluar|kurangi|ambil|pakai|terjual|jual|restok|restock|edit|ubah|ganti|update|set|atur|koreksi|pindah|pindahkan|hapus|arsip|arsipkan|kategorikan|kelompokkan|rapikan|golongkan)\b/i.test(
    message,
  );
}
