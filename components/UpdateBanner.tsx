"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, Sparkles, X } from "lucide-react";
import { getSettingsLocal, saveSettingsLocal } from "@/lib/sync";
import {
  APP_VERSION,
  WHATS_NEW_HIGHLIGHTS,
  checkForUpdates,
  getNetworkConnectionHints,
  shouldCheckForUpdates,
  type UpdateManifest,
} from "@/lib/updates";

export function UpdateBanner() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateManifest | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    let checkTimer: ReturnType<typeof setTimeout> | null = null;

    // 1. Check What's New once after an update
    getSettingsLocal()
      .then((settings) => {
        if (cancelled) return;
        if (settings.lastSeenVersion && settings.lastSeenVersion !== APP_VERSION) {
          setWhatsNewOpen(true);
        } else if (!settings.lastSeenVersion) {
          void saveSettingsLocal({ ...settings, lastSeenVersion: APP_VERSION });
        }

        // 2. Scheduled background update check (once every 24h when idle & unmetered)
        const hints = getNetworkConnectionHints();
        const canCheck = shouldCheckForUpdates({
          autoCheck: settings.updates?.autoCheck !== false,
          online: hints.online,
          saveData: hints.saveData,
          isMetered: hints.isMetered,
          lastCheckedAt: settings.updates?.lastCheckedAt,
        });
        if (canCheck) {
          checkTimer = setTimeout(() => {
            if (cancelled) return;
            void checkForUpdates().then((res) => {
              if (!cancelled && res.status === "update_available" && res.manifest) {
                setAvailableUpdate(res.manifest);
              }
            });
          }, 5000);
        }
      })
      .catch(() => {});

    // 3. Service Worker waiting prompt (never force reload mid-edit)
    if (!("serviceWorker" in navigator)) {
      return () => {
        cancelled = true;
        if (checkTimer) clearTimeout(checkTimer);
      };
    }

    const watchRegistration = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting) {
        setWaitingWorker(reg.waiting);
      }
      reg.addEventListener("updatefound", () => {
        const next = reg.installing;
        if (!next) return;
        next.addEventListener("statechange", () => {
          if (next.state === "installed" && navigator.serviceWorker.controller) {
            setWaitingWorker(next);
          }
        });
      });
    };

    navigator.serviceWorker.getRegistration().then((reg) => {
      if (!cancelled && reg) watchRegistration(reg);
    });

    const onControllerChange = () => {
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    return () => {
      cancelled = true;
      if (checkTimer) clearTimeout(checkTimer);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  const handleReloadForUpdate = () => {
    if (!waitingWorker) return;
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  };

  const handleDismissWhatsNew = async () => {
    setWhatsNewOpen(false);
    const settings = await getSettingsLocal();
    await saveSettingsLocal({
      ...settings,
      lastSeenVersion: APP_VERSION,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSkipUpdate = async () => {
    if (!availableUpdate) return;
    const settings = await getSettingsLocal();
    await saveSettingsLocal({
      ...settings,
      updates: {
        ...settings.updates,
        skippedVersion: availableUpdate.version,
      },
      updatedAt: new Date().toISOString(),
    });
    setAvailableUpdate(null);
  };

  const highlights =
    WHATS_NEW_HIGHLIGHTS[APP_VERSION] ?? WHATS_NEW_HIGHLIGHTS["0.3.0"] ?? [];

  return (
    <>
      {waitingWorker && (
        <div
          role="status"
          data-testid="sw-update-banner"
          className="fixed bottom-20 lg:bottom-4 left-1/2 -translate-x-1/2 max-w-[calc(100vw-2rem)] z-50 flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-4 py-2.5 rounded-xl border border-[var(--accent)] bg-[var(--bg-surface)] shadow-xl text-xs font-mono no-print"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
          <span>New version available</span>
          {availableUpdate?.notes && (
            <a
              href={availableUpdate.notes}
              target="_blank"
              rel="noreferrer"
              className="px-2 py-1 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
            >
              Changelog
            </a>
          )}
          <button
            type="button"
            onClick={handleReloadForUpdate}
            className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-bold"
          >
            Reload
          </button>
          <button
            type="button"
            onClick={() => setWaitingWorker(null)}
            aria-label="Dismiss reload prompt"
            className="p-1 rounded hover:bg-[var(--bg-subtle)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {availableUpdate && !waitingWorker && (
        <div
          role="status"
          data-testid="app-update-banner"
          className="fixed bottom-20 lg:bottom-4 left-4 right-4 sm:left-auto sm:right-4 z-50 sm:max-w-sm rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl p-3.5 text-xs font-mono space-y-2 no-print"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-bold text-[var(--accent)]">
                DRISHO v{availableUpdate.version} available
              </p>
              <p className="text-[var(--text-secondary)] mt-0.5">
                Current: v{APP_VERSION}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAvailableUpdate(null)}
              aria-label="Dismiss update notice"
              className="p-1 rounded hover:bg-[var(--bg-subtle)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={availableUpdate.notes}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-bold"
            >
              Changelog
            </a>
            <button
              type="button"
              onClick={() => void handleSkipUpdate()}
              className="px-2.5 py-1 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
            >
              Skip version
            </button>
          </div>
        </div>
      )}

      {whatsNewOpen && (
        <div
          className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-4 no-print"
          onClick={() => void handleDismissWhatsNew()}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="whats-new-title"
            data-testid="whats-new-dialog"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                <h2 id="whats-new-title" className="font-mono font-bold text-sm">
                  What&apos;s new in DRISHO v{APP_VERSION}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void handleDismissWhatsNew()}
                aria-label="Close what's new"
                className="p-1 rounded-lg hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="space-y-2 text-sm text-[var(--text-secondary)] list-disc pl-5">
              {highlights.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => void handleDismissWhatsNew()}
              className="w-full min-h-10 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-mono text-xs font-bold"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

