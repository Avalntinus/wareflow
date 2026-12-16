import { replaceSimpleNumberWords, stripCasualWrappers } from "@/lib/ai/vocabulary";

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

const UNIT_WORDS =
  "pcs|pc|buah|bh|biji|bj|box|boks|kotak|dus|dos|kardus|karton|roll|rol|gulung|meter|mtr|pack|pak|bungkus|bks|sachet|set|unit|lembar|lbr|botol|btl|batang|btg|lusin|lsn|kodi|pasang|psg|kg|gram|gr|liter|ltr|kaleng|klg|tube|strip|kantong";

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
  let rest = tidy(
    text.replace(/^(?:tambah(?:kan|in)?|masukk?an|masukin|input(?:kan)?|catat(?:kan)?|buat(?:kan)?|bikin(?:in)?|daftar(?:kan|in)?|add)\b/i, ""),
  );
  rest = rest.replace(/^(?:barang|produk|item)(?:\s+baru)?\s+/i, "");

  const category = cut(
    rest,
    /\b(?:kategori|jenis|kelompok)\s+(.+?)(?=\s+(?:stok|harga|modal|hpp|hrg|satuan|unit|minimum|min|batas|lokasi|di|ke|sku|kode)\b|$)/i,
  );
  rest = category.text;
  const minimum = cut(rest, /\b(?:(?:stok|batas)\s+)?(?:minimum|min)\s+(\d+)\b/i);
  rest = minimum.text;
  const stockExplicit = cut(rest, new RegExp(`\\bstok(?:\\s+awal)?\\s+(\\d+)(?:\\s+(?:${UNIT_WORDS}))?\\b`, "i"));
  rest = stockExplicit.text;
  const cost = cut(
    rest,
    /\b(?:harga(?:\s+(?:modal|beli|satuan))?|modal|hpp|hrg)\s+(?:rp\.?\s*)?([\d.,]+(?:juta|jt|ribu|rb|k)?)\b/i,
  );
  rest = cost.text;
  const unitExplicit = cut(rest, /\b(?:satuan|unit|kemasan)\s+([a-zA-Z]+)\b/i);
  rest = unitExplicit.text;
  const sku = cut(rest, /\b(?:sku|kode(?:\s+barang)?)\s+([\w-]+)\b/i);
  rest = sku.text;
  const location = cut(rest, /\b(?:lokasi|di|ke|rak\s*di)\s+(rak[\s-]?\d+|gudang|[\w-]+)\b/i);
  rest = location.text;

  let stockValue = parseIndonesianAmount(stockExplicit.value);
  let unitValue = unitExplicit.value;

  // Dukung pola alami seperti "tambah barang Lampu LED 5 pcs" atau "masukin kabel 10 roll"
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
  let rest = tidy(
    text.replace(
      /^(?:keluar(?:kan|in)?|kurang(?:i|in)|potong|ambil(?:in)?|pakai|pake|dipakai|dipake|terjual|kejual|jual|laku)\b/i,
      "",
    ),
  );
  rest = rest.replace(/^(?:stok|barang)\s+/i, "");

  const reason = cut(rest, /\b(?:alasan|karena|buat|untuk|soalnya)\s+(.+)$/i);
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

  const defaultReason = /\b(terjual|kejual|jual|laku)\b/i.test(text) ? "Terjual" : "Barang keluar";
  return {
    kind: "action",
    intent: "stock_out",
    args: { product: name, quantity: amount, location: location.value, reason: reason.value ?? defaultReason },
  };
}

