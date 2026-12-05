"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Printer, Search, Tag, X } from "lucide-react";
import { Product } from "@/lib/ui";

function BarcodeSvg({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let cancelled = false;
    void import("jsbarcode").then((module) => {
      const JsBarcode = (module as { default?: unknown }).default ?? module;
      if (cancelled || !ref.current) return;
      try {
        (JsBarcode as (element: SVGSVGElement, data: string, options: object) => void)(ref.current, value, {
          format: "CODE128",
          displayValue: false,
          margin: 0,
          height: 38,
          width: 1.4,
          lineColor: "#1b1b1b",
          background: "#ffffff",
        });
      } catch {
        // Nilai yang tidak bisa diubah menjadi barcode tetap dicetak sebagai teks.
      }
    });
    return () => {
      cancelled = true;
    };
  }, [value]);

  return <svg ref={ref} role="img" aria-label={`Barcode ${value}`} className="h-8 w-full" />;
}

function LabelCard({ product, columns }: { product: Product; columns: number }) {
  const code = (product.barcode || product.sku || "").trim();
  return (
    <div
      className={`label-card flex flex-col justify-between gap-1 rounded-[3px] border border-dashed border-[#c6ced2] bg-white px-2 py-1.5 text-[#161616] ${
        columns === 3 ? "min-h-[32mm]" : "min-h-[40mm]"
      }`}
    >
      <p className="line-clamp-2 text-[10px] font-bold leading-[1.25]">{product.name}</p>
      {code ? (
        <div className="flex flex-1 items-center">
          <BarcodeSvg value={code} />
        </div>
      ) : (
        <p className="flex flex-1 items-center justify-center text-[8px] text-[#7a7a7a]">Belum ada barcode/SKU</p>
      )}
      <div className="flex items-end justify-between gap-1 text-[8px] leading-none">
        <span className="truncate font-semibold">{code || "-"}</span>
        {product.sku && product.sku !== code && <span className="shrink-0 text-[#5c5c5c]">{product.sku}</span>}
      </div>
    </div>
  );
}

function LabelSheet({ products, columns }: { products: Product[]; columns: number }) {
  return (
    <div
      className="label-sheet hidden bg-white print:block"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: "3mm" }}
    >
      {products.map((product) => (
        <LabelCard key={product.id} product={product} columns={columns} />
      ))}
    </div>
  );
}

