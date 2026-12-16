"use client";

import { AlertTriangle, Camera, CheckCircle2, FileText, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Location, Product, defaultLocationCode, formatRupiah } from "@/lib/ui";
import { EmptyState, PageHeading, Spinner } from "@/components/ui";

type ExtractedItem = {
  name?: string;
  quantity?: number;
  unit?: string;
  unitCost?: number;
  subtotal?: number;
  confidence?: number;
  warnings?: string[];
};

type ExtractedReceipt = {
  supplier?: string;
  date?: string;
  invoiceNo?: string;
  items?: ExtractedItem[];
  total?: number;
  computedTotal?: number;
  totalMismatch?: boolean;
};

const NEW_PRODUCT_VALUE = "__NEW__";

type DraftRow = {
  key: string;
  name: string;
  unit: string;
  productId: string;
  quantity: number;
  unitCost: number;
  confidence: number;
  warnings: string[];
};

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function matchProduct(name: string, products: Product[]) {
  const target = normalize(name);
  if (!target) return "";
  const exact = products.find((product) => normalize(product.name) === target);
  if (exact) return exact.id;
  const tokens = target.split(" ").filter((token) => token.length > 2);
  let best = { id: "", score: 0 };
  for (const product of products) {
    const candidate = normalize(`${product.name} ${product.sku}`);
    const score = tokens.reduce((sum, token) => sum + (candidate.includes(token) ? 1 : 0), 0);
    if (score > best.score) best = { id: product.id, score };
  }
  return best.score > 0 ? best.id : "";
}

function toDateInput(value?: string) {
  if (!value) return new Date().toISOString().slice(0, 10);
  const iso = new Date(value);
  if (!Number.isNaN(iso.getTime())) return iso.toISOString().slice(0, 10);
  const match = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (match) {
    const [, day, month, year] = match;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return new Date().toISOString().slice(0, 10);
}

/** Kompres gambar di browser (sisi terpanjang maks 1600 px, <= 1,4 MB) agar foto kamera HP langsung diterima. */
async function compressImageIfNeeded(selected: File): Promise<{ file: File; compressed: boolean }> {
  if (!selected.type.startsWith("image/") || selected.type === "image/heic" || selected.type === "image/heif") {
    return { file: selected, compressed: false };
  }
  if (selected.size <= 1_200_000) {
    return { file: selected, compressed: false };
  }

  const imageUrl = URL.createObjectURL(selected);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("IMAGE_LOAD_FAILED"));
      element.src = imageUrl;
    });

    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { file: selected, compressed: false };
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.82, 0.7, 0.58];
    for (const quality of qualities) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) continue;
      if (blob.size <= 1_450_000 || quality === qualities[qualities.length - 1]) {
        const baseName = selected.name.replace(/\.[^.]+$/, "") || "nota";
        return {
          file: new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }),
          compressed: true,
        };
      }
    }
    return { file: selected, compressed: false };
  } catch {
    return { file: selected, compressed: false };
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

function NumericCell({
  ariaLabel,
  value,
  min = 0,
  widthClass,
  onChange,
}: {
  ariaLabel: string;
  value: number;
  min?: number;
  widthClass: string;
  onChange: (next: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  return (
    <input
      aria-label={ariaLabel}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={focused ? draft : String(value)}
      onFocus={(event) => {
        setFocused(true);
        setDraft(String(value));
        event.currentTarget.select();
      }}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, "");
        setDraft(digits);
        if (digits !== "") onChange(Number(digits));
        else onChange(min);
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = draft === "" ? min : Math.max(min, Number(draft));
        setDraft(String(parsed));
        onChange(parsed);
      }}
      className={`input h-9 ${widthClass} text-right tabular-nums`}
    />
  );
}

