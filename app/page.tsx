"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Copy,
  FilePlus2,
  FileText,
  FileUp,
  HelpCircle,
  LogIn,
  Pencil,
  RotateCcw,
  Settings,
  Trash2,
} from "lucide-react";
import { DrishoBrandLockup, DrishoMark } from "@/components/DrishoLogo";
import { InstallAppButton, InstallPwaBanner } from "@/components/InstallAppButton";
import { ModeSwitch } from "@/components/ModeSwitch";
import { OnboardingWizard } from "@/components/OnboardingWizard";
import { QuickGuideModal } from "@/components/QuickGuideModal";
import { StorageStatusBadge } from "@/components/StorageStatusBadge";
import { applyDocumentTitleForMode, persistLastMode, resolveModeSwitchHref } from "@/lib/mode";
import { createEmptyDocument } from "@/lib/editor/helpers";
import { createSampleScriptDocument } from "@/lib/editor/sample";
import { parseFountain } from "@/lib/export";
import {
  flushGoogleDocsQueue,
  getValidGoogleToken,
  resolveRemoteDriveDelete,
  syncAllWithDriveWithRetry,
  trashDriveFile,
  type PendingRemoteDelete,
} from "@/lib/google";
import { deleteScriptFromFolder, loadScriptsFromFolder } from "@/lib/storage";
import {
  deleteScriptPermanentlyLocal,
  deleteScriptRemote,
  generateUuid,
  getAllScriptsLocal,
  getSettingsLocal,
  getSupabaseBrowserClient,
  isSupabaseConfigured,
  saveScriptLocal,
  syncAllWithServer,
  syncScriptWithServer,
} from "@/lib/sync";
import { getDocumentKind, type ScriptRecord, type SyncStatus } from "@/lib/types";

const STATUS_BADGE: Record<SyncStatus, string> = {
  saved_local: "Saved on device",
  synced: "Synced",
  offline: "Offline",
  conflict: "Conflict",
  syncing: "Syncing...",
};