export function PrintLabelsModal({
  products,
  preselectedId,
  onClose,
}: {
  products: Product[];
  preselectedId?: string;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Record<string, number>>(
    preselectedId ? { [preselectedId]: 1 } : {},
  );
  const [columns, setColumns] = useState(2);

  useEffect(() => {
    // Portal hanya tersedia setelah komponen terpasang di browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return products;
    return products.filter(
      (product) =>
        product.name.toLowerCase().includes(query) ||
        product.sku.toLowerCase().includes(query) ||
        (product.barcode ?? "").toLowerCase().includes(query),
    );
  }, [products, search]);

  const labels = useMemo(
    () =>
      products.flatMap((product) => {
        const copies = selected[product.id] ?? 0;
        return copies > 0 ? Array.from({ length: copies }, () => product) : [];
      }),
    [products, selected],
  );

  const selectedCount = Object.values(selected).filter((count) => count > 0).length;

  function toggle(product: Product) {
    setSelected((current) => {
      if (current[product.id]) {
        const next = { ...current };
        delete next[product.id];
        return next;
      }
      return { ...current, [product.id]: 1 };
    });
  }

  function setCopies(product: Product, value: number) {
    const copies = Math.max(1, Math.min(30, Math.floor(value) || 1));
    setSelected((current) => ({ ...current, [product.id]: copies }));
  }

  function print() {
    if (labels.length === 0) return;
    window.print();
  }

  return (
    <>
      <div className="wd-overlay fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 backdrop-blur-sm sm:items-center">
        <button type="button" aria-label="Tutup dialog" onClick={onClose} className="absolute inset-0 cursor-default" />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cetak label barcode"
          className="relative my-auto w-full max-w-3xl rounded-2xl border border-[#e6e9ed] bg-white p-5 shadow-2xl md:p-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <Tag size={18} className="text-[#20897b]" /> Cetak label barcode
              </h2>
              <p className="mt-1 text-xs leading-5 text-[#8c969d]">
                Pilih barang, lalu cetak ke kertas A4. Tempel label di rak atau barang.
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1 text-[#8e989f] hover:bg-[#f4f6f7]">
              <X size={18} />
            </button>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-[1fr_1.05fr]">
            <div>
              <label className="relative block">
                <span className="sr-only">Cari barang</span>
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#98a2aa]" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Cari nama, SKU, atau barcode"
                  className="input pl-10"
                />
              </label>

              <div className="mt-3 flex items-center justify-between text-[10px] text-[#8b959d]">
                <span>{selectedCount} barang dipilih</span>
                <button
                  type="button"
                  onClick={() => setSelected({})}
                  disabled={selectedCount === 0}
                  className="font-semibold text-[#c96c5e] disabled:opacity-40"
                >
                  Kosongkan
                </button>
              </div>

              <div className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-[#eef0f2]">
                {visible.length === 0 ? (
                  <p className="p-6 text-center text-[11px] text-[#8b959d]">Barang tidak ditemukan.</p>
                ) : (
                  visible.map((product) => {
                    const copies = selected[product.id] ?? 0;
                    return (
                      <div key={product.id} className="flex items-center gap-2 border-b border-[#f3f5f6] px-3 py-2 last:border-0">
                        <button
                          type="button"
                          onClick={() => toggle(product)}
                          aria-pressed={copies > 0}
                          aria-label={`Pilih ${product.name}`}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition ${
                            copies > 0 ? "border-[#1f8f80] bg-[#1f8f80] text-white" : "border-[#cfd6da] bg-white text-transparent"
                          }`}
                        >
                          <Check size={13} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] font-semibold">{product.name}</p>
                          <p className="truncate text-[9px] text-[#8b959d]">
                            {product.barcode || product.sku || "Tanpa kode"} · stok {product.stock} {product.unit}
                          </p>
                        </div>
                        {copies > 0 && (
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={copies}
                            onChange={(event) => setCopies(product, Number(event.target.value))}
                            aria-label={`Jumlah label ${product.name}`}
                            className="w-14 rounded-lg border border-[#dfe4e7] px-1.5 py-1 text-center text-[11px]"
                          />
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8b959d]">Pratinjau</p>
                <label className="flex items-center gap-1.5 text-[10px] text-[#5f6c76]">
                  Ukuran
                  <select
                    value={columns}
                    onChange={(event) => setColumns(Number(event.target.value))}
                    className="rounded-lg border border-[#dfe4e7] bg-white px-2 py-1 text-[10px]"
                  >
                    <option value={3}>Kecil · 3 kolom</option>
                    <option value={2}>Sedang · 2 kolom</option>
                  </select>
                </label>
              </div>
              <div className="mt-2 max-h-64 overflow-y-auto rounded-xl bg-[#f8fafb] p-2">
                {labels.length === 0 ? (
                  <div className="flex h-40 flex-col items-center justify-center text-center text-[11px] text-[#8b959d]">
                    <Tag size={20} className="mb-2 text-[#b3bac0]" />
                    Pilih barang di kiri untuk melihat label.
                  </div>
                ) : (
                  <div
                    className="grid"
                    style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: "6px" }}
                  >
                    {labels.map((product, index) => (
                      <LabelCard key={`${product.id}-${index}`} product={product} columns={columns} />
                    ))}
                  </div>
                )}
              </div>
              <p className="mt-2 text-[10px] leading-4 text-[#8b959d]">
                {labels.length} label siap dicetak. Barcode memakai kolom barcode, atau SKU bila barcode kosong.
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-2 border-t border-[#f1f2f3] pt-4 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} className="rounded-xl border border-[#dfe4e7] px-4 py-2.5 text-xs font-semibold text-[#5f6c76]">
              Batal
            </button>
            <button
              type="button"
              onClick={print}
              disabled={labels.length === 0}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1f8f80] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40"
            >
              <Printer size={15} /> Cetak {labels.length > 0 ? `${labels.length} label` : "label"}
            </button>
          </div>
        </div>
      </div>

      {mounted && createPortal(<LabelSheet products={labels} columns={columns} />, document.body)}
    </>
  );
}
