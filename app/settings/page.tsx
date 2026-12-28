"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  Check,
  Clock,
  Download,
  FolderOpen,
  FolderSync,
  HardDrive,
  Plug,
  Sparkles,
} from "lucide-react";
import { DrishoMark, DrishoWordmark } from "@/components/DrishoLogo";
import { OnboardingWizard } from "@/components/OnboardingWizard";
import {
  DRISHO_ANDROID_APK_URL,
  DRISHO_LINUX_APPIMAGE_URL,
  DRISHO_MAC_DMG_URL,
  DRISHO_WEBSITE_URL,
  DRISHO_WINDOWS_EXE_URL,
  InstallAppButton,
} from "@/components/InstallAppButton";
import { triggerSplashReplay } from "@/components/SplashScreen";
import { UpdatesSettingsCard } from "@/components/UpdatesSettingsCard";
import { formatExportFilename, triggerDownload } from "@/lib/export";
import {
  AI_PROVIDER_META,
  deleteAiApiKey,
  getAiKeyStorageSecurityInfo,
  hasAiApiKey,
  saveAiApiKey,
  type AiProvider,
} from "@/lib/ai";
import {
  getGoogleAuthStatus,
  setCustomGoogleClientId,
  signInGoogle,
  signOutGoogle,
  type GoogleAuthStatus,
} from "@/lib/google";
import {
  changeFolderLocation,
  checkFolderReachable,
  detectStorageCapabilities,
  exportEverythingAsZip,
  isBackupOverdue,
  pickAndConnectFolder,
  reconnectFolder,
  switchToAppStorage,
  type FolderState,
  type StorageCapabilityInfo,
} from "@/lib/storage";
import { useRouter } from "next/navigation";
import { createEmptyDocument } from "@/lib/editor/helpers";
import { createSampleScriptDocument } from "@/lib/editor/sample";
import {
  generateUuid,
  getAllScriptsLocal,
  getDictionaryLocal,
  getSettingsLocal,
  saveScriptLocal,
  saveSettingsLocal,
  syncSettingsRemote,
} from "@/lib/sync";
import { applyThemeToDom, resolveEffectiveTheme } from "@/lib/theme";
import {
  DEFAULT_SETTINGS,
  ELEMENT_META,
  ELEMENT_ORDER,
  THEME_META,
  THEME_ORDER,
  type AppSettings,
  type ElementType,
  type PaperSize,
  type SyncTarget,
  type ThemeMode,
  type TypingLanguage,
} from "@/lib/types";

