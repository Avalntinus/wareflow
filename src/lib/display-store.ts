"use client";

export type DisplayMode = "full" | "simple";
export type TextSize = "normal" | "large";
export type BackgroundStyle = "photo" | "plain";

export type DisplaySettings = {
  mode: DisplayMode;
  textSize: TextSize;
  background: BackgroundStyle;
};

const STORAGE_KEY = "wd-display";
const DEFAULTS: DisplaySettings = { mode: "full", textSize: "normal", background: "photo" };

let current: DisplaySettings = DEFAULTS;
let initialized = false;
const listeners = new Set<() => void>();

function sanitize(value: unknown): DisplaySettings {
  const raw = (value ?? {}) as Partial<DisplaySettings>;
  return {
    mode: raw.mode === "simple" ? "simple" : "full",
    textSize: raw.textSize === "large" ? "large" : "normal",
    background: raw.background === "plain" ? "plain" : "photo",
  };
}

function apply(settings: DisplaySettings) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.display = settings.mode;
  root.dataset.text = settings.textSize;
  root.dataset.background = settings.background;
}

export function initDisplay() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) current = sanitize(JSON.parse(raw));
  } catch {
    current = DEFAULTS;
  }
  apply(current);
  for (const listener of listeners) listener();
}

export function subscribeDisplay(listener: () => void) {
  initDisplay();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDisplaySnapshot() {
  return `${current.mode}:${current.textSize}:${current.background}`;
}

export function getDisplay() {
  return current;
}

export function updateDisplay(patch: Partial<DisplaySettings>) {
  const nextPatch: Partial<DisplaySettings> = { ...patch };
  if (patch.mode === "simple" && patch.textSize === undefined) {
    nextPatch.textSize = "large";
  }
  current = sanitize({ ...current, ...nextPatch });
  apply(current);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    /* preferensi tetap berlaku untuk sesi ini */
  }
  for (const listener of listeners) listener();
}
