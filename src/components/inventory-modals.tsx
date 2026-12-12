"use client";

import { useState } from "react";
import { AlertTriangle, ArrowDownLeft, ChevronRight, PackagePlus, Pencil, Printer, Trash2, Warehouse } from "lucide-react";
import { Location, Product, defaultLocationCode, formatNumber } from "@/lib/ui";
import { Modal, Spinner } from "@/components/ui";

export type ProductFormValues = {
  name: string;
  category: string;
  sku: string;
  barcode: string;
  unit: string;
  minStock: number;
  cost: number;
  stock: number;
  locationCode: string;
};

export function AddProductModal({
  product,
  locations,
  initialBarcode = "",
  onClose,
  onSubmit,
  onAdjustStock,
}: {
  product?: Product;
  locations: Location[];
  initialBarcode?: string;
  onClose: () => void;
  onSubmit: (values: ProductFormValues) => Promise<{ ok: true } | { ok: false; error: string }>;
  onAdjustStock?: () => void;
}) {
  const editing = Boolean(product);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [unit, setUnit] = useState(product?.unit ?? "pcs");
  const [locationCode, setLocationCode] = useState(defaultLocationCode(locations));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    setSaving(true);
    const result = await onSubmit({
      name: String(form.get("name") ?? "").trim(),
      category: String(form.get("category") ?? "").trim(),
      sku: String(form.get("sku") ?? "").trim(),
      barcode: String(form.get("barcode") ?? "").trim(),
      unit,
      minStock: Number(form.get("minStock") ?? 0),
      cost: Number(form.get("cost") ?? 0),
      stock: Number(form.get("stock") ?? 0),
      locationCode,
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onClose();
  }

  return (
    <Modal
      title={editing ? "Edit barang" : "Tambah barang baru"}
      description={
        editing
          ? "Perbarui informasi barang tanpa mengubah riwayat stok."
          : "Isi informasi dasar barang yang ingin dicatat."
      }
      onClose={onClose}
    >
      <form onSubmit={submit} className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="label">Nama barang</span>
          <input name="name" required defaultValue={product?.name} placeholder="Contoh: Kabel HDMI 3M" className="input" />
        </label>
        <label>
          <span className="label">Kategori</span>
          <input name="category" required defaultValue={product?.category} placeholder="Kabel" className="input" />
        </label>
        <label>
          <span className="label">Kode barang (SKU) <small>(opsional)</small></span>
          <input name="sku" defaultValue={product?.sku === "—" ? "" : product?.sku} placeholder="KBL-001" className="input" />
        </label>
        <label>
          <span className="label">Barcode <small>(opsional)</small></span>
          <input
            name="barcode"
            defaultValue={product?.barcode ?? initialBarcode}
            placeholder="Scan atau ketik barcode"
            autoComplete="off"
            className="input"
          />
        </label>
        <label>
          <span className="label">Satuan</span>
          <select name="unit" value={unit} onChange={(event) => setUnit(event.target.value)} className="input">
            <option value="pcs">pcs</option>
            <option value="unit">unit</option>
            <option value="meter">meter</option>
            <option value="box">box</option>
            <option value="kg">kg</option>
            <option value="liter">liter</option>
          </select>
        </label>
        <label>
          <span className="label">Stok minimum</span>
          <input name="minStock" type="number" min="0" defaultValue={product?.minStock ?? 5} className="input" />
        </label>
        <label>
          <span className="label">Harga modal per {unit}</span>
          <input name="cost" type="number" min="0" defaultValue={product?.avgCost ?? 0} className="input" />
        </label>

        {editing ? (
          <>
            <label>
              <span className="label">Stok saat ini</span>
              <input value={`${formatNumber(product?.stock ?? 0)} ${product?.unit ?? ""}`} readOnly className="input bg-[#f7f9fa] text-[#7d8991]" />
            </label>
            {onAdjustStock && (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-[#f8fafb] px-3 py-2 sm:col-span-2">
                <p className="text-[11px] leading-5 text-[#7a858d]">
                  Perlu menambah atau mengoreksi stok? Perubahan dicatat sebagai pembelian/koreksi.
                </p>
                <button
                  type="button"
                  onClick={onAdjustStock}
                  className="shrink-0 rounded-lg border border-[#e1e6e8] bg-white px-3 py-1.5 text-[10px] font-semibold text-[#1f8f80]"
                >
                  Atur stok
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <label>
              <span className="label">Stok awal</span>
              <input name="stock" type="number" min="0" defaultValue={0} className="input" />
            </label>
            <label>
              <span className="label">Lokasi stok awal</span>
              <select value={locationCode} onChange={(event) => setLocationCode(event.target.value)} className="input">
                {locations.map((location) => (
                  <option key={location.code} value={location.code}>
                    {location.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="sm:col-span-2 rounded-lg bg-[#f6f8f9] p-3 text-[11px] leading-5 text-[#7a858d]">
              Stok awal dicatat sebagai saldo awal. Pembelian berikutnya akan memperbarui harga modal rata-rata.
            </p>
          </>
        )}

        {error && <p className="sm:col-span-2 rounded-lg bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}

        <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#e1e6e8] px-4 py-2.5 text-xs font-semibold text-[#6d7880]">
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#1f8f80] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? <Spinner label="Menyimpan..." /> : editing ? "Simpan perubahan" : "Simpan barang"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function StockActionModal({
  product,
  locations,
  type,
  onClose,
  onSaved,
}: {
  product: Product;
  locations: Location[];
  type: "KELUAR" | "PINDAH";
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const sourceOptions = product.locations.filter((location) => location.quantity > 0);
  const [sourceCode, setSourceCode] = useState(sourceOptions[0]?.code ?? "");
  const [destCode, setDestCode] = useState(locations.find((location) => location.code !== sourceOptions[0]?.code)?.code ?? "");
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState(type === "KELUAR" ? "Terjual" : "Penyusunan ulang");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const source = product.locations.find((location) => location.code === sourceCode);
  const maxQuantity = source?.quantity ?? 0;
  const destinationOptions = locations.filter((location) => location.code !== sourceCode);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!sourceCode) {
      setError("Pilih lokasi asal yang memiliki stok.");
      return;
    }
    if (quantity < 1 || quantity > maxQuantity) {
      setError(`Jumlah harus antara 1 dan ${maxQuantity}.`);
      return;
    }
    if (type === "PINDAH" && !destCode) {
      setError("Pilih lokasi tujuan.");
      return;
    }
    setSaving(true);
    const response = await fetch("/api/stock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: product.id,
        type,
        quantity,
        locationCode: sourceCode,
        destinationCode: type === "PINDAH" ? destCode : undefined,
        reason,
      }),
    });
    const body = await response.json().catch(() => null);
    setSaving(false);
    if (!response.ok) {
      setError(body?.error ?? "Perubahan stok gagal disimpan.");
      return;
    }
    await onSaved();
    onClose();
  }

  return (
    <Modal
      title={type === "KELUAR" ? "Barang keluar" : "Pindah lokasi"}
      description={`${product.name} · total stok ${product.stock} ${product.unit}`}
      onClose={onClose}
      width="max-w-md"
    >
      {sourceOptions.length === 0 ? (
        <div className="mt-6 rounded-xl bg-[#fff8ea] p-4 text-xs leading-5 text-[#8a6a2f]">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle size={15} /> Stok tidak tersedia</p>
          <p className="mt-2">
            Barang ini belum punya stok di lokasi mana pun. Tambahkan lewat pembelian atau stock count terlebih dahulu.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 grid gap-4">
          <label>
            <span className="label">Lokasi asal</span>
            <select
              value={sourceCode}
              onChange={(event) => {
                const nextSource = event.target.value;
                setSourceCode(nextSource);
                setQuantity(1);
                setDestCode(locations.find((location) => location.code !== nextSource)?.code ?? "");
              }}
              className="input"
            >
              {sourceOptions.map((location) => (
                <option key={location.code} value={location.code}>
                  {location.name} — {formatNumber(location.quantity)} {product.unit}
                </option>
              ))}
            </select>
          </label>

          {type === "PINDAH" && (
            <label>
              <span className="label">Lokasi tujuan</span>
              <select value={destCode} onChange={(event) => setDestCode(event.target.value)} className="input" required>
                {destinationOptions.map((location) => (
                  <option key={location.code} value={location.code}>
                    {location.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label>
            <span className="label">Jumlah (maks. {formatNumber(maxQuantity)} {product.unit})</span>
            <input
              type="number"
              min={1}
              max={maxQuantity}
              value={quantity}
              onChange={(event) => setQuantity(Number(event.target.value))}
              className="input"
              required
            />
          </label>

          <label>
            <span className="label">{type === "KELUAR" ? "Alasan" : "Catatan"}</span>
            <select value={reason} onChange={(event) => setReason(event.target.value)} className="input">
              {type === "KELUAR" ? (
                <>
                  <option>Terjual</option>
                  <option>Rusak</option>
                  <option>Hilang</option>
                  <option>Lainnya</option>
                </>
              ) : (
                <>
                  <option>Penyusunan ulang</option>
                  <option>Pengisian rak</option>
                  <option>Pemindahan gudang</option>
                </>
              )}
            </select>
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
              {saving ? <Spinner label="Menyimpan..." /> : "Simpan"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function AdjustStockModal({
  product,
  locations,
  initialMode = "in",
  canViewCost = true,
  onClose,
  onSaved,
}: {
  product: Product;
  locations: Location[];
  initialMode?: "in" | "adjust";
  canViewCost?: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const stockLocations = product.locations.filter((location) => location.quantity > 0);
  const defaultCode =
    stockLocations.length === 1
      ? stockLocations[0].code
      : stockLocations.find((location) => location.code === "GUDANG")?.code ??
        stockLocations[0]?.code ??
        locations.find((location) => location.code === "GUDANG")?.code ??
        locations[0]?.code ??
        "";
  const initialCurrent = product.locations.find((location) => location.code === defaultCode)?.quantity ?? 0;

  const [mode, setMode] = useState<"in" | "adjust">(initialMode);
  const [locationCode, setLocationCode] = useState(defaultCode);
  const [quantity, setQuantity] = useState(1);
  const [unitCost, setUnitCost] = useState(Math.max(0, product.avgCost));
  const [newQty, setNewQty] = useState(initialCurrent);
  const [reason, setReason] = useState(initialMode === "in" ? "Penambahan stok" : "Penyesuaian stok");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const currentAt = product.locations.find((location) => location.code === locationCode)?.quantity ?? 0;
  const difference = newQty - currentAt;

  function changeLocation(code: string) {
    setLocationCode(code);
    setNewQty(product.locations.find((location) => location.code === code)?.quantity ?? 0);
  }

  function switchMode(next: "in" | "adjust") {
    setMode(next);
    setError("");
    setReason(next === "in" ? "Penambahan stok" : "Penyesuaian stok");
    if (next === "adjust") setNewQty(currentAt);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!locationCode) {
      setError("Pilih lokasi terlebih dahulu.");
      return;
    }

    setSaving(true);
    let response: Response;
    if (mode === "in") {
      if (quantity < 1) {
        setError("Jumlah harus minimal 1.");
        setSaving(false);
        return;
      }
      response = await fetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purchaseDate: new Date().toISOString().slice(0, 10),
          notes: reason.trim() || "Penambahan stok",
          items: [{ productId: product.id, locationCode, quantity, unitCost: canViewCost ? Math.max(0, unitCost) : 0 }],
        }),
      });
    } else {
      if (newQty < 0) {
        setError("Jumlah fisik tidak boleh negatif.");
        setSaving(false);
        return;
      }
      if (newQty === currentAt) {
        setError("Jumlah fisik sama dengan stok sistem, tidak ada yang diubah.");
        setSaving(false);
        return;
      }
      response = await fetch("/api/stock-count", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationCode,
          items: [{ productId: product.id, countedQty: newQty }],
          notes: reason.trim() || "Penyesuaian stok",
        }),
      });
    }

    const body = await response.json().catch(() => null);
    setSaving(false);
    if (!response.ok) {
      setError(body?.error ?? "Stok gagal diperbarui.");
      return;
    }
    await onSaved();
    onClose();
  }

  return (
    <Modal
      title="Atur stok"
      description={`${product.name} · total ${formatNumber(product.stock)} ${product.unit}`}
      onClose={onClose}
      width="max-w-lg"
    >
      <div className="mt-5 flex gap-1 rounded-xl bg-[#f8fafb] p-1">
        <button
          type="button"
          onClick={() => switchMode("in")}
          className={`flex-1 rounded-lg px-3 py-2 text-[11px] font-semibold ${
            mode === "in" ? "bg-white text-[#1f8f80] shadow-sm" : "text-[#7e8993]"
          }`}
        >
          Tambah stok
        </button>
        <button
          type="button"
          onClick={() => switchMode("adjust")}
          className={`flex-1 rounded-lg px-3 py-2 text-[11px] font-semibold ${
            mode === "adjust" ? "bg-white text-[#1f8f80] shadow-sm" : "text-[#7e8993]"
          }`}
        >
          Sesuaikan jumlah
        </button>
      </div>

      <form onSubmit={submit} className="mt-4 grid gap-4">
        <label>
          <span className="label">Lokasi</span>
          <select value={locationCode} onChange={(event) => changeLocation(event.target.value)} className="input" required>
            {locations.map((location) => (
              <option key={location.code} value={location.code}>
                {location.name} ({location.code})
              </option>
            ))}
          </select>
        </label>

        {mode === "in" ? (
          <div className={`grid gap-4 ${canViewCost ? "sm:grid-cols-2" : ""}`}>
            <label>
              <span className="label">Jumlah masuk</span>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(event) => setQuantity(Number(event.target.value))}
                className="input"
                required
              />
            </label>
            {canViewCost && (
              <label>
                <span className="label">Harga modal per {product.unit}</span>
                <input
                  type="number"
                  min={0}
                  value={unitCost}
                  onChange={(event) => setUnitCost(Number(event.target.value))}
                  className="input"
                  required
                />
              </label>
            )}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              <span className="label">Stok sistem</span>
              <input value={`${formatNumber(currentAt)} ${product.unit}`} readOnly className="input bg-[#f7f9fa] text-[#7d8991]" />
            </label>
            <label>
              <span className="label">Jumlah fisik</span>
              <input
                type="number"
                min={0}
                value={newQty}
                onChange={(event) => setNewQty(Number(event.target.value))}
                className="input"
                required
              />
            </label>
            <p className="sm:col-span-2 text-[11px] text-[#7e8993]">
              Selisih:{" "}
              <b className={difference > 0 ? "text-[#2f9b72]" : difference < 0 ? "text-[#d97163]" : "text-[#7e8993]"}>
                {difference > 0 ? "+" : ""}
                {formatNumber(difference)} {product.unit}
              </b>
            </p>
          </div>
        )}

        <label>
          <span className="label">Catatan</span>
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={mode === "in" ? "Contoh: pembelian supplier" : "Contoh: hasil hitung fisik"}
            className="input"
          />
        </label>

        <p className="rounded-lg bg-[#f6f8f9] p-3 text-[11px] leading-5 text-[#7a858d]">
          {mode === "in"
            ? canViewCost
              ? "Penambahan stok dicatat sebagai pembelian, sehingga harga modal rata-rata ikut diperbarui."
              : "Penambahan stok dicatat sebagai pembelian dan langsung menambah stok di lokasi yang dipilih."
            : "Penyesuaian dicatat sebagai Hitung Stok/koreksi, sehingga selisih stok punya jejak."}
        </p>

        {error && <p className="rounded-lg bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#e1e6e8] px-4 py-2.5 text-xs font-semibold">
            Batal
          </button>
          <button
            type="submit"
            disabled={saving || (mode === "adjust" && difference === 0)}
            className="rounded-xl bg-[#1f8f80] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? <Spinner label="Menyimpan..." /> : mode === "in" ? "Tambah stok" : "Simpan penyesuaian"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ManageProductModal({
  product,
  canManage = true,
  onClose,
  onAddStock,
  onStockOut,
  onMove,
  onEdit,
  onDelete,
  onPrintLabel,
}: {
  product: Product;
  canManage?: boolean;
  onClose: () => void;
  onAddStock: () => void;
  onStockOut: () => void;
  onMove: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onPrintLabel: () => void;
}) {
  const actions = [
    { icon: PackagePlus, title: "Tambah stok", detail: "Barang masuk atau pembelian", onClick: onAddStock },
    { icon: ArrowDownLeft, title: "Barang keluar", detail: "Terjual, rusak, atau hilang", onClick: onStockOut },
    { icon: Warehouse, title: "Pindahkan", detail: "Pindah rak atau gudang", onClick: onMove },
    { icon: Printer, title: "Cetak label", detail: "Barcode untuk rak atau barang", onClick: onPrintLabel },
    ...(canManage
      ? [
          { icon: Pencil, title: "Edit barang", detail: "Nama, kategori, harga, barcode", onClick: onEdit },
          { icon: Trash2, title: "Hapus barang", detail: "Arsipkan dari daftar", onClick: onDelete, danger: true },
        ]
      : []),
  ];

  return (
    <Modal
      title="Kelola barang"
      description={`${product.name} · stok ${formatNumber(product.stock)} ${product.unit}`}
      onClose={onClose}
      width="max-w-md"
    >
      <div className="mt-4 grid gap-2">
        {actions.map(({ icon: Icon, title, detail, onClick, danger }) => (
          <button
            key={title}
            type="button"
            onClick={onClick}
            className={`flex items-center gap-3 rounded-xl border p-3 text-left transition hover:bg-[#f8fafb] ${
              danger ? "border-[#f0d6d1]" : "border-[#eef0f2]"
            }`}
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                danger ? "bg-[#fff0ee] text-[#d97163]" : "bg-[#f1f7f6] text-[#328e82]"
              }`}
            >
              <Icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block text-xs font-semibold ${danger ? "text-[#c96c5e]" : ""}`}>{title}</span>
              <span className="mt-0.5 block text-[10px] text-[#8b959d]">{detail}</span>
            </span>
            <ChevronRight size={15} className="shrink-0 text-[#a0a8ae]" />
          </button>
        ))}
      </div>
      <p className="mt-3 rounded-lg bg-[#f8fafb] p-3 text-[10px] leading-4 text-[#7e8993]">
        Setiap perubahan stok tercatat di riwayat (pembelian atau koreksi). Hapus hanya mengarsipkan barang.
      </p>
    </Modal>
  );
}