export function ScanReceiptView({
  products,
  locations,
  onSaved,
  onManual,
  notify,
}: {
  products: Product[];
  locations: Location[];
  onSaved: () => Promise<void>;
  onManual: () => void;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [compressionNote, setCompressionNote] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [extracted, setExtracted] = useState<ExtractedReceipt | null>(null);
  const [supplier, setSupplier] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [locationCode, setLocationCode] = useState(defaultLocationCode(locations));
  const [rows, setRows] = useState<DraftRow[]>([]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const total = useMemo(() => rows.reduce((sum, row) => sum + row.quantity * row.unitCost, 0), [rows]);
  const warningCount = useMemo(() => rows.filter((row) => row.warnings.length > 0).length, [rows]);
  const receiptTotalDiff = useMemo(() => {
    if (!extracted?.total || extracted.total <= 0) return false;
    return Math.abs(total - extracted.total) > Math.max(500, Math.round(extracted.total * 0.01));
  }, [extracted, total]);

  function reset() {
    setFile(null);
    setCompressionNote("");
    setPreviewUrl("");
    setExtracted(null);
    setRows([]);
    setError("");
    setNotice("");
  }

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    if (!selected) return;
    setError("");
    setNotice("");
    setCompressionNote("");

    const originalKb = Math.round(selected.size / 1024);
    const { file: prepared, compressed } = await compressImageIfNeeded(selected);

    if (prepared.size > 1_500_000) {
      setError("Ukuran nota masih di atas 1,5 MB setelah kompresi. Coba ambil foto lebih dekat atau pakai PDF lebih kecil.");
      return;
    }

    if (compressed) {
      const nextKb = Math.round(prepared.size / 1024);
      setCompressionNote(`Foto dikompres otomatis (${originalKb} KB → ${nextKb} KB).`);
    }

    setFile(prepared);
    setPreviewUrl(prepared.type.startsWith("image/") ? URL.createObjectURL(prepared) : "");
    setExtracted(null);
    setRows([]);
  }

  async function extract() {
    if (!file) return;
    setExtracting(true);
    setError("");
    setNotice("");
    const form = new FormData();
    form.append("file", file);
    const response = await fetch("/api/ai/scan-receipt", { method: "POST", body: form });
    const body = await response.json().catch(() => null);
    setExtracting(false);
    if (!response.ok) {
      setError(body?.error ?? "Nota belum bisa dibaca.");
      return;
    }
    const data = (body?.extracted ?? {}) as ExtractedReceipt;
    const items = Array.isArray(data.items) ? data.items : [];
    const draft: DraftRow[] = items.map((item, index) => {
      const qty = Math.max(1, Math.round(Number(item.quantity ?? 1) || 1));
      const rawUnit = Math.max(0, Math.round(Number(item.unitCost ?? 0) || 0));
      const rawSub = Math.max(0, Math.round(Number(item.subtotal ?? 0) || 0));
      const unitCost = rawUnit > 0 ? rawUnit : rawSub > 0 ? Math.round(rawSub / qty) : 0;
      const matched = matchProduct(String(item.name ?? ""), products);

      return {
        key: `${index}-${crypto.randomUUID().slice(0, 6)}`,
        name: String(item.name ?? "Barang tanpa nama"),
        unit: String(item.unit ?? "pcs").trim() || "pcs",
        productId: matched || NEW_PRODUCT_VALUE,
        quantity: qty,
        unitCost,
        confidence: typeof item.confidence === "number" ? item.confidence : 0.9,
        warnings: Array.isArray(item.warnings) ? item.warnings : [],
      };
    });
    setExtracted(data);
    setRows(draft);
    setSupplier(String(data.supplier ?? ""));
    setInvoiceNo(String(data.invoiceNo ?? ""));
    setPurchaseDate(toDateInput(data.date));
    setNotice(
      draft.length
        ? "Dibaca AI — periksa nama barang, jumlah, dan harga sebelum menyimpan. Barang baru otomatis bisa dibuat saat disimpan."
        : "Nota terbaca, tetapi tidak ada item yang dikenali. Tambahkan baris manual di bawah atau foto ulang lebih jelas.",
    );
  }

  function addManualRow() {
    setRows((current) => [
      ...current,
      {
        key: `manual-${crypto.randomUUID().slice(0, 6)}`,
        name: "",
        unit: "pcs",
        productId: products[0]?.id ?? NEW_PRODUCT_VALUE,
        quantity: 1,
        unitCost: 0,
        confidence: 1,
        warnings: [],
      },
    ]);
  }

  function removeRow(key: string) {
    setRows((current) => current.filter((row) => row.key !== key));
  }

  async function save() {
    setError("");
    if (!rows.length) {
      setError("Tidak ada item untuk disimpan.");
      return;
    }
    const invalidNew = rows.filter((row) => row.productId === NEW_PRODUCT_VALUE && !row.name.trim());
    if (invalidNew.length) {
      setError("Isi nama barang untuk baris yang akan dibuat sebagai barang baru.");
      return;
    }
    const unmatched = rows.filter((row) => !row.productId);
    if (unmatched.length) {
      setError(`Pilih barang atau pilih "+ Buat barang baru" untuk: ${unmatched.map((row) => row.name || "baris kosong").join(", ")}.`);
      return;
    }

    setSaving(true);
    try {
      const resolvedItems: { productId: string; locationCode: string; quantity: number; unitCost: number }[] = [];
      let createdCount = 0;

      for (const row of rows) {
        let productId = row.productId;
        if (productId === NEW_PRODUCT_VALUE) {
          const createRes = await fetch("/api/products", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: row.name.trim(),
              unit: row.unit || "pcs",
              cost: row.unitCost,
              stock: 0,
              minStock: 0,
              locationCode,
            }),
          });
          const created = await createRes.json().catch(() => null);
          if (!createRes.ok || !created?.id) {
            setError(created?.error ?? `Gagal membuat barang baru "${row.name}". Cocokkan dengan barang yang sudah ada.`);
            setSaving(false);
            return;
          }
          productId = String(created.id);
          createdCount += 1;
        }
        resolvedItems.push({
          productId,
          locationCode,
          quantity: Math.max(1, Math.round(row.quantity)),
          unitCost: Math.max(0, Math.round(row.unitCost)),
        });
      }

      const response = await fetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purchaseDate,
          supplier: supplier.trim() || undefined,
          invoiceNo: invoiceNo.trim() || undefined,
          items: resolvedItems,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setError(body?.error ?? "Pembelian dari nota gagal disimpan.");
        return;
      }
      await onSaved();
      notify(
        "success",
        createdCount > 0
          ? `Pembelian disimpan & ${createdCount} barang baru berhasil ditambahkan.`
          : "Pembelian dari nota berhasil disimpan.",
      );
      reset();
    } catch {
      setError("Koneksi bermasalah saat menyimpan pembelian.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeading eyebrow="Foto nota menjadi data pembelian" title="Scan Nota" />

      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.4fr]">
        <section className="rounded-2xl border border-[#e6e9ed] bg-white p-5 md:p-6">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#20897b]">
            <Camera size={16} /> 1. Unggah nota
          </div>
          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#cfe6e1] bg-[#f5fbfa] px-5 py-10 text-center hover:bg-[#eef9f6]">
            <Upload className="text-[#2b9c8b]" size={26} />
            <p className="mt-3 text-sm font-bold">Pilih foto atau PDF nota</p>
            <p className="mt-1 text-[11px] text-[#8c999e]">Foto HP otomatis dikompres · JPG, PNG, WEBP, PDF</p>
            <input type="file" accept="image/*,application/pdf" onChange={handleFile} className="hidden" />
          </label>

          {file && (
            <div className="mt-4 rounded-xl border border-[#eef0f2] p-3">
              <div className="flex items-center gap-2 text-xs">
                <FileText size={16} className="text-[#20897b]" />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <button type="button" onClick={reset} className="text-[11px] font-semibold text-[#8b959d] hover:text-[#5f6c76]">
                  Ganti
                </button>
              </div>
              {compressionNote && <p className="mt-1.5 text-[10px] text-[#2b806f]">{compressionNote}</p>}
              {previewUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt="Pratinjau nota" className="mt-3 max-h-64 w-full rounded-lg object-contain" />
              )}
              <button
                type="button"
                onClick={extract}
                disabled={extracting}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1f8f80] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {extracting ? <Spinner label="Membaca nota..." /> : <><Sparkles size={15} /> Baca nota</>}
              </button>
            </div>
          )}

          <div className="mt-4 flex items-start gap-2 rounded-xl bg-[#fff9ec] p-3 text-[11px] leading-5 text-[#8a6a2f]">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            Foto nota tidak disimpan di server. Hasil AI selalu perlu Anda periksa sebelum menekan Simpan.
          </div>
        </section>

        <section className="rounded-2xl border border-[#e6e9ed] bg-white p-5 md:p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#20897b]">
              <CheckCircle2 size={16} /> 2. Periksa hasil
            </div>
            {extracted && (
              <span className="rounded-md bg-[#eef7f5] px-2 py-0.5 text-[10px] font-semibold text-[#2b806f]">
                Dibaca AI · mohon periksa
              </span>
            )}
          </div>

          {error && <p className="mt-4 rounded-xl bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}
          {notice && <p className="mt-4 rounded-xl bg-[#eef7f5] p-3 text-xs text-[#2b806f]">{notice}</p>}
          {(warningCount > 0 || receiptTotalDiff) && (
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#fff9ec] p-3 text-[11px] leading-5 text-[#8a6a2f]">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <div>
                {warningCount > 0 && <p>{warningCount} baris ditandai kuning karena keyakinan AI rendah atau perlu dicek ulang.</p>}
                {receiptTotalDiff && extracted?.total && (
                  <p>
                    Total hitung ({formatRupiah(total)}) berbeda dari total di nota ({formatRupiah(extracted.total)}). Periksa kembali jumlah & harga.
                  </p>
                )}
              </div>
            </div>
          )}

          {!extracted ? (
            <div className="mt-4">
              <EmptyState
                icon={<FileText size={22} />}
                title="Belum ada hasil"
                description="Unggah nota, lalu klik Baca nota. Kalau AI belum aktif, gunakan input pembelian manual."
                actionLabel="Input pembelian manual"
                onAction={onManual}
              />
            </div>
          ) : (
            <div className="mt-4 grid gap-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <label>
                  <span className="label">Pemasok</span>
                  <input value={supplier} onChange={(event) => setSupplier(event.target.value)} className="input" placeholder="Nama pemasok" />
                </label>
                <label>
                  <span className="label">Tanggal</span>
                  <input type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} className="input" />
                </label>
                <label>
                  <span className="label">Nomor nota</span>
                  <input value={invoiceNo} onChange={(event) => setInvoiceNo(event.target.value)} className="input" placeholder="Opsional" />
                </label>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#e8ebed]">
                <table className="w-full min-w-[660px] text-left">
                  <thead className="bg-[#f8fafb] text-[10px] uppercase tracking-[0.08em] text-[#9aa3aa]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Nama di nota</th>
                      <th className="px-3 py-2 font-semibold">Cocokkan barang</th>
                      <th className="px-3 py-2 text-right font-semibold">Qty</th>
                      <th className="px-3 py-2 text-right font-semibold">Harga</th>
                      <th className="px-2 py-2 text-center font-semibold">Hapus</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const hasWarning = row.warnings.length > 0;
                      return (
                        <tr key={row.key} className={`border-t border-[#f1f2f3] ${hasWarning ? "bg-[#fffcf2]" : ""}`}>
                          <td className="px-3 py-2 text-xs">
                            <input
                              aria-label="Nama barang di nota"
                              value={row.name}
                              onChange={(event) =>
                                setRows((current) =>
                                  current.map((entry) => (entry.key === row.key ? { ...entry, name: event.target.value } : entry)),
                                )
                              }
                              className="input h-9 min-w-[140px]"
                              placeholder="Nama barang"
                            />
                            {hasWarning && (
                              <p className="mt-1 text-[10px] leading-4 text-[#a0701e]">{row.warnings[0]}</p>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <select
                              aria-label={`Cocokkan ${row.name || "barang"}`}
                              value={row.productId}
                              onChange={(event) =>
                                setRows((current) =>
                                  current.map((entry) => (entry.key === row.key ? { ...entry, productId: event.target.value } : entry)),
                                )
                              }
                              className="input h-9 min-w-[175px]"
                            >
                              <option value={NEW_PRODUCT_VALUE}>+ Buat barang baru</option>
                              {products.map((product) => (
                                <option key={product.id} value={product.id}>
                                  {product.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <NumericCell
                              ariaLabel={`Jumlah ${row.name || "barang"}`}
                              min={1}
                              widthClass="w-20"
                              value={row.quantity}
                              onChange={(next) =>
                                setRows((current) =>
                                  current.map((entry) => (entry.key === row.key ? { ...entry, quantity: next } : entry)),
                                )
                              }
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <NumericCell
                              ariaLabel={`Harga ${row.name || "barang"}`}
                              min={0}
                              widthClass="w-28"
                              value={row.unitCost}
                              onChange={(next) =>
                                setRows((current) =>
                                  current.map((entry) => (entry.key === row.key ? { ...entry, unitCost: next } : entry)),
                                )
                              }
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <button
                              type="button"
                              aria-label={`Hapus baris ${row.name || "barang"}`}
                              onClick={() => removeRow(row.key)}
                              className="rounded-lg p-1.5 text-[#9aa3aa] hover:bg-[#fff0ee] hover:text-[#c96559]"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div>
                <button
                  type="button"
                  onClick={addManualRow}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6e5e2] px-3 py-1.5 text-[11px] font-semibold text-[#2b806f] hover:bg-[#f2faf8]"
                >
                  <Plus size={13} /> Tambah baris
                </button>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <label className="w-full sm:w-60">
                  <span className="label">Lokasi tujuan</span>
                  <select value={locationCode} onChange={(event) => setLocationCode(event.target.value)} className="input">
                    {locations.map((location) => (
                      <option key={location.code} value={location.code}>
                        {location.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="text-xs text-[#69757e] tabular-nums">
                  Total: <b className="text-sm text-[#27333c]">{formatRupiah(total)}</b>
                </p>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={reset} className="rounded-xl border border-[#e1e6e8] px-4 py-2.5 text-xs font-semibold">
                  Mulai ulang
                </button>
                <button
                  type="button"
                  onClick={save}
                  disabled={saving || !rows.length}
                  className="rounded-xl bg-[#1f8f80] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {saving ? <Spinner label="Menyimpan..." /> : "Simpan sebagai pembelian"}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
