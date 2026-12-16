/**
 * Kamus bahasa sehari-hari, sinonim toko elektronik/retail, normalisasi teks,
 * dan pencocokan toleran typo (fuzzy match) untuk Asisten Wareflow.
 */

export const ELECTRONICS_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["lampu", "bohlam", "bolam", "dop", "led", "neon", "lamp", "downlight", "senter"],
  ["stopkontak", "stop kontak", "colokan", "terminal", "steker", "stekker", "cabang", "t-connector"],
  ["saklar", "sakelar", "cetekan", "switch", "tombol", "inbow", "outbow"],
  ["fitting", "piting", "pitingan", "dudukan lampu"],
  ["baterai", "batere", "batre", "batrei", "bateray", "batu", "alkaline", "aki"],
  ["charger", "casan", "cesan", "ces", "cas", "adaptor", "adapter", "powerbank", "pb"],
  ["kabel", "kbl", "wire", "cord", "roll", "rol", "hdmi", "rca", "aux", "lan", "utp"],
  ["isolasi", "solasi", "selotip", "lakban", "tape", "plester"],
  ["mcb", "sekring", "sikring", "fuse", "breaker", "stabilizer", "stavolt"],
  ["antena", "anten", "antene", "stb", "set top box", "booster", "parabola"],
  ["remote", "remot", "remut", "kontrol"],
  ["speaker", "spiker", "salon", "toa", "mic", "mik", "mikrofon", "audio", "ampli"],
  ["headset", "hetset", "earphone", "earbud", "handsfree", "hf", "headphone", "tws"],
  ["kipas", "fan", "blower", "exhaust"],
  ["solder", "timah", "tenol", "flux", "multimeter", "avometer", "tespen", "testpen"],
  ["obeng", "tang", "palu", "kunci", "bor", "cutter", "kater", "perkakas"],
  ["flashdisk", "fd", "usb", "memori", "memory", "microsd", "sdcard", "ssd", "harddisk"],
  ["router", "modem", "wifi", "repeater", "hub"],
  ["baut", "mur", "sekrup", "skrup", "paku", "klem", "ties", "tis", "kabel ties"],
  ["setrika", "gosokan", "magic com", "rice cooker", "blender", "dispenser", "kompor", "teko"],
];

const SYNONYM_LOOKUP = new Map<string, Set<string>>();
for (const group of ELECTRONICS_SYNONYM_GROUPS) {
  for (const term of group) {
    const key = term.toLowerCase();
    const bucket = SYNONYM_LOOKUP.get(key) ?? new Set<string>();
    for (const peer of group) {
      if (peer.toLowerCase() !== key) bucket.add(peer.toLowerCase());
    }
    SYNONYM_LOOKUP.set(key, bucket);
  }
}

export function getSynonyms(token: string): string[] {
  const key = token.toLowerCase().trim();
  const peers = SYNONYM_LOOKUP.get(key);
  return peers ? Array.from(peers) : [];
}

/** Jarak Levenshtein ringan dengan batas maksimum agar tetap cepat. */
export function editDistance(a: string, b: string, maxDist = 2): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function isFuzzyTokenMatch(queryToken: string, targetWord: string): boolean {
  if (!queryToken || !targetWord) return false;
  if (targetWord.includes(queryToken)) return true;
  if (queryToken.length < 4 || targetWord.length < 4) return false;
  const maxDist = queryToken.length >= 7 && targetWord.length >= 7 ? 2 : 1;
  return editDistance(queryToken, targetWord, maxDist) <= maxDist;
}

/** Skor kecocokan satu token terhadap daftar kata target (exact > synonym > fuzzy typo). */
export function scoreTokenAgainstWords(token: string, haystack: string, targetWords: string[]): number {
  if (haystack.includes(token)) return 5;

  const synonyms = getSynonyms(token);
  for (const synonym of synonyms) {
    if (haystack.includes(synonym)) return 3.5;
  }

  for (const word of targetWords) {
    if (isFuzzyTokenMatch(token, word)) return 3;
  }

  return 0;
}

/** Bersihkan kata sapaan/partikel santai di awal & akhir kalimat Indonesia. */
export function stripCasualWrappers(message: string): string {
  let text = message.trim();
  // Hapus sapaan/awalan berulang seperti "halo min tolong bantuin..."
  for (let i = 0; i < 4; i++) {
    const next = text.replace(
      /^(?:halo|hai|hei|hey|permisi|min|admin|bro|mas|mbak|pak|bu|tolong|mohon|bisa|coba|bantu|bantuin|minta|yuk|plis|please|eh|oi)[,\s]+/i,
      "",
    );
    if (next === text) break;
    text = next.trim();
  }
  // Hapus partikel santai di akhir kalimat ("dong", "ya", "nih", "makasih")
  for (let i = 0; i < 3; i++) {
    const next = text.replace(
      /[\s,]+(?:dong|donk|ya|yah|yaa|nih|deh|kan|sih|plis|please|makasih|terima\s+kasih|thanks|thx)[.!?]*$/i,
      "",
    );
    if (next === text) break;
    text = next.trim();
  }
  return text.replace(/\s+/g, " ").trim();
}

const NUMBER_WORD_MAP: Record<string, string> = {
  "setengah lusin": "6",
  selusin: "12",
  sekodi: "20",
  satu: "1",
  sebiji: "1",
  sebuah: "1",
  dua: "2",
  tiga: "3",
  empat: "4",
  lima: "5",
  enam: "6",
  tujuh: "7",
  delapan: "8",
  sembilan: "9",
  sepuluh: "10",
};

/** Ubah kata angka dasar sebelum/sesudah kata aksi agar parser lokal mengerti "keluarkan dua lampu". */
export function replaceSimpleNumberWords(text: string): string {
  let result = text;
  for (const [word, digit] of Object.entries(NUMBER_WORD_MAP)) {
    result = result.replace(new RegExp(`\\b${word}\\b`, "gi"), digit);
  }
  return result;
}

/** Ringkasan kamus istilah lokal untuk dimasukkan ke prompt Gemini. */
export const GEMINI_SLANG_HINT =
  "Kamus istilah toko Indonesia: bohlam/bolam/dop=lampu; colokan/steker/terminal/cabang=stopkontak; cetekan/sakelar=saklar; piting/pitingan=fitting; batre/batrei/batu=baterai; casan/cesan/ces/adaptor=charger; solasi/selotip/lakban=isolasi; sikring/sekring=fuse/MCB; remut/remot=remote; spiker/salon=speaker; hetset/hf=headset; anten/antene=antena; kulakan/restok=stok masuk; laku/terjual/kejual=stok keluar; opname/sesuaikan/koreksi/benerin stok=set_stock; geser/taruh/pindahin=move_stock; modal/hpp/hrg=cost.";
