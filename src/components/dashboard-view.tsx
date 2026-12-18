"use client";

import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ChevronRight,
  Circle,
  MapPin,
  PackagePlus,
  Plus,
  ScanLine,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { DashboardSummary, Product, formatNumber, formatRupiah } from "@/lib/ui";
import { ProductTable } from "@/components/product-table";

export function DashboardView({
  summary,
  products,
  onAdd,
  onAi,
  onScan,
  onNavigate,
  onManage,
  simpleMode = false,
  canViewCost = true,
}: {
  summary: DashboardSummary;
  products: Product[];
  simpleMode?: boolean;
  canViewCost?: boolean;
  onAdd: () => void;
  onAi: () => void;
  onScan?: () => void;
  onNavigate: (page: "barang" | "pembelian" | "stock-count") => void;
  onManage: (product: Product) => void;
}) {
  const firstName = summary.user.name.split(/\s+/)[0] || "Pengguna";
  const attention = products.filter((product) => product.status !== "Aman").slice(0, simpleMode ? 5 : 4);
  const categories = summary.categories.slice(0, 6);
  const maxUnits = Math.max(1, ...categories.map((category) => category.units));
  const safeCount = products.filter((product) => product.status === "Aman").length;
  const barTones = ["var(--wd-teal)", "var(--wd-coral)", "var(--wd-ochre)", "var(--wd-ink)", "var(--wd-teal)", "var(--wd-coral)"];

  if (simpleMode) {
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-extrabold tracking-[-0.04em]">Stok hari ini</h1>
            <p className="mt-0.5 text-xs text-[#8b959d]">
              {summary.productCount} barang · {formatNumber(summary.totalUnits)} unit di {summary.locationCount} lokasi
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canViewCost && (
              <button type="button" className="wd-primary" onClick={onAdd}>
                <Plus size={15} /> Tambah barang
              </button>
            )}
            {canViewCost && (
              <button type="button" className="wd-secondary" onClick={() => onNavigate("pembelian")}>
                <PackagePlus size={15} /> Catat beli
              </button>
            )}
            {onScan && (
              <button type="button" className="wd-secondary" onClick={onScan}>
                <ScanLine size={15} /> Scan
              </button>
            )}
            <button type="button" className="wd-secondary" onClick={onAi}>
              <Sparkles size={15} /> Asisten
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate("barang")}
            className="wd-panel text-left transition hover:border-[#b7dcd5]"
          >
            <span className="text-[11px] font-semibold text-[#8b959d]">Total barang</span>
            <strong className="mt-1.5 block text-2xl font-extrabold tracking-[-0.04em] tabular-nums">
              {summary.productCount}
            </strong>
            <span className="mt-1 block text-[11px] text-[#69757e]">{formatNumber(summary.totalUnits)} unit tersimpan</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("barang")}
            className="wd-panel text-left transition"
            style={
              summary.lowStock > 0
                ? {
                    background: "color-mix(in srgb, var(--wd-coral) 10%, var(--wd-card))",
                    borderColor: "color-mix(in srgb, var(--wd-coral) 36%, transparent)",
                  }
                : {
                    background: "color-mix(in srgb, var(--wd-teal) 10%, var(--wd-card))",
                    borderColor: "color-mix(in srgb, var(--wd-teal) 32%, transparent)",
                  }
            }
          >
            <span className="text-[11px] font-semibold text-[#8b959d]">Perlu perhatian</span>
            <strong
              className="mt-1.5 block text-2xl font-extrabold tracking-[-0.04em] tabular-nums"
              style={{ color: summary.lowStock > 0 ? "var(--wd-coral)" : "var(--wd-teal)" }}
            >
              {summary.lowStock > 0 ? `${summary.lowStock} barang` : "Semua aman"}
            </strong>
            <span className="mt-1 block text-[11px] text-[#69757e]">
              {summary.lowStock > 0 ? "Stok menipis atau habis" : "Tidak ada stok menipis"}
            </span>
          </button>

          <div className="wd-panel">
            <span className="text-[11px] font-semibold text-[#8b959d]">
              {canViewCost ? "Nilai persediaan" : "Lokasi aktif"}
            </span>
            <strong className="mt-1.5 block truncate text-2xl font-extrabold tracking-[-0.04em] tabular-nums">
              {canViewCost ? formatRupiah(summary.inventoryValue) : `${summary.locationCount} lokasi`}
            </strong>
            <span className="mt-1 block text-[11px] text-[#69757e]">
              {canViewCost ? "Estimasi modal stok aktif" : "Rak dan gudang terisi"}
            </span>
          </div>
        </div>

        {attention.length > 0 && (
          <section className="wd-panel mt-3 border-[#f2d6d0]">
            <div className="wd-panel-head">
              <div>
                <h2>Segera cek ({summary.lowStock})</h2>
                <p>Barang menipis atau habis</p>
              </div>
              <button type="button" onClick={() => onNavigate("barang")} className="text-[11px] font-bold text-[#20897b]">
                Semua <ChevronRight className="inline" size={13} />
              </button>
            </div>
            <div className="space-y-2">
              {attention.map((product) => (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#eef0f2] bg-[#f8fafb] px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{product.name}</p>
                    <p className="mt-0.5 truncate text-[11px] text-[#69757e]">
                      <b className={product.status === "Habis" ? "text-[#d96f61]" : "text-[#c48624]"}>
                        {product.stock} {product.unit}
                      </b>
                      {" · "}
                      {product.locations.filter((l) => l.quantity > 0).map((l) => l.name).join(", ") || "Belum ditempatkan"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onManage(product)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#dce4e7] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#27333c] hover:bg-[#eef7f5]"
                  >
                    <Settings2 size={13} /> Kelola
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="wd-panel mt-3">
          <div className="wd-panel-head">
            <div>
              <h2>Daftar stok</h2>
              <p>Ketuk Kelola untuk ubah stok, pindah rak, atau edit barang</p>
            </div>
            <button type="button" onClick={() => onNavigate("barang")} className="text-[11px] font-bold text-[#20897b]">
              Lihat semua <ChevronRight className="inline" size={13} />
            </button>
          </div>
          {products.length === 0 ? (
            <p className="rounded-xl bg-[#f8fafb] px-4 py-8 text-center text-xs text-[#8b959d]">
              Belum ada barang. Klik <b>Tambah barang</b> di atas untuk mulai.
            </p>
          ) : (
            <ProductTable products={products.slice(0, 8)} onManage={onManage} canViewCost={canViewCost} simpleMode />
          )}
        </section>
      </>
    );
  }

  return (
    <>
      <div className="wd-view-head">
        <div>
          <p>Selamat datang kembali, {firstName}</p>
          <h1>Ringkasan</h1>
          <p className="mt-2">Kondisi stok hari ini, diambil langsung dari catatan gudang Anda.</p>
        </div>
        <div className="wd-view-actions">
          <button type="button" className="wd-secondary" onClick={onAi}>
            <Sparkles /> Asisten
          </button>
          {canViewCost && (
            <button type="button" className="wd-primary" onClick={onAdd}>
              <Plus /> Tambah barang
            </button>
          )}
        </div>
      </div>

      <OnboardingCard
        productCount={products.length}
        totalUnits={summary.totalUnits}
        onAdd={onAdd}
        onNavigate={() => onNavigate("barang")}
      />

      <div className="grid gap-3 xl:grid-cols-[1.02fr_1fr]">
        <section className="wd-panel flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[13px] font-bold">{canViewCost ? "Nilai persediaan" : "Stok tersimpan"}</h2>
                <p className="mt-1 text-[11px] text-[#8b959d]">
                  {canViewCost ? "Harga modal rata-rata seluruh barang" : "Total unit di seluruh lokasi"}
                </p>
              </div>
              <span className="rounded-md bg-[#f8fafb] px-2 py-1 text-[10px] font-extrabold tracking-wide">
                {canViewCost ? "IDR" : "UNIT"}
              </span>
            </div>
            <p className="mt-4 text-[clamp(30px,4vw,54px)] font-extrabold leading-none tracking-[-0.075em]">
              {canViewCost ? formatRupiah(summary.inventoryValue) : formatNumber(summary.totalUnits)}
            </p>
            <p className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-[#8b959d]">
              <span className="inline-flex items-center gap-1 rounded-md bg-[#e8f6f3] px-1.5 py-1 font-bold text-[#2c8e7a]">
                <PackagePlus size={11} /> {formatNumber(summary.totalUnits)} unit
              </span>
              tersimpan di {summary.locationCount} lokasi aktif
            </p>
          </div>

          <div className={`mt-5 grid gap-2 ${simpleMode ? "grid-cols-1" : "grid-cols-2"}`}>
            <button type="button" className="wd-primary" onClick={() => onNavigate("barang")}>
              Lihat barang <ArrowRight />
            </button>
            {!simpleMode && (
              <button type="button" className="wd-secondary" onClick={() => onNavigate("stock-count")}>
                Hitung Stok
              </button>
            )}
          </div>

          <div className="mt-4 flex rounded-xl bg-[#f8fafb] px-1 py-2">
            {[
              ["Kategori", String(summary.categories.length)],
              ["Aman", String(safeCount)],
              ["Lokasi", String(summary.locationCount)],
            ].map(([label, value], index) => (
              <div key={label} className={`min-w-0 flex-1 px-3 ${index > 0 ? "border-l border-[#eef0f2]" : ""}`}>
                <span className="block text-[9px] text-[#8b959d]">{label}</span>
                <strong className="mt-1 block text-[12px] font-extrabold">{value}</strong>
              </div>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-2 gap-3">
          <SummaryCard
            label="Total unit stok"
            value={formatNumber(summary.totalUnits)}
            helper={`${summary.locationCount} lokasi terisi`}
            icon={<PackagePlus />}
            tone="teal"
          />
          <SummaryCard
            label="Jenis barang"
            value={String(summary.productCount)}
            helper={`${summary.categories.length} kategori`}
            icon={<Boxes />}
          />
          <SummaryCard
            label="Lokasi aktif"
            value={String(summary.locationCount)}
            helper="rak dan gudang"
            icon={<MapPin />}
          />
          <SummaryCard
            label="Perlu perhatian"
            value={String(summary.lowStock)}
            helper="menipis atau habis"
            icon={<AlertTriangle />}
            tone="coral"
          />
        </div>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[1.55fr_1fr]">
        <section className="wd-panel">
          <div className="wd-panel-head">
            <div>
              <h2>Stok per kategori</h2>
              <p>Jumlah unit di seluruh lokasi</p>
            </div>
            <button type="button" onClick={() => onNavigate("barang")} className="text-[11px] font-bold text-[#20897b]">
              Lihat barang <ChevronRight className="inline" size={13} />
            </button>
          </div>

          {categories.length === 0 ? (
            <p className="rounded-xl bg-[#f8fafb] px-4 py-10 text-center text-xs text-[#8b959d]">
              Belum ada barang untuk ditampilkan.
            </p>
          ) : (
            <>
              <div className="flex h-[168px] items-end gap-2 sm:gap-3">
                {categories.map((category, index) => (
                  <div key={category.name} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                    <span className="text-[10px] font-bold text-[#8b959d] opacity-0 transition group-hover:opacity-100">
                      {formatNumber(category.units)}
                    </span>
                    <div className="flex w-full flex-1 items-end">
                      <div
                        className="w-full rounded-t-[6px] transition-[height] duration-500"
                        style={{
                          height: `${Math.max(category.units > 0 ? 4 : 2, Math.round((category.units / maxUnits) * 100))}%`,
                          background: barTones[index % barTones.length],
                          opacity: category.units > 0 ? 1 : 0.25,
                        }}
                        title={`${category.name}: ${formatNumber(category.units)} unit`}
                      />
                    </div>
                    <span className="w-full truncate text-center text-[9px] text-[#8b959d]">{category.name}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-[#eef0f2] pt-3">
                <span className="flex items-center gap-2 text-[11px] text-[#8b959d]">
                  <span className="h-2 w-2 rounded-full bg-[#2a9d8f]" /> {formatNumber(summary.totalUnits)} unit terdata
                </span>
                <span className="text-[11px] font-semibold text-[#8b959d]">{categories.length} kategori</span>
              </div>
            </>
          )}
        </section>

        <section className="wd-panel">
          <div className="wd-panel-head">
            <div>
              <h2>Perlu perhatian</h2>
              <p>Segera periksa barang berikut</p>
            </div>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#f8fafb] text-[#8b959d]">
              <AlertTriangle size={14} />
            </span>
          </div>

          {attention.length === 0 ? (
            <div className="rounded-xl border border-[#cce8e1] bg-[#f4fbf9] px-4 py-8 text-center">
              <p className="text-xs font-semibold text-[#2b806f]">Semua stok dalam kondisi aman.</p>
              <p className="mt-1 text-[11px] text-[#7a9a93]">Tidak ada barang menipis atau habis.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {attention.map((product) => (
                <div key={product.id} className="flex items-center gap-3 rounded-xl border border-[#eef0f2] bg-[#f8fafb] p-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      product.status === "Habis" ? "bg-[#fff0ee] text-[#df7566]" : "bg-[#fff5e3] text-[#d99532]"
                    }`}
                  >
                    <AlertTriangle size={15} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{product.name}</p>
                    <p className="mt-1 truncate text-[10px] text-[#8b959d]">
                      {product.locations.filter((location) => location.quantity > 0).map((location) => location.name).join(", ") ||
                        "Belum ditempatkan"}{" "}
                      · {product.stock} {product.unit}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-1 text-[9px] font-bold ${
                      product.status === "Habis" ? "bg-[#fff0ee] text-[#d96f61]" : "bg-[#fff5e3] text-[#c48624]"
                    }`}
                  >
                    {product.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => onNavigate("barang")}
            className="mt-3 w-full rounded-xl border border-[#e4e8ea] py-2.5 text-[11px] font-semibold text-[#69757e] hover:bg-[#f8fafb]"
          >
            Lihat semua perhatian
          </button>
        </section>
      </div>

      <section className="wd-panel mt-3">
        <div className="wd-panel-head">
          <div>
            <h2>Barang terbaru</h2>
            <p>Barang yang terakhir ditambahkan atau diperbarui</p>
          </div>
          <button type="button" onClick={() => onNavigate("barang")} className="text-[11px] font-bold text-[#20897b]">
            Lihat semua <ChevronRight className="inline" size={13} />
          </button>
        </div>
        {products.length === 0 ? (
          <p className="rounded-xl bg-[#f8fafb] px-4 py-10 text-center text-xs text-[#8b959d]">
            Belum ada barang. Tambahkan barang pertama untuk mulai memantau stok.
          </p>
        ) : (
          <ProductTable products={products.slice(0, 5)} onManage={onManage} canViewCost={canViewCost} />
        )}
      </section>
    </>
  );
}

function SummaryCard({
  label,
  value,
  helper,
  icon,
  tone,
}: {
  label: string;
  value: string;
  helper: string;
  icon: React.ReactNode;
  tone?: "teal" | "coral";
}) {
  const surface =
    tone === "teal"
      ? {
          background: "radial-gradient(ellipse at 5% -20%, #3a9381, transparent 68%), linear-gradient(145deg, #1e7461, #08443a)",
          borderColor: "rgb(196 248 231 / 55%)",
          color: "#fff",
        }
      : tone === "coral"
        ? {
            background: "color-mix(in srgb, var(--wd-coral) 14%, var(--wd-surface))",
            borderColor: "color-mix(in srgb, var(--wd-coral) 38%, transparent)",
            color: "var(--wd-coral)",
          }
        : { background: "var(--wd-card)", color: "var(--wd-ink)" };

  return (
    <article
      className="flex min-h-[118px] flex-col justify-between rounded-2xl border border-[#e6e9ed] p-3.5"
      style={surface}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
        <span>{label}</span>
        <span
          className="grid h-7 w-7 place-items-center rounded-[10px]"
          style={{ background: tone === "teal" ? "rgb(235 255 247 / 16%)" : "var(--wd-inner)" }}
        >
          {icon}
        </span>
      </div>
      <div>
        <strong className="block text-[clamp(20px,2.1vw,31px)] font-extrabold leading-none tracking-[-0.05em]">{value}</strong>
        <span className={`mt-2 block text-[10px] font-semibold ${tone === "teal" ? "text-white/70" : "text-[#8b959d]"}`}>
          {helper}
        </span>
      </div>
    </article>
  );
}


function OnboardingCard({
  productCount,
  totalUnits,
  onAdd,
  onNavigate,
}: {
  productCount: number;
  totalUnits: number;
  onAdd: () => void;
  onNavigate: () => void;
}) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Preferensi dismiss hanya di perangkat ini.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDismissed(window.localStorage.getItem("wd-onboarding-dismissed") === "1");
  }, []);

  if (dismissed || (productCount > 0 && totalUnits > 0)) return null;

  const steps = [
    { done: productCount > 0, title: "Tambah barang", detail: "Ketik, scan barcode, atau impor.", action: onAdd, actionLabel: "Tambah" },
    { done: totalUnits > 0, title: "Isi stok", detail: "Catat stok awal atau pembelian.", action: onNavigate, actionLabel: "Buka" },
  ];
  const completed = steps.filter((step) => step.done).length;

  return (
    <section className="wd-panel mb-3 border-[#cfe6e1]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#2b806f]">Mulai dari sini</p>
          <h2 className="mt-1 text-sm font-bold">Siapkan inventaris dalam 2 langkah</h2>
          <p className="mt-1 text-[11px] leading-5 text-[#7d685b]">
            {completed} dari 2 selesai. Setelah itu dashboard akan menampilkan ringkasan stok Anda.
          </p>
        </div>
        <button
          type="button"
          aria-label="Tutup panduan"
          onClick={() => {
            window.localStorage.setItem("wd-onboarding-dismissed", "1");
            setDismissed(true);
          }}
          className="rounded-lg p-1 text-[#9aa3aa] hover:bg-[#f8fafb]"
        >
          <X size={16} />
        </button>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {steps.map((step) => (
          <div
            key={step.title}
            className={`flex items-center gap-3 rounded-xl border p-3 ${
              step.done ? "border-[#cfe6e1] bg-[#f4fbf9]" : "border-[#eef0f2] bg-white/60"
            }`}
          >
            {step.done ? (
              <CheckCircle2 size={18} className="shrink-0 text-[#2c8e7a]" />
            ) : (
              <Circle size={18} className="shrink-0 text-[#b3bac0]" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold">{step.title}</p>
              <p className="mt-0.5 text-[10px] text-[#8b959d]">{step.detail}</p>
            </div>
            {!step.done && (
              <button
                type="button"
                onClick={step.action}
                className="shrink-0 rounded-lg border border-[#e1e6e8] bg-white px-3 py-1.5 text-[10px] font-semibold text-[#1f8f80]"
              >
                {step.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
