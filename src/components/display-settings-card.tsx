"use client";

import { useSyncExternalStore } from "react";
import { ALargeSmall, Image as ImageIcon, Monitor } from "lucide-react";
import {
  getDisplay,
  getDisplaySnapshot,
  subscribeDisplay,
  updateDisplay,
  type BackgroundStyle,
  type DisplayMode,
  type TextSize,
} from "@/lib/display-store";

function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled = false,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex gap-1 rounded-xl bg-[#f8fafb] p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={`flex-1 rounded-lg px-3 py-2 text-[11px] font-semibold transition disabled:opacity-40 ${
            value === option.value ? "bg-white text-[#1f8f80] shadow-sm" : "text-[#7e8993]"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function DisplaySettingsCard() {
  useSyncExternalStore(subscribeDisplay, getDisplaySnapshot, () => "full:normal:photo");
  const display = getDisplay();
  const simple = display.mode === "simple";

  return (
    <section className="rounded-2xl border border-[#e6e9ed] bg-white p-5 md:p-6">
      <div className="flex items-center gap-2 text-sm font-bold">
        <Monitor size={17} className="text-[#20897b]" /> Tampilan
      </div>
      <p className="mt-2 text-[11px] leading-5 text-[#69757e]">
        Sesuaikan tampilan di perangkat ini. Pengaturan disimpan di browser dan tidak mengubah data.
      </p>

      <div className="mt-4 grid gap-4">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#4a3c34]">
            <Monitor size={13} /> Mode
          </div>
          <Segmented<DisplayMode>
            value={display.mode}
            options={[
              { value: "full", label: "Lengkap" },
              { value: "simple", label: "Sederhana" },
            ]}
            onChange={(mode) => updateDisplay({ mode })}
          />
          <p className="mt-1.5 text-[10px] leading-4 text-[#8b959d]">
            {simple
              ? "Tampilan ringkas langsung ke poin: aksi cepat, stok menipis, lokasi barang, tanpa grafik & menu lanjutan."
              : "Semua menu dan grafik tampil, termasuk Impor, Hitung Stok, Scan Nota, dan Laporan."}
          </p>
        </div>

        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#4a3c34]">
            <ALargeSmall size={13} /> Ukuran teks
          </div>
          <Segmented<TextSize>
            value={display.textSize}
            options={[
              { value: "normal", label: "Normal" },
              { value: "large", label: "Besar" },
            ]}
            onChange={(textSize) => updateDisplay({ textSize })}
          />
          {simple && (
            <p className="mt-1.5 text-[10px] leading-4 text-[#8b959d]">
              Otomatis beralih ke Besar saat masuk Mode Sederhana (tetap bisa diubah manual).
            </p>
          )}
        </div>

        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#4a3c34]">
            <ImageIcon size={13} /> Latar
          </div>
          <Segmented<BackgroundStyle>
            value={display.background}
            options={[
              { value: "photo", label: "Foto" },
              { value: "plain", label: "Polos" },
            ]}
            onChange={(background) => updateDisplay({ background })}
            disabled={simple}
          />
          <p className="mt-1.5 text-[10px] leading-4 text-[#8b959d]">
            {simple ? "Mode sederhana selalu memakai latar polos." : "Pilih polos jika foto terasa mengganggu."}
          </p>
        </div>
      </div>
    </section>
  );
}