function parseStockIn(text: string): ParsedCommand {
  let rest = tidy(
    text.replace(
      /^(?:(?:tambah(?:kan|in)?|masukk?an|masukin|nambah|isi(?:in)?|top\s*up|topup)\s+stok|(?:stok|barang)\s+masuk|restok|restock|kulak(?:an)?|datang(?:\s+stok)?)\b/i,
      "",
    ),
  );

  const cost = cut(
    rest,
    /\b(?:harga(?:\s+(?:modal|beli|satuan))?|modal|hpp|hrg)\s+(?:rp\.?\s*)?([\d.,]+(?:juta|jt|ribu|rb|k)?)\b/i,
  );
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
    text.replace(
      /^(?:(?:ubah(?:in)?|ganti(?:in)?|update|edit|set|atur|koreksi|sesuaikan|samakan|benerin|perbaiki)\s+stok|(?:sisa\s+)?stok|opname(?:\s+stok)?)\b/i,
      "",
    ),
  );
  rest = rest.replace(/^(?:barang|produk)\s+/i, "");

  const reason = cut(rest, /\b(?:alasan|karena|soalnya)\s+(.+)$/i);
  rest = reason.text;
  const location = cut(
    rest,
    /\b(?:di|lokasi)\s+(rak[\s-]?\d+|gudang|[\w-]+(?:\s+\d+)?)(?=\s+(?:jadi|jd|jdi|ke|menjadi|sekarang|tinggal|sisa|=|:|\d)|$)/i,
  );
  rest = location.text;

  const targetMatch =
    rest.match(new RegExp(`\\b(?:jadi|jd|jdi|ke|menjadi|sekarang|tinggal|sisa)\\s+(\\d+)(?:\\s+(?:${UNIT_WORDS}))?\\s*$`, "i")) ??
    rest.match(new RegExp(`[=:]\\s*(\\d+)(?:\\s+(?:${UNIT_WORDS}))?\\s*$`, "i")) ??
    rest.match(new RegExp(`\\s+(\\d+)(?:\\s+(?:${UNIT_WORDS}))?\\s*$`, "i"));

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
  let rest = tidy(
    text.replace(/^(?:pindah(?:kan|in)?|geser(?:in)?|taruh|taro|alihkan|mutasi(?:kan)?|transfer)\b/i, ""),
  );
  rest = rest.replace(/^(?:stok|barang)\s+/i, "");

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
    return { kind: "clarify", reply: "Mau dipindahkan ke lokasi mana? Contoh: ke Rak 1 atau ke Gudang." };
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
  let rest = tidy(text.replace(/^(?:hapus(?:kan|in)?|buang|arsip(?:kan|in)?|nonaktifkan|delete|remove)\b/i, ""));
  rest = rest.replace(/^(?:barang|produk|item)\s+/i, "");
  const product = tidy(rest);
  if (!product) {
    return { kind: "clarify", reply: "Barang mana yang mau diarsipkan/dihapus? Sebutkan nama atau SKU-nya." };
  }
  return { kind: "action", intent: "archive_product", args: { product } };
}

