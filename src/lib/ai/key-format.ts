/**
 * AI Studio sekarang menerbitkan auth key berformat `AQ.Ab...` (mengandung titik),
 * di samping key lama `AIza...`. Jangan batasi charset terlalu ketat: normalisasi
 * dulu, lalu biarkan Google yang memutuskan valid/tidak lewat Tes koneksi.
 */
export function normalizeApiKey(raw: string) {
  return raw
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, "")
    .replace(/^["'`]+|["'`]+$/g, "");
}

export function isPlausibleApiKey(value: string) {
  return value.length >= 20 && value.length <= 300 && !/\s/.test(value);
}

export function apiKeyKind(value: string) {
  if (value.startsWith("AQ.")) return "auth" as const;
  if (value.startsWith("AIza")) return "standard" as const;
  return "unknown" as const;
}
