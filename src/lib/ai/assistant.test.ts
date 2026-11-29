import { describe, expect, it } from "vitest";
import { looksLikeAction, parseLocalCommand } from "./assistant";

describe("local assistant commands", () => {
  it("parses add product with fields", () => {
    const result = parseLocalCommand(
      "tambah barang Lampu LED 12W kategori Lampu stok 5 harga 25000 lokasi RAK-1 satuan pcs minimum 2",
    );
    expect(result?.kind).toBe("action");
    if (result?.kind !== "action") return;
    expect(result.intent).toBe("add_product");
    expect(result.args).toMatchObject({
      name: "Lampu LED 12W",
      category: "Lampu",
      stock: 5,
      cost: 25000,
      location: "RAK-1",
      unit: "pcs",
      minStock: 2,
    });
  });

  it("parses short money formats", () => {
    const result = parseLocalCommand("tambah barang Kabel HDMI kategori Kabel harga 15rb stok 2");
    expect(result?.kind).toBe("action");
    if (result?.kind !== "action") return;
    expect(result.args.cost).toBe(15000);
    expect(result.args.name).toBe("Kabel HDMI");
  });

  it("parses stock out with location and reason", () => {
    const result = parseLocalCommand("keluarkan 2 Lampu LED 12W dari RAK-2 karena rusak");
    expect(result?.kind).toBe("action");
    if (result?.kind !== "action") return;
    expect(result.intent).toBe("stock_out");
    expect(result.args).toMatchObject({ product: "Lampu LED 12W", quantity: 2, location: "RAK-2", reason: "rusak" });
  });

  it("asks for a quantity when missing", () => {
    const result = parseLocalCommand("keluarkan Lampu LED");
    expect(result?.kind).toBe("clarify");
  });

  it("parses stock in", () => {
    const result = parseLocalCommand("tambah stok Lampu LED 5 di RAK-2 harga 12000");
    expect(result?.kind).toBe("action");
    if (result?.kind !== "action") return;
    expect(result.intent).toBe("stock_in");
    expect(result.args).toMatchObject({ product: "Lampu LED", quantity: 5, location: "RAK-2", unitCost: 12000 });
  });

  it("parses edit cost and unit", () => {
    const cost = parseLocalCommand("ubah harga modal Lampu LED jadi 15000");
    expect(cost?.kind).toBe("action");
    if (cost?.kind === "action") {
      expect(cost.intent).toBe("edit_product");
      expect(cost.args).toMatchObject({ product: "Lampu LED", fields: { cost: 15000 } });
    }
    const unit = parseLocalCommand("ganti satuan Lampu LED jadi box");
    expect(unit?.kind).toBe("action");
    if (unit?.kind === "action") expect(unit.args).toMatchObject({ product: "Lampu LED", fields: { unit: "box" } });
  });

  it("parses recategorize commands", () => {
    const all = parseLocalCommand("kategorikan semua barang");
    expect(all?.kind).toBe("action");
    if (all?.kind === "action") expect(all.args).toMatchObject({ scope: "semua" });
    const umum = parseLocalCommand("rapikan kategori");
    expect(umum?.kind).toBe("action");
    if (umum?.kind === "action") expect(umum.args).toMatchObject({ scope: "umum" });
  });

  it("leaves normal questions alone", () => {
    expect(parseLocalCommand("kabel hdmi ada di mana?")).toBeNull();
    expect(parseLocalCommand("catat pembelian baru")).toBeNull();
    expect(looksLikeAction("tambahkan stok kabel")).toBe(true);
    expect(looksLikeAction("kabel ada di mana")).toBe(false);
  });
});
