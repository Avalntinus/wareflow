import { describe, expect, it } from "vitest";
import { looksLikeAction, parseIndonesianAmount, parseLocalCommand } from "./assistant";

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

  it("parses natural add product with trailing quantity and unit", () => {
    const result = parseLocalCommand("tambah barang Lampu LED 12W 5 pcs harga 25rb di Rak 1");
    expect(result?.kind).toBe("action");
    if (result?.kind !== "action") return;
    expect(result.intent).toBe("add_product");
    expect(result.args).toMatchObject({
      name: "Lampu LED 12W",
      stock: 5,
      unit: "pcs",
      cost: 25000,
      location: "Rak 1",
    });
  });

  it("parses short money formats including juta", () => {
    expect(parseIndonesianAmount("15rb")).toBe(15000);
    expect(parseIndonesianAmount("25.000")).toBe(25000);
    expect(parseIndonesianAmount("1,5jt")).toBe(1500000);

    const result = parseLocalCommand("tambah barang Kabel HDMI kategori Kabel harga 15rb stok 2");
    expect(result?.kind).toBe("action");
    if (result?.kind !== "action") return;
    expect(result.args.cost).toBe(15000);
    expect(result.args.name).toBe("Kabel HDMI");
  });

  it("parses stock out with location, unit, and reason", () => {
    const result = parseLocalCommand("keluarkan 2 Lampu LED 12W dari RAK-2 karena rusak");
    expect(result?.kind).toBe("action");
    if (result?.kind !== "action") return;
    expect(result.intent).toBe("stock_out");
    expect(result.args).toMatchObject({ product: "Lampu LED 12W", quantity: 2, location: "RAK-2", reason: "rusak" });

    const sold = parseLocalCommand("terjual 3 pcs Kabel HDMI");
    expect(sold?.kind).toBe("action");
    if (sold?.kind === "action") {
      expect(sold.intent).toBe("stock_out");
      expect(sold.args).toMatchObject({ product: "Kabel HDMI", quantity: 3 });
    }
  });

  it("asks for a quantity when missing", () => {
    const result = parseLocalCommand("keluarkan Lampu LED");
    expect(result?.kind).toBe("clarify");
  });

  it("parses stock in and restok", () => {
    const result = parseLocalCommand("tambah stok Lampu LED 5 di RAK-2 harga 12000");
    expect(result?.kind).toBe("action");
    if (result?.kind !== "action") return;
    expect(result.intent).toBe("stock_in");
    expect(result.args).toMatchObject({ product: "Lampu LED", quantity: 5, location: "RAK-2", unitCost: 12000 });

    const restock = parseLocalCommand("restok 10 pcs Baterai AA harga 12rb di Gudang");
    expect(restock?.kind).toBe("action");
    if (restock?.kind === "action") {
      expect(restock.intent).toBe("stock_in");
      expect(restock.args).toMatchObject({ product: "Baterai AA", quantity: 10, unitCost: 12000, location: "Gudang" });
    }
  });

  it("parses set_stock commands", () => {
    const direct = parseLocalCommand("ubah stok Kabel HDMI jadi 15 di Rak 1");
    expect(direct?.kind).toBe("action");
    if (direct?.kind === "action") {
      expect(direct.intent).toBe("set_stock");
      expect(direct.args).toMatchObject({ product: "Kabel HDMI", quantity: 15, location: "Rak 1" });
    }

    const shortSet = parseLocalCommand("set stok Baterai AA 20");
    expect(shortSet?.kind).toBe("action");
    if (shortSet?.kind === "action") {
      expect(shortSet.intent).toBe("set_stock");
      expect(shortSet.args).toMatchObject({ product: "Baterai AA", quantity: 20 });
    }
  });

  it("parses move_stock commands", () => {
    const move = parseLocalCommand("pindah 5 Lampu LED dari Gudang ke Rak 1");
    expect(move?.kind).toBe("action");
    if (move?.kind !== "action") return;
    expect(move.intent).toBe("move_stock");
    expect(move.args).toMatchObject({
      product: "Lampu LED",
      quantity: 5,
      fromLocation: "Gudang",
      toLocation: "Rak 1",
    });
  });

  it("parses archive_product commands", () => {
    const archive = parseLocalCommand("hapus barang Lampu rusak");
    expect(archive?.kind).toBe("action");
    if (archive?.kind !== "action") return;
    expect(archive.intent).toBe("archive_product");
    expect(archive.args).toMatchObject({ product: "Lampu rusak" });
  });

  it("parses edit cost, short cost, and unit", () => {
    const cost = parseLocalCommand("ubah harga modal Lampu LED jadi 15000");
    expect(cost?.kind).toBe("action");
    if (cost?.kind === "action") {
      expect(cost.intent).toBe("edit_product");
      expect(cost.args).toMatchObject({ product: "Lampu LED", fields: { cost: 15000 } });
    }

    const shortCost = parseLocalCommand("ubah harga Lampu LED 25rb");
    expect(shortCost?.kind).toBe("action");
    if (shortCost?.kind === "action") {
      expect(shortCost.intent).toBe("edit_product");
      expect(shortCost.args).toMatchObject({ product: "Lampu LED", fields: { cost: 25000 } });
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
