"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, Send, Smartphone } from "lucide-react";
import { Spinner } from "@/components/ui";

type Status = {
  configured: boolean;
  publicKey: string;
  subscribed: boolean;
  devices: number;
};

function urlBase64ToUint8Array(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function PushNotificationsCard({ notify }: { notify: (kind: "success" | "error", message: string) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [mounted, setMounted] = useState(false);
  const [supported, setSupported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/push");
    if (!response.ok) {
      setError("Status notifikasi gagal dimuat.");
      return;
    }
    setStatus((await response.json()) as Status);
    setError("");
  }, []);

  useEffect(() => {
    // Cek dukungan browser setelah komponen terpasang agar tidak hydration mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
    setSupported("serviceWorker" in navigator && "PushManager" in window && "Notification" in window);
    void load();
  }, [load]);

  async function enable() {
    if (!status) return;
    setError("");
    if (Notification.permission === "denied") {
      setError("Izin notifikasi diblokir. Buka pengaturan situs di browser, izinkan notifikasi, lalu coba lagi.");
      return;
    }
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setError("Izin notifikasi belum diberikan.");
        return;
      }
      const registration =
        (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(status.publicKey),
        }));

      const response = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setError(body?.error ?? "Notifikasi gagal diaktifkan.");
        return;
      }
      await load();
      notify("success", "Notifikasi HP aktif di perangkat ini.");
    } catch {
      setError("Perangkat ini belum bisa menerima notifikasi. Coba Chrome/Edge terbaru, atau pasang Wareflow ke layar utama.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setError("");
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      await load();
      notify("success", "Notifikasi HP dimatikan di perangkat ini.");
    } catch {
      setError("Notifikasi gagal dimatikan. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setTesting(true);
    const response = await fetch("/api/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "test" }),
    });
    const body = await response.json().catch(() => null);
    setTesting(false);
    if (!response.ok) {
      setError(body?.error ?? "Contoh notifikasi gagal dikirim.");
      return;
    }
    notify("success", "Contoh notifikasi dikirim ke perangkat ini.");
  }

  const showIosTip = mounted && isIos() && !isStandalone();

  return (
    <section className="rounded-2xl border border-[#e6e9ed] bg-white p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold">
            <Smartphone size={17} className="text-[#20897b]" /> Notifikasi di HP
          </div>
          <p className="mt-2 max-w-md text-[11px] leading-5 text-[#69757e]">
            Terima pemberitahuan langsung di perangkat saat stok barang menyentuh batas minimum — tanpa harus membuka
            aplikasi.
          </p>
        </div>
        {status && (
          <span
            className={`mt-1 shrink-0 rounded-md px-2 py-1 text-[9px] font-bold ${
              status.subscribed ? "bg-[#e8f6f3] text-[#2c8e7a]" : "bg-[#f8fafb] text-[#7e8993]"
            }`}
          >
            {status.subscribed ? "Aktif" : "Belum aktif"}
          </span>
        )}
      </div>

      {!mounted ? (
        <div className="mt-4 h-10 animate-pulse rounded-xl bg-[#f8fafb]" />
      ) : !supported ? (
        <p className="mt-4 rounded-lg bg-[#fff6e8] p-3 text-[11px] leading-5 text-[#9a6a08]">
          Browser ini belum mendukung notifikasi HP. Gunakan Chrome/Edge terbaru di Android atau desktop, atau pasang
          Wareflow ke layar utama di iPhone (iOS 16.4+).
        </p>
      ) : !status ? (
        <p className="mt-4 text-[11px] text-[#8b959d]">Memuat status notifikasi…</p>
      ) : !status.configured ? (
        <p className="mt-4 rounded-lg bg-[#fff6e8] p-3 text-[11px] leading-5 text-[#9a6a08]">
          Notifikasi HP belum diatur di server. Hubungi admin.
        </p>
      ) : (
        <>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            {status.subscribed ? (
              <>
                <button
                  type="button"
                  onClick={() => void disable()}
                  disabled={busy}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#f0d6d1] px-4 py-2.5 text-xs font-semibold text-[#c96c5e] disabled:opacity-50"
                >
                  {busy ? <Spinner /> : <BellRing size={15} />} Matikan di perangkat ini
                </button>
                <button
                  type="button"
                  onClick={() => void sendTest()}
                  disabled={testing}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#e4e8ea] px-4 py-2.5 text-xs font-semibold text-[#5f6c76] disabled:opacity-50"
                >
                  {testing ? <Spinner /> : <Send size={14} />} Kirim contoh notifikasi
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void enable()}
                disabled={busy}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1f8f80] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busy ? <Spinner /> : <BellRing size={15} />} Aktifkan di perangkat ini
              </button>
            )}
          </div>
          <p className="mt-2 text-[10px] leading-4 text-[#8b959d]">
            {status.devices > 0
              ? `Terdaftar di ${status.devices} perangkat. Notifikasi hanya untuk perangkat yang mengizinkannya.`
              : "Belum ada perangkat terdaftar."}
          </p>
        </>
      )}

      {showIosTip && (
        <p className="mt-3 rounded-lg bg-[#f8fafb] p-3 text-[10px] leading-4 text-[#7e8993]">
          Di iPhone/iPad, pasang Wareflow ke <b>Layar Utama</b> lewat menu Bagikan, buka dari ikon tersebut, lalu
          aktifkan notifikasi di sini.
        </p>
      )}
      {error && <p className="mt-3 rounded-lg bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}
    </section>
  );
}
