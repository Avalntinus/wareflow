"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Boxes,
  ClipboardCheck,
  Download,
  FileBarChart,
  Search,
} from "lucide-react";
import { Location, formatNumber } from "@/lib/ui";
import { EmptyState, PageHeading } from "@/components/ui";

type MovementGroup = "all" | "in" | "out" | "move" | "adjust";
type Mode = "list" | "products";
type Sort = "active" | "name" | "in" | "out";

type MovementRow = {
  id: string;
  type: string;
  quantity: number;
  reason: string | null;
  createdAt: string;
  product: { name: string; sku: string | null; unit: string };
  location: { name: string; code: string };
  fromLocation: { name: string; code: string } | null;
  user: { name: string } | null;
};

type Report = {
  totals: { masuk: number; keluar: number; pindah: number; koreksi: number };
  total: number;
  shown: number;
  rows: MovementRow[];
};

type ProductSummary = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  stock: number;
  masuk: number;
  keluar: number;
  pindah: number;
  koreksi: number;
  net: number;
  count: number;
};

type ProductReport = {
  items: ProductSummary[];
  totals: { products: number; masuk: number; keluar: number; net: number };
};

const TYPE_LABEL: Record<string, string> = {
  SALDO_AWAL: "Stok awal",
  MASUK: "Masuk",
  KELUAR: "Keluar",
  PINDAH_KELUAR: "Pindah keluar",
  PINDAH_MASUK: "Pindah masuk",
  KOREKSI: "Koreksi",
};

const TYPE_TONE: Record<string, string> = {
  SALDO_AWAL: "bg-[#eef2f5] text-[#5f6c76]",
  MASUK: "bg-[#e8f6f3] text-[#2c8e7a]",
  KELUAR: "bg-[#fff0ee] text-[#c06a5c]",
  PINDAH_KELUAR: "bg-[#fff6e8] text-[#9a6a08]",
  PINDAH_MASUK: "bg-[#fff6e8] text-[#9a6a08]",
  KOREKSI: "bg-[#f1f0fb] text-[#6d63a8]",
};

const GROUPS: { key: MovementGroup; label: string }[] = [
  { key: "all", label: "Semua" },
  { key: "in", label: "Masuk" },
  { key: "out", label: "Keluar" },
  { key: "move", label: "Pindah" },
  { key: "adjust", label: "Koreksi" },
];

