"use client";

import { useSyncExternalStore } from "react";
import { getDisplay, getDisplaySnapshot, subscribeDisplay } from "@/lib/display-store";

const SERVER_SNAPSHOT = "simple:normal:plain";

/**
 * Hanya merender foto latar saat Mode Lengkap + Latar Foto aktif.
 * Di Mode Sederhana atau Latar Polos, browser tidak mengunduh gambar sama sekali (0 KB).
 */
export function BackdropImage() {
  const snapshot = useSyncExternalStore(subscribeDisplay, getDisplaySnapshot, () => SERVER_SNAPSHOT);
  if (snapshot === SERVER_SNAPSHOT) return null;
  const display = getDisplay();
  if (display.mode === "simple" || display.background === "plain") return null;

  return (
    <div className="wd-backdrop" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/wd-backdrop.webp" alt="" loading="lazy" decoding="async" />
    </div>
  );
}
