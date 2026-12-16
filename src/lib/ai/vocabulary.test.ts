import { describe, expect, it } from "vitest";
import {
  editDistance,
  getSynonyms,
  isFuzzyTokenMatch,
  replaceSimpleNumberWords,
  scoreTokenAgainstWords,
  stripCasualWrappers,
} from "@/lib/ai/vocabulary";
import { parseLocalCommand } from "@/lib/ai/assistant";

describe("Indonesian vocabulary & fuzzy matching", () => {
  it("strips casual Indonesian greetings and filler particles", () => {
    expect(stripCasualWrappers("Halo min tolong bantuin ubahin harga bohlam jadi 22rb dong ya")).toBe(
      "ubahin harga bohlam jadi 22rb",
    );
    expect(stripCasualWrappers("bro geserin 3 kabel ke rak 1 nih makasih")).toBe("geserin 3 kabel ke rak 1");
  });

  it("replaces simple Indonesian number words", () => {
    expect(replaceSimpleNumberWords("keluarkan dua lampu dan selusin baterai")).toBe(
      "keluarkan 2 lampu dan 12 baterai",
    );
  });

  it("expands electronics store slang synonyms", () => {
    expect(getSynonyms("bohlam")).toContain("lampu");
    expect(getSynonyms("cesan")).toContain("charger");
    expect(getSynonyms("colokan")).toContain("stopkontak");
    expect(getSynonyms("cetekan")).toContain("saklar");
    expect(getSynonyms("solasi")).toContain("isolasi");
    expect(getSynonyms("batre")).toContain("baterai");
  });

  it("matches typos with bounded Levenshtein distance", () => {
    expect(editDistance("lmapu", "lampu")).toBe(2);
    expect(isFuzzyTokenMatch("kbel", "kabel")).toBe(true);
    expect(isFuzzyTokenMatch("stopkntak", "stopkontak")).toBe(true);
    expect(isFuzzyTokenMatch("chargr", "charger")).toBe(true);
    expect(isFuzzyTokenMatch("kulkas", "lampu")).toBe(false);
    expect(scoreTokenAgainstWords("cesan", "charger samsung 20w", ["charger", "samsung", "20w"])).toBeGreaterThan(0);
  });

  it("parses casual everyday store commands naturally", () => {
    const laku = parseLocalCommand("mas laku dua pcs lampu led 12w dari rak 1 dong");
    expect(laku?.kind).toBe("action");
    if (laku?.kind === "action") {
      expect(laku.intent).toBe("stock_out");
      expect(laku.args).toMatchObject({ product: "lampu led 12w", quantity: 2, location: "rak 1", reason: "Terjual" });
    }

    const kulakan = parseLocalCommand("kulakan selusin baterai aa hpp 14rb di rak 4 ya");
    expect(kulakan?.kind).toBe("action");
    if (kulakan?.kind === "action") {
      expect(kulakan.intent).toBe("stock_in");
      expect(kulakan.args).toMatchObject({ product: "baterai aa", quantity: 12, unitCost: 14000, location: "rak 4" });
    }

    const geser = parseLocalCommand("geserin 5 kabel hdmi dari gudang ke rak 2 nih");
    expect(geser?.kind).toBe("action");
    if (geser?.kind === "action") {
      expect(geser.intent).toBe("move_stock");
      expect(geser.args).toMatchObject({ product: "kabel hdmi", quantity: 5, fromLocation: "gudang", toLocation: "rak 2" });
    }

    const opname = parseLocalCommand("benerin stok stopkontak di rak 3 jd 18 pcs");
    expect(opname?.kind).toBe("action");
    if (opname?.kind === "action") {
      expect(opname.intent).toBe("set_stock");
      expect(opname.args).toMatchObject({ product: "stopkontak", quantity: 18, location: "rak 3" });
    }

    const naikHarga = parseLocalCommand("naikin harga bohlam 12w jadi 23rb dong");
    expect(naikHarga?.kind).toBe("action");
    if (naikHarga?.kind === "action") {
      expect(naikHarga.intent).toBe("edit_product");
      expect(naikHarga.args).toMatchObject({ product: "bohlam 12w", fields: { cost: 23000 } });
    }
  });
});
