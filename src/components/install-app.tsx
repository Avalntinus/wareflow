"use client";

import { useSyncExternalStore } from "react";
import { CheckCircle2, Download, Share, Smartphone } from "lucide-react";
import {
  getInstallState,
  getInstallVersion,
  installApp,
  subscribeInstall,
} from "@/lib/install-store";

function useInstall() {
  // Store global menangkap beforeinstallprompt sejak aplikasi dimuat, jadi
  // tombol tetap muncul walau kartu/menu baru dibuka belakangan.
  useSyncExternalStore(subscribeInstall, getInstallVersion, () => 0);
  const { promptEvent, installed, isIos } = getInstallState();
  return { promptEvent, installed, isIos, install: installApp };
}

export function InstallAppCard() {
  const { promptEvent, installed, isIos, install } = useInstall();

  return (
    <section className="rounded-2xl border border-[#e6e9ed] bg-white p-5 md:p-6">
      <div className="flex items-center gap-2 text-sm font-bold">
        <Smartphone size={17} className="text-[#20897b]" /> Aplikasi di HP
      </div>
      <p className="mt-2 text-[11px] leading-5 text-[#69757e]">
        Pasang Wareflow di layar utama. Setelah terpasang, aplikasi terbuka tanpa address bar dan terasa seperti aplikasi
        biasa.
      </p>

      {installed ? (
        <p className="mt-4 flex items-center gap-2 rounded-xl bg-[#eef7f5] p-3 text-[11px] font-semibold text-[#2b806f]">
          <CheckCircle2 size={15} /> Sudah terpasang di perangkat ini.
        </p>
      ) : promptEvent ? (
        <button
          type="button"
          onClick={() => void install()}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1f8f80] px-4 py-3 text-xs font-semibold text-white"
        >
          <Download size={15} /> Pasang aplikasi
        </button>
      ) : isIos ? (
        <div className="mt-4 rounded-xl bg-[#f8fafb] p-3 text-[11px] leading-5 text-[#4a3c34]">
          <p className="font-semibold">Di iPhone/iPad:</p>
          <p className="mt-1">
            Buka halaman ini di Safari, ketuk tombol <Share size={13} className="inline align-[-2px]" /> <b>Bagikan</b>,
            lalu pilih <b>Tambah ke Layar Utama</b>.
          </p>
        </div>
      ) : (
        <div className="mt-4 rounded-xl bg-[#f8fafb] p-3 text-[11px] leading-5 text-[#4a3c34]">
          <p className="font-semibold">Di Android/desktop:</p>
          <p className="mt-1">
            Buka di Chrome atau Edge, lalu pilih menu browser → <b>Pasang aplikasi</b> (di desktop bisa lewat ikon
            install di address bar).
          </p>
        </div>
      )}

      <p className="mt-3 text-[10px] leading-4 text-[#8b959d]">
        Butuh koneksi untuk memuat data terbaru. Saat offline, aplikasi menampilkan halaman pemberitahuan.
      </p>
    </section>
  );
}

export function InstallAppMenuItem() {
  const { promptEvent, installed, install } = useInstall();
  if (installed || !promptEvent) return null;
  return (
    <button type="button" className="wd-menu-item" onClick={() => void install()}>
      <Download /> Pasang aplikasi
    </button>
  );
}
