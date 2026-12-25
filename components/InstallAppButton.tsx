"use client";

import React, { useState, useSyncExternalStore } from "react";
import { Download, ExternalLink, MoreVertical, Share, Smartphone, X } from "lucide-react";

export const DRISHO_RELEASE_BASE =
  "https://github.com/avinpy-255/drisho/releases/latest/download";
export const DRISHO_WINDOWS_EXE_URL = `${DRISHO_RELEASE_BASE}/drisho-windows.exe`;
export const DRISHO_MAC_DMG_URL = `${DRISHO_RELEASE_BASE}/drisho-mac.dmg`;
export const DRISHO_LINUX_APPIMAGE_URL = `${DRISHO_RELEASE_BASE}/drisho-linux.AppImage`;
export const DRISHO_ANDROID_APK_URL = `${DRISHO_RELEASE_BASE}/drisho-android.apk`;
export const DRISHO_WEBSITE_URL = "https://drisho-site.vercel.app";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __drishoInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export type InstallPlatform =
  | "ios-safari"
  | "ios-other"
  | "android-inapp"
  | "android"
  | "desktop";

const noopSubscribe = () => () => {};

function subscribeStandalone(callback: () => void) {
  const mql = window.matchMedia?.("(display-mode: standalone)");
  mql?.addEventListener?.("change", callback);
  window.addEventListener("appinstalled", callback);
  return () => {
    mql?.removeEventListener?.("change", callback);
    window.removeEventListener("appinstalled", callback);
  };
}

function getIsStandalone(): boolean {
  return Boolean(
    window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone,
  );
}

function detectInstallPlatform(): InstallPlatform {
  const ua = window.navigator.userAgent || "";
  const isInApp = /FBAN|FBAV|Instagram|WhatsApp|Telegram|Line\/|MicroMessenger|Snapchat/i.test(
    ua,
  );
  const isIos =
    /iPhone|iPad|iPod/i.test(ua) ||
    (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);

  if (isIos) {
    const isSafari =
      /Safari/i.test(ua) &&
      !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua) &&
      !isInApp;
    return isSafari ? "ios-safari" : "ios-other";
  }

  if (/Android/i.test(ua)) {
    return isInApp || /; wv\)/i.test(ua) ? "android-inapp" : "android";
  }

  return "desktop";
}

function subscribeDeferredPrompt(callback: () => void) {
  const onBeforeInstall = (e: Event) => {
    e.preventDefault();
    window.__drishoInstallPrompt = e as BeforeInstallPromptEvent;
    callback();
  };
  const onAppInstalled = () => {
    window.__drishoInstallPrompt = null;
    callback();
  };

  window.addEventListener("beforeinstallprompt", onBeforeInstall);
  window.addEventListener("appinstalled", onAppInstalled);
  window.addEventListener("drisho-install-prompt-change", callback);
  return () => {
    window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    window.removeEventListener("appinstalled", onAppInstalled);
    window.removeEventListener("drisho-install-prompt-change", callback);
  };
}

function getDeferredPrompt(): BeforeInstallPromptEvent | null {
  return window.__drishoInstallPrompt ?? null;
}

function getWantsInstallParam(): boolean {
  return new URLSearchParams(window.location.search).get("install") === "1";
}

function useInstallPromptState() {
  // Default true on SSR so server and initial client markup match cleanly
  const isStandalone = useSyncExternalStore(subscribeStandalone, getIsStandalone, () => true);
  const platform = useSyncExternalStore(
    noopSubscribe,
    detectInstallPlatform,
    () => "desktop" as InstallPlatform,
  );
  const deferredPrompt = useSyncExternalStore(
    subscribeDeferredPrompt,
    getDeferredPrompt,
    () => null,
  );
  const wantsInstallParam = useSyncExternalStore(
    noopSubscribe,
    getWantsInstallParam,
    () => false,
  );

  const triggerNativeInstall = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      window.__drishoInstallPrompt = null;
      window.dispatchEvent(new Event("drisho-install-prompt-change"));
    }
    return true;
  };

  return {
    isStandalone,
    platform,
    deferredPrompt,
    wantsInstallParam,
    triggerNativeInstall,
  };
}

