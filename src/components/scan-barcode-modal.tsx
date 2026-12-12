"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { ArrowDownLeft, Camera, CameraOff, PackagePlus, Pencil, ScanLine } from "lucide-react";
import { Product, formatNumber } from "@/lib/ui";
import { Modal } from "@/components/ui";

export function ScanBarcodeModal({
  products,
  onClose,
  onAddStock,
  onStockOut,
  onEdit,
  onCreate,
  canManage = true,
}: {
  products: Product[];
  onClose: () => void;
  onAddStock: (product: Product) => void;
  onStockOut: (product: Product) => void;
  onEdit: (product: Product) => void;
  onCreate: (code: string) => void;
  canManage?: boolean;
}) {
  const [manual, setManual] = useState("");
  const [detected, setDetected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(true);

  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const scannedRef = useRef(false);
  const aliveRef = useRef(true);

  const stopCamera = useCallback(() => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    const video = videoRef.current;
    const stream = video?.srcObject as MediaStream | null;
    if (stream && video) {
      for (const track of stream.getTracks()) track.stop();
      video.srcObject = null;
    }
  }, []);

  const handleDetected = useCallback(
    (raw: string) => {
      const code = raw.trim();
      if (!code || scannedRef.current) return;
      scannedRef.current = true;
      stopCamera();
      setDetected(code);
      setError("");
      navigator.vibrate?.(80);
    },
    [stopCamera],
  );

  const startCamera = useCallback(async () => {
    scannedRef.current = false;
    setDetected(null);
    setError("");
    setStarting(true);
    stopCamera();

    const video = videoRef.current;
    if (!video) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Kamera tidak didukung browser ini. Ketik kode barang di bawah.");
      setStarting(false);
      return;
    }

    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } },
        video,
        (result) => {
          if (result) handleDetected(result.getText());
        },
      );
      if (!aliveRef.current) {
        controls.stop();
        return;
      }
      controlsRef.current = controls;
      setStarting(false);
    } catch (cause) {
      const name = cause instanceof DOMException ? cause.name : "";
      setError(
        name === "NotAllowedError"
          ? "Izin kamera ditolak. Aktifkan izin kamera di browser, atau ketik kode barang di bawah."
          : name === "NotFoundError"
            ? "Kamera tidak ditemukan. Ketik kode barang di bawah."
            : "Kamera tidak bisa dibuka. Ketik kode barang di bawah.",
      );
      setStarting(false);
    }
  }, [handleDetected, stopCamera]);

  useEffect(() => {
    aliveRef.current = true;
    // Kamera adalah sistem eksternal; mulai sekali saat dialog dibuka.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void startCamera();
    return () => {
      aliveRef.current = false;
      stopCamera();
    };
  }, [startCamera, stopCamera]);

  const product = detected
    ? products.find(
        (item) => (item.barcode && item.barcode === detected) || item.sku.toLowerCase() === detected.toLowerCase(),
      ) ?? null
    : null;

  return (
    <Modal
      title="Scan barcode"
      description="Arahkan kamera ke barcode atau QR barang. Bisa juga ketik kodenya."
      onClose={onClose}
      width="max-w-lg"
    >
      <div className="mt-4">
        {/* Video tetap ter-mount agar kamera bisa dimulai lagi setelah hasil. */}
        <div className={`relative aspect-[4/3] overflow-hidden rounded-2xl bg-[#25201e] ${detected ? "hidden" : ""}`}>
            <video ref={videoRef} className={`h-full w-full object-cover ${error ? "opacity-0" : ""}`} muted playsInline autoPlay />
            {!error && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-[58%] w-[78%] rounded-xl border-2 border-[#fff9f3]/80 shadow-[0_0_0_999px_rgba(16,10,7,0.28)]" />
              </div>
            )}
            {starting && !error && (
              <p className="absolute inset-x-0 bottom-3 text-center text-[10px] font-semibold text-white/80">Menyiapkan kamera...</p>
            )}
          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
              <CameraOff size={28} className="text-[#fff9f3]/70" />
              <p className="text-[11px] leading-5 text-[#fff9f3]/80">{error}</p>
            </div>
          )}
        </div>

        {detected && product && (
          <div className="rounded-2xl border border-[#cfe6e1] bg-[#f5fbfa] p-4">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#2b806f]">
              <ScanLine size={13} /> Barang ditemukan
            </p>
            <p className="mt-2 text-sm font-bold">{product.name}</p>
            <p className="mt-0.5 text-[11px] text-[#69757e]">
              {product.sku}
              {product.barcode ? ` · ${product.barcode}` : ""} · {product.category}
            </p>
            <div className="mt-3 rounded-xl bg-white/70 p-3">
              <p className="text-[11px] text-[#4a3c34]">
                Stok <b>{formatNumber(product.stock)} {product.unit}</b>
              </p>
              <p className="mt-1 text-[10px] leading-4 text-[#7d685b]">
                {product.locations.filter((location) => location.quantity > 0).map((location) => `${location.name}: ${location.quantity}`).join(" · ") ||
                  "Belum ditempatkan"}
              </p>
            </div>
            <div className={`mt-3 grid gap-2 ${canManage ? "grid-cols-3" : "grid-cols-2"}`}>
              <button
                type="button"
                onClick={() => onAddStock(product)}
                className="flex flex-col items-center gap-1 rounded-xl bg-[#1f8f80] px-2 py-2.5 text-[10px] font-semibold text-white"
              >
                <PackagePlus size={15} /> Tambah
              </button>
              <button
                type="button"
                onClick={() => onStockOut(product)}
                className="flex flex-col items-center gap-1 rounded-xl border border-[#e1e6e8] bg-white px-2 py-2.5 text-[10px] font-semibold text-[#5f6c76]"
              >
                <ArrowDownLeft size={15} /> Keluar
              </button>
              {canManage && (
                <button
                  type="button"
                  onClick={() => onEdit(product)}
                  className="flex flex-col items-center gap-1 rounded-xl border border-[#e1e6e8] bg-white px-2 py-2.5 text-[10px] font-semibold text-[#5f6c76]"
                >
                  <Pencil size={15} /> Edit
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => void startCamera()}
              className="mt-3 w-full rounded-xl border border-[#cfe6e1] py-2 text-[10px] font-semibold text-[#2b806f]"
            >
              Scan barang lain
            </button>
          </div>
        )}

        {detected && !product && (
          <div className="rounded-2xl border border-[#f0d6d1] bg-[#fff8f6] p-4">
            <p className="text-sm font-bold text-[#a45b4f]">Barcode belum terdaftar</p>
            <p className="mt-1 text-[11px] leading-5 text-[#8a6a5f]">
              Kode <b>{detected}</b> belum dipakai barang mana pun.{" "}
              {canManage ? "Tambahkan barang baru dengan barcode ini." : "Minta pemilik mendaftarkan barang ini terlebih dahulu."}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {canManage && (
                <button
                  type="button"
                  onClick={() => onCreate(detected)}
                  className="flex items-center gap-1.5 rounded-xl bg-[#1f8f80] px-3 py-2 text-[10px] font-semibold text-white"
                >
                  <PackagePlus size={14} /> Tambah barang
                </button>
              )}
              <button
                type="button"
                onClick={() => void startCamera()}
                className="rounded-xl border border-[#e1e6e8] px-3 py-2 text-[10px] font-semibold text-[#69757e]"
              >
                Scan lagi
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (manual.trim()) handleDetected(manual);
          }}
          className="mt-4"
        >
          <label className="label" htmlFor="manual-code">
            Atau ketik barcode / SKU
          </label>
          <div className="flex gap-2">
            <input
              id="manual-code"
              value={manual}
              onChange={(event) => setManual(event.target.value)}
              placeholder="Contoh: KBL-HDMI-2M"
              autoComplete="off"
              className="input"
            />
            <button type="submit" className="shrink-0 rounded-xl border border-[#e1e6e8] px-4 text-[11px] font-semibold text-[#5f6c76]">
              Cari
            </button>
          </div>
        </form>

        <p className="mt-3 flex items-center gap-1.5 text-[10px] leading-4 text-[#8b959d]">
          <Camera size={12} /> Kamera hanya aktif selama dialog ini terbuka. Tidak ada foto yang disimpan.
        </p>
      </div>
    </Modal>
  );
}
