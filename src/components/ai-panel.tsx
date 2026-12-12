"use client";

import { ArrowUpRight, Play, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AiCard } from "@/lib/ui";

type AssistantAction = {
  intent: string;
  args: Record<string, unknown>;
  summary: string;
  details: string[];
};

type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  cards?: AiCard[];
  fallback?: boolean;
  aiError?: string | null;
  error?: boolean;
  action?: AssistantAction | null;
  actionState?: "pending" | "running" | "done";
  actionResult?: string;
  actionError?: boolean;
};

const suggestions = ["Kabel HDMI ada di mana?", "Tambah barang Lampu LED 5 pcs", "Kategorikan barang otomatis"];

type AiStatus = {
  configured: boolean;
  source: "workspace" | "server" | "none";
  model: string;
  personalKeyEnabled: boolean;
};

export function AiPanel({
  onClose,
  onDataChanged,
  onOpenSettings,
  canManage = true,
}: {
  onClose: () => void;
  onDataChanged?: () => void | Promise<void>;
  onOpenSettings?: () => void;
  canManage?: boolean;
}) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "greeting",
      role: "assistant",
      text: canManage
        ? "Halo 👋 Saya bisa mencari barang, menambah barang, mengeluarkan atau menambah stok, mengubah harga, dan mengelompokkan kategori otomatis. Untuk perubahan data, saya akan minta konfirmasi dulu."
        : "Halo 👋 Saya bisa mencari barang serta menambah atau mengurangi stok. Untuk perubahan data, saya akan minta konfirmasi dulu.",
    },
  ]);
  const [loading, setLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const runningActions = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    fetch("/api/account/ai")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && data) setAiStatus(data as AiStatus);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function ask(value: string) {
    const text = value.trim();
    if (!text || loading) return;
    setQuestion("");
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: "user", text }]);
    setLoading(true);
    try {
      const response = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setMessages((current) => [
          ...current,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            text: body?.error ?? "Pertanyaan gagal diproses. Coba lagi.",
            error: true,
          },
        ]);
        return;
      }
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: body.reply ?? body.answer ?? "Permintaan diproses.",
          cards: Array.isArray(body.cards) ? body.cards : [],
          fallback: Boolean(body.fallback),
          aiError: body.aiError ?? null,
          action: body.action ?? null,
          actionState: "pending",
        },
      ]);
    } catch {
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: "Koneksi bermasalah. Periksa jaringan lalu coba lagi.",
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }


  async function runAction(id: string, action: AssistantAction) {
    // Cegah klik ganda yang bisa mengeksekusi aksi dua kali.
    if (runningActions.current.has(id)) return;
    runningActions.current.add(id);
    setMessages((current) =>
      current.map((message) =>
        message.id === id ? { ...message, actionState: "running", actionResult: undefined, actionError: false } : message,
      ),
    );
    try {
      const response = await fetch("/api/ai/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: action.intent, args: action.args }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setMessages((current) =>
          current.map((message) =>
            message.id === id
              ? { ...message, actionState: "pending", actionResult: body?.error ?? "Aksi gagal dijalankan.", actionError: true }
              : message,
          ),
        );
        return;
      }
      setMessages((current) =>
        current.map((message) =>
          message.id === id
            ? { ...message, actionState: "done", actionResult: body?.message ?? "Selesai.", actionError: false }
            : message,
        ),
      );
      await onDataChanged?.();
    } catch {
      setMessages((current) =>
        current.map((message) =>
          message.id === id ? { ...message, actionState: "pending", actionResult: "Koneksi bermasalah.", actionError: true } : message,
        ),
      );
    } finally {
      runningActions.current.delete(id);
    }
  }

  function cancelAction(id: string) {
    setMessages((current) => current.map((message) => (message.id === id ? { ...message, action: null } : message)));
  }

  return (
    <div className="wd-overlay fixed inset-0 z-50 flex justify-end backdrop-blur-[2px]">
      <button type="button" aria-label="Tutup Asisten Wareflow" onClick={onClose} className="flex-1 cursor-default" />
      <div role="dialog" aria-modal="true" aria-label="Asisten Wareflow" className="flex h-full w-full max-w-[440px] flex-col wd-sheet border-l border-[#e6e9ed] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e8ebed] px-5 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e4f5f1] text-[#208a7b]">
              <Sparkles size={17} />
            </div>
            <div>
              <h2 className="text-sm font-bold">Asisten Wareflow</h2>
              <p className="text-[10px] text-[#89939c]">Cari, ubah, dan atur stok</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {aiStatus && (
              <span
                title={aiStatus.configured ? `Model: ${aiStatus.model}` : "Belum ada key Gemini"}
                className={`rounded-md px-2 py-1 text-[9px] font-bold ${
                  aiStatus.configured ? "bg-[#e8f6f3] text-[#2c8e7a]" : "bg-[#fff5e3] text-[#c48624]"
                }`}
              >
                {aiStatus.source === "none" ? "Mode lokal" : aiStatus.source === "workspace" ? "Gemini · key Anda" : "Gemini"}
              </span>
            )}
            <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1 text-[#8e989f] hover:bg-[#f4f6f7]">
              <X size={18} />
            </button>
          </div>
        </div>

        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
          {aiStatus && !aiStatus.configured && (
            <div className="rounded-xl bg-[#fff9ec] p-3 text-[10px] leading-4 text-[#8a6a2f]">
              {canManage
                ? "Belum terhubung ke Gemini. Perintah lokal tetap jalan; untuk jawaban AI penuh, pasang key Gemini."
                : "Belum terhubung ke Gemini. Perintah lokal tetap jalan; minta pemilik memasang key AI."}
              {canManage && onOpenSettings && (
                <button type="button" onClick={onOpenSettings} className="ml-1 font-bold underline">
                  Hubungkan
                </button>
              )}
            </div>
          )}
          {messages.map((message) =>
            message.role === "assistant" ? (
              <div key={message.id} className="flex gap-2">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e4f5f1] text-[#208a7b]">
                  <Sparkles size={13} />
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    className={`rounded-2xl rounded-tl-sm p-3 text-xs leading-5 ${
                      message.error ? "bg-[#fff5f3] text-[#a45b4f]" : "bg-[#f2faf8] text-[#466b64]"
                    }`}
                  >
                    {message.text}
                  </div>
                  {message.fallback && !message.error && (
                    <p className="mt-1.5 text-[9px] leading-4 text-[#a0a8ae]">
                      {message.aiError === "unavailable"
                        ? "Model AI sedang sibuk — jawaban dari pencarian kata kunci. Coba lagi atau pilih Flash-Lite di Pengaturan."
                        : message.aiError === "unauthorized"
                          ? "Key AI ditolak — periksa Pengaturan → AI."
                          : message.aiError === "quota"
                            ? "Kuota AI habis — jawaban dari pencarian kata kunci."
                            : "Mode pencarian kata kunci"}
                    </p>
                  )}
                  {message.action && (
                    <div className="mt-2 rounded-xl border border-[#cfe6e1] bg-white p-3">
                      <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#2b806f]">
                        {message.actionState === "done" ? "Aksi selesai" : "Perlu konfirmasi"}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-[#294c46]">{message.action.summary}</p>
                      <ul className="mt-2 space-y-1 text-[10px] leading-4 text-[#5c7772]">
                        {message.action.details.map((detail) => (
                          <li key={detail}>• {detail}</li>
                        ))}
                      </ul>
                      {message.actionResult && (
                        <p
                          className={`mt-2 rounded-lg p-2 text-[10px] leading-4 ${
                            message.actionError ? "bg-[#fff0ee] text-[#c96c5e]" : "bg-[#eef7f5] text-[#2b806f]"
                          }`}
                        >
                          {message.actionResult}
                        </p>
                      )}
                      {message.actionState !== "done" && (
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() => runAction(message.id, message.action!)}
                            disabled={message.actionState === "running"}
                            className="flex items-center gap-1.5 rounded-lg bg-[#1f8f80] px-3 py-2 text-[10px] font-semibold text-white disabled:opacity-50"
                          >
                            <Play size={12} /> {message.actionState === "running" ? "Menjalankan..." : "Jalankan"}
                          </button>
                          <button
                            type="button"
                            onClick={() => cancelAction(message.id)}
                            disabled={message.actionState === "running"}
                            className="rounded-lg border border-[#e1e6e8] px-3 py-2 text-[10px] font-semibold text-[#69757e] disabled:opacity-50"
                          >
                            Batal
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {message.cards && message.cards.length > 0 && (
                    <div className="mt-2 space-y-2">
                      {message.cards.map((card) => (
                        <div key={card.id} className="rounded-xl border border-[#d9ece8] bg-white p-3">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-[#294c46]">{card.name}</p>
                            <span
                              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-bold ${
                                card.status === "Aman"
                                  ? "bg-[#e8f6f3] text-[#2c8e7a]"
                                  : card.status === "Menipis"
                                    ? "bg-[#fff5e3] text-[#c48624]"
                                    : "bg-[#fff0ee] text-[#d96f61]"
                              }`}
                            >
                              {card.status}
                            </span>
                          </div>
                          <p className="mt-1 text-[10px] text-[#6e8e88]">
                            {card.sku ? `${card.sku} · ` : ""}
                            {card.category} · Stok <b>{card.stock} {card.unit}</b>
                          </p>
                          <div className="mt-2 space-y-1">
                            {card.locations.length === 0 ? (
                              <p className="text-[10px] text-[#a0a8ae]">Belum ditempatkan di lokasi mana pun.</p>
                            ) : (
                              card.locations.map((location) => (
                                <p key={location.code} className="flex items-center justify-between text-[10px] text-[#5c7772]">
                                  <span>{location.name}</span>
                                  <b>{location.quantity} {card.unit}</b>
                                </p>
                              ))
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div key={message.id} className="ml-9 rounded-2xl rounded-tr-sm bg-[#f4f5f6] p-3 text-xs text-[#4d5962]">
                {message.text}
              </div>
            ),
          )}
          {loading && (
            <div className="flex gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e4f5f1] text-[#208a7b]">
                <Sparkles size={13} />
              </div>
              <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm bg-[#f2faf8] px-3 py-2 text-xs text-[#6e8e88]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#7fc5b9]" />
                Mencari di data stok...
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-[#e8ebed] px-5 py-4">
          {messages.length <= 1 && (
            <div className="mb-3">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#a0a8ae]">Coba perintah</p>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => ask(item)}
                    className="rounded-full border border-[#e0e8e6] px-3 py-2 text-[10px] text-[#5c7772] hover:bg-[#f2faf8]"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              ask(question);
            }}
          >
            <div className="flex items-center gap-2 rounded-xl border border-[#dfe5e6] bg-white p-2 focus-within:border-[#78bdb2]">
              <input
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Tulis perintah atau pertanyaan..."
                maxLength={300}
                className="min-w-0 flex-1 px-2 text-xs outline-none"
                aria-label="Pertanyaan Asisten Wareflow"
              />
              <button
                type="submit"
                disabled={!question.trim() || loading}
                aria-label="Kirim pertanyaan"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1f8f80] text-white disabled:opacity-40"
              >
                <ArrowUpRight size={15} />
              </button>
            </div>
          </form>
          <p className="mt-2 text-center text-[9px] leading-4 text-[#a2aab0]">
            Bisa juga aksi: tambah barang, keluar/masuk stok, atau ubah harga. Anda akan diminta konfirmasi sebelum data
            berubah.
          </p>
        </div>
      </div>
    </div>
  );
}
