"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Bot,
  Check,
  Cloud,
  FilePlus2,
  FileText,
  FolderOpen,
  HardDrive,
  Sparkles,
  X,
} from "lucide-react";
import { getGoogleAuthStatus, signInGoogle } from "@/lib/google";
import {
  checkFolderReachable,
  detectStorageCapabilities,
  pickAndConnectFolder,
  switchToAppStorage,
  type FolderState,
  type StorageCapabilityInfo,
} from "@/lib/storage";
import { getSettingsLocal, saveSettingsLocal, syncSettingsRemote } from "@/lib/sync";
import { applyThemeToDom } from "@/lib/theme";
import {
  DEFAULT_SETTINGS,
  THEME_META,
  THEME_ORDER,
  type AppSettings,
  type ThemeMode,
  type TypingLanguage,
} from "@/lib/types";

interface OnboardingWizardProps {
  mode?: "inline" | "modal";
  open?: boolean;
  onClose?: () => void;
  onComplete?: () => void;
  onOpenSample: () => Promise<void> | void;
  onStartNew: () => Promise<void> | void;
}

const TOTAL_STEPS = 5;

export function OnboardingWizard({
  mode = "inline",
  open = true,
  onClose,
  onComplete,
  onOpenSample,
  onStartNew,
}: OnboardingWizardProps) {
  const [step, setStep] = useState(1);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [caps, setCaps] = useState<StorageCapabilityInfo>({
    capability: "app-only",
    supportsFolderPicker: false,
    isMobileBrowser: false,
    browserLabel: "Browser",
  });
  const [folderState, setFolderState] = useState<FolderState>({
    mode: "app",
    status: "app_only",
    folderLabel: "App storage",
  });
  const [busy, setBusy] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [googleNotice, setGoogleNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.all([getSettingsLocal(), checkFolderReachable(), getGoogleAuthStatus()]).then(
      ([loaded, fState, gState]) => {
        if (!active) return;
        setCaps(detectStorageCapabilities());
        setSettings(loaded);
        setFolderState(fState);
        setGoogleConfigured(gState.configured);
      },
    );
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const persist = async (patch: Partial<AppSettings>) => {
    const next: AppSettings = {
      ...settings,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    setSettings(next);
    applyThemeToDom(next);
    await saveSettingsLocal(next);
    syncSettingsRemote(next).catch(() => {});
  };

  const handleChooseTypingMode = async (typingMode: TypingLanguage) => {
    await persist({
      defaultTypingMode: typingMode,
      defaultLanguageByElement: {
        ...settings.defaultLanguageByElement,
        action: typingMode,
        character: typingMode,
        parenthetical: typingMode,
        dialogue: typingMode,
        note: typingMode,
      },
    });
  };

  const handlePickFolder = async (useDefaultDesktop = false) => {
    setBusy(true);
    try {
      const res = await pickAndConnectFolder({ useDefaultDesktopFolder: useDefaultDesktop });
      setFolderState(res.state);
      const reloaded = await getSettingsLocal();
      setSettings(reloaded);
    } finally {
      setBusy(false);
    }
  };

  const handleUseAppStorage = async () => {
    const nextState = await switchToAppStorage();
    setFolderState(nextState);
    const reloaded = await getSettingsLocal();
    setSettings(reloaded);
  };

  const finishWizard = async (action?: () => Promise<void> | void) => {
    await persist({ wizardCompleted: true });
    onComplete?.();
    if (action) {
      await action();
    } else {
      onClose?.();
    }
  };

  const cardContent = (
    <div
      data-testid="onboarding-wizard"
      className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)]">
            Guided Setup · Step {step} of {TOTAL_STEPS}
          </span>
          <h2 className="text-base sm:text-lg font-semibold mt-0.5">
            {step === 1 && "Welcome to DRISHO (দৃশ্য)"}
            {step === 2 && "Where should your scripts live?"}
            {step === 3 && "Choose your writing theme"}
            {step === 4 && "Optional: Cloud sync & AI assistant"}
            {step === 5 && "You are ready to write"}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => finishWizard()}
          data-testid="wizard-skip-btn"
          className="min-h-[36px] px-2.5 rounded-lg text-xs font-mono text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1 shrink-0"
        >
          {mode === "modal" ? <X className="w-4 h-4" /> : "Skip setup"}
        </button>
      </div>

      {/* Step progress bar */}
      <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <div
            key={n}
            className={`h-1.5 rounded-full transition-colors ${
              n <= step ? "bg-[var(--accent)]" : "bg-[var(--bg-app)]"
            }`}
          />
        ))}
      </div>

      {/* Step 1: Welcome & typing mode */}
      {step === 1 && (
        <div className="space-y-3">
          <p className="text-sm text-[var(--text-secondary)]">
            Write Bengali screenplays offline in Banglish phonetic mode or plain English. Pick your
            starting typing mode (you can toggle anytime with <code className="font-mono">Ctrl+M</code>):
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleChooseTypingMode("bn")}
              data-testid="wizard-lang-bn"
              className={`text-left p-4 rounded-xl border transition ${
                (settings.defaultTypingMode ?? "bn") === "bn"
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <div className="font-mono text-sm font-bold text-[var(--accent)]">বাং · Banglish</div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Type <code className="font-mono">ami bhalo</code> and get{" "}
                <span className="font-sans">আমি ভালো</span> on Space.
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleChooseTypingMode("en")}
              data-testid="wizard-lang-en"
              className={`text-left p-4 rounded-xl border transition ${
                settings.defaultTypingMode === "en"
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <div className="font-mono text-sm font-bold">EN · English</div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Write directly in English without phonetic conversion.
              </p>
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Storage */}
      {step === 2 && (
        <div className="space-y-3">
          <p className="text-sm text-[var(--text-secondary)]">
            Your scripts always work offline. Choose whether to store plain{" "}
            <code className="font-mono">.fountain</code> files in a folder on your device or inside
            app storage.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {caps.supportsFolderPicker && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handlePickFolder(caps.capability === "electron")}
                data-testid="wizard-pick-folder-btn"
                className={`text-left p-4 rounded-xl border transition ${
                  folderState.mode === "folder"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)]"
                }`}
              >
                <div className="flex items-center gap-2 font-mono text-xs font-bold text-[var(--accent)]">
                  <FolderOpen className="w-4 h-4" />
                  {caps.capability === "electron"
                    ? "DRISHO Scripts Folder (Recommended)"
                    : "Pick a Folder on Device"}
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Saves open <code className="font-mono">.fountain</code> +{" "}
                  <code className="font-mono">.drisho.json</code> files you own directly.
                </p>
                {folderState.mode === "folder" && (
                  <p className="text-[11px] font-mono text-[var(--accent)] mt-2">
                    Selected: {folderState.folderLabel}
                  </p>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleUseAppStorage}
              data-testid="wizard-app-storage-btn"
              className={`text-left p-4 rounded-xl border transition ${
                folderState.mode === "app"
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <div className="flex items-center gap-2 font-mono text-xs font-bold">
                <HardDrive className="w-4 h-4" />
                App Storage {caps.supportsFolderPicker ? "(Alternative)" : "(Default)"}
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                {caps.supportsFolderPicker
                  ? "Keeps scripts inside fast local app storage. You can export a ZIP anytime."
                  : `${caps.browserLabel} stores scripts in local app storage. Connect Drive sync or download a ZIP backup anytime.`}
              </p>
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Theme */}
      {step === 3 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {THEME_ORDER.map((themeKey: ThemeMode) => {
            const meta = THEME_META[themeKey];
            const selected = settings.theme === themeKey;
            return (
              <button
                key={themeKey}
                type="button"
                onClick={() => persist({ theme: themeKey, autoSwitchThemeByTime: false })}
                data-testid={`wizard-theme-${themeKey}`}
                className={`text-left p-3.5 rounded-xl border transition ${
                  selected
                    ? "border-[var(--accent)] ring-1 ring-[var(--accent)]"
                    : "border-[var(--border-color)]"
                }`}
                style={{ backgroundColor: meta.bgApp, color: meta.textPrimary }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold">{meta.name}</span>
                  {selected && (
                    <span
                      className="w-4 h-4 rounded-full flex items-center justify-center"
                      style={{ backgroundColor: meta.accent, color: meta.bgApp }}
                    >
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <p className="text-[11px] opacity-75 mt-1">{meta.subtitle}</p>
              </button>
            );
          })}
        </div>
      )}

      {/* Step 4: Optional Google Drive & AI */}
      {step === 4 && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="font-mono text-xs font-bold flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[var(--accent)]" />
                Google Drive Sync (Optional)
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Uses narrow <code className="font-mono">drive.file</code> permission so DRISHO only
                sees files it creates in your visible <code className="font-mono">Drisho</code> folder.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {googleConfigured && !settings.integrations?.driveConnected && (
                <button
                  type="button"
                  onClick={async () => {
                    setGoogleNotice(null);
                    try {
                      const session = await signInGoogle({ interactive: true });
                      await persist({
                        defaultSyncTarget: "drive",
                        integrations: {
                          ...settings.integrations,
                          driveConnected: true,
                          docsConnected: true,
                          driveEmail: session.email,
                        },
                      });
                      setGoogleNotice(
                        `Connected${session.email ? ` as ${session.email}` : ""}`,
                      );
                    } catch (err) {
                      setGoogleNotice(
                        err instanceof Error ? err.message : "Could not connect Google",
                      );
                    }
                  }}
                  className="min-h-[38px] px-3 rounded-lg text-xs font-mono bg-[var(--accent)] text-[var(--accent-fg)] font-semibold"
                >
                  Connect Drive
                </button>
              )}
              <button
                type="button"
                onClick={() => persist({ defaultSyncTarget: "drive" })}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-mono border ${
                  settings.defaultSyncTarget === "drive"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                    : "border-[var(--border-color)] bg-[var(--bg-surface)]"
                }`}
              >
                {settings.integrations?.driveConnected
                  ? "Connected"
                  : settings.defaultSyncTarget === "drive"
                    ? "Drive Selected"
                    : "Prefer Drive"}
              </button>
            </div>
          </div>
          {googleNotice && (
            <p className="text-xs font-mono text-[var(--accent)]">{googleNotice}</p>
          )}

          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="font-mono text-xs font-bold flex items-center gap-2">
                <Bot className="w-4 h-4 text-[var(--accent)]" />
                AI Assistant (BYOK, Off by default)
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Bring your own API key later in Settings. Keys stay on this device and are never synced.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                persist({
                  ai: { ...settings.ai, enabled: !settings.ai?.enabled },
                })
              }
              className={`min-h-[38px] px-3 rounded-lg text-xs font-mono shrink-0 border ${
                settings.ai?.enabled
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                  : "border-[var(--border-color)] bg-[var(--bg-surface)]"
              }`}
            >
              {settings.ai?.enabled ? "AI Opted In" : "Skip for now"}
            </button>
          </div>
        </div>
      )}

      {/* Step 5: Open sample or start new */}
      {step === 5 && (
        <div className="space-y-3">
          <p className="text-sm text-[var(--text-secondary)]">
            Jump into the sample Bengali screenplay to try Banglish typing and corkboard tools, or
            create a blank script right away.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => finishWizard(onOpenSample)}
              data-testid="wizard-open-sample-btn"
              className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <FileText className="w-4 h-4" />
              Open Sample Script
            </button>
            <button
              type="button"
              onClick={() => finishWizard(onStartNew)}
              data-testid="wizard-start-new-btn"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <FilePlus2 className="w-4 h-4 text-[var(--accent)]" />
              Start a New Script
            </button>
          </div>
        </div>
      )}

      {/* Footer nav */}
      <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-color)]">
        <button
          type="button"
          onClick={() => setStep((s) => Math.max(1, s - 1))}
          disabled={step === 1}
          className="min-h-[40px] px-3 rounded-lg text-xs font-mono border border-[var(--border-color)] disabled:opacity-40"
        >
          Back
        </button>

        <div className="flex items-center gap-2">
          {step === 4 && (
            <button
              type="button"
              onClick={() => setStep(5)}
              className="min-h-[40px] px-3 rounded-lg text-xs font-mono text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Skip for now
            </button>
          )}
          {step < TOTAL_STEPS ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS, s + 1))}
              data-testid="wizard-next-btn"
              className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold inline-flex items-center gap-1.5"
            >
              Next
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => finishWizard()}
              className="min-h-[40px] px-4 rounded-xl border border-[var(--border-color)] text-xs font-mono inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );

  if (mode === "modal") {
    return (
      <div
        className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-4"
        onClick={() => finishWizard()}
      >
        <div className="w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
          {cardContent}
        </div>
      </div>
    );
  }

  return cardContent;
}