export default function SettingsPage() {
  const router = useRouter();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [savedNotice, setSavedNotice] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [folderState, setFolderState] = useState<FolderState>({
    mode: "app",
    status: "app_only",
    folderLabel: "App storage",
  });
  const [caps, setCaps] = useState<StorageCapabilityInfo>({
    capability: "app-only",
    supportsFolderPicker: false,
    isMobileBrowser: false,
    browserLabel: "Browser",
  });
  const [scriptCount, setScriptCount] = useState(0);
  const [storageFeedback, setStorageFeedback] = useState<string | null>(null);
  const [googleStatus, setGoogleStatus] = useState<GoogleAuthStatus>({
    connected: false,
    configured: false,
  });
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleMsg, setGoogleMsg] = useState<string | null>(null);
  const [customClientId, setCustomClientId] = useState("");
  const [aiKeyInput, setAiKeyInput] = useState("");
  const [aiHasKey, setAiHasKey] = useState(false);
  const [aiMsg, setAiMsg] = useState<string | null>(null);

  const selectedAiProvider: AiProvider =
    (settings.ai?.provider as AiProvider) || "gemini";
  const aiSecurity = getAiKeyStorageSecurityInfo();

  const refreshStorageState = useCallback(async () => {
    const detected = detectStorageCapabilities();
    const [loaded, state, scripts, gStatus] = await Promise.all([
      getSettingsLocal(),
      checkFolderReachable(),
      getAllScriptsLocal(false),
      getGoogleAuthStatus(),
    ]);
    const prov = (loaded.ai?.provider as AiProvider) || "gemini";
    const keyPresent = await hasAiApiKey(prov);
    setCaps(detected);
    setSettings(loaded);
    setFolderState(state);
    setScriptCount(scripts.length);
    setGoogleStatus(gStatus);
    setAiHasKey(keyPresent);
    applyThemeToDom(loaded);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      getSettingsLocal(),
      checkFolderReachable(),
      getAllScriptsLocal(false),
      getGoogleAuthStatus(),
    ]).then(async ([loaded, state, scripts, gStatus]) => {
      if (!active) return;
      const prov = (loaded.ai?.provider as AiProvider) || "gemini";
      const keyPresent = await hasAiApiKey(prov);
      if (!active) return;
      setCaps(detectStorageCapabilities());
      setSettings(loaded);
      setFolderState(state);
      setScriptCount(scripts.length);
      setGoogleStatus(gStatus);
      setAiHasKey(keyPresent);
      applyThemeToDom(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  const updateSettings = async (next: AppSettings) => {
    const withTimestamp: AppSettings = {
      ...next,
      updatedAt: new Date().toISOString(),
    };
    setSettings(withTimestamp);
    applyThemeToDom(withTimestamp);
    await saveSettingsLocal(withTimestamp);
    syncSettingsRemote(withTimestamp).catch(() => {});
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1200);
  };

  const handleDownloadAllBackup = async () => {
    const [scripts, dictionary] = await Promise.all([
      getAllScriptsLocal(true),
      getDictionaryLocal(),
    ]);
    const payload = {
      app: "DRISHO",
      exportedAt: new Date().toISOString(),
      schema: 1,
      scripts,
      dictionary,
      settings,
    };
    triggerDownload(
      formatExportFilename("drisho-backup", "json"),
      JSON.stringify(payload, null, 2),
      "application/json",
    );
  };

  const handleDownloadAllZip = async () => {
    const res = await exportEverythingAsZip();
    setStorageFeedback(`Downloaded ${res.filename} (${res.fileCount} files).`);
    await refreshStorageState();
  };

  const handlePickFolder = async () => {
    setStorageFeedback(null);
    const res = await pickAndConnectFolder();
    if (res.ok) {
      setStorageFeedback(
        `Connected folder "${res.state.folderLabel}"${res.imported ? ` (imported ${res.imported} scripts)` : ""}.`,
      );
      await refreshStorageState();
    }
  };

  const handleReconnectFolder = async () => {
    setStorageFeedback(null);
    const res = await reconnectFolder();
    if (res.ok) {
      setStorageFeedback(`Reconnected folder "${res.state.folderLabel}".`);
      await refreshStorageState();
    }
  };

  const handleChangeLocation = async (mode: "copy" | "move") => {
    setStorageFeedback(null);
    const res = await changeFolderLocation(mode);
    if (res.ok) {
      setStorageFeedback(
        `${mode === "move" ? "Moved" : "Copied"} & verified ${res.verifiedCount} files to "${res.state.folderLabel}".`,
      );
      await refreshStorageState();
    } else if (res.error) {
      setStorageFeedback(res.error);
    }
  };

  const handleUseAppStorage = async () => {
    await switchToAppStorage();
    setStorageFeedback("Switched to App storage (files in your previous folder were kept).");
    await refreshStorageState();
  };

  const handleConnectGoogle = async () => {
    setGoogleBusy(true);
    setGoogleMsg(null);
    try {
      if (customClientId.trim()) {
        setCustomGoogleClientId(customClientId.trim());
      }
      const session = await signInGoogle({
        interactive: true,
        clientId: customClientId.trim() || undefined,
      });
      setGoogleMsg(
        `Connected${session.email ? ` as ${session.email}` : ""} (${session.provider}).`,
      );
      await refreshStorageState();
    } catch (err) {
      setGoogleMsg(err instanceof Error ? err.message : "Google sign-in failed.");
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setGoogleBusy(true);
    setGoogleMsg(null);
    try {
      await signOutGoogle();
      setGoogleMsg("Disconnected Google account and revoked token.");
      await refreshStorageState();
    } finally {
      setGoogleBusy(false);
    }
  };

  const backupOverdue = isBackupOverdue(settings.lastBackupAt, scriptCount);
  const effectiveTheme = resolveEffectiveTheme(settings);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-[var(--bg-surface)] border-b border-[var(--border-color)] px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              aria-label="Back to scripts"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <DrishoMark size={24} interactive />
            <h1 className="text-base font-mono font-bold tracking-wide">Settings</h1>
          </div>
          {savedNotice && (
            <span className="text-xs font-mono font-medium text-[var(--accent)]">Saved</span>
          )}
        </div>
      </header>

      <main id="main-content" className="flex-1 max-w-2xl w-full mx-auto px-4 py-6 space-y-6">
        {/* Section 1: Storage (v3) */}
        <section
          data-testid="settings-storage-section"
          className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-mono font-semibold text-sm uppercase tracking-wider flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[var(--accent)]" />
                Storage
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Scripts save as plain <code className="font-mono">.fountain</code> text files with{" "}
                <code className="font-mono">.drisho.json</code> sidecars and snapshots.
              </p>
            </div>
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-[var(--bg-app)] border border-[var(--border-color)]">
              {caps.browserLabel}
            </span>
          </div>

          <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-color)] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-[var(--text-secondary)]">Current location:</span>
              <span className="font-semibold text-[var(--text-primary)]" data-testid="storage-location-label">
                {folderState.mode === "folder" ? folderState.folderLabel : "App storage (IndexedDB)"}
              </span>
            </div>
            {folderState.folderPath && (
              <p className="text-[11px] font-mono text-[var(--text-secondary)] break-all">
                {folderState.folderPath}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-[var(--text-secondary)]">Last ZIP backup:</span>
              <span className={backupOverdue ? "text-[var(--warning)] font-semibold" : ""}>
                {settings.lastBackupAt
                  ? new Date(settings.lastBackupAt).toLocaleDateString()
                  : "Never"}
                {backupOverdue ? " (7+ days reminder)" : ""}
              </span>
            </div>
          </div>

          {!caps.supportsFolderPicker && (
            <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-app)] border border-[var(--border-color)] rounded-xl p-3">
              {caps.browserLabel} does not support direct folder picking. Your scripts stay safely in
              app storage, and you can download a full ZIP archive anytime or use cloud sync.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {caps.supportsFolderPicker && (
              <button
                type="button"
                onClick={handlePickFolder}
                data-testid="pick-folder-btn"
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold inline-flex items-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                {folderState.mode === "folder" ? "Switch folder…" : "Pick folder…"}
              </button>
            )}

            {folderState.mode === "folder" &&
              (folderState.status === "needs_reconnect" || folderState.status === "unreachable") && (
                <button
                  type="button"
                  onClick={handleReconnectFolder}
                  data-testid="settings-reconnect-folder-btn"
                  className="min-h-[40px] px-3.5 rounded-xl bg-[var(--warning-soft)] text-[var(--warning)] text-xs font-mono font-semibold inline-flex items-center gap-1.5"
                >
                  <FolderSync className="w-3.5 h-3.5" />
                  Reconnect folder
                </button>
              )}

            {caps.supportsFolderPicker && folderState.mode === "folder" && (
              <>
                <button
                  type="button"
                  onClick={() => handleChangeLocation("move")}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono"
                >
                  Move files to new folder…
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeLocation("copy")}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono"
                >
                  Copy files to new folder…
                </button>
                <button
                  type="button"
                  onClick={handleUseAppStorage}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono text-[var(--text-secondary)]"
                >
                  Use App storage
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleDownloadAllZip}
              data-testid="download-all-zip"
              className="min-h-[40px] px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
              Download everything (.zip)
            </button>
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              data-testid="open-wizard-btn"
              className="min-h-[40px] px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
              Guided Setup Wizard
            </button>
          </div>

          {storageFeedback && (
            <p className="text-xs font-mono text-[var(--accent)]" data-testid="storage-feedback">
              {storageFeedback}
            </p>
          )}

          <div className="flex items-center justify-between gap-4 pt-2 border-t border-[var(--border-color)]">
            <div>
              <label htmlFor="default-sync-target" className="text-sm block">
                Default cloud sync target
              </label>
              <span className="text-xs text-[var(--text-secondary)]">
                Each script uses at most one cloud target to prevent duplicate conflicts.
              </span>
            </div>
            <select
              id="default-sync-target"
              data-testid="default-sync-target-select"
              value={settings.defaultSyncTarget ?? "none"}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  defaultSyncTarget: e.target.value as SyncTarget,
                })
              }
              className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono shrink-0"
            >
              <option value="none">None (Device only)</option>
              <option value="drive">Google Drive (Recommended)</option>
              <option value="supabase">Supabase (Self-hosted)</option>
            </select>
          </div>
        </section>

        {/* Section 2: Integrations (v3) */}
        <section
          data-testid="settings-integrations-section"
          className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-mono font-semibold text-sm uppercase tracking-wider flex items-center gap-2">
                <Plug className="w-4 h-4 text-[var(--accent)]" />
                Integrations
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Optional connections. Offline writing works with all integrations disconnected.
              </p>
            </div>
            {googleStatus.connected ? (
              <button
                type="button"
                onClick={handleDisconnectGoogle}
                disabled={googleBusy}
                data-testid="google-disconnect-btn"
                className="min-h-[38px] px-3.5 rounded-xl bg-[var(--danger-soft)] text-[var(--danger)] text-xs font-mono font-semibold"
              >
                {googleBusy ? "Disconnecting…" : "Disconnect Google"}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectGoogle}
                disabled={googleBusy}
                data-testid="google-connect-btn"
                className="min-h-[38px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold"
              >
                {googleBusy ? "Connecting…" : "Connect Google"}
              </button>
            )}
          </div>

          {googleStatus.email && (
            <p className="text-xs font-mono text-[var(--accent)]">
              Signed in as {googleStatus.email}
            </p>
          )}
          {googleMsg && (
            <p className="text-xs font-mono text-[var(--text-secondary)]" data-testid="google-auth-msg">
              {googleMsg}
            </p>
          )}

          {!googleStatus.configured && !googleStatus.connected && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="text"
                value={customClientId}
                onChange={(e) => setCustomClientId(e.target.value)}
                placeholder="Google OAuth Client ID (optional self-hosted override)"
                aria-label="Google OAuth Client ID"
                className="flex-1 px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-xs font-mono"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-color)] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold">Google Drive Sync</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                  {googleStatus.connected || settings.integrations?.driveConnected
                    ? "Connected"
                    : "Not connected"}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Keeps a visible <code className="font-mono">Drisho</code> folder in sync using{" "}
                <code className="font-mono">drive.file</code> scope.
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-color)] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold">Google Docs (One-way)</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                  {googleStatus.connected || settings.integrations?.docsConnected
                    ? "Ready"
                    : "Not connected"}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Send a formatted script to <code className="font-mono">Drisho/Docs</code> with one tap.
              </p>
            </div>
          </div>
        </section>

        {/* Section 3: AI (v3) */}
        <section
          data-testid="settings-ai-section"
          className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-mono font-semibold text-sm uppercase tracking-wider flex items-center gap-2">
                <Bot className="w-4 h-4 text-[var(--accent)]" />
                AI Assistant (BYOK)
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Optional, private, bring-your-own-key assistance. Off by default.
              </p>
            </div>
            <input
              type="checkbox"
              aria-label="Enable AI assistant"
              data-testid="ai-enabled-toggle"
              checked={Boolean(settings.ai?.enabled)}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  ai: {
                    ...settings.ai,
                    enabled: e.target.checked,
                  },
                })
              }
              className="w-5 h-5 accent-[var(--accent)] shrink-0"
            />
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] bg-[var(--bg-app)] border border-[var(--border-color)] rounded-xl p-3">
            Your API key stays on this device only and is never written into your scripts folder,
            sidecars, Google Drive, or Supabase.
            {aiSecurity.warning ? ` ${aiSecurity.warning}` : " Stored encrypted in your OS/Android keystore."}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ai-provider-select" className="block text-xs font-mono text-[var(--text-secondary)] mb-1">
                Provider
              </label>
              <select
                id="ai-provider-select"
                data-testid="ai-provider-select"
                value={selectedAiProvider}
                onChange={async (e) => {
                  const nextProv = e.target.value as AiProvider;
                  await updateSettings({
                    ...settings,
                    ai: {
                      ...settings.ai,
                      provider: nextProv,
                      model: AI_PROVIDER_META[nextProv].defaultModel,
                    },
                  });
                  setAiHasKey(await hasAiApiKey(nextProv));
                  setAiKeyInput("");
                  setAiMsg(null);
                }}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
              >
                {(Object.keys(AI_PROVIDER_META) as AiProvider[]).map((prov) => (
                  <option key={prov} value={prov}>
                    {AI_PROVIDER_META[prov].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ai-model-input" className="block text-xs font-mono text-[var(--text-secondary)] mb-1">
                Model
              </label>
              <input
                id="ai-model-input"
                type="text"
                value={settings.ai?.model ?? AI_PROVIDER_META[selectedAiProvider].defaultModel}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    ai: {
                      ...settings.ai,
                      provider: selectedAiProvider,
                      model: e.target.value,
                    },
                  })
                }
                placeholder={AI_PROVIDER_META[selectedAiProvider].defaultModel}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
              />
            </div>
          </div>

          {AI_PROVIDER_META[selectedAiProvider].requiresKey && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  value={aiKeyInput}
                  onChange={(e) => setAiKeyInput(e.target.value)}
                  placeholder={
                    aiHasKey
                      ? "Key saved on this device (enter new key to replace)"
                      : `Enter ${AI_PROVIDER_META[selectedAiProvider].label} API key`
                  }
                  aria-label="AI provider API key"
                  data-testid="ai-api-key-input"
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
                />
                <button
                  type="button"
                  data-testid="ai-save-key-btn"
                  onClick={async () => {
                    if (!aiKeyInput.trim()) return;
                    await saveAiApiKey(selectedAiProvider, aiKeyInput);
                    setAiKeyInput("");
                    setAiHasKey(true);
                    setAiMsg(`Saved ${AI_PROVIDER_META[selectedAiProvider].label} key on this device.`);
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold"
                >
                  Save key
                </button>
                {aiHasKey && (
                  <button
                    type="button"
                    data-testid="ai-remove-key-btn"
                    onClick={async () => {
                      await deleteAiApiKey(selectedAiProvider);
                      setAiHasKey(false);
                      setAiMsg(`Removed ${AI_PROVIDER_META[selectedAiProvider].label} key from this device.`);
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--danger-soft)] text-[var(--danger)] text-xs font-mono font-semibold"
                  >
                    Remove key
                  </button>
                )}
              </div>
              {aiMsg && (
                <p className="text-xs font-mono text-[var(--accent)]">{aiMsg}</p>
              )}
            </div>
          )}
        </section>

        <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-mono font-semibold text-sm uppercase tracking-wider">Theme</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                All three v2 themes are tuned for dark, high-contrast outdoor legibility.
              </p>
            </div>
            {settings.autoSwitchThemeByTime && (
              <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                Active: {THEME_META[effectiveTheme].name}
              </span>
            )}
          </div>

          {/* Live preview theme picker */}
          <div
            role="radiogroup"
            aria-label="Theme"
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            {THEME_ORDER.map((themeKey: ThemeMode) => {
              const meta = THEME_META[themeKey];
              const isSelected = settings.theme === themeKey;
              const isActive = effectiveTheme === themeKey;
              return (
                <button
                  key={themeKey}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  data-testid={`theme-option-${themeKey}`}
                  onClick={() =>
                    updateSettings({
                      ...settings,
                      theme: themeKey,
                      autoSwitchThemeByTime: false,
                    })
                  }
                  className={`text-left rounded-xl p-3 border transition ${
                    isSelected
                      ? "border-[var(--accent)] ring-1 ring-[var(--accent)]"
                      : "border-[var(--border-color)] hover:border-[var(--border-strong)]"
                  }`}
                  style={{
                    backgroundColor: meta.bgApp,
                    color: meta.textPrimary,
                  }}
                >
                  {/* Live mini preview box */}
                  <div
                    className="rounded-lg p-3 mb-2.5 border flex flex-col gap-2"
                    style={{
                      backgroundColor: meta.bgSurface,
                      borderColor: meta.borderColor,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        style={{
                          color: meta.logoColor,
                          filter:
                            themeKey === "cyberpunk" && !settings.reducedMotion
                              ? "drop-shadow(0 0 6px rgba(34, 230, 255, 0.45))"
                              : "none",
                        }}
                      >
                        <DrishoWordmark width={120} />
                      </span>
                      {isSelected && (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: meta.accent,
                            color: meta.bgApp,
                          }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono opacity-80">
                      <span>দৃশ্য · INT. ঘর</span>
                      <span
                        className="px-1.5 py-0.5 rounded font-semibold"
                        style={{
                          backgroundColor: meta.accent,
                          color: meta.bgApp,
                        }}
                      >
                        বাং
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold">{meta.name}</span>
                    {isActive && settings.autoSwitchThemeByTime && (
                      <span className="text-[10px] font-mono opacity-75">Now</span>
                    )}
                  </div>
                  <p className="text-[11px] opacity-75 mt-0.5 leading-snug">
                    {meta.logoTreatment}
                  </p>
                </button>
              );
            })}
          </div>

          <label className="flex items-start justify-between gap-4 pt-1 cursor-pointer">
            <div>
              <span className="text-sm font-medium flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[var(--accent)]" />
                Auto-switch theme by time of day
              </span>
              <p className="text-xs font-mono text-[var(--text-secondary)] mt-0.5">
                06:00–18:00 Matte Black · 18:00–22:00 Dracula · 22:00–06:00 Cyberpunk
              </p>
            </div>
            <input
              type="checkbox"
              data-testid="auto-switch-theme-toggle"
              checked={settings.autoSwitchThemeByTime}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  autoSwitchThemeByTime: e.target.checked,
                })
              }
              className="w-5 h-5 mt-0.5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm font-medium">Reduced motion</span>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Disables launch splash animation, Cyberpunk scanline, and logo glow.
              </p>
            </div>
            <input
              type="checkbox"
              data-testid="reduced-motion-toggle"
              checked={settings.reducedMotion}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  reducedMotion: e.target.checked,
                })
              }
              className="w-5 h-5 mt-0.5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <div className="flex items-center justify-between gap-4 pt-1 border-t border-[var(--border-color)]">
            <span className="text-xs font-mono text-[var(--text-secondary)]">
              Preview launch identity
            </span>
            <button
              type="button"
              onClick={triggerSplashReplay}
              className="min-h-[40px] px-3 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-xs font-mono font-medium inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Replay Splash
            </button>
          </div>
        </section>

        <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4">
          <h2 className="font-mono font-semibold text-sm uppercase tracking-wider">
            Page & Exports
          </h2>

          <div className="flex items-center justify-between gap-4">
            <label htmlFor="paper-size-select" className="text-sm">
              Paper size (PDF)
            </label>
            <select
              id="paper-size-select"
              value={settings.paperSize}
              onChange={(e) =>
                updateSettings({ ...settings, paperSize: e.target.value as PaperSize })
              }
              className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
            >
              <option value="a4">A4 (Default)</option>
              <option value="letter">US Letter</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-4">
            <label htmlFor="font-size-select" className="text-sm">
              Font size (pt)
            </label>
            <select
              id="font-size-select"
              value={settings.fontSize}
              onChange={(e) =>
                updateSettings({ ...settings, fontSize: Number(e.target.value) })
              }
              className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
            >
              <option value={11}>11 pt</option>
              <option value={12}>12 pt (Standard)</option>
              <option value={13}>13 pt</option>
              <option value={14}>14 pt</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm block">Typewriter scroll by default</span>
              <span className="text-xs text-[var(--text-secondary)]">
                Keeps the active screenplay line vertically centered while writing.
              </span>
            </div>
            <input
              type="checkbox"
              data-testid="typewriter-default-toggle"
              checked={settings.typewriterScroll}
              onChange={(e) =>
                updateSettings({ ...settings, typewriterScroll: e.target.checked })
              }
              className="w-5 h-5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm block">Smart quotes &amp; Bengali punctuation</span>
              <span className="text-xs text-[var(--text-secondary)]">
                Converts <code className="font-mono">.</code> to <code className="font-mono">।</code> in বাং mode and uses typographic quotes.
              </span>
            </div>
            <input
              type="checkbox"
              data-testid="smart-punct-toggle"
              checked={settings.smartBengaliPunctuation}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  smartBengaliPunctuation: e.target.checked,
                })
              }
              className="w-5 h-5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm block">Auto dashes &amp; ellipsis</span>
              <span className="text-xs text-[var(--text-secondary)]">
                Converts <code className="font-mono">--</code> to <code className="font-mono">—</code> and <code className="font-mono">...</code> to <code className="font-mono">…</code> in prose blocks.
              </span>
            </div>
            <input
              type="checkbox"
              data-testid="auto-dashes-toggle"
              checked={settings.autoDashesAndEllipsis}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  autoDashesAndEllipsis: e.target.checked,
                })
              }
              className="w-5 h-5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm">Show scene numbers</span>
            <input
              type="checkbox"
              checked={settings.showSceneNumbers}
              onChange={(e) =>
                updateSettings({ ...settings, showSceneNumbers: e.target.checked })
              }
              className="w-5 h-5 accent-[var(--accent)]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm block">Show DRISHO header in exports</span>
              <span className="text-xs text-[var(--text-secondary)]">
                Adds text wordmark header in PDF, Markdown, and TXT exports.
              </span>
            </div>
            <input
              type="checkbox"
              data-testid="export-header-toggle"
              checked={settings.showExportHeader}
              onChange={(e) =>
                updateSettings({ ...settings, showExportHeader: e.target.checked })
              }
              className="w-5 h-5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm">Include title page in PDF</span>
            <input
              type="checkbox"
              checked={settings.showTitlePage}
              onChange={(e) =>
                updateSettings({ ...settings, showTitlePage: e.target.checked })
              }
              className="w-5 h-5 accent-[var(--accent)]"
            />
          </label>

          {settings.showTitlePage && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm">Author name</span>
              <input
                type="text"
                value={settings.titlePageAuthor}
                onChange={(e) =>
                  updateSettings({ ...settings, titlePageAuthor: e.target.value })
                }
                placeholder="Author name"
                className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm w-48"
              />
            </div>
          )}
        </section>

        <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3">
          <h2 className="font-mono font-semibold text-sm uppercase tracking-wider">
            Default Typing Language per Element
          </h2>
          {ELEMENT_ORDER.map((type: ElementType) => (
            <div key={type} className="flex items-center justify-between gap-4">
              <label htmlFor={`default-lang-${type}`} className="text-sm">
                {ELEMENT_META[type].label}
              </label>
              <select
                id={`default-lang-${type}`}
                value={settings.defaultLanguageByElement[type]}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    defaultLanguageByElement: {
                      ...settings.defaultLanguageByElement,
                      [type]: e.target.value as TypingLanguage,
                    },
                  })
                }
                className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
              >
                <option value="bn">বাং (Banglish)</option>
                <option value="en">EN (English)</option>
              </select>
            </div>
          ))}
        </section>

        <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3">
          <h2 className="font-mono font-semibold text-sm uppercase tracking-wider">
            App &amp; Backup
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Install DRISHO on Windows, macOS, Linux, Android, or iOS/PWA for offline writing, or
            export all scripts, dictionary entries, and settings as a single JSON backup file.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <InstallAppButton variant="card" />
            <a
              href={DRISHO_WINDOWS_EXE_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="download-windows-exe"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-[var(--accent)]" />
              Windows (.exe)
            </a>
            <a
              href={DRISHO_MAC_DMG_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="download-mac-dmg"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-[var(--accent)]" />
              macOS (.dmg)
            </a>
            <a
              href={DRISHO_LINUX_APPIMAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="download-linux-appimage"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-[var(--accent)]" />
              Linux (.AppImage)
            </a>
            <a
              href={DRISHO_ANDROID_APK_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="download-android-apk"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-[var(--accent)]" />
              Android (.apk)
            </a>
            <a
              href={`${DRISHO_WEBSITE_URL}/#install`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="visit-website-link"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2 text-[var(--text-secondary)]"
            >
              All Downloads &amp; iOS
            </a>
            <button
              type="button"
              onClick={handleDownloadAllBackup}
              data-testid="download-all-scripts"
              className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              Download all scripts
            </button>
            <Link
              href="/privacy"
              data-testid="privacy-note-link"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              Privacy Note
            </Link>
          </div>
        </section>

        <UpdatesSettingsCard settings={settings} onUpdateSettings={updateSettings} />
      </main>

      <OnboardingWizard
        mode="modal"
        open={wizardOpen}
        onClose={() => {
          setWizardOpen(false);
          void refreshStorageState();
        }}
        onComplete={() => {
          void refreshStorageState();
        }}
        onOpenSample={async () => {
          const now = new Date().toISOString();
          const record = {
            id: generateUuid(),
            userId: "local",
            title: "চা-দোকানের সন্ধ্যা (Sample)",
            content: createSampleScriptDocument(),
            revision: 1,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            dirty: true,
            syncTarget: settings.defaultSyncTarget ?? "none",
          };
          await saveScriptLocal(record);
          setWizardOpen(false);
          router.push(`/script/${record.id}`);
        }}
        onStartNew={async () => {
          const now = new Date().toISOString();
          const record = {
            id: generateUuid(),
            userId: "local",
            title: "Untitled",
            content: createEmptyDocument(),
            revision: 1,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            dirty: true,
            syncTarget: settings.defaultSyncTarget ?? "none",
          };
          await saveScriptLocal(record);
          setWizardOpen(false);
          router.push(`/script/${record.id}`);
        }}
      />
    </div>
  );
}
