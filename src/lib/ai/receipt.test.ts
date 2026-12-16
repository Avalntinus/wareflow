import { describe, expect, it } from "vitest";
import { extractReceiptJson, parseAndValidateReceipt, resolveReceiptMimeType } from "@/lib/ai/receipt";

describe("receipt Zod validation & normalization", () => {
  it("parses Indonesian formatted numbers and markdown-fenced JSON", () => {
    const rawText = '```json\n{"supplier":"CV Jaya Elektronik","date":"2026-12-15","invoiceNo":"INV-01","items":[{"name":"Lampu LED 12W","quantity":"5","unit":"pcs","unitCost":"25.000","subtotal":"125.000","confidence":0.94}],"total":"125.000"}\n```';
    const parsed = parseAndValidateReceipt(extractReceiptJson(rawText));

    expect(parsed.supplier).toBe("CV Jaya Elektronik");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toMatchObject({
      name: "Lampu LED 12W",
      quantity: 5,
      unit: "pcs",
      unitCost: 25000,
      subtotal: 125000,
      warnings: [],
    });
    expect(parsed.totalMismatch).toBe(false);
  });

  it("derives unitCost from subtotal / quantity when unitCost is missing or 0", () => {
    const parsed = parseAndValidateReceipt({
      supplier: "Toko Kabel",
      items: [{ name: "Kabel HDMI 2m", quantity: 5, unitCost: 0, subtotal: 100000, confidence: 0.9 }],
      total: 100000,
    });

    expect(parsed.items[0].unitCost).toBe(20000);
    expect(parsed.items[0].subtotal).toBe(100000);
    expect(parsed.computedTotal).toBe(100000);
    expect(parsed.totalMismatch).toBe(false);
  });

  it("flags low confidence, subtotal mismatch, and total mismatch", () => {
    const parsed = parseAndValidateReceipt({
      supplier: "Nota Tulis Tangan",
      items: [
        { name: "Stopkontak 4 Lubang", quantity: 3, unitCost: 18000, subtotal: 60000, confidence: 0.62 },
      ],
      total: 80000,
    });

    expect(parsed.items[0].warnings.length).toBeGreaterThanOrEqual(2);
    expect(parsed.items[0].warnings.some((w) => w.includes("Keyakinan AI rendah"))).toBe(true);
    expect(parsed.items[0].warnings.some((w) => w.includes("berbeda dari subtotal"))).toBe(true);
    expect(parsed.totalMismatch).toBe(true);
  });

  it("rejects non-object or malformed JSON cleanly", () => {
    expect(() => extractReceiptJson("bukan json sama sekali")).toThrow(SyntaxError);
    expect(() => parseAndValidateReceipt("string")).toThrow();
  });

  it("resolves MIME type from header or filename extension", () => {
    expect(resolveReceiptMimeType({ type: "image/jpeg", name: "photo" })).toBe("image/jpeg");
    expect(resolveReceiptMimeType({ type: "", name: "IMG_20261215.JPG" })).toBe("image/jpeg");
    expect(resolveReceiptMimeType({ type: "application/octet-stream", name: "faktur.pdf" })).toBe("application/pdf");
    expect(resolveReceiptMimeType({ type: "text/plain", name: "catatan.txt" })).toBeNull();
  });
});
