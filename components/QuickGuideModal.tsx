"use client";

import React, { useEffect } from "react";
import { HelpCircle, X } from "lucide-react";

interface QuickGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: "Ctrl/Cmd + M", desc: "Toggle Banglish (বাং) / English (EN)" },
  { keys: "Backspace", desc: "Immediately after space/punctuation restores original Banglish word" },
  { keys: "Enter", desc: "Advance to next screenplay element (Scene → Action, Character → Dialogue)" },
  { keys: "Tab / Shift+Tab", desc: "Cycle element type forward / backward" },
  { keys: "Ctrl/Cmd + Alt + 1..7", desc: "Switch directly to Scene, Action, Char, ( ), Dialogue, Trans, Note" },
  { keys: "Ctrl/Cmd + K", desc: "Open Scene Navigator" },
  { keys: "Ctrl/Cmd + Shift + C", desc: "Open Scene Corkboard (reorder, tags, scene notes)" },
  { keys: "Ctrl/Cmd + Shift + F", desc: "Toggle Focus Mode (Esc to exit)" },
  { keys: "Ctrl/Cmd + F", desc: "Find and Replace" },
  { keys: "Ctrl/Cmd + S", desc: "Save snapshot version now" },
  { keys: "Ctrl/Cmd + P", desc: "Print / Save as PDF" },
];

export function QuickGuideModal({ open, onClose }: QuickGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-guide-title"
        data-testid="quick-guide-dialog"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl shadow-2xl max-h-[82vh] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between">
          <h2 id="quick-guide-title" className="font-mono font-semibold text-sm flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[var(--accent)]" />
            Banglish &amp; Editor Guide
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            aria-label="Close guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-sm">
          <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-color)] p-3.5 space-y-1.5">
            <p className="font-mono text-xs font-semibold text-[var(--accent)] uppercase tracking-wider">
              How Banglish works
            </p>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Type Roman Banglish in <strong>বাং</strong> mode (e.g.{" "}
              <code className="font-mono text-[var(--text-primary)]">ami bhalo achi</code>) and press
              space or punctuation. Tap any underlined converted word to reopen alternate Bengali
              spellings—your choice is saved to your personal dictionary.
            </p>
          </div>

          <div className="divide-y divide-[var(--border-color)] border border-[var(--border-color)] rounded-xl overflow-hidden">
            {SHORTCUTS.map((item) => (
              <div
                key={item.keys}
                className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 bg-[var(--bg-surface)]"
              >
                <kbd className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-primary)] self-start sm:self-auto shrink-0">
                  {item.keys}
                </kbd>
                <span className="text-xs text-[var(--text-secondary)] sm:text-right">
                  {item.desc}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

