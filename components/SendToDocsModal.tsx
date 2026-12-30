"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, FileText, X } from "lucide-react";
import {
  getGoogleAuthStatus,
  sendScriptToGoogleDocs,
  signInGoogle,
  type SendToDocsResult,
} from "@/lib/google";
import { getDocumentKind, type AppSettings, type ScriptRecord } from "@/lib/types";

interface SendToDocsModalProps {
  open: boolean;
  script: ScriptRecord | null;
  settings: AppSettings;
  onClose: () => void;
  onSent?: () => void;
}

export function SendToDocsModal({
  open,
  script,
  settings,
  onClose,
  onSent,
}: SendToDocsModalProps) {
  const [includeTitlePage, setIncludeTitlePage] = useState(settings.showTitlePage);
  const [includeSceneNumbers, setIncludeSceneNumbers] = useState(
    settings.showSceneNumbers,
  );
  const [connected, setConnected] = useState(false);
  const [email, setEmail] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SendToDocsResult | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setIncludeTitlePage(settings.showTitlePage);
      setIncludeSceneNumbers(settings.showSceneNumbers);
      setResult(null);
    });
    getGoogleAuthStatus().then((st) => {
      if (!active) return;
      setConnected(st.connected);
      setEmail(st.email);
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      active = false;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, settings.showSceneNumbers, settings.showTitlePage, onClose]);

  if (!open || !script) return null;

  const isStory = getDocumentKind(script) === "story";

  const handleConnect = async () => {
    setBusy(true);
    setResult(null);
    try {
      const session = await signInGoogle({ interactive: true });
      setConnected(true);
      setEmail(session.email);
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : "Google sign-in failed.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async (mode: "create" | "update") => {
    setBusy(true);
    setResult(null);
    try {
      const res = await sendScriptToGoogleDocs(script, {
        mode,
        includeTitlePage,
        includeSceneNumbers,
        author: settings.titlePageAuthor || undefined,
      });
      setResult(res);
      if (res.ok) onSent?.();
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : "Failed to send to Google Docs.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="send-to-docs-title"
        data-testid="send-to-docs-dialog"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[var(--accent)]" />
            <h2 id="send-to-docs-title" className="font-mono font-semibold text-sm">
              Send to Google Docs
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Send to Google Docs dialog"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-app)] border border-[var(--border-color)] rounded-xl p-3">
          One-way export to <code className="font-mono">Drisho/Docs</code> in your Drive using{" "}
          <code className="font-mono">{isStory ? "Lora" : "Courier Prime"}</code> &amp;{" "}
          <code className="font-mono">{isStory ? "Noto Serif Bengali" : "Noto Sans Bengali"}</code>
          . Private notes are excluded, and edits made in Google Docs are not brought back.
        </p>

        <div className="space-y-2.5 text-sm">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span>Include title page</span>
            <input
              type="checkbox"
              checked={includeTitlePage}
              onChange={(e) => setIncludeTitlePage(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent)]"
            />
          </label>

          {!isStory && (
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span>Include scene numbers</span>
              <input
                type="checkbox"
                checked={includeSceneNumbers}
                onChange={(e) => setIncludeSceneNumbers(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent)]"
              />
            </label>
          )}
        </div>

        {script.linkedDoc && (
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-3 text-xs font-mono space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--text-secondary)]">Linked Google Doc:</span>
              <a
                href={script.linkedDoc.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--accent)] inline-flex items-center gap-1 hover:underline"
              >
                Open Doc
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Last sent {new Date(script.linkedDoc.lastSentAt).toLocaleString()}
            </p>
          </div>
        )}

        {!connected ? (
          <button
            type="button"
            onClick={handleConnect}
            disabled={busy}
            className="w-full min-h-[42px] rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider"
          >
            {busy ? "Connecting…" : "Connect Google Account"}
          </button>
        ) : (
          <div className="space-y-2">
            {email && (
              <p className="text-[11px] font-mono text-[var(--text-secondary)]">
                Connected as {email}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {script.linkedDoc && (
                <button
                  type="button"
                  onClick={() => handleSend("update")}
                  disabled={busy}
                  data-testid="docs-update-linked-btn"
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold"
                >
                  {busy ? "Sending…" : "Update linked doc"}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSend("create")}
                disabled={busy}
                data-testid="docs-create-new-btn"
                className={`flex-1 min-h-[42px] px-3 rounded-xl text-xs font-mono font-semibold ${
                  script.linkedDoc
                    ? "border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)]"
                    : "bg-[var(--accent)] text-[var(--accent-fg)]"
                }`}
              >
                {busy ? "Sending…" : script.linkedDoc ? "Create a new doc" : "Send to Google Docs"}
              </button>
            </div>
          </div>
        )}

        {result && (
          <div
            data-testid="docs-send-result"
            className={`rounded-xl p-3 text-xs font-mono space-y-1 ${
              result.ok
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "bg-[var(--danger-soft)] text-[var(--danger)]"
            }`}
          >
            <p>{result.message}</p>
            {result.url && (
              <a
                href={result.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                Open in Google Docs
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
