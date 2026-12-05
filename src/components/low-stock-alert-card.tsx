"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, Mail, Save, Send } from "lucide-react";
import { Spinner } from "@/components/ui";

type Settings = {
  enabled: boolean;
  email: string;
  ownerEmail: string;
  lastSentAt: string | null;
  lowStockCount: number;
  emailConfigured: boolean;
};

const formatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function LowStockAlertCard({ notify }: { notify: (kind: "success" | "error", message: string) => void }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/notifications");
    if (!response.ok) {
      setError("Notifikasi gagal dimuat.");
      return;
    }
    const data = (await response.json()) as Settings;
    setSettings(data);
    setEmail(data.email);
    setError("");
  }, []);

  useEffect(() => {
    // Initial fetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function patch(body: { enabled?: boolean; email?: string }) {
    setSaving(true);
    const response = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    setSaving(false);
    if (!response.ok) {
      setError(data?.error ?? "Pengaturan gagal disimpan.");
      return false;
    }
    setSettings((current) => (current ? { ...current, ...data } : current));
    setError("");
    return true;
  }

  async function toggle() {
    if (!settings) return;
    const next = !settings.enabled;
    const ok = await patch({ enabled: next });
    if (ok) notify("success", next ? "Pengingat stok menipis diaktifkan." : "Pengingat stok menipis dimatikan.");
  }

  async function saveEmail(event: React.FormEvent) {
    event.preventDefault();
    const ok = await patch({ email: email.trim() });
    if (ok) notify("success", "Email penerima pengingat disimpan.");
  }

  async function sendTest() {
    setSending(true);
    const response = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "test" }),
    });
    const data = await response.json().catch(() => null);
    setSending(false);
    if (!response.ok) {
      notify("error", data?.error ?? "Contoh email gagal dikirim.");
      return;
    }
    notify("success", `Contoh email dikirim ke ${data.to}.`);
  }

  const activeEmail = email.trim() || settings?.ownerEmail || "-";

  return (
    <section className="rounded-2xl border border-[#e6e9ed] bg-white p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold">
            <BellRing size={17} className="text-[#20897b]" /> Notifikasi stok menipis
          </div>
          <p className="mt-2 max-w-md text-[11px] leading-5 text-[#69757e]">
            Kirim email pengingat sekali sehari saat stok barang menyentuh batas minimum. Batas diatur per barang
            lewat <b>Kelola → Edit barang</b>.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings?.enabled ?? false}
          aria-label="Aktifkan pengingat stok menipis"
          onClick={() => void toggle()}
          disabled={!settings || saving}
          className={`relative mt-1 h-6 w-11 shrink-0 rounded-full transition disabled:opacity-40 ${
            settings?.enabled ? "bg-[#1f8f80]" : "bg-[#dfe4e7]"
          }`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
              settings?.enabled ? "left-[22px]" : "left-0.5"
            }`}
          />
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
        <span
          className={`rounded-lg px-2.5 py-1.5 font-semibold ${
            settings && settings.lowStockCount > 0 ? "bg-[#fff6e8] text-[#9a6a08]" : "bg-[#effaf7] text-[#247e70]"
          }`}
        >
          {settings ? (settings.lowStockCount > 0 ? `${settings.lowStockCount} barang perlu perhatian` : "Semua stok aman") : "Memuat..."}
        </span>
        <span className="rounded-lg bg-[#f8fafb] px-2.5 py-1.5 text-[#7e8993]">
          Terakhir dikirim: {settings?.lastSentAt ? formatter.format(new Date(settings.lastSentAt)) : "belum pernah"}
        </span>
      </div>

      <form onSubmit={saveEmail} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">Email penerima pengingat</span>
          <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#98a2aa]" />
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={settings?.ownerEmail || "email penerima"}
            className="input pl-10"
          />
        </label>
        <button
          type="submit"
          disabled={saving || !settings || email.trim() === settings.email}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1f8f80] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40"
        >
          {saving ? <Spinner /> : <Save size={15} />} Simpan email
        </button>
      </form>

      <p className="mt-2 text-[10px] leading-4 text-[#8b959d]">
        Kosongkan email untuk memakai email pemilik ruang kerja{settings?.ownerEmail ? ` (${settings.ownerEmail})` : ""}.
        Pengingat dikirim ke <b className="text-[#5f6c76]">{activeEmail}</b>.
      </p>

      {!settings?.emailConfigured && (
        <p className="mt-3 rounded-lg bg-[#fff6e8] p-3 text-[11px] leading-5 text-[#9a6a08]">
          Email server belum diatur, jadi pengingat belum bisa dikirim. Hubungi admin untuk mengatur Brevo.
        </p>
      )}
      {error && <p className="mt-3 rounded-lg bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}

      <button
        type="button"
        onClick={() => void sendTest()}
        disabled={sending || !settings?.emailConfigured}
        className="mt-3 flex items-center gap-1.5 rounded-xl border border-[#e4e8ea] px-3.5 py-2 text-[11px] font-semibold text-[#5f6c76] hover:bg-[#f8fafb] disabled:opacity-40"
      >
        {sending ? <Spinner /> : <Send size={14} />} Kirim contoh email
      </button>
    </section>
  );
}
