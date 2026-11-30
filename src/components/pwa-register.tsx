"use client";

import { useEffect } from "react";
import { initInstallCapture } from "@/lib/install-store";

export function PwaRegister() {
  useEffect(() => {
    initInstallCapture();
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const secure = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
    if (!secure) return;
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}
