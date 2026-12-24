"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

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

function getIsIos(): boolean {
  return /iPhone|iPad|iPod/i.test(window.navigator.userAgent || "");
}

export function InstallAppButton({ variant = "header" }: { variant?: "header" | "card" }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosHelpOpen, setIosHelpOpen] = useState(false);

  // Default true on SSR so server and initial client markup match without hydration mismatch
  const isStandalone = useSyncExternalStore(subscribeStandalone, getIsStandalone, () => true);
  const isIosHintAvailable = useSyncExternalStore(noopSubscribe, getIsIos, () => false);

  useEffect(() => {
    if (isStandalone) return;

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIosHelpOpen(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, [isStandalone]);

  if (isStandalone) return null;
  if (!deferredPrompt && !isIosHintAvailable) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
      return;
    }
    if (isIosHintAvailable) {
      setIosHelpOpen((v) => !v);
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

      {iosHelpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install DRISHO on iOS"
          className="absolute right-0 mt-2 w-72 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xl p-4 z-50 text-xs space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold text-[var(--text-primary)]">
              Install on iPhone / iPad
            </span>
            <button
              type="button"
              onClick={() => setIosHelpOpen(false)}
              className="p-1 rounded hover:bg-[var(--bg-subtle)]"
              aria-label="Close install instructions"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[var(--text-secondary)] leading-relaxed">
            Tap <Share className="inline w-3.5 h-3.5 mx-0.5" /> <strong>Share</strong> in Safari,
            then choose <strong>Add to Home Screen</strong> to use DRISHO offline like a native
            app.
          </p>
        </div>
      )}
    </div>
  );
}