function parseEditProduct(text: string): ParsedCommand {
  let rest = tidy(
    text.replace(
      /^(?:edit|ubah(?:in)?|ganti(?:in)?|update|set|atur|benerin|perbaiki|revisi|koreksi|naikk?an|naikin|turunk?an|turunin)\b/i,
      "",
    ),
  );
  rest = rest.replace(/^(?:barang|produk)\s+/i, "");

  const field = rest.match(
    /\b(nama(?:nya)?|kategori|jenis|kelompok|satuan|unit|kemasan|sku|kode(?:\s+barang)?|harga(?:\s+(?:modal|beli|satuan))?|modal|hpp|hrg|biaya|(?:stok|batas)\s+(?:minimum|min|aman)|minimum|min)\b/i,
  );
  if (!field || field.index === undefined) {
    return {
      kind: "clarify",
      reply:
        "Bagian apa yang mau diubah? Contoh: ubah harga modal Lampu LED jadi 15rb, ubah stok Lampu LED jadi 10, atau ganti satuan jadi box.",
    };
  }

  let product = tidy(rest.slice(0, field.index));
  const tail = rest.slice(field.index + field[0].length);
  const valueMatch = tail.match(/\b(?:jadi|jd|jdi|ke|menjadi)\s+(.+)$/i);
  const key = field[1].toLowerCase();
  const isPriceField = key.startsWith("harga") || key === "modal" || key === "hpp" || key === "hrg" || key === "biaya";

  let value = "";
  if (valueMatch && valueMatch.index !== undefined) {
    const before = tidy(tail.slice(0, valueMatch.index));
    if (!product && before) product = before;
    value = tidy(valueMatch[1].replace(/^[=:]\s*/, ""));
  } else if (isPriceField && !product) {
    // Dukung pola singkat: "ubah harga Lampu LED 25rb" atau "naikin harga kabel 30k"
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

  let fields: Record<string, unknown>;
  if (key.startsWith("nama")) fields = { name: value };
  else if (key === "kategori" || key === "jenis" || key === "kelompok") fields = { category: value };
  else if (key === "satuan" || key === "unit" || key === "kemasan") fields = { unit: value };
  else if (key === "sku" || key.startsWith("kode")) fields = { sku: value };
  else if (isPriceField) {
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
  const scope = /\b(semua|seluruh|semuanya|all)\b/i.test(text) ? "semua" : "umum";
  return { kind: "action", intent: "recategorize", args: { scope } };
}

/** Null berarti bukan perintah aksi lokal; biarkan alur Asisten/pencarian menangani. */
export function parseLocalCommand(message: string): ParsedCommand | null {
  const stripped = stripCasualWrappers(message);
  const text = tidy(replaceSimpleNumberWords(stripped));
  if (!text) return null;
  if (/^(?:catat|tambah(?:kan|in)?)\s+pembelian\b/i.test(text)) return null;
  if (/^(?:kategorikan|kelompokkan|rapikan|golongkan|klasifikasikan|bereskan\s+kategori)\b/i.test(text)) {
    return parseRecategorize(text);
  }

  if (/^(?:pindah(?:kan|in)?|geser(?:in)?|taruh|taro|alihkan|mutasi(?:kan)?|transfer)\b/i.test(text)) {
    return parseMoveStock(text);
  }
  if (/^(?:hapus(?:kan|in)?|buang|arsip(?:kan|in)?|nonaktifkan|delete|remove)\b/i.test(text)) {
    return parseArchiveProduct(text);
  }
  if (
    /^(?:(?:ubah(?:in)?|ganti(?:in)?|update|edit|set|atur|koreksi|sesuaikan|samakan|benerin|perbaiki)\s+stok(?!\s+(?:minimum|min|aman)\b)|opname(?:\s+stok)?\b|(?:sisa\s+)?stok\s+.+\s+(?:jadi|jd|jdi|sekarang|menjadi|tinggal)\s+\d)/i.test(
      text,
    )
  ) {
    return parseSetStock(text);
  }
  if (
    /^(?:(?:tambah(?:kan|in)?|masukk?an|masukin|nambah|isi(?:in)?|top\s*up|topup)\s+stok|(?:stok|barang)\s+masuk|restok|restock|kulak(?:an)?|datang(?:\s+stok)?)\b/i.test(
      text,
    )
  ) {
    return parseStockIn(text);
  }
  if (
    /^(?:tambah(?:kan|in)?|masukk?an|masukin|input(?:kan)?|catat(?:kan)?|buat(?:kan)?|bikin(?:in)?|daftar(?:kan|in)?|add)\b/i.test(
      text,
    )
  ) {
    return parseAddProduct(text);
  }
  if (
    /^(?:keluar(?:kan|in)?|kurang(?:i|in)|potong|ambil(?:in)?|pakai|pake|dipakai|dipake|terjual|kejual|jual|laku)\b/i.test(
      text,
    )
  ) {
    return parseStockOut(text);
  }
  if (
    /^(?:edit|ubah(?:in)?|ganti(?:in)?|update|set|atur|benerin|perbaiki|revisi|koreksi|naikk?an|naikin|turunk?an|turunin)\b/i.test(
      text,
    )
  ) {
    return parseEditProduct(text);
  }
  if (/^(?:harga(?:\s+(?:modal|beli))?|modal|hpp|hrg)\s+.+\s+(?:jadi|jd|jdi|ke|menjadi)\s+/i.test(text)) {
    return parseEditProduct(`ubah ${text}`);
  }
  return null;
}

export function looksLikeAction(message: string) {
  return /\b(tambah|tambahkan|tambahin|masukkan|masukin|input|buat|bikin|bikinin|daftarkan|daftarin|keluarkan|keluarin|keluar|kurangi|kurangin|potong|ambil|ambilin|pakai|pake|terjual|kejual|jual|laku|restok|restock|kulak|kulakan|edit|ubah|ubahin|ganti|gantiin|update|set|atur|koreksi|sesuaikan|samakan|benerin|revisi|naikkan|naikin|turunkan|turunin|opname|pindah|pindahkan|pindahin|geser|geserin|taruh|taro|alihkan|mutasi|transfer|hapus|hapuskan|hapusin|buang|arsip|arsipkan|arsipin|nonaktifkan|kategorikan|kelompokkan|rapikan|golongkan|klasifikasikan)\b/i.test(
    message,
  );
}
