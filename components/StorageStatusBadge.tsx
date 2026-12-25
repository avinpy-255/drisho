"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Download, FolderCheck, FolderSync, HardDrive, X } from "lucide-react";
import {
  STORAGE_UPDATED_EVENT,
  checkFolderReachable,
  exportEverythingAsZip,
  formatRelativeSavedTime,
  isBackupOverdue,
  reconnectFolder,
  type FolderState,
} from "@/lib/storage";
import { getAllScriptsLocal, getSettingsLocal } from "@/lib/sync";
import type { SyncStatus, SyncTarget } from "@/lib/types";

interface StorageStatusBadgeProps {
  syncStatus?: SyncStatus;
  syncTarget?: SyncTarget;
  compact?: boolean;
  showBackupReminder?: boolean;
}

export function StorageStatusBadge({
  syncStatus,
  syncTarget,
  compact = false,
  showBackupReminder = false,
}: StorageStatusBadgeProps) {
  const [folderState, setFolderState] = useState<FolderState>({
    mode: "app",
    status: "app_only",
    folderLabel: "App storage",
  });
  const [defaultSyncTarget, setDefaultSyncTarget] = useState<SyncTarget>("none");
  const [scriptCount, setScriptCount] = useState(0);
  const [reminderDismissed, setReminderDismissed] = useState(false);
  const [relativeSaved, setRelativeSaved] = useState("");
  const [reconnecting, setReconnecting] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [state, settings, scripts] = await Promise.all([
        checkFolderReachable(),
        getSettingsLocal(),
        getAllScriptsLocal(false),
      ]);
      setFolderState(state);
      setDefaultSyncTarget(settings.defaultSyncTarget ?? "none");
      setScriptCount(scripts.length);
      setRelativeSaved(formatRelativeSavedTime(state.lastSavedAt));
    } catch {
      // Ignore in SSR/initial mount
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      checkFolderReachable(),
      getSettingsLocal(),
      getAllScriptsLocal(false),
    ])
      .then(([state, settings, scripts]) => {
        if (!active) return;
        setFolderState(state);
        setDefaultSyncTarget(settings.defaultSyncTarget ?? "none");
        setScriptCount(scripts.length);
        setRelativeSaved(formatRelativeSavedTime(state.lastSavedAt));
      })
      .catch(() => {});

    const onUpdate = () => {
      void refresh();
    };
    window.addEventListener(STORAGE_UPDATED_EVENT, onUpdate);
    const timer = setInterval(() => {
      setFolderState((prev) => {
        setRelativeSaved(formatRelativeSavedTime(prev.lastSavedAt));
        return prev;
      });
    }, 5000);
    return () => {
      active = false;
      window.removeEventListener(STORAGE_UPDATED_EVENT, onUpdate);
      clearInterval(timer);
    };
  }, [refresh]);

  const handleReconnect = async () => {
    setReconnecting(true);
    try {
      const res = await reconnectFolder();
      setFolderState(res.state);
    } finally {
      setReconnecting(false);
    }
  };

  const handleQuickZipBackup = async () => {
    await exportEverythingAsZip();
    await refresh();
  };

  const effectiveTarget = syncTarget ?? defaultSyncTarget;
  const cloudLabel =
    syncStatus === "syncing"
      ? "syncing…"
      : syncStatus === "offline"
        ? "offline"
        : syncStatus === "conflict"
          ? "needs attention"
          : effectiveTarget === "drive" && syncStatus === "synced"
            ? "synced with Drive"
            : effectiveTarget === "supabase" && syncStatus === "synced"
              ? "synced with Supabase"
              : null;

  const needsReconnect =
    folderState.mode === "folder" &&
    (folderState.status === "needs_reconnect" || folderState.status === "unreachable");

  const overdue =
    showBackupReminder &&
    !reminderDismissed &&
    isBackupOverdue(folderState.lastBackupAt, scriptCount);

  return (
    <div className="flex flex-col gap-1.5" data-testid="storage-status-badge">
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-1.5">
          {folderState.mode === "folder" ? (
            <FolderCheck className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
          ) : (
            <HardDrive className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          )}
          <span>
            Saving to:{" "}
            <strong className="font-semibold text-[var(--text-primary)]">
              {folderState.folderLabel}
            </strong>
          </span>
        </span>

        {relativeSaved && (
          <span>
            · saved {relativeSaved}
          </span>
        )}

        {cloudLabel && (
          <span>
            · {cloudLabel}
          </span>
        )}

        {needsReconnect && (
          <button
            type="button"
            onClick={handleReconnect}
            disabled={reconnecting}
            data-testid="reconnect-folder-btn"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--warning-soft)] text-[var(--warning)] font-semibold hover:opacity-90"
          >
            <FolderSync className="w-3 h-3" />
            {reconnecting ? "Reconnecting…" : "Reconnect folder"}
          </button>
        )}
      </div>

      {!compact && overdue && (
        <div
          data-testid="backup-overdue-banner"
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] text-xs font-mono"
        >
          <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
            <AlertTriangle className="w-3.5 h-3.5 text-[var(--warning)] shrink-0" />
            <span>
              {folderState.lastBackupAt
                ? "Last backup was over 7 days ago."
                : "No backup downloaded yet."}
            </span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleQuickZipBackup}
              className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-semibold inline-flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              Download ZIP
            </button>
            <button
              type="button"
              onClick={() => setReminderDismissed(true)}
              aria-label="Dismiss backup reminder"
              className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
