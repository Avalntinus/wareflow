"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Save, ShieldCheck, Sparkles, Trash2, Zap } from "lucide-react";
import { Spinner } from "@/components/ui";
import { apiKeyKind, isPlausibleApiKey, normalizeApiKey } from "@/lib/ai/key-format";
import { AI_MODELS, DEFAULT_AI_MODEL } from "@/lib/ai/models";

type AiStatus = {
  configured: boolean;
  source: "workspace" | "server" | "none";
  model: string;
  keyHint: string | null;
  serverFallback: boolean;
  personalKeyEnabled: boolean;
};

export function AiSettingsCard({ notify }: { notify: (kind: "success" | "error", message: string) => void }) {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(DEFAULT_AI_MODEL);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState("");
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/account/ai");
    if (!response.ok) return;
    const data = (await response.json()) as AiStatus;
    setStatus(data);
    if (data.model) setModel(data.model);
  }, []);

  useEffect(() => {
    // Initial fetch for this card only.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const normalizedKey = normalizeApiKey(apiKey);
  const keyKind = apiKeyKind(normalizedKey);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setTestResult(null);
    if (!isPlausibleApiKey(normalizedKey)) {
      setError("API key terlihat tidak lengkap. Salin ulang dari Google AI Studio (tanpa spasi).");
      return;
    }
    setSaving(true);
    const response = await fetch("/api/account/ai", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: normalizedKey, model: model || DEFAULT_AI_MODEL }),
    });
    const body = await response.json().catch(() => null);
    setSaving(false);
    if (!response.ok) {
      setError(body?.error ?? "Key AI gagal disimpan.");
      return;
    }
    setApiKey("");
    setStatus(body as AiStatus);
    notify("success", "Key AI pribadi disimpan (terenkripsi).");
  }

  async function test() {
    setTesting(true);
    setTestResult(null);
    const response = await fetch("/api/account/ai/test", { method: "POST" });
    const body = await response.json().catch(() => null);
    setTesting(false);
    if (body?.ok) {
      setTestResult({ ok: true, message: `Koneksi berhasil (${body.model ?? model}).` });
    } else {
      setTestResult({ ok: false, message: body?.error ?? "Tes koneksi gagal." });
    }
  }

  async function remove() {
    if (!window.confirm("Hapus key AI pribadi? AI akan memakai key server (jika ada) atau mode kata kunci.")) return;
    const response = await fetch("/api/account/ai", { method: "DELETE" });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      notify("error", body?.error ?? "Key AI gagal dihapus.");
      return;
    }
    setStatus(body as AiStatus);
    setTestResult(null);
    notify("success", "Key AI pribadi dihapus.");
  }

  const personal = status?.source === "workspace";
  const sourceLabel = personal
    ? `Key pribadi aktif ${status?.keyHint ?? ""}`
    : status?.source === "server"
      ? "Memakai key server"
      : "Belum aktif";

  return (
    <section className="rounded-2xl border border-[#e6e9ed] bg-white p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Sparkles size={17} className="text-[#20897b]" /> AI (Gemini)
        </div>
        <span
          className={`rounded-md px-2 py-1 text-[10px] font-bold ${
            personal
              ? "bg-[#e8f6f3] text-[#2c8e7a]"
              : status?.source === "server"
                ? "bg-[#fff5e3] text-[#c48624]"
                : "bg-[#f8fafb] text-[#7e8993]"
          }`}
        >
          {sourceLabel}
        </span>
      </div>

      <p className="mt-2 text-[11px] leading-5 text-[#69757e]">
        Tanya Stok dan Scan Nota memakai Gemini. Pasang API key Anda sendiri supaya biaya pemakaian masuk ke akun
        Google Anda. Key disimpan terenkripsi di server dan tidak pernah ditampilkan lagi.
      </p>

      {status?.source === "server" && (
        <p className="mt-3 rounded-xl bg-[#f8fafb] p-3 text-[11px] leading-5 text-[#7e8993]">
          Saat ini memakai key server. Anda bisa memasang key sendiri agar kuota dan biaya terpisah.
        </p>
      )}

      {status && !status.personalKeyEnabled && (
        <p className="mt-3 rounded-xl bg-[#fff5e3] p-3 text-[11px] leading-5 text-[#8a6a2f]">
          Fitur key pribadi belum diaktifkan admin: server belum mengatur <b>AI_KEY_SECRET</b>. Hubungi pemilik
          workspace.
        </p>
      )}

      <form onSubmit={save} className="mt-4 grid gap-3">
        <label>
          <span className="label">API key Gemini</span>
          <div className="relative">
            <KeyRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#98a2aa]" />
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={personal ? "Isi key baru untuk mengganti" : "AIza... atau AQ.Ab..."}
              autoComplete="off"
              spellCheck={false}
              disabled={!status?.personalKeyEnabled}
              className="input pl-10"
            />
          </div>
          <span className="mt-1 block text-[10px] leading-4 text-[#8b959d]">
            Buat key di{" "}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="font-semibold text-[#20897b] underline">
              aistudio.google.com/apikey
            </a>
            . Jangan bagikan key ini.
          </span>
          {keyKind === "auth" && (
            <span className="mt-1 block text-[10px] font-semibold text-[#2b806f]">
              Terdeteksi auth key baru (AQ.Ab...). Format ini didukung.
            </span>
          )}
          {keyKind === "standard" && (
            <span className="mt-1 block text-[10px] font-semibold text-[#c48624]">
              Key AIza (standard) bisa ditolak Gemini. Kalau Tes koneksi gagal, buat key baru berformat AQ. di AI
              Studio.
            </span>
          )}
        </label>

        <label>
          <span className="label">Model</span>
          <select
            value={model}
            onChange={(event) => setModel(event.target.value)}
            disabled={!status?.personalKeyEnabled}
            className="input"
          >
            {AI_MODELS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
            {!AI_MODELS.some((item) => item.id === model) && <option value={model}>{model}</option>}
          </select>
          <span className="mt-1 block text-[10px] leading-4 text-[#8b959d]">
            {AI_MODELS.find((item) => item.id === model)?.note ?? "Model kustom."} Untuk paket gratis, pilih
            Flash-Lite.
          </span>
        </label>

        {error && <p className="rounded-lg bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}
        {testResult && (
          <p className={`rounded-lg p-3 text-xs ${testResult.ok ? "bg-[#eef7f5] text-[#2b806f]" : "bg-[#fff0ee] text-[#c96c5e]"}`}>
            {testResult.message}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={saving || !status?.personalKeyEnabled}
            className="flex items-center gap-2 rounded-xl bg-[#1f8f80] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40"
          >
            {saving ? <Spinner /> : <Save size={15} />} Simpan key
          </button>
          <button
            type="button"
            onClick={test}
            disabled={testing || !status?.configured}
            className="flex items-center gap-2 rounded-xl border border-[#e1e6e8] px-4 py-2.5 text-xs font-semibold text-[#5f6c76] disabled:opacity-40"
          >
            {testing ? <Spinner /> : <Zap size={15} />} Tes koneksi
          </button>
          {personal && (
            <button
              type="button"
              onClick={remove}
              className="flex items-center gap-2 rounded-xl border border-[#f0d6d1] px-4 py-2.5 text-xs font-semibold text-[#c96c5e]"
            >
              <Trash2 size={15} /> Hapus key
            </button>
          )}
        </div>
      </form>

      <div className="mt-4 flex items-start gap-2 rounded-xl bg-[#f8fafb] p-3 text-[10px] leading-5 text-[#7e8993]">
        <ShieldCheck size={14} className="mt-0.5 shrink-0" />
        <span>
          Key hanya dipakai server untuk permintaan AI atas nama akun Anda. Jika key bocor, hapus di sini lalu buat
          key baru di Google AI Studio.
        </span>
      </div>
    </section>
  );
}
