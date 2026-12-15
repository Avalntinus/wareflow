"use client";

import { ArrowUpRight, Check, Pencil, Play, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AiCard, formatRupiah, Location } from "@/lib/ui";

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
  quickReplies?: string[];
  fallback?: boolean;
  aiError?: string | null;
  error?: boolean;
  actions?: AssistantAction[];
  actionState?: "pending" | "running" | "done";
  actionResult?: string;
  actionError?: boolean;
};

type AiStatus = {
  configured: boolean;
  source: "workspace" | "server" | "none";
  model: string;
  personalKeyEnabled: boolean;
};

function greetingMessage(canManage: boolean): Message {
  return {
    id: "greeting",
    role: "assistant",
    text: canManage
      ? "Halo 👋 Tulis saja dengan bahasa sehari-hari: cari barang, cek stok menipis, tambah barang baru, ubah harga/stok, pindah rak, atau arsipkan barang. Semua perubahan tetap minta konfirmasi dulu."
      : "Halo 👋 Saya bisa membantu cari barang, cek stok menipis, tambah/kurangi/koreksi stok, dan pindah lokasi antar rak. Semua perubahan tetap minta konfirmasi dulu.",
  };
}

function summarizeEditedAction(action: AssistantAction, locations: Location[], canManage: boolean): AssistantAction {
  const args = action.args;
  const locName = (code: unknown) => {
    const str = String(code ?? "");
    return locations.find((l) => l.code === str)?.name ?? (str || "—");
  };

  if (action.intent === "add_product") {
    const name = String(args.name ?? "").trim();
    const stock = Math.max(0, Math.round(Number(args.stock ?? 0) || 0));
    const cost = Math.max(0, Math.round(Number(args.cost ?? 0) || 0));
    const minStock = Math.max(0, Math.round(Number(args.minStock ?? 0) || 0));
    const unit = String(args.unit ?? "pcs").trim() || "pcs";
    const category = String(args.category ?? "Umum").trim() || "Umum";
    const locationLabel = locName(args.locationCode);
    return {
      ...action,
      summary: `Tambah barang ${name}`,
      details: [
        `Kategori: ${category}`,
        `Satuan: ${unit}`,
        `Stok awal: ${stock} ${unit} di ${locationLabel}`,
        `Harga modal: ${formatRupiah(cost)}`,
        `Stok minimum: ${minStock}`,
      ],
    };
  }

  if (action.intent === "set_stock") {
    const name = String(args.productName ?? "");
    const unit = String(args.unit ?? "pcs");
    const qty = Math.max(0, Math.round(Number(args.quantity ?? 0) || 0));
    const current = Number(args.currentQuantity ?? 0);
    const diff = qty - current;
    const locationLabel = locName(args.locationCode);
    return {
      ...action,
      summary: `Ubah stok ${name} jadi ${qty} ${unit}`,
      details: [
        `Lokasi: ${locationLabel}`,
        `Stok: ${current} → ${qty} ${unit} (${diff >= 0 ? `+${diff}` : diff})`,
        `Alasan: ${String(args.reason ?? "Koreksi stok lewat asisten")}`,
      ],
    };
  }

  if (action.intent === "stock_in") {
    const name = String(args.productName ?? "");
    const unit = String(args.unit ?? "pcs");
    const qty = Math.max(1, Math.round(Number(args.quantity ?? 1) || 1));
    const unitCost = Math.max(0, Math.round(Number(args.unitCost ?? 0) || 0));
    const locationLabel = locName(args.locationCode);
    return {
      ...action,
      summary: `Tambah stok ${qty} ${unit} ${name}`,
      details: [
        `Lokasi tujuan: ${locationLabel}`,
        ...(canManage ? [`Harga modal satuan: ${formatRupiah(unitCost)}`, `Total: ${formatRupiah(unitCost * qty)}`] : []),
      ],
    };
  }

  if (action.intent === "stock_out") {
    const name = String(args.productName ?? "");
    const unit = String(args.unit ?? "pcs");
    const qty = Math.max(1, Math.round(Number(args.quantity ?? 1) || 1));
    const locationLabel = locName(args.locationCode);
    return {
      ...action,
      summary: `Keluarkan ${qty} ${unit} ${name}`,
      details: [`Lokasi asal: ${locationLabel}`, `Alasan: ${String(args.reason ?? "Barang keluar")}`],
    };
  }

  if (action.intent === "move_stock") {
    const name = String(args.productName ?? "");
    const unit = String(args.unit ?? "pcs");
    const qty = Math.max(1, Math.round(Number(args.quantity ?? 1) || 1));
    return {
      ...action,
      summary: `Pindah ${qty} ${unit} ${name}`,
      details: [
        `Dari: ${locName(args.fromLocationCode)}`,
        `Ke: ${locName(args.toLocationCode)}`,
        `Alasan: ${String(args.reason ?? "Pindah lokasi lewat asisten")}`,
      ],
    };
  }

  if (action.intent === "edit_product") {
    const name = String(args.productName ?? "");
    const fields = (args.fields ?? {}) as Record<string, unknown>;
    const details: string[] = [];
    if (fields.name !== undefined) details.push(`Nama baru: ${String(fields.name)}`);
    if (fields.category !== undefined) details.push(`Kategori: ${String(fields.category)}`);
    if (fields.unit !== undefined) details.push(`Satuan: ${String(fields.unit)}`);
    if (fields.sku !== undefined) details.push(`SKU: ${String(fields.sku) || "—"}`);
    if (fields.minStock !== undefined) details.push(`Stok minimum: ${Number(fields.minStock)}`);
    if (fields.cost !== undefined) details.push(`Harga modal: ${formatRupiah(Number(fields.cost))}`);
    return { ...action, summary: `Ubah ${name}`, details };
  }

  return action;
}