const dateTime = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function toDateInput(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function locationText(row: MovementRow) {
  if (row.type === "PINDAH_MASUK" && row.fromLocation) return `${row.fromLocation.name} → ${row.location.name}`;
  if (row.type === "PINDAH_KELUAR") return `${row.location.name} → keluar`;
  return row.location.name;
}

function signed(value: number) {
  return value > 0 ? `+${formatNumber(value)}` : formatNumber(value);
}

export function ReportsView({ locations }: { locations: Location[] }) {
  const today = useMemo(() => new Date(), []);
  const [from, setFrom] = useState(() => toDateInput(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000)));
  const [to, setTo] = useState(() => toDateInput(today));
  const [group, setGroup] = useState<MovementGroup>("all");
  const [locationCode, setLocationCode] = useState("");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("list");
  const [sort, setSort] = useState<Sort>("active");
  const [report, setReport] = useState<Report | null>(null);
  const [productReport, setProductReport] = useState<ProductReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const queryString = useMemo(() => {
    if (!from || !to) return "";
    const start = new Date(`${from}T00:00:00`);
    const end = new Date(`${to}T23:59:59.999`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return "";
    const params = new URLSearchParams({
      from: start.toISOString(),
      to: end.toISOString(),
      type: group,
      location: locationCode,
      q: query.trim(),
    });
    return params.toString();
  }, [from, to, group, locationCode, query]);

  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!queryString) {
        setError("Tanggal mulai harus sebelum tanggal akhir.");
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const endpoint = mode === "list" ? "/api/reports/movements" : "/api/reports/products";
        const response = await fetch(`${endpoint}?${queryString}`, { signal });
        if (!response.ok) throw new Error("FAILED");
        if (mode === "list") {
          setReport((await response.json()) as Report);
        } else {
          setProductReport((await response.json()) as ProductReport);
        }
        setError("");
      } catch (caught) {
        if ((caught as Error).name === "AbortError") return;
        setError("Laporan gagal dimuat. Coba lagi.");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    [queryString, mode],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [load]);

  function preset(days: number) {
    const end = new Date();
    setFrom(toDateInput(new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000)));
    setTo(toDateInput(end));
  }

  function thisMonth() {
    const now = new Date();
    setFrom(toDateInput(new Date(now.getFullYear(), now.getMonth(), 1)));
    setTo(toDateInput(now));
  }

  function switchMode(next: Mode) {
    if (next === mode) return;
    setMode(next);
    setLoading(true);
  }

  const sortedProducts = useMemo(() => {
    const items = [...(productReport?.items ?? [])];
    if (sort === "name") items.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === "in") items.sort((a, b) => b.masuk - a.masuk || a.name.localeCompare(b.name));
    else if (sort === "out") items.sort((a, b) => b.keluar - a.keluar || a.name.localeCompare(b.name));
    else items.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return items;
  }, [productReport, sort]);

  const cards =
    mode === "list"
      ? [
          { label: "Barang masuk", suffix: "unit", value: report?.totals.masuk ?? 0, icon: ArrowDownToLine, tone: "bg-[#e8f6f3] text-[#2c8e7a]" },
          { label: "Barang keluar", suffix: "unit", value: report?.totals.keluar ?? 0, icon: ArrowUpFromLine, tone: "bg-[#fff0ee] text-[#c06a5c]" },
          { label: "Dipindahkan", suffix: "unit", value: report?.totals.pindah ?? 0, icon: ArrowLeftRight, tone: "bg-[#fff6e8] text-[#9a6a08]" },
          { label: "Selisih koreksi", suffix: "unit", value: report?.totals.koreksi ?? 0, icon: ClipboardCheck, tone: "bg-[#f1f0fb] text-[#6d63a8]" },
        ]
      : [
          { label: "Barang bergerak", suffix: "barang", value: productReport?.totals.products ?? 0, icon: Boxes, tone: "bg-[#eef2f5] text-[#5f6c76]" },
          { label: "Total masuk", suffix: "unit", value: productReport?.totals.masuk ?? 0, icon: ArrowDownToLine, tone: "bg-[#e8f6f3] text-[#2c8e7a]" },
          { label: "Total keluar", suffix: "unit", value: productReport?.totals.keluar ?? 0, icon: ArrowUpFromLine, tone: "bg-[#fff0ee] text-[#c06a5c]" },
          { label: "Selisih bersih", suffix: "unit", value: productReport?.totals.net ?? 0, icon: ArrowLeftRight, tone: "bg-[#fff6e8] text-[#9a6a08]" },
        ];

  const exportReady = mode === "list" ? (report?.total ?? 0) > 0 : (productReport?.items.length ?? 0) > 0;
  const exportHref =
    queryString && exportReady
      ? `${mode === "list" ? "/api/reports/movements/export" : "/api/reports/products/export"}?${queryString}`
      : undefined;

  return (
    <>
      <PageHeading
        eyebrow="Riwayat pergerakan barang"
        title="Laporan mutasi"
        action={
          <a
            href={exportHref}
            aria-disabled={!exportHref}
            className={`wd-secondary ${!exportHref ? "pointer-events-none opacity-40" : ""}`}
          >
            <Download size={15} /> Ekspor CSV
          </a>
        }
      />

      <section className="rounded-2xl border border-[#e6e9ed] bg-white p-4 md:p-5">
        <div className="mb-4 inline-flex rounded-xl border border-[#e5e9eb] bg-[#f8fafb] p-1">
          {(
            [
              ["list", "Semua mutasi"],
              ["products", "Ringkasan per barang"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => switchMode(key)}
              aria-pressed={mode === key}
              className={`rounded-lg px-3 py-2 text-[11px] transition ${
                mode === key ? "bg-white font-semibold text-[#1f8f80] shadow-sm" : "text-[#7e8993] hover:text-[#27333c]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1.2fr]">
            <label>
              <span className="label">Dari tanggal</span>
              <input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} className="input" />
            </label>
            <label>
              <span className="label">Sampai tanggal</span>
              <input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} className="input" />
            </label>
            <label>
              <span className="label">Cari barang</span>
              <span className="relative block">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#98a2aa]" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Nama atau SKU"
                  className="input pl-10"
                />
              </span>
            </label>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <button type="button" onClick={() => preset(7)} className="rounded-lg border border-[#e1e6e8] px-3 py-2 text-[11px] font-semibold text-[#5f6c76] hover:bg-[#f8fafb]">
              7 hari
            </button>
            <button type="button" onClick={() => preset(30)} className="rounded-lg border border-[#e1e6e8] px-3 py-2 text-[11px] font-semibold text-[#5f6c76] hover:bg-[#f8fafb]">
              30 hari
            </button>
            <button type="button" onClick={thisMonth} className="rounded-lg border border-[#e1e6e8] px-3 py-2 text-[11px] font-semibold text-[#5f6c76] hover:bg-[#f8fafb]">
              Bulan ini
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {GROUPS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setGroup(item.key)}
              aria-pressed={group === item.key}
              className={`rounded-lg px-3 py-1.5 text-[11px] transition ${
                group === item.key
                  ? "bg-[#1f8f80] font-semibold text-white"
                  : "border border-[#e5e9eb] bg-[#f8fafb] text-[#7e8993] hover:bg-[#fff9f3]"
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="ml-auto flex flex-wrap items-center gap-3">
            {mode === "products" && (
              <label className="flex items-center gap-2 text-[10px] text-[#8b959d]">
                Urutkan
                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value as Sort)}
                  className="rounded-lg border border-[#dfe4e7] bg-white px-2 py-1.5 text-[11px] text-[#27333c]"
                >
                  <option value="active">Paling aktif</option>
                  <option value="name">Nama A–Z</option>
                  <option value="in">Masuk terbanyak</option>
                  <option value="out">Keluar terbanyak</option>
                </select>
              </label>
            )}
            <label className="flex items-center gap-2 text-[10px] text-[#8b959d]">
              Lokasi
              <select
                value={locationCode}
                onChange={(event) => setLocationCode(event.target.value)}
                className="rounded-lg border border-[#dfe4e7] bg-white px-2 py-1.5 text-[11px] text-[#27333c]"
              >
                <option value="">Semua lokasi</option>
                {locations.map((location) => (
                  <option key={location.id} value={location.code}>
                    {location.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </section>

      <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-2xl border border-[#e6e9ed] bg-white p-4">
              <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${card.tone}`}>
                <Icon size={15} />
              </span>
              <p className="mt-2.5 text-lg font-bold leading-none">{formatNumber(card.value)}</p>
              <p className="mt-1 text-[10px] text-[#8b959d]">
                {card.label} ({card.suffix})
              </p>
            </div>
          );
        })}
      </div>

      <section className="mt-4 rounded-2xl border border-[#e6e9ed] bg-white p-4 md:p-5">
        {error && <p className="mb-4 rounded-xl bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}
        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="h-12 animate-pulse rounded-xl bg-[#f8fafb]" />
            ))}
          </div>
        ) : mode === "list" ? (
          !report || report.rows.length === 0 ? (
            <EmptyState
              icon={<FileBarChart size={22} />}
              title="Belum ada mutasi"
              description="Tidak ada barang masuk, keluar, pindah, atau koreksi pada rentang tanggal dan filter ini."
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#eef0f2] text-[10px] uppercase tracking-wide text-[#8b959d]">
                      <th className="px-2 py-2 font-semibold">Tanggal</th>
                      <th className="px-2 py-2 font-semibold">Barang</th>
                      <th className="px-2 py-2 font-semibold">Jenis</th>
                      <th className="px-2 py-2 text-right font-semibold">Jumlah</th>
                      <th className="px-2 py-2 font-semibold">Lokasi</th>
                      <th className="px-2 py-2 font-semibold">Oleh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f3f5f6]">
                    {report.rows.map((row) => (
                      <tr key={row.id} className="align-top">
                        <td className="whitespace-nowrap px-2 py-3 text-[11px] text-[#7e8993]">{dateTime.format(new Date(row.createdAt))}</td>
                        <td className="px-2 py-3">
                          <p className="font-semibold text-[#27333c]">{row.product.name}</p>
                          <p className="text-[10px] text-[#9aa3aa]">{row.product.sku || "Tanpa SKU"}</p>
                        </td>
                        <td className="px-2 py-3">
                          <span className={`inline-block rounded-md px-2 py-0.5 text-[9px] font-bold ${TYPE_TONE[row.type] ?? "bg-[#f8fafb] text-[#7e8993]"}`}>
                            {TYPE_LABEL[row.type] ?? row.type}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-3 text-right font-semibold">
                          {formatNumber(row.quantity)} <span className="text-[10px] font-normal text-[#8b959d]">{row.product.unit}</span>
                        </td>
                        <td className="px-2 py-3 text-[11px] text-[#5f6c76]">{locationText(row)}</td>
                        <td className="px-2 py-3 text-[11px] text-[#7e8993]">{row.user?.name ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid gap-2 md:hidden">
                {report.rows.map((row) => (
                  <div key={row.id} className="rounded-xl border border-[#eef0f2] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">{row.product.name}</p>
                        <p className="mt-0.5 text-[10px] text-[#8b959d]">
                          {dateTime.format(new Date(row.createdAt))} · {locationText(row)}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-bold ${TYPE_TONE[row.type] ?? ""}`}>
                        {TYPE_LABEL[row.type] ?? row.type}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="text-[#7e8993]">{row.user?.name ?? "—"}</span>
                      <span className="font-bold">
                        {formatNumber(row.quantity)} <span className="text-[10px] font-normal text-[#8b959d]">{row.product.unit}</span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <p className="mt-3 text-[10px] text-[#9aa3aa]">
                {report.total > report.shown
                  ? `Menampilkan ${report.shown} dari ${report.total} mutasi terbaru. Persempit tanggal atau filter untuk melihat sisanya.`
                  : `${report.total} mutasi ditemukan.`}
              </p>
            </>
          )
        ) : !productReport || productReport.items.length === 0 ? (
          <EmptyState
            icon={<Boxes size={22} />}
            title="Belum ada mutasi barang"
            description="Tidak ada pergerakan barang pada rentang tanggal dan filter ini."
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#eef0f2] text-[10px] uppercase tracking-wide text-[#8b959d]">
                    <th className="px-2 py-2 font-semibold">Barang</th>
                    <th className="px-2 py-2 text-right font-semibold">Masuk</th>
                    <th className="px-2 py-2 text-right font-semibold">Keluar</th>
                    <th className="px-2 py-2 text-right font-semibold">Pindah</th>
                    <th className="px-2 py-2 text-right font-semibold">Koreksi</th>
                    <th className="px-2 py-2 text-right font-semibold">Selisih</th>
                    <th className="px-2 py-2 text-right font-semibold">Stok kini</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f3f5f6]">
                  {sortedProducts.map((item) => (
                    <tr key={item.id}>
                      <td className="px-2 py-3">
                        <p className="font-semibold text-[#27333c]">{item.name}</p>
                        <p className="text-[10px] text-[#9aa3aa]">
                          {item.sku || "Tanpa SKU"} · {item.count} aktivitas
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-2 py-3 text-right font-semibold text-[#2c8e7a]">
                        {formatNumber(item.masuk)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-3 text-right font-semibold text-[#c06a5c]">
                        {formatNumber(item.keluar)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-3 text-right text-[#9a6a08]">{formatNumber(item.pindah)}</td>
                      <td className="whitespace-nowrap px-2 py-3 text-right text-[#6d63a8]">{signed(item.koreksi)}</td>
                      <td className="whitespace-nowrap px-2 py-3 text-right font-bold">{signed(item.net)}</td>
                      <td className="whitespace-nowrap px-2 py-3 text-right text-[#5f6c76]">
                        {formatNumber(item.stock)} <span className="text-[10px] text-[#9aa3aa]">{item.unit}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-2 md:hidden">
              {sortedProducts.map((item) => (
                <div key={item.id} className="rounded-xl border border-[#eef0f2] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{item.name}</p>
                      <p className="mt-0.5 text-[10px] text-[#8b959d]">
                        {item.sku || "Tanpa SKU"} · {item.count} aktivitas
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md bg-[#f8fafb] px-2 py-0.5 text-[10px] font-semibold text-[#5f6c76]">
                      {formatNumber(item.stock)} {item.unit}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[10px]">
                    <div className="rounded-lg bg-[#f4fbf9] px-2 py-1.5">
                      <p className="font-bold text-[#2c8e7a]">{formatNumber(item.masuk)}</p>
                      <p className="mt-0.5 text-[9px] text-[#8b959d]">Masuk</p>
                    </div>
                    <div className="rounded-lg bg-[#fff7f5] px-2 py-1.5">
                      <p className="font-bold text-[#c06a5c]">{formatNumber(item.keluar)}</p>
                      <p className="mt-0.5 text-[9px] text-[#8b959d]">Keluar</p>
                    </div>
                    <div className="rounded-lg bg-[#f8fafb] px-2 py-1.5">
                      <p className="font-bold">{signed(item.net)}</p>
                      <p className="mt-0.5 text-[9px] text-[#8b959d]">Selisih</p>
                    </div>
                  </div>
                  {(item.pindah !== 0 || item.koreksi !== 0) && (
                    <p className="mt-1.5 text-[9px] text-[#9aa3aa]">
                      Pindah {formatNumber(item.pindah)} · Koreksi {signed(item.koreksi)} {item.unit}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <p className="mt-3 text-[10px] text-[#9aa3aa]">
              {productReport.items.length} barang memiliki mutasi pada rentang ini. Selisih = masuk − keluar + koreksi
              (pindah tidak mengubah total).
            </p>
          </>
        )}
      </section>
    </>
  );
}
