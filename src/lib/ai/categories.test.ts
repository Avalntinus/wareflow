import { describe, expect, it } from "vitest";
import { guessCategory, sanitizeCategory } from "./categories";

describe("category guesser", () => {
  it("maps common inventory names", () => {
    expect(guessCategory("Kabel HDMI 2M").category).toBe("Kabel");
    expect(guessCategory("Lampu LED 12W").category).toBe("Lampu");
    expect(guessCategory("Charger Samsung Type-C").category).toBe("Elektrikal");
    expect(guessCategory("Sabun Cuci Tangan").category).toBe("Kebersihan");
    expect(guessCategory("Baut 5cm").category).toBe("Perkakas");
    expect(guessCategory("Kertas HVS A4").category).toBe("Alat Tulis");
  });

  it("reuses existing category casing", () => {
    expect(guessCategory("Lampu LED", ["lampu"]).category).toBe("lampu");
  });

  it("falls back to Umum for unknown names", () => {
    const result = guessCategory("Barang Tanpa Ciri");
    expect(result.category).toBe("Umum");
    expect(result.confident).toBe(false);
  });

  it("sanitizes category names", () => {
    expect(sanitizeCategory("  Kabel & Aksesoris!! ")).toBe("Kabel & Aksesoris");
    expect(sanitizeCategory("")).toBe("Umum");
  });
});