function isEditableIntent(intent: string) {
  return ["add_product", "edit_product", "set_stock", "stock_in", "stock_out", "move_stock"].includes(intent);
}

function NumericInput({
  value,
  min = 0,
  placeholder,
  onChange,
}: {
  value: number;
  min?: number;
  placeholder?: string;
  onChange: (next: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  const display = focused ? draft : String(value);

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      placeholder={placeholder ?? String(min)}
      className="mt-0.5 w-full rounded-md border border-[#d4e2df] bg-white px-2 py-1 text-[11px]"
      value={display}
      onFocus={(event) => {
        setFocused(true);
        setDraft(String(value));
        event.currentTarget.select();
      }}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, "");
        setDraft(digits);
        if (digits !== "") {
          onChange(Number(digits));
        } else {
          onChange(min);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = draft === "" ? min : Math.max(min, Number(draft));
        setDraft(String(parsed));
        onChange(parsed);
      }}
    />
  );
}

export function AiPanel({
  onClose,
  onDataChanged,
  onOpenSettings,
  canManage = true,
  locations = [],
}: {
  onClose: () => void;
  onDataChanged?: () => void | Promise<void>;
  onOpenSettings?: () => void;
  canManage?: boolean;
  locations?: Location[];
}) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>(() => [greetingMessage(canManage)]);
  const [loading, setLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const runningActions = useRef<Set<string>>(new Set());

  const suggestions = canManage
    ? [
        "Barang apa yang stoknya menipis?",
        "Tambah barang Lampu LED 12W 5 pcs harga 25rb di Rak 1",
        "Kategorikan barang otomatis",
      ]
    : ["Barang apa yang stoknya menipis?", "Isi Rak 1 apa saja?", "Kabel HDMI ada di mana?"];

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

    const history = messages
      .filter((m) => m.id !== "greeting" && !m.error)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((current) => [...current, { id: crypto.randomUUID(), role: "user", text }]);
    setLoading(true);
    try {
      const response = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, history }),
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
      const resolvedActions: AssistantAction[] = Array.isArray(body.actions)
        ? body.actions
        : body.action
          ? [body.action]
          : [];

      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: body.reply ?? body.answer ?? "Permintaan diproses.",
          cards: Array.isArray(body.cards) ? body.cards : [],
          quickReplies: Array.isArray(body.quickReplies) ? body.quickReplies : [],
          fallback: Boolean(body.fallback),
          aiError: body.aiError ?? null,
          actions: resolvedActions,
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

  function updateActionArgs(messageId: string, index: number, updater: (args: Record<string, unknown>) => Record<string, unknown>) {
    setMessages((current) =>
      current.map((message) => {
        if (message.id !== messageId || !message.actions) return message;
        const nextActions = message.actions.map((item, idx) => {
          if (idx !== index) return item;
          const updated: AssistantAction = { ...item, args: updater({ ...item.args }) };
          return summarizeEditedAction(updated, locations, canManage);
        });
        return { ...message, actions: nextActions };
      }),
    );
  }

  function removeActionItem(messageId: string, index: number) {
    setEditingKey(null);
    setMessages((current) =>
      current.map((message) => {
        if (message.id !== messageId || !message.actions) return message;
        const nextActions = message.actions.filter((_, idx) => idx !== index);
        return { ...message, actions: nextActions };
      }),
    );
  }

  async function runActions(id: string, actions: AssistantAction[]) {
    if (!actions.length || runningActions.current.has(id)) return;
    runningActions.current.add(id);
    setEditingKey(null);
    setMessages((current) =>
      current.map((message) =>
        message.id === id ? { ...message, actionState: "running", actionResult: undefined, actionError: false } : message,
      ),
    );
    try {
      const payload =
        actions.length === 1
          ? { intent: actions[0].intent, args: actions[0].args }
          : { actions: actions.map((item) => ({ intent: item.intent, args: item.args })) };

      const response = await fetch("/api/ai/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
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
            ? { ...message, actionState: "done", actionResult: body?.message ?? "Selesai.", actionError: Boolean(body?.partial) }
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

  function cancelActions(id: string) {
    setEditingKey(null);
    setMessages((current) => current.map((message) => (message.id === id ? { ...message, actions: [] } : message)));
  }

  function resetChat() {
    setEditingKey(null);
    setMessages([greetingMessage(canManage)]);
  }

  function renderInlineEditor(messageId: string, idx: number, action: AssistantAction) {
    const args = action.args;

    if (action.intent === "add_product") {
      return (
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-[#f6fbfa] p-2.5 text-[10px]">
          <label className="col-span-2 block">
            <span className="font-semibold text-[#5c7772]">Nama barang</span>
            <input
              className="mt-0.5 w-full rounded-md border border-[#d4e2df] bg-white px-2 py-1 text-[11px]"
              value={String(args.name ?? "")}
              onChange={(e) => updateActionArgs(messageId, idx, (a) => ({ ...a, name: e.target.value }))}
            />
          </label>
          <label className="block">
            <span className="font-semibold text-[#5c7772]">Stok awal</span>
            <NumericInput
              min={0}
              value={Number(args.stock ?? 0)}
              onChange={(next) => updateActionArgs(messageId, idx, (a) => ({ ...a, stock: next }))}
            />
          </label>
          <label className="block">
            <span className="font-semibold text-[#5c7772]">Harga modal (Rp)</span>
            <NumericInput
              min={0}
              value={Number(args.cost ?? 0)}
              onChange={(next) => updateActionArgs(messageId, idx, (a) => ({ ...a, cost: next }))}
            />
          </label>
          <label className="block">
            <span className="font-semibold text-[#5c7772]">Satuan</span>
            <input
              className="mt-0.5 w-full rounded-md border border-[#d4e2df] bg-white px-2 py-1 text-[11px]"
              value={String(args.unit ?? "pcs")}
              onChange={(e) => updateActionArgs(messageId, idx, (a) => ({ ...a, unit: e.target.value }))}
            />
          </label>
          <label className="block">
            <span className="font-semibold text-[#5c7772]">Stok minimum</span>
            <NumericInput
              min={0}
              value={Number(args.minStock ?? 0)}
              onChange={(next) => updateActionArgs(messageId, idx, (a) => ({ ...a, minStock: next }))}
            />
          </label>
          {locations.length > 0 && (
            <label className="col-span-2 block">
              <span className="font-semibold text-[#5c7772]">Lokasi</span>
              <select
                className="mt-0.5 w-full rounded-md border border-[#d4e2df] bg-white px-2 py-1 text-[11px]"
                value={String(args.locationCode ?? "")}
                onChange={(e) => updateActionArgs(messageId, idx, (a) => ({ ...a, locationCode: e.target.value }))}
              >
                {locations.map((loc) => (
                  <option key={loc.code} value={loc.code}>
                    {loc.name} ({loc.code})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      );
    }

    if (action.intent === "set_stock" || action.intent === "stock_in" || action.intent === "stock_out") {
      return (
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-[#f6fbfa] p-2.5 text-[10px]">
          <label className="block">
            <span className="font-semibold text-[#5c7772]">
              {action.intent === "set_stock" ? "Stok baru" : "Jumlah"}
            </span>
            <NumericInput
              min={action.intent === "set_stock" ? 0 : 1}
              value={Number(args.quantity ?? 0)}
              onChange={(next) => updateActionArgs(messageId, idx, (a) => ({ ...a, quantity: next }))}
            />
          </label>
          {action.intent === "stock_in" && canManage && (
            <label className="block">
              <span className="font-semibold text-[#5c7772]">Harga satuan (Rp)</span>
              <NumericInput
                min={0}
                value={Number(args.unitCost ?? 0)}
                onChange={(next) => updateActionArgs(messageId, idx, (a) => ({ ...a, unitCost: next }))}
              />
            </label>
          )}
          {locations.length > 0 && (
            <label className="col-span-2 block">
              <span className="font-semibold text-[#5c7772]">Lokasi</span>
              <select
                className="mt-0.5 w-full rounded-md border border-[#d4e2df] bg-white px-2 py-1 text-[11px]"
                value={String(args.locationCode ?? "")}
                onChange={(e) => updateActionArgs(messageId, idx, (a) => ({ ...a, locationCode: e.target.value }))}
              >
                {locations.map((loc) => (
                  <option key={loc.code} value={loc.code}>
                    {loc.name} ({loc.code})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      );
    }

    if (action.intent === "move_stock") {
      return (
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-[#f6fbfa] p-2.5 text-[10px]">
          <label className="col-span-2 block">
            <span className="font-semibold text-[#5c7772]">Jumlah pindah</span>
            <NumericInput
              min={1}
              value={Number(args.quantity ?? 1)}
              onChange={(next) => updateActionArgs(messageId, idx, (a) => ({ ...a, quantity: next }))}
            />
          </label>
          {locations.length > 0 && (
            <>
              <label className="block">
                <span className="font-semibold text-[#5c7772]">Dari</span>
                <select
                  className="mt-0.5 w-full rounded-md border border-[#d4e2df] bg-white px-2 py-1 text-[11px]"
                  value={String(args.fromLocationCode ?? "")}
                  onChange={(e) => updateActionArgs(messageId, idx, (a) => ({ ...a, fromLocationCode: e.target.value }))}
                >
                  {locations.map((loc) => (
                    <option key={loc.code} value={loc.code}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-[#5c7772]">Ke</span>
                <select
                  className="mt-0.5 w-full rounded-md border border-[#d4e2df] bg-white px-2 py-1 text-[11px]"
                  value={String(args.toLocationCode ?? "")}
                  onChange={(e) => updateActionArgs(messageId, idx, (a) => ({ ...a, toLocationCode: e.target.value }))}
                >
                  {locations.map((loc) => (
                    <option key={loc.code} value={loc.code}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
      );
    }

    if (action.intent === "edit_product") {
      const fields = (args.fields ?? {}) as Record<string, unknown>;
      const patchField = (key: string, value: unknown) =>
        updateActionArgs(messageId, idx, (a) => ({
          ...a,
          fields: { ...((a.fields as Record<string, unknown>) ?? {}), [key]: value },
        }));

      return (
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-[#f6fbfa] p-2.5 text-[10px]">
          {fields.cost !== undefined && (
            <label className="block">
              <span className="font-semibold text-[#5c7772]">Harga modal (Rp)</span>
              <NumericInput
                min={0}
                value={Number(fields.cost ?? 0)}
                onChange={(next) => patchField("cost", next)}
              />
            </label>
          )}
          {fields.minStock !== undefined && (
            <label className="block">
              <span className="font-semibold text-[#5c7772]">Stok minimum</span>
              <NumericInput
                min={0}
                value={Number(fields.minStock ?? 0)}
                onChange={(next) => patchField("minStock", next)}
              />
            </label>
          )}
          {fields.name !== undefined && (
            <label className="col-span-2 block">
              <span className="font-semibold text-[#5c7772]">Nama baru</span>
              <input
                className="mt-0.5 w-full rounded-md border border-[#d4e2df] bg-white px-2 py-1 text-[11px]"
                value={String(fields.name ?? "")}
                onChange={(e) => patchField("name", e.target.value)}
              />
            </label>
          )}
          {fields.category !== undefined && (
            <label className="block">
              <span className="font-semibold text-[#5c7772]">Kategori</span>
              <input
                className="mt-0.5 w-full rounded-md border border-[#d4e2df] bg-white px-2 py-1 text-[11px]"
                value={String(fields.category ?? "")}
                onChange={(e) => patchField("category", e.target.value)}
              />
            </label>
          )}
          {fields.unit !== undefined && (
            <label className="block">
              <span className="font-semibold text-[#5c7772]">Satuan</span>
              <input
                className="mt-0.5 w-full rounded-md border border-[#d4e2df] bg-white px-2 py-1 text-[11px]"
                value={String(fields.unit ?? "")}
                onChange={(e) => patchField("unit", e.target.value)}
              />
            </label>
          )}
          {fields.sku !== undefined && (
            <label className="block">
              <span className="font-semibold text-[#5c7772]">SKU</span>
              <input
                className="mt-0.5 w-full rounded-md border border-[#d4e2df] bg-white px-2 py-1 text-[11px]"
                value={String(fields.sku ?? "")}
                onChange={(e) => patchField("sku", e.target.value)}
              />
            </label>
          )}
        </div>
      );
    }

    return null;
  }

  return (
    <div className="wd-overlay fixed inset-0 z-50 flex justify-end backdrop-blur-[2px]">
      <button type="button" aria-label="Tutup Asisten Wareflow" onClick={onClose} className="flex-1 cursor-default" />
      <div role="dialog" aria-modal="true" aria-label="Asisten Wareflow" className="flex h-full w-full max-w-[460px] flex-col wd-sheet border-l border-[#e6e9ed] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e8ebed] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e4f5f1] text-[#208a7b]">
              <Sparkles size={17} />
            </div>
            <div>
              <h2 className="text-sm font-bold">Asisten Wareflow</h2>
              <p className="text-[10px] text-[#89939c]">Cari, tambah, ubah harga & atur stok</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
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
            {messages.length > 1 && (
              <button
                type="button"
                onClick={resetChat}
                title="Mulai percakapan baru"
                aria-label="Mulai percakapan baru"
                className="rounded-lg p-1.5 text-[#8e989f] hover:bg-[#f4f6f7]"
              >
                <RotateCcw size={15} />
              </button>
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
                ? "Belum terhubung ke Gemini. Perintah lokal (tambah, ubah harga/stok, pindah rak) tetap jalan; pasang key Gemini agar paham bahasa bebas dan multi-aksi."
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
                    className={`whitespace-pre-line rounded-2xl rounded-tl-sm p-3 text-xs leading-5 ${
                      message.error ? "bg-[#fff5f3] text-[#a45b4f]" : "bg-[#f2faf8] text-[#466b64]"
                    }`}
                  >
                    {message.text}
                  </div>
                  {message.fallback && !message.error && (
                    <p className="mt-1.5 text-[9px] leading-4 text-[#a0a8ae]">
                      {message.aiError === "unavailable"
                        ? "Model AI sedang sibuk — beralih ke mode lokal."
                        : message.aiError === "unauthorized"
                          ? "Key AI ditolak — periksa Pengaturan → AI."
                          : message.aiError === "quota"
                            ? "Kuota AI habis — beralih ke mode lokal."
                            : "Mode lokal"}
                    </p>
                  )}

                  {message.quickReplies && message.quickReplies.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {message.quickReplies.map((reply) => (
                        <button
                          key={reply}
                          type="button"
                          disabled={loading}
                          onClick={() => ask(reply)}
                          className="rounded-full border border-[#cfe6e1] bg-white px-3 py-1.5 text-[10px] font-medium text-[#296b5e] hover:bg-[#edf8f5] disabled:opacity-50"
                        >
                          {reply}
                        </button>
                      ))}
                    </div>
                  )}

                  {message.actions && message.actions.length > 0 && (
                    <div className="mt-2 rounded-xl border border-[#cfe6e1] bg-white p-3">
                      <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#2b806f]">
                        {message.actionState === "done"
                          ? "Aksi selesai"
                          : message.actions.length > 1
                            ? `Perlu konfirmasi (${message.actions.length} aksi)`
                            : "Perlu konfirmasi"}
                      </p>

                      <div className="mt-2 space-y-2.5">
                        {message.actions.map((action, idx) => {
                          const key = `${message.id}:${idx}`;
                          const isEditing = editingKey === key;
                          const isArchive = action.intent === "archive_product";

                          return (
                            <div
                              key={key}
                              className={`rounded-lg border p-2.5 ${
                                isArchive ? "border-[#f3d1cb] bg-[#fffaf9]" : "border-[#e5efed] bg-[#fbfdfd]"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className={`text-xs font-semibold ${isArchive ? "text-[#a4453a]" : "text-[#294c46]"}`}>
                                  {message.actions!.length > 1 ? `${idx + 1}. ` : ""}
                                  {action.summary}
                                </p>
                                {message.actionState !== "done" && (
                                  <div className="flex shrink-0 items-center gap-1">
                                    {isEditableIntent(action.intent) && (
                                      <button
                                        type="button"
                                        onClick={() => setEditingKey(isEditing ? null : key)}
                                        className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-semibold text-[#2b6f91] hover:bg-[#eaf3f7]"
                                      >
                                        {isEditing ? <Check size={11} /> : <Pencil size={10} />}
                                        {isEditing ? "Selesai" : "Edit"}
                                      </button>
                                    )}
                                    {message.actions!.length > 1 && (
                                      <button
                                        type="button"
                                        aria-label="Hapus aksi ini dari daftar"
                                        onClick={() => removeActionItem(message.id, idx)}
                                        className="rounded p-1 text-[#9aa5ab] hover:bg-[#fff0ee] hover:text-[#c96559]"
                                      >
                                        <Trash2 size={11} />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                              <ul className="mt-1.5 space-y-0.5 text-[10px] leading-4 text-[#5c7772]">
                                {action.details.map((detail, dIdx) => (
                                  <li key={`${key}-d-${dIdx}`}>• {detail}</li>
                                ))}
                              </ul>
                              {isEditing && message.actionState !== "done" && renderInlineEditor(message.id, idx, action)}
                            </div>
                          );
                        })}
                      </div>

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
                            onClick={() => runActions(message.id, message.actions!)}
                            disabled={message.actionState === "running"}
                            className="flex items-center gap-1.5 rounded-lg bg-[#1f8f80] px-3 py-2 text-[10px] font-semibold text-white disabled:opacity-50"
                          >
                            <Play size={12} />{" "}
                            {message.actionState === "running"
                              ? "Menjalankan..."
                              : message.actions.length > 1
                                ? `Jalankan semua (${message.actions.length})`
                                : "Jalankan"}
                          </button>
                          <button
                            type="button"
                            onClick={() => cancelActions(message.id)}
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
                Memproses perintah...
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
                placeholder="Contoh: ubah harga Lampu LED jadi 25rb dan stok jadi 10"
                maxLength={600}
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
            Mendukung tambah barang, ubah harga/stok, pindah rak, arsipkan barang, hingga beberapa aksi sekaligus.
          </p>
        </div>
      </div>
    </div>
  );
}
