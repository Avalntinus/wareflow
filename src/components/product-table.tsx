"use client";

import { Boxes, Settings2 } from "lucide-react";
import { Product, formatRupiah } from "@/lib/ui";

type ProductTableProps = {
  products: Product[];
  onManage?: (product: Product) => void;
  canViewCost?: boolean;
  simpleMode?: boolean;
};

function statusClasses(status: Product["status"]) {
  if (status === "Aman") return "text-[#32916f]";
  if (status === "Menipis") return "text-[#c5892b]";
  return "text-[#d97163]";
}

function statusBadgeClasses(status: Product["status"]) {
  if (status === "Aman") return "bg-[#e8f6f3] text-[#2c8e7a]";
  if (status === "Menipis") return "bg-[#fff5e3] text-[#c48624]";
  return "bg-[#fff0ee] text-[#d96f61]";
}

function locationLabel(product: Product) {
  const filled = product.locations.filter((location) => location.quantity > 0);
  return filled.length ? filled.map((location) => location.name).join(", ") : "Belum ditempatkan";
}

function ManageButton({ product, onManage }: Omit<ProductTableProps, "products"> & { product: Product }) {
  if (!onManage) return null;
  return (
    <button
      type="button"
      onClick={() => onManage(product)}
      aria-label={`Kelola ${product.name}`}
      className="inline-flex items-center gap-1.5 rounded-lg border border-[#e5e9eb] bg-white px-2.5 py-1.5 text-[10px] font-semibold text-[#5f6c76] hover:bg-[#f8fafb]"
    >
      <Settings2 size={13} /> Kelola
    </button>
  );
}

export function ProductTable({ products, onManage, canViewCost = true, simpleMode = false }: ProductTableProps) {
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className={`w-full text-left ${simpleMode ? "min-w-[560px]" : "min-w-[760px]"}`}>
          <thead>
            <tr className="border-b border-[#eef0f2] text-[10px] uppercase tracking-[0.1em] text-[#9aa3aa]">
              <th className="pb-3 font-semibold">Nama barang</th>
              {!simpleMode && <th className="pb-3 font-semibold">Kategori</th>}
              <th className="pb-3 font-semibold">Stok</th>
              <th className="pb-3 font-semibold">Lokasi</th>
              {canViewCost && <th className="pb-3 text-right font-semibold">Harga modal</th>}
              {onManage && <th className="pb-3 text-right font-semibold">Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {products.map((product) => {
              const label = locationLabel(product);
              const filled = product.locations.filter((location) => location.quantity > 0);
              return (
                <tr key={product.id} className="border-b border-[#f1f2f3] last:border-0">
                  <td className={`${simpleMode ? "py-3.5" : "py-4"} pr-4`}>
                    <div className="flex items-center gap-3">
                      {!simpleMode && (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#f1f7f6] text-[#328e82]">
                          <Boxes size={16} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">{product.name}</p>
                        {!simpleMode && (
                          <p className="mt-1 truncate text-[10px] text-[#a0a8ae]">
                            {product.sku}
                            {product.barcode ? ` · ${product.barcode}` : ""}
                          </p>
                        )}
                      </div>
                    </div>
                  </td>
                  {!simpleMode && <td className="py-4 pr-4 text-xs text-[#69757e]">{product.category}</td>}
                  <td className={`${simpleMode ? "py-3.5" : "py-4"} pr-4`}>
                    <p className="text-xs font-semibold tabular-nums">
                      {product.stock} <span className="font-normal text-[#9ca5ac]">{product.unit}</span>
                    </p>
                    <span className={`mt-1 inline-block text-[9px] font-semibold ${statusClasses(product.status)}`}>
                      {product.status}
                    </span>
                  </td>
                  <td className={`max-w-[220px] ${simpleMode ? "py-3.5" : "py-4"} pr-4`}>
                    <p className={`truncate text-xs ${simpleMode ? "font-medium text-[#27333c]" : "text-[#69757e]"}`} title={label}>
                      {label}
                    </p>
                    {!simpleMode && filled.length > 1 && <p className="mt-1 text-[10px] text-[#a0a8ae]">{filled.length} lokasi</p>}
                  </td>
                  {canViewCost && (
                    <td className={`${simpleMode ? "py-3.5" : "py-4"} pr-4 text-right text-xs font-semibold tabular-nums`}>
                      {product.avgCost > 0 ? formatRupiah(product.avgCost) : <span className="text-[#b3bac0]">—</span>}
                    </td>
                  )}
                  {onManage && (
                    <td className={simpleMode ? "py-3.5" : "py-4"}>
                      <div className="flex justify-end">
                        <ManageButton product={product} onManage={onManage} />
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid gap-2.5 md:hidden">
        {products.map((product) => {
          const label = locationLabel(product);
          return (
            <article key={product.id} className="rounded-xl border border-[#edf0f2] p-3">
              <div className="flex items-start gap-3">
                {!simpleMode && (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#f1f7f6] text-[#328e82]">
                    <Boxes size={16} />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">{product.name}</p>
                  {!simpleMode && (
                    <p className="mt-1 truncate text-[10px] text-[#a0a8ae]">
                      {product.sku}
                      {product.barcode ? ` · ${product.barcode}` : ""} · {product.category}
                    </p>
                  )}
                </div>
                <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-bold ${statusBadgeClasses(product.status)}`}>
                  {product.status}
                </span>
              </div>
              <dl className="mt-2.5 grid grid-cols-2 gap-2 text-[10px]">
                <div className={canViewCost ? "" : "col-span-2"}>
                  <dt className="text-[#9aa3aa]">Stok</dt>
                  <dd className="mt-0.5 text-xs font-semibold tabular-nums">
                    {product.stock} <span className="font-normal text-[#9ca5ac]">{product.unit}</span>
                  </dd>
                </div>
                {canViewCost && (
                  <div>
                    <dt className="text-[#9aa3aa]">Harga modal</dt>
                    <dd className="mt-0.5 text-xs font-semibold tabular-nums">
                      {product.avgCost > 0 ? formatRupiah(product.avgCost) : <span className="text-[#b3bac0]">—</span>}
                    </dd>
                  </div>
                )}
                <div className="col-span-2">
                  <dt className="text-[#9aa3aa]">Lokasi</dt>
                  <dd className="mt-0.5 text-[11px] font-medium text-[#27333c]">{label}</dd>
                </div>
              </dl>
              {onManage && (
                <div className="mt-2 border-t border-[#f1f2f3] pt-2">
                  <button
                    type="button"
                    onClick={() => onManage(product)}
                    aria-label={`Kelola ${product.name}`}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#e5e9eb] bg-white py-2 text-[10px] font-semibold text-[#5f6c76]"
                  >
                    <Settings2 size={13} /> Kelola
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
