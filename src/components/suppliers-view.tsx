"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Search, Trash2, Truck } from "lucide-react";
import { EmptyState, Modal, PageHeading, Spinner } from "@/components/ui";
import { formatRupiah } from "@/lib/ui";

type Supplier = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  purchaseCount: number;
  totalSpend: number;
  lastPurchaseAt: string | null;
};

const dateFormat = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" });

export function SuppliersView({ notify }: { notify: (kind: "success" | "error", message: string) => void }) {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/suppliers");
      if (!response.ok) throw new Error("FAILED");
      setSuppliers((await response.json()) as Supplier[]);
      setError("");
    } catch {
      setError("Daftar pemasok gagal dimuat. Coba lagi.");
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
    const term = query.trim().toLowerCase();
    if (!term) return suppliers;
    return suppliers.filter(
      (supplier) =>
        supplier.name.toLowerCase().includes(term) ||
        (supplier.phone ?? "").toLowerCase().includes(term) ||
        (supplier.notes ?? "").toLowerCase().includes(term),
    );
  }, [suppliers, query]);

  const totalSpend = suppliers.reduce((sum, supplier) => sum + supplier.totalSpend, 0);

  async function remove(supplier: Supplier) {
    const message =
      supplier.purchaseCount > 0
        ? `Arsipkan pemasok "${supplier.name}"? Riwayat ${supplier.purchaseCount} pembelian tetap tersimpan.`
        : `Hapus pemasok "${supplier.name}"?`;
    if (!window.confirm(message)) return;
    setDeletingId(supplier.id);
    const response = await fetch("/api/suppliers", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: supplier.id }),
    });
    const body = await response.json().catch(() => null);
    setDeletingId("");
    if (!response.ok) {
      notify("error", body?.error ?? "Pemasok gagal dihapus.");
      return;
    }
    await load();
    notify("success", "Pemasok diarsipkan. Riwayat pembelian tetap tersimpan.");
  }

  return (
    <>
      <PageHeading
        eyebrow="Data pemasok dan riwayat belanja"
        title="Pemasok"
        action={
          <button type="button" onClick={() => setAdding(true)} className="wd-primary">
            <Plus size={16} /> Tambah pemasok
          </button>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-[#e6e9ed] bg-white p-4">
          <p className="text-lg font-bold leading-none">{suppliers.length}</p>
          <p className="mt-1 text-[10px] text-[#8b959d]">Pemasok aktif</p>
        </div>
        <div className="rounded-2xl border border-[#e6e9ed] bg-white p-4">
          <p className="text-lg font-bold leading-none">
            {suppliers.reduce((sum, supplier) => sum + supplier.purchaseCount, 0)}
          </p>
          <p className="mt-1 text-[10px] text-[#8b959d]">Pembelian tercatat</p>
        </div>
        <div className="rounded-2xl border border-[#e6e9ed] bg-white p-4">
          <p className="text-lg font-bold leading-none">{formatRupiah(totalSpend)}</p>
          <p className="mt-1 text-[10px] text-[#8b959d]">Total belanja</p>
        </div>
      </div>

      <section className="rounded-2xl border border-[#e6e9ed] bg-white p-4 md:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#8b959d]">{visible.length} pemasok ditampilkan</p>
          <span className="relative block w-full sm:w-64">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#98a2aa]" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari nama atau telepon"
              className="input pl-10"
            />
          </span>
        </div>

        {error && <p className="mb-4 rounded-xl bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}

        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((index) => (
              <div key={index} className="h-14 animate-pulse rounded-xl bg-[#f8fafb]" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<Truck size={22} />}
            title={suppliers.length === 0 ? "Belum ada pemasok" : "Pemasok tidak ditemukan"}
            description={
              suppliers.length === 0
                ? "Tambahkan pemasok agar riwayat pembelian dan total belanja bisa dipantau."
                : "Coba kata kunci lain atau kosongkan pencarian."
            }
            actionLabel={suppliers.length === 0 ? "Tambah pemasok" : undefined}
            onAction={suppliers.length === 0 ? () => setAdding(true) : undefined}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#eef0f2] text-[10px] uppercase tracking-wide text-[#8b959d]">
                    <th className="px-2 py-2 font-semibold">Pemasok</th>
                    <th className="px-2 py-2 font-semibold">Kontak</th>
                    <th className="px-2 py-2 text-right font-semibold">Pembelian</th>
                    <th className="px-2 py-2 text-right font-semibold">Total belanja</th>
                    <th className="px-2 py-2 font-semibold">Terakhir</th>
                    <th className="w-20 px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f3f5f6]">
                  {visible.map((supplier) => (
                    <tr key={supplier.id}>
                      <td className="px-2 py-3">
                        <p className="font-semibold text-[#27333c]">{supplier.name}</p>
                        {supplier.notes && <p className="mt-0.5 line-clamp-1 text-[10px] text-[#9aa3aa]">{supplier.notes}</p>}
                      </td>
                      <td className="px-2 py-3 text-[11px] text-[#5f6c76]">{supplier.phone || "—"}</td>
                      <td className="px-2 py-3 text-right text-[11px]">{supplier.purchaseCount}</td>
                      <td className="px-2 py-3 text-right font-semibold">{formatRupiah(supplier.totalSpend)}</td>
                      <td className="px-2 py-3 text-[11px] text-[#7e8993]">
                        {supplier.lastPurchaseAt ? dateFormat.format(new Date(supplier.lastPurchaseAt)) : "—"}
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditing(supplier)}
                            aria-label={`Edit ${supplier.name}`}
                            className="rounded-lg p-2 text-[#5f6c76] hover:bg-[#f8fafb]"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void remove(supplier)}
                            disabled={deletingId === supplier.id}
                            aria-label={`Hapus ${supplier.name}`}
                            className="rounded-lg p-2 text-[#d97163] hover:bg-[#fff0ee] disabled:opacity-40"
                          >
                            {deletingId === supplier.id ? <Spinner /> : <Trash2 size={14} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-2 md:hidden">
              {visible.map((supplier) => (
                <div key={supplier.id} className="rounded-xl border border-[#eef0f2] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{supplier.name}</p>
                      <p className="mt-0.5 text-[10px] text-[#8b959d]">{supplier.phone || "Tanpa telepon"}</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing(supplier)}
                        aria-label={`Edit ${supplier.name}`}
                        className="rounded-lg p-1.5 text-[#5f6c76] hover:bg-[#f8fafb]"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void remove(supplier)}
                        aria-label={`Hapus ${supplier.name}`}
                        className="rounded-lg p-1.5 text-[#d97163] hover:bg-[#fff0ee]"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px] text-[#8b959d]">
                    <span>{supplier.purchaseCount} pembelian</span>
                    <span className="font-semibold text-[#27333c]">{formatRupiah(supplier.totalSpend)}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {(adding || editing) && (
        <SupplierModal
          supplier={editing}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
          onSaved={async () => {
            await load();
            setAdding(false);
            setEditing(null);
          }}
          notify={notify}
        />
      )}
    </>
  );
}

function SupplierModal({
  supplier,
  onClose,
  onSaved,
  notify,
}: {
  supplier: Supplier | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const [name, setName] = useState(supplier?.name ?? "");
  const [phone, setPhone] = useState(supplier?.phone ?? "");
  const [notes, setNotes] = useState(supplier?.notes ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!name.trim()) {
      setError("Nama pemasok wajib diisi.");
      return;
    }
    setSaving(true);
    const response = await fetch("/api/suppliers", {
      method: supplier ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(supplier ? { id: supplier.id } : {}),
        name: name.trim(),
        phone: phone.trim() || null,
        notes: notes.trim() || null,
      }),
    });
    const body = await response.json().catch(() => null);
    setSaving(false);
    if (!response.ok) {
      setError(body?.error ?? "Pemasok gagal disimpan.");
      return;
    }
    await onSaved();
    notify("success", supplier ? "Data pemasok diperbarui." : "Pemasok ditambahkan.");
  }

  return (
    <Modal
      title={supplier ? "Edit pemasok" : "Tambah pemasok"}
      description="Data ini dipakai untuk memantau riwayat pembelian."
      onClose={onClose}
    >
      <form onSubmit={submit} className="mt-5 grid gap-4">
        <label>
          <span className="label">Nama pemasok</span>
          <input value={name} onChange={(event) => setName(event.target.value)} className="input" placeholder="Mitra Elektrik" required />
        </label>
        <label>
          <span className="label">Telepon / WhatsApp</span>
          <input value={phone} onChange={(event) => setPhone(event.target.value)} className="input" placeholder="Opsional" />
        </label>
        <label>
          <span className="label">Catatan</span>
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className="input min-h-20"
            placeholder="Alamat, kontak, atau catatan lain (opsional)"
          />
        </label>
        {error && <p className="rounded-lg bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#e1e6e8] px-4 py-2.5 text-xs font-semibold">
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#1f8f80] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? <Spinner label="Menyimpan..." /> : "Simpan pemasok"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
