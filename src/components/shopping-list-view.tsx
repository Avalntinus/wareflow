"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, RefreshCw, ShoppingCart, Store } from "lucide-react";
import { EmptyState, PageHeading, Spinner } from "@/components/ui";
import { PurchaseDraftItem, formatNumber, formatRupiah } from "@/lib/ui";

type ShoppingItem = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  stock: number;
  minStock: number;
  category: string;
  suggested: number;
  unitCost: number;
};

type Payload = {
  items: ShoppingItem[];
  totals: { items: number; units: number; estimatedCost: number };
};

export function ShoppingListView({
  onPurchase,
  notify,
}: {
  onPurchase: (items: PurchaseDraftItem[]) => void;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/shopping-list");
      if (!response.ok) throw new Error("FAILED");
      const payload = (await response.json()) as Payload;
      setData(payload);
      setSelected(Object.fromEntries(payload.items.map((item) => [item.id, item.suggested])));
      setError("");
    } catch {
      setError("Daftar belanja gagal dimuat. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial fetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const visible = useMemo(() => {
    if (!data) return [];
    const term = query.trim().toLowerCase();
    if (!term) return data.items;
    return data.items.filter(
      (item) =>
        item.name.toLowerCase().includes(term) ||
        (item.sku ?? "").toLowerCase().includes(term) ||
        item.category.toLowerCase().includes(term),
    );
  }, [data, query]);

  const selectedItems = useMemo(
    () => (data?.items ?? []).filter((item) => (selected[item.id] ?? 0) > 0),
    [data, selected],
  );

  const selectedCost = selectedItems.reduce((sum, item) => sum + (selected[item.id] ?? 0) * item.unitCost, 0);
  const selectedUnits = selectedItems.reduce((sum, item) => sum + (selected[item.id] ?? 0), 0);
  const allVisibleSelected = visible.length > 0 && visible.every((item) => (selected[item.id] ?? 0) > 0);

  function toggle(item: ShoppingItem) {
    setSelected((current) => {
      if (current[item.id]) {
        const next = { ...current };
        delete next[item.id];
        return next;
      }
      return { ...current, [item.id]: item.suggested };
    });
  }

  function setQuantity(item: ShoppingItem, value: number) {
    const quantity = Math.max(1, Math.min(9999, Math.floor(value) || 1));
    setSelected((current) => ({ ...current, [item.id]: quantity }));
  }

  function toggleAll() {
    if (allVisibleSelected) {
      setSelected((current) => {
        const next = { ...current };
        for (const item of visible) delete next[item.id];
        return next;
      });
      return;
    }
    setSelected((current) => {
      const next = { ...current };
      for (const item of visible) next[item.id] = current[item.id] ?? item.suggested;
      return next;
    });
  }

  function createPurchase() {
    if (selectedItems.length === 0) {
      notify("error", "Pilih minimal satu barang untuk dibeli.");
      return;
    }
    onPurchase(
      selectedItems.map((item) => ({
        productId: item.id,
        quantity: selected[item.id] ?? item.suggested,
        unitCost: item.unitCost,
      })),
    );
  }

  return (
    <>
      <PageHeading
        eyebrow="Dari notifikasi ke tindakan"
        title="Daftar belanja"
        action={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void load()} className="wd-secondary" disabled={loading}>
              {loading ? <Spinner label="Memuat..." /> : <><RefreshCw size={14} /> Muat ulang</>}
            </button>
            <button
              type="button"
              onClick={createPurchase}
              disabled={selectedItems.length === 0}
              className="wd-primary disabled:opacity-40"
            >
              <ShoppingCart size={16} /> Buat pembelian
            </button>
          </div>
        }
      />

      {error && <p className="mb-4 rounded-xl bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}

      {loading && !data ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="h-16 animate-pulse rounded-2xl bg-[#f8fafb]" />
          ))}
        </div>
      ) : !data || data.items.length === 0 ? (
        <section className="rounded-2xl border border-[#e6e9ed] bg-white p-4 md:p-6">
          <EmptyState
            icon={<Check size={22} />}
            title="Semua stok aman"
            description="Belum ada barang yang menyentuh batas minimum. Daftar ini akan terisi otomatis saat stok menipis."
          />
        </section>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-[#e6e9ed] bg-white p-4">
              <p className="text-lg font-bold leading-none">{data.totals.items}</p>
              <p className="mt-1 text-[10px] text-[#8b959d]">Barang perlu dibeli</p>
            </div>
            <div className="rounded-2xl border border-[#e6e9ed] bg-white p-4">
              <p className="text-lg font-bold leading-none">{formatNumber(data.totals.units)}</p>
              <p className="mt-1 text-[10px] text-[#8b959d]">Total unit disarankan</p>
            </div>
            <div className="rounded-2xl border border-[#e6e9ed] bg-white p-4">
              <p className="text-lg font-bold leading-none">{formatRupiah(data.totals.estimatedCost)}</p>
              <p className="mt-1 text-[10px] text-[#8b959d]">Estimasi modal</p>
            </div>
          </div>

          <section className="rounded-2xl border border-[#e6e9ed] bg-white p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={toggleAll} className="wd-secondary">
                  {allVisibleSelected ? "Kosongkan pilihan" : "Pilih semua"}
                </button>
                {query && (
                  <span className="text-[10px] text-[#8b959d]">{visible.length} hasil</span>
                )}
              </div>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari nama, SKU, atau kategori"
                className="input max-w-xs"
              />
            </div>

            <div className="mt-4 hidden md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#eef0f2] text-[10px] uppercase tracking-[0.1em] text-[#9aa3aa]">
                    <th className="w-8 px-2 pb-2" />
                    <th className="px-2 pb-2 font-semibold">Barang</th>
                    <th className="px-2 pb-2 text-right font-semibold">Stok</th>
                    <th className="px-2 pb-2 text-right font-semibold">Minimum</th>
                    <th className="px-2 pb-2 text-right font-semibold">Beli</th>
                    <th className="px-2 pb-2 text-right font-semibold">Harga est.</th>
                    <th className="px-2 pb-2 text-right font-semibold">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f3f5f6]">
                  {visible.map((item) => {
                    const quantity = selected[item.id] ?? 0;
                    return (
                      <tr key={item.id} className={quantity > 0 ? "bg-[#fbfefd]" : ""}>
                        <td className="px-2 py-3">
                          <button
                            type="button"
                            onClick={() => toggle(item)}
                            aria-pressed={quantity > 0}
                            aria-label={`Pilih ${item.name}`}
                            className={`flex h-5 w-5 items-center justify-center rounded border transition ${
                              quantity > 0 ? "border-[#1f8f80] bg-[#1f8f80] text-white" : "border-[#cfd6da] bg-white text-transparent"
                            }`}
                          >
                            <Check size={13} />
                          </button>
                        </td>
                        <td className="px-2 py-3">
                          <p className="font-semibold text-[#27333c]">{item.name}</p>
                          <p className="text-[10px] text-[#9aa3aa]">
                            {item.sku || "Tanpa SKU"} · {item.category}
                          </p>
                        </td>
                        <td className="px-2 py-3 text-right">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              item.stock === 0 ? "bg-[#fff0ee] text-[#c06a5c]" : "bg-[#fff6e8] text-[#9a6a08]"
                            }`}
                          >
                            {item.stock === 0 ? "Habis" : `${formatNumber(item.stock)} ${item.unit}`}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-right text-[#7e8993]">{formatNumber(item.minStock)}</td>
                        <td className="px-2 py-3 text-right">
                          <input
                            type="number"
                            min={1}
                            max={9999}
                            value={quantity || ""}
                            placeholder={String(item.suggested)}
                            onChange={(event) => setQuantity(item, Number(event.target.value))}
                            aria-label={`Jumlah beli ${item.name}`}
                            className="w-20 rounded-lg border border-[#dfe4e7] px-2 py-1 text-right text-[11px]"
                          />
                        </td>
                        <td className="px-2 py-3 text-right text-[#7e8993]">{formatRupiah(item.unitCost)}</td>
                        <td className="px-2 py-3 text-right font-semibold">
                          {quantity > 0 ? formatRupiah(quantity * item.unitCost) : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 grid gap-2 md:hidden">
              {visible.map((item) => {
                const quantity = selected[item.id] ?? 0;
                return (
                  <div key={item.id} className="rounded-xl border border-[#eef0f2] p-3">
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => toggle(item)}
                        aria-pressed={quantity > 0}
                        aria-label={`Pilih ${item.name}`}
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition ${
                          quantity > 0 ? "border-[#1f8f80] bg-[#1f8f80] text-white" : "border-[#cfd6da] bg-white text-transparent"
                        }`}
                      >
                        <Check size={13} />
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold">{item.name}</p>
                        <p className="mt-0.5 text-[10px] text-[#8b959d]">
                          Sisa {formatNumber(item.stock)} {item.unit} · min {formatNumber(item.minStock)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <input
                        type="number"
                        min={1}
                        max={9999}
                        value={quantity || ""}
                        placeholder={String(item.suggested)}
                        onChange={(event) => setQuantity(item, Number(event.target.value))}
                        aria-label={`Jumlah beli ${item.name}`}
                        className="w-20 rounded-lg border border-[#dfe4e7] px-2 py-1.5 text-center text-[11px]"
                      />
                      <span className="text-[11px] font-semibold">
                        {quantity > 0 ? formatRupiah(quantity * item.unitCost) : "—"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-col gap-3 border-t border-[#f1f2f3] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[10px] leading-4 text-[#8b959d]">
                Saran beli = selisih ke stok minimum + 1, agar stok kembali aman. Harga memakai rata-rata pembelian terakhir.
                Anda bisa mengubah jumlah sebelum membuat pembelian.
              </p>
              <div className="flex items-center gap-3 text-right">
                <div className="text-[10px] text-[#8b959d]">
                  {selectedItems.length} barang · {formatNumber(selectedUnits)} unit
                </div>
                <p className="text-sm font-bold">{formatRupiah(selectedCost)}</p>
                <button
                  type="button"
                  onClick={createPurchase}
                  disabled={selectedItems.length === 0}
                  className="wd-primary disabled:opacity-40"
                >
                  <Store size={15} /> Buat pembelian
                </button>
              </div>
            </div>
          </section>
        </>
      )}
    </>
  );
}
