"use client";

export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let initialized = false;
let promptEvent: BeforeInstallPromptEvent | null = null;
let installed = false;
let isIos = false;
let version = 0;
const listeners = new Set<() => void>();

function emit() {
  version += 1;
  for (const listener of listeners) listener();
}

export function initInstallCapture() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  installed =
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event as BeforeInstallPromptEvent;
    installed = false;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    promptEvent = null;
    emit();
  });

  emit();
}

export function subscribeInstall(listener: () => void) {
  initInstallCapture();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getInstallVersion() {
  return version;
}

export function getInstallState() {
  return { promptEvent, installed, isIos };
}

export async function installApp() {
  if (!promptEvent) return false;
  await promptEvent.prompt();
  await promptEvent.userChoice.catch(() => undefined);
  promptEvent = null;
  emit();
  return true;
}
