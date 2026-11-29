export type CategoryGuess = {
  category: string;
  confident: boolean;
};

const RULES: { category: string; keywords: string[] }[] = [
  {
    category: "Kabel",
    keywords: ["kabel", "hdmi", "usb", "lan", "coax", "fiber", "optik", "konektor", "jack", "terminal", "patch"],
  },
  {
    category: "Lampu",
    keywords: ["lampu", "led", "bohlam", "neon", "downlight", "spotlight", "strip", "sorot"],
  },
  {
    category: "Elektrikal",
    keywords: [
      "charger",
      "adaptor",
      "adapter",
      "stopkontak",
      "stop kontak",
      "saklar",
      "baterai",
      "batere",
      "listrik",
      "mcb",
      "sekring",
      "fitting",
      "colokan",
      "power",
      "inverter",
    ],
  },
  {
    category: "Alat Tulis",
    keywords: ["pulpen", "pena", "pensil", "spidol", "kertas", "buku", "map", "staples", "tinta", "printer", "krayon", "penghapus"],
  },
  {
    category: "Kebersihan",
    keywords: ["sabun", "tisu", "pembersih", "pel", "sapu", "sikat", "sampah", "deterjen", "sanitizer", "pewangi", "lap"],
  },
  {
    category: "Perkakas",
    keywords: ["baut", "paku", "sekrup", "obeng", "tang", "bor", "gergaji", "meteran", "lem", "palu", "kunci inggris"],
  },
  {
    category: "Makanan",
    keywords: ["makanan", "snack", "mie", "mi instan", "gula", "beras", "tepung", "biskuit", "cokelat", "sereal"],
  },
  {
    category: "Minuman",
    keywords: ["minuman", "air mineral", "kopi", "teh", "jus", "susu", "soda", "sirup"],
  },
  {
    category: "Kemasan",
    keywords: ["kemasan", "plastik", "kardus", "karton", "toples", "botol", "label", "lakban", "bubble", "packing"],
  },
  {
    category: "Pakaian",
    keywords: ["baju", "kaos", "celana", "jaket", "topi", "sepatu", "kain", "seragam"],
  },
  {
    category: "Otomotif",
    keywords: ["oli", "ban", "motor", "mobil", "helm", "sparepart", "busi", "kampas"],
  },
  {
    category: "Bangunan",
    keywords: ["semen", "pasir", "bata", "cat", "kayu", "besi", "pipa", "keramik"],
  },
  {
    category: "Aksesoris",
    keywords: ["aksesoris", "casing", "case", "holder", "mount", "stand", "strap", "pelindung", "cincin"],
  },
];

export function sanitizeCategory(value: string) {
  const cleaned = value
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s&./-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  return cleaned || "Umum";
}

/** Tebakan lokal dari nama barang; tidak memanggil jaringan. */
export function guessCategory(name: string, existing: string[] = []): CategoryGuess {
  const text = name.toLowerCase();
  for (const rule of RULES) {
    if (!rule.keywords.some((keyword) => text.includes(keyword))) continue;
    const match = existing.find((category) => category.toLowerCase() === rule.category.toLowerCase());
    return { category: match ?? rule.category, confident: true };
  }

  // Kalau pengguna sudah punya kategori yang namanya muncul di nama barang.
  const direct = existing.find(
    (category) => category.length > 2 && category.toLowerCase() !== "umum" && text.includes(category.toLowerCase()),
  );
  if (direct) return { category: direct, confident: true };

  return { category: "Umum", confident: false };
}