function InstallInstructions({ platform }: { platform: InstallPlatform }) {
  if (platform === "ios-safari") {
    return (
      <p className="text-[var(--text-secondary)] leading-relaxed">
        Tap <Share className="inline w-3.5 h-3.5 mx-0.5 text-[var(--accent)]" />{" "}
        <strong>Share</strong> in Safari, then choose <strong>Add to Home Screen</strong> to use
        DRISHO offline like a native app.
      </p>
    );
  }
  if (platform === "ios-other") {
    return (
      <p className="text-[var(--text-secondary)] leading-relaxed">
        On iPhone/iPad, open this page in <strong>Safari</strong>, then tap{" "}
        <Share className="inline w-3.5 h-3.5 mx-0.5 text-[var(--accent)]" />{" "}
        <strong>Share → Add to Home Screen</strong>.
      </p>
    );
  }
  if (platform === "android-inapp") {
    return (
      <p className="text-[var(--text-secondary)] leading-relaxed">
        In-app browsers block home-screen installation. Tap{" "}
        <MoreVertical className="inline w-3.5 h-3.5 mx-0.5 text-[var(--accent)]" />{" "}
        <strong>Open in Chrome</strong>, then tap <strong>Install app</strong>.
      </p>
    );
  }
  if (platform === "android") {
    return (
      <p className="text-[var(--text-secondary)] leading-relaxed">
        Tap the browser menu{" "}
        <MoreVertical className="inline w-3.5 h-3.5 mx-0.5 text-[var(--accent)]" /> in Chrome/Edge
        and choose <strong>Install app</strong> (or <strong>Add to Home screen</strong>).
      </p>
    );
  }
  return (
    <p className="text-[var(--text-secondary)] leading-relaxed">
      Click the <strong>Install</strong> icon in your browser address bar (Chrome / Edge / Brave) or
      use the menu → <strong>Install DRISHO</strong>.
    </p>
  );
}

export function InstallAppButton({ variant = "header" }: { variant?: "header" | "card" }) {
  const [helpOpen, setHelpOpen] = useState(false);
  const { isStandalone, platform, deferredPrompt, wantsInstallParam, triggerNativeInstall } =
    useInstallPromptState();

  if (isStandalone) return null;

  const isIos = platform === "ios-safari" || platform === "ios-other";
  if (
    variant === "header" &&
    !deferredPrompt &&
    !isIos &&
    !wantsInstallParam &&
    platform !== "android-inapp"
  ) {
    return null;
  }

  const handleInstallClick = async () => {
    const handled = await triggerNativeInstall();
    if (!handled) {
      setHelpOpen((v) => !v);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleInstallClick}
        data-testid="install-app-btn"
        className={
          variant === "card"
            ? "min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            : "min-h-[44px] px-3 flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-medium text-[var(--accent)]"
        }
      >
        <Download className="w-4 h-4" />
        <span>Install App</span>
      </button>

      {helpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install DRISHO App"
          className="absolute right-0 mt-2 w-72 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xl p-4 z-50 text-xs space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold text-[var(--text-primary)]">
              Install DRISHO Offline
            </span>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="p-1 rounded hover:bg-[var(--bg-subtle)]"
              aria-label="Close install instructions"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <InstallInstructions platform={platform} />
          <div className="pt-2 border-t border-[var(--border-color)] flex flex-col gap-1.5">
            <a
              href={DRISHO_ANDROID_APK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-[11px] font-mono text-[var(--text-primary)] inline-flex items-center justify-between gap-2"
            >
              <span>Download Android APK</span>
              <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
            </a>
            <a
              href={`${DRISHO_WEBSITE_URL}/#install`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-[11px] font-mono text-[var(--text-secondary)] inline-flex items-center justify-between gap-2"
            >
              <span>All Platforms (Win / Mac / Linux / iOS)</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

export function InstallPwaBanner() {
  const [dismissed, setDismissed] = useState(false);
  const { isStandalone, platform, deferredPrompt, wantsInstallParam, triggerNativeInstall } =
    useInstallPromptState();

  const isMobile =
    platform === "android" ||
    platform === "android-inapp" ||
    platform === "ios-safari" ||
    platform === "ios-other";

  if (isStandalone || dismissed) return null;
  if (!wantsInstallParam && !(deferredPrompt && isMobile)) return null;

  return (
    <section
      aria-label="Install DRISHO App"
      data-testid="install-pwa-banner"
      className="mb-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--accent)]/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="space-y-1 text-xs">
        <div className="flex items-center gap-2 font-mono font-semibold text-[var(--accent)]">
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>Install DRISHO on Your Device (Offline PWA)</span>
        </div>
        {deferredPrompt ? (
          <p className="text-[var(--text-secondary)]">
            Install DRISHO to your home screen for full-screen, offline Bengali screenwriting.
          </p>
        ) : (
          <InstallInstructions platform={platform} />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {deferredPrompt && (
          <button
            type="button"
            onClick={() => {
              void triggerNativeInstall();
            }}
            data-testid="install-pwa-banner-btn"
            className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Install Now</span>
          </button>
        )}
        {(platform === "android" || platform === "android-inapp") && (
          <a
            href={DRISHO_ANDROID_APK_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="install-banner-apk-link"
            className="min-h-[44px] px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold text-[var(--text-primary)] inline-flex items-center gap-2"
          >
            <Smartphone className="w-4 h-4 text-[var(--accent)]" />
            <span>Download APK</span>
          </a>
        )}
        <a
          href={`${DRISHO_WEBSITE_URL}/#install`}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] px-3 rounded-xl border border-[var(--border-color)] text-xs font-mono text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1.5"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Website</span>
        </a>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss install banner"
          className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-color)] flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
}