export default function ScriptListPage() {
  const router = useRouter();
  const [scripts, setScripts] = useState<ScriptRecord[]>([]);
  const [trashScripts, setTrashScripts] = useState<ScriptRecord[]>([]);
  const [showTrash, setShowTrash] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("saved_local");
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);
  const [showWizard, setShowWizard] = useState(false);
  const [pendingRemoteDeletes, setPendingRemoteDeletes] = useState<PendingRemoteDelete[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshScripts = useCallback(async () => {
    const all = await getAllScriptsLocal(true);
    const onlyScripts = all.filter((s) => getDocumentKind(s) === "screenplay");
    setScripts(onlyScripts.filter((s) => !s.deletedAt));
    setTrashScripts(onlyScripts.filter((s) => Boolean(s.deletedAt)));
  }, []);

  const runDriveSyncPass = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSyncStatus("offline");
      return;
    }
    const [settings, all] = await Promise.all([
      getSettingsLocal(),
      getAllScriptsLocal(true),
    ]);
    const hasDriveScripts =
      settings.defaultSyncTarget === "drive" ||
      settings.integrations?.driveConnected ||
      all.some((s) => s.syncTarget === "drive");
    if (!hasDriveScripts) return;

    const token = await getValidGoogleToken();
    if (!token) return;

    await flushGoogleDocsQueue(token.accessToken).catch(() => {});

    setSyncStatus("syncing");
    const res = await syncAllWithDriveWithRetry({
      accessToken: token.accessToken,
      maxRetries: 2,
      baseDelayMs: 600,
    });
    setSyncStatus(
      res.state === "synced"
        ? "synced"
        : res.state === "waiting"
          ? "offline"
          : "conflict",
    );
    if (res.pendingRemoteDeletes.length > 0) {
      setPendingRemoteDeletes(res.pendingRemoteDeletes);
    }
    await refreshScripts();
  }, [refreshScripts]);

  useEffect(() => {
    let active = true;
    (async () => {
      await loadScriptsFromFolder().catch(() => {});
      const [all, loadedSettings] = await Promise.all([
        getAllScriptsLocal(true),
        getSettingsLocal(),
      ]);
      if (!active) return;
      applyDocumentTitleForMode("script");
      void persistLastMode("script");
      const onlyScripts = all.filter((s) => getDocumentKind(s) === "screenplay");
      const activeScripts = onlyScripts.filter((s) => !s.deletedAt);
      setScripts(activeScripts);
      setTrashScripts(onlyScripts.filter((s) => Boolean(s.deletedAt)));
      if (!loadedSettings.wizardCompleted && activeScripts.length === 0) {
        setShowWizard(true);
      }

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setSyncStatus("offline");
        return;
      }

      await runDriveSyncPass();

      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!active) return;
        setUserEmail(user?.email ?? null);
        if (user) {
          setSyncStatus("syncing");
          const res = await syncAllWithServer();
          if (!active) return;
          setSyncStatus(res.status);
          const refreshed = await getAllScriptsLocal(true);
          if (!active) return;
          const refreshedScripts = refreshed.filter((s) => getDocumentKind(s) === "screenplay");
          setScripts(refreshedScripts.filter((s) => !s.deletedAt));
          setTrashScripts(refreshedScripts.filter((s) => Boolean(s.deletedAt)));
        }
      }
    })();

    const onOnlineOrFocus = () => {
      void runDriveSyncPass();
    };
    window.addEventListener("online", onOnlineOrFocus);
    window.addEventListener("focus", onOnlineOrFocus);
    return () => {
      active = false;
      window.removeEventListener("online", onOnlineOrFocus);
      window.removeEventListener("focus", onOnlineOrFocus);
    };
  }, [runDriveSyncPass]);

  const handleNewScript = async () => {
    const settings = await getSettingsLocal();
    const now = new Date().toISOString();
    const record: ScriptRecord = {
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
    router.push(`/script/${record.id}`);
  };

  const handleOpenSampleScript = async () => {
    const settings = await getSettingsLocal();
    const now = new Date().toISOString();
    const record: ScriptRecord = {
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
    router.push(`/script/${record.id}`);
  };

  const handleDuplicate = async (script: ScriptRecord) => {
    const now = new Date().toISOString();
    const copy: ScriptRecord = {
      id: generateUuid(),
      userId: script.userId,
      title: `${script.title} (Copy)`,
      content: structuredClone(script.content),
      revision: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      dirty: true,
    };
    await saveScriptLocal(copy);
    await refreshScripts();
  };

  const handleSoftDelete = async (script: ScriptRecord) => {
    const updated: ScriptRecord = {
      ...script,
      deletedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      dirty: true,
    };
    await saveScriptLocal(updated);
    syncScriptWithServer(updated).catch(() => {});
    await refreshScripts();
  };

  const handleRestore = async (script: ScriptRecord) => {
    const updated: ScriptRecord = {
      ...script,
      deletedAt: null,
      updatedAt: new Date().toISOString(),
      dirty: true,
    };
    await saveScriptLocal(updated);
    syncScriptWithServer(updated).catch(() => {});
    await refreshScripts();
  };

  const handlePermanentDelete = async (script: ScriptRecord) => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Permanently delete "${script.title}"? This script and its snapshots cannot be recovered.`)
    ) {
      return;
    }
    await deleteScriptPermanentlyLocal(script.id);
    await deleteScriptFromFolder(script);
    await deleteScriptRemote(script.id).catch(() => {});
    if (script.driveMeta?.fountainFileId || script.driveMeta?.sidecarFileId) {
      try {
        const session = await getValidGoogleToken();
        if (session?.accessToken) {
          if (script.driveMeta.fountainFileId) {
            await trashDriveFile(session.accessToken, script.driveMeta.fountainFileId).catch(() => {});
          }
          if (script.driveMeta.sidecarFileId) {
            await trashDriveFile(session.accessToken, script.driveMeta.sidecarFileId).catch(() => {});
          }
        }
      } catch {
        // Ignore offline/auth errors during permanent delete cleanup
      }
    }
    await refreshScripts();
  };

  const commitRename = async (script: ScriptRecord) => {
    const clean = renameValue.trim().normalize("NFC");
    setRenamingId(null);
    if (!clean || clean === script.title) return;
    const updated: ScriptRecord = {
      ...script,
      title: clean,
      updatedAt: new Date().toISOString(),
      dirty: true,
    };
    await saveScriptLocal(updated);
    syncScriptWithServer(updated).catch(() => {});
    await refreshScripts();
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const now = new Date().toISOString();

    if (file.name.endsWith(".json")) {
      try {
        const parsed = JSON.parse(text) as { scripts?: ScriptRecord[] } | ScriptRecord;
        const list = Array.isArray((parsed as { scripts?: ScriptRecord[] }).scripts)
          ? (parsed as { scripts: ScriptRecord[] }).scripts
          : [parsed as ScriptRecord];
        for (const item of list) {
          if (item?.content?.blocks) {
            await saveScriptLocal({
              ...item,
              id: item.id || generateUuid(),
              dirty: true,
              updatedAt: now,
            });
          }
        }
        await refreshScripts();
      } catch {
        // Invalid JSON backup ignored cleanly
      }
    } else {
      const baseTitle = file.name.replace(/\.(fountain|txt|md)$/i, "");
      const { title, document } = parseFountain(text);
      const record: ScriptRecord = {
        id: generateUuid(),
        userId: "local",
        title: title || baseTitle || "Imported Script",
        content: document,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        dirty: true,
      };
      await saveScriptLocal(record);
      router.push(`/script/${record.id}`);
    }
    e.target.value = "";
  };

  const displayed = showTrash ? trashScripts : scripts;

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-[var(--bg-surface)] border-b border-[var(--border-color)] px-2.5 sm:px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0 flex items-center gap-2 sm:gap-3">
            <h1 className="flex items-center shrink-0">
              <Link href="/" className="inline-flex items-center py-0.5" aria-label="DRISHO Home">
                <span className="sm:hidden">
                  <DrishoMark size={24} interactive />
                </span>
                <span className="hidden sm:inline-flex">
                  <DrishoBrandLockup wordmarkWidth={136} subtitle="দৃশ্য" />
                </span>
              </Link>
            </h1>
            <ModeSwitch
              mode="script"
              onChange={async (next) => {
                if (next === "story") {
                  const href = await resolveModeSwitchHref("story", { preferLibrary: true });
                  router.push(href);
                }
              }}
            />
          </div>

          <nav aria-label="Primary" className="flex items-center gap-0.5 sm:gap-1.5 shrink-0 font-mono">
            <span className="hidden sm:inline-flex">
              <InstallAppButton />
            </span>
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              data-testid="quick-guide-btn"
              className="min-h-[44px] min-w-9 sm:min-w-0 px-2 sm:px-3 flex items-center justify-center gap-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-xs font-medium"
              aria-label="Open Banglish and shortcut guide"
            >
              <HelpCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Guide</span>
            </button>
            <Link
              href="/dictionary"
              aria-label="Dictionary"
              className="min-h-[44px] min-w-9 sm:min-w-0 px-2 sm:px-3 flex items-center justify-center gap-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-xs font-medium"
            >
              <BookOpen className="w-4 h-4" />
              <span className="hidden sm:inline">Dictionary</span>
            </Link>
            <Link
              href="/settings"
              aria-label="Settings"
              className="min-h-[44px] min-w-9 sm:min-w-0 px-2 sm:px-3 flex items-center justify-center gap-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-xs font-medium"
            >
              <Settings className="w-4 h-4" />
              <span className="hidden sm:inline">Settings</span>
            </Link>
            {isSupabaseConfigured() && (
              <Link
                href="/login"
                aria-label={userEmail ? "Account" : "Sign in"}
                className="min-h-[44px] min-w-9 sm:min-w-0 px-2 sm:px-3 flex items-center justify-center gap-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-xs font-medium"
              >
                <LogIn className="w-4 h-4" />
                <span className="hidden sm:inline">{userEmail ? "Account" : "Sign in"}</span>
              </Link>
            )}
          </nav>
        </div>
        <div className="max-w-4xl mx-auto mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <StorageStatusBadge syncStatus={syncStatus} showBackupReminder />
          {userEmail ? (
            <span className="text-[11px] font-mono text-[var(--text-secondary)] truncate">
              · {userEmail}
            </span>
          ) : null}
          <span className="sr-only">{STATUS_BADGE[syncStatus]}</span>
        </div>
      </header>

      <main id="main-content" className="flex-1 max-w-4xl w-full mx-auto px-4 py-6 space-y-5">
        <InstallPwaBanner />
        {pendingRemoteDeletes.length > 0 && (
          <div
            data-testid="remote-delete-prompt"
            className="rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-soft)] p-3.5 space-y-2 text-xs font-mono"
          >
            <p className="font-semibold text-[var(--warning)]">
              Deleted on Google Drive ({pendingRemoteDeletes.length} script
              {pendingRemoteDeletes.length > 1 ? "s" : ""}):
            </p>
            {pendingRemoteDeletes.map((item) => (
              <div
                key={item.scriptId}
                className="flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg px-3 py-2"
              >
                <span className="font-semibold text-[var(--text-primary)]">{item.title}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const tok = await getValidGoogleToken();
                      await resolveRemoteDriveDelete(item, "keep_local", tok?.accessToken);
                      setPendingRemoteDeletes((prev) =>
                        prev.filter((p) => p.scriptId !== item.scriptId),
                      );
                      await refreshScripts();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-semibold"
                  >
                    Keep on device
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await resolveRemoteDriveDelete(item, "trash_local");
                      setPendingRemoteDeletes((prev) =>
                        prev.filter((p) => p.scriptId !== item.scriptId),
                      );
                      await refreshScripts();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] font-semibold"
                  >
                    Move to Trash
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        {showWizard && !showTrash && (
          <OnboardingWizard
            mode="inline"
            open={showWizard}
            onComplete={() => setShowWizard(false)}
            onClose={() => setShowWizard(false)}
            onOpenSample={handleOpenSampleScript}
            onStartNew={handleNewScript}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleNewScript}
              data-testid="new-script-btn"
              className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider flex items-center gap-2 hover:opacity-95 transition"
            >
              <FilePlus2 className="w-4 h-4" />
              New Script
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-mono font-medium flex items-center gap-2 hover:bg-[var(--bg-subtle)]"
            >
              <FileUp className="w-4 h-4" />
              Import
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".fountain,.txt,.json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowTrash((v) => !v)}
            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-mono font-medium border ${
              showTrash
                ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                : "bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {showTrash ? `Scripts (${scripts.length})` : `Trash (${trashScripts.length})`}
          </button>
        </div>

        {displayed.length === 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-10 text-center drisho-dither-bg">
            <p className="text-base font-medium mb-1">
              {showTrash ? "Trash is empty." : "No scripts yet."}
            </p>
            <p className="text-sm text-[var(--text-secondary)] mb-5">
              {showTrash
                ? "Deleted scripts stay here until you restore or permanently remove them."
                : "Create your first Bengali screenplay or import a Fountain file."}
            </p>
            {!showTrash && (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleNewScript}
                  className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider"
                >
                  Start Writing
                </button>
                <button
                  type="button"
                  onClick={handleOpenSampleScript}
                  data-testid="try-sample-btn"
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-app)] border border-[var(--border-color)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-medium inline-flex items-center gap-2"
                >
                  <FileText className="w-4 h-4 text-[var(--accent)]" />
                  Try Sample Script
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {displayed.map((s) => (
              <div
                key={s.id}
                data-testid="script-card"
                className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  {renamingId === s.id ? (
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={() => commitRename(s)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitRename(s);
                        if (e.key === "Escape") setRenamingId(null);
                      }}
                      autoFocus
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--accent)] bg-[var(--bg-app)] text-base font-semibold outline-none"
                    />
                  ) : (
                    <Link
                      href={`/script/${s.id}`}
                      className="block font-semibold text-base truncate hover:text-[var(--accent)]"
                    >
                      {s.title}
                      {s.isConflict && (
                        <span className="ml-2 text-xs font-mono px-2 py-0.5 rounded-full bg-[var(--danger-soft)] text-[var(--danger)]">
                          Conflict
                        </span>
                      )}
                    </Link>
                  )}

                  <div className="text-xs font-mono text-[var(--text-secondary)] mt-1 flex flex-wrap items-center gap-3">
                    <span>Edited {new Date(s.updatedAt).toLocaleString()}</span>
                    <span>· {s.dirty ? "Saved on device" : "Synced"}</span>
                    {s.syncTarget && s.syncTarget !== "none" && (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--bg-app)] border border-[var(--border-color)] text-[10px]">
                        {s.syncTarget === "drive" ? "Drive" : "Supabase"}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {showTrash ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleRestore(s)}
                        className="min-h-[44px] px-3 rounded-lg bg-[var(--bg-subtle)] text-xs font-mono font-medium flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePermanentDelete(s)}
                        className="min-h-[44px] px-3 rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] text-xs font-mono font-medium"
                      >
                        Delete Forever
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(s.id);
                          setRenameValue(s.title);
                        }}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
                        title="Rename"
                        aria-label={`Rename ${s.title}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(s)}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
                        title="Duplicate"
                        aria-label={`Duplicate ${s.title}`}
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSoftDelete(s)}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--danger-soft)] text-[var(--danger)]"
                        title="Move to trash"
                        aria-label={`Delete ${s.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <QuickGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
