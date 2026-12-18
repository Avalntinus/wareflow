"use client";

import { Boxes, Download, Plus, Printer, ScanLine, SearchX } from "lucide-react";
import { useState } from "react";
import { Product } from "@/lib/ui";
import { EmptyState, PageHeading } from "@/components/ui";
import { ProductTable } from "@/components/product-table";

type Filter = "semua" | "menipis" | "habis";

export function ProductsView({
  products,
  query,
  onAdd,
  onManage,
  onScan,
  onPrintLabels,
  canManage = true,
  simpleMode = false,
}: {
  products: Product[];
  query: string;
  onAdd: () => void;
  onManage: (product: Product) => void;
  onScan: () => void;
  onPrintLabels: () => void;
  canManage?: boolean;
  simpleMode?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("semua");
  const counts = {
    semua: products.length,
    menipis: products.filter((product) => product.status === "Menipis").length,
    habis: products.filter((product) => product.status === "Habis").length,
  };
  const visibleProducts =
    filter === "semua"
      ? products
      : products.filter((product) => (filter === "habis" ? product.status === "Habis" : product.status === "Menipis"));

  return (
    <>
      <PageHeading
        eyebrow={simpleMode ? "Cari barang dan atur stok" : "Kelola semua inventaris toko"}
        title={simpleMode ? "Barang" : "Daftar barang"}
        action={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onScan} aria-label="Scan barcode" className="wd-secondary">
              <ScanLine size={15} /> Scan
            </button>
            {!simpleMode && (
              <button type="button" onClick={onPrintLabels} className="wd-secondary">
                <Printer size={15} /> Cetak label
              </button>
            )}
            {!simpleMode && canManage && (
              <a href="/api/export/products" className="wd-secondary">
                <Download size={15} /> Ekspor CSV
              </a>
            )}
            {canManage && (
              <button type="button" onClick={onAdd} className="wd-primary">
                <Plus size={16} /> Tambah barang
              </button>
            )}
          </div>
        }
      />

      <section className="rounded-2xl border border-[#e6e9ed] bg-white p-4 md:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["semua", `Semua barang (${counts.semua})`],
                ["menipis", `Stok menipis (${counts.menipis})`],
                ["habis", `Habis (${counts.habis})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                aria-pressed={filter === key}
                className={`rounded-lg px-3 py-2 text-[11px] transition ${
                  filter === key
                    ? "bg-[#1f8f80] font-semibold text-white shadow-sm"
                    : "border border-[#e5e9eb] bg-[#f8fafb] text-[#7e8993] hover:bg-[#fff9f3]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#8b959d]">
            {visibleProducts.length} barang ditampilkan
          </p>
        </div>

        {query && (
          <p className="mb-4 rounded-lg bg-[#f8fafb] px-3 py-2 text-xs text-[#8a949d]">
            Hasil untuk <b className="text-[#27333c]">&quot;{query}&quot;</b>
          </p>
        )}

        {visibleProducts.length === 0 ? (
          query ? (
            <EmptyState
              icon={<SearchX size={22} />}
              title="Barang tidak ditemukan"
              description={`Tidak ada barang yang cocok dengan "${query}". Coba kata kunci lain atau hapus filter.`}
            />
          ) : (
            <EmptyState
              icon={<Boxes size={22} />}
              title={filter === "semua" ? "Belum ada barang" : "Tidak ada barang di filter ini"}
              description={
                filter === "semua"
                  ? canManage
                    ? "Tambahkan barang pertama, lalu catat pembelian untuk mengisi stok dan harga modal."
                    : "Belum ada barang. Minta pemilik menambahkan barang terlebih dahulu."
                  : "Semua barang di kategori ini sedang dalam kondisi aman."
              }
              actionLabel={filter === "semua" && canManage ? "Tambah barang" : undefined}
              onAction={filter === "semua" && canManage ? onAdd : undefined}
            />
          )
        ) : (
          <ProductTable products={visibleProducts} onManage={onManage} canViewCost={canManage} simpleMode={simpleMode} />
        )}
      </section>
    </>
  );
}
