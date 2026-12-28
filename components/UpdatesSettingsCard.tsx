"use client";

import React, { useState } from "react";
import { CheckCircle2, ExternalLink, RefreshCw, Sparkles } from "lucide-react";
import {
  APP_VERSION,
  WHATS_NEW_HIGHLIGHTS,
  checkForUpdates,
  type UpdateManifest,
} from "@/lib/updates";
import type { AppSettings, UpdateChannel } from "@/lib/types";

interface UpdatesSettingsCardProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
}

export function UpdatesSettingsCard({
  settings,
  onUpdateSettings,
}: UpdatesSettingsCardProps) {
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const [available, setAvailable] = useState<UpdateManifest | null>(null);
  const [showNotes, setShowNotes] = useState(false);

  const autoCheck = settings.updates?.autoCheck !== false;
  const channel: UpdateChannel = settings.updates?.channel ?? "stable";
  const skippedVersion = settings.updates?.skippedVersion;

  const handleCheckNow = async () => {
    setChecking(true);
    setMessage("");
    setAvailable(null);
    const res = await checkForUpdates({ force: true });
    setChecking(false);
    if (res.status === "update_available" && res.manifest) {
      setAvailable(res.manifest);
      setMessage(`Update v${res.manifest.version} is available.`);
    } else if (res.status === "up_to_date") {
      setMessage(`You're up to date (v${APP_VERSION}).`);
    } else {
      setMessage(res.error || "Could not reach update server.");
    }
  };

  const handleSkip = () => {
    if (!available) return;
    onUpdateSettings({
      ...settings,
      updates: {
        ...settings.updates,
        skippedVersion: available.version,
      },
    });
    setMessage(`Skipped v${available.version}.`);
    setAvailable(null);
  };

  const highlights =
    WHATS_NEW_HIGHLIGHTS[APP_VERSION] ?? WHATS_NEW_HIGHLIGHTS["0.3.0"] ?? [];

  return (
    <section
      data-testid="updates-settings-card"
      className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-mono font-semibold text-sm uppercase tracking-wider">
            Updates &amp; About
          </h2>
          <p className="text-xs font-mono text-[var(--text-secondary)] mt-0.5">
            Current version: <span className="text-[var(--text-primary)]">v{APP_VERSION}</span>
            {skippedVersion ? ` · Skipped v${skippedVersion}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleCheckNow()}
          disabled={checking}
          data-testid="check-updates-btn"
          className="min-h-10 px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`} />
          <span>{checking ? "Checking..." : "Check now"}</span>
        </button>
      </div>

      {message && (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-3 text-xs font-mono flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
            {message}
          </span>
          {available && (
            <div className="flex items-center gap-2">
              <a
                href={available.notes}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
              >
                <span>Changelog</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={handleSkip}
                className="px-2 py-1 rounded border border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
              >
                Skip this version
              </button>
            </div>
          )}
        </div>
      )}

      <label className="flex items-start justify-between gap-4 cursor-pointer">
        <div>
          <span className="text-sm font-medium block">Automatic update checks</span>
          <span className="text-xs text-[var(--text-secondary)]">
            Checks quietly once per day when idle and on an unmetered connection.
          </span>
        </div>
        <input
          type="checkbox"
          data-testid="auto-check-updates-toggle"
          checked={autoCheck}
          onChange={(e) =>
            onUpdateSettings({
              ...settings,
              updates: {
                ...settings.updates,
                autoCheck: e.target.checked,
              },
            })
          }
          className="w-5 h-5 mt-0.5 accent-[var(--accent)] shrink-0"
        />
      </label>

      <div className="flex items-center justify-between gap-4">
        <label htmlFor="update-channel-select" className="text-sm">
          Update channel
        </label>
        <select
          id="update-channel-select"
          value={channel}
          onChange={(e) =>
            onUpdateSettings({
              ...settings,
              updates: {
                ...settings.updates,
                channel: e.target.value as UpdateChannel,
              },
            })
          }
          className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
        >
          <option value="stable">Stable</option>
          <option value="beta">Beta</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-color)]">
        <button
          type="button"
          onClick={() => setShowNotes((v) => !v)}
          className="min-h-10 px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono inline-flex items-center gap-1.5"
        >
          <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>{showNotes ? "Hide What's New" : "What's New"}</span>
        </button>
        <a
          href="https://drisho-site.vercel.app/changelog"
          target="_blank"
          rel="noreferrer"
          className="min-h-10 px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono inline-flex items-center gap-1.5"
        >
          <span>Release Changelog</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {showNotes && (
        <ul className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-3.5 pl-7 list-disc space-y-1.5 text-xs text-[var(--text-secondary)]">
          {highlights.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
