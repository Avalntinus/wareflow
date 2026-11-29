export type AiModelOption = {
  id: string;
  label: string;
  note: string;
};

/** Urut dari paling ringan/hemat ke paling kuat. */
export const AI_MODELS: AiModelOption[] = [
  {
    id: "gemini-3.5-flash-lite",
    label: "Flash-Lite — ringan",
    note: "Paling hemat dan cocok untuk paket gratis.",
  },
  {
    id: "gemini-3.8-flash",
    label: "Flash — seimbang",
    note: "Akurasi lebih baik untuk nota dan pertanyaan rumit.",
  },
  {
    id: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen — kuat",
    note: "Paling pintar, konsumsi kuota lebih besar.",
  },
];

export const DEFAULT_AI_MODEL = "gemini-3.5-flash-lite";

export function modelLabel(id: string) {
  return AI_MODELS.find((model) => model.id === id)?.label ?? id;
}
