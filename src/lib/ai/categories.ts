export type CategoryGuess = {
  category: string;
  confident: boolean;
};

const RULES: { category: string; keywords: string[] }[] = [
  {
    category: "Kabel",
    keywords: [
      "kabel", "kbl", "hdmi", "usb", "lan", "utp", "rca", "aux", "coax", "fiber",
      "optik", "konektor", "jack", "patch", "roll listrik",
    ],
  },
  {
    category: "Lampu",
    keywords: [
      "lampu", "led", "bohlam", "bolam", "dop", "neon", "downlight", "spotlight",
      "strip", "sorot", "senter", "emergency", "piting", "fitting",
    ],
  },
  {
    category: "Elektrikal",
    keywords: [
      "charger", "casan", "cesan", "adaptor", "adapter", "powerbank",
      "stopkontak", "stop kontak", "steker", "stekker", "colokan", "terminal",
      "saklar", "sakelar", "cetekan", "baterai", "batere", "batre", "batrei",
      "listrik", "mcb", "sekring", "sikring", "fuse", "power", "inverter", "stabilizer", "stavolt",
      "isolasi", "solasi", "antena", "stb", "set top box", "remote", "remot",
    ],
  },
  {
    category: "Audio & Komputer",
    keywords: [
      "speaker", "spiker", "headset", "hetset", "earphone", "tws", "mic", "mikrofon",
      "flashdisk", "memori", "microsd", "mouse", "keyboard", "router", "modem", "wifi", "webcam",
    ],
  },
  {
    category: "Elektronik Rumah",
    keywords: [
      "kipas", "fan", "setrika", "gosokan", "magic com", "rice cooker", "blender",
      "dispenser", "kompor", "teko", "mixer", "oven", "microwave",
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
    keywords: [
      "baut", "mur", "paku", "sekrup", "skrup", "obeng", "tang", "bor", "gergaji",
      "meteran", "lem", "palu", "kunci inggris", "solder", "timah", "tenol",
      "multimeter", "avometer", "tespen", "testpen", "cutter", "klem", "ties",
    ],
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
