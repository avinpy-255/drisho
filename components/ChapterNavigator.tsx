"use client";

import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, Search, X } from "lucide-react";
import { extractChapters } from "@/lib/story/helpers";
import type { ScriptDocument } from "@/lib/types";

interface ChapterNavigatorProps {
  open: boolean;
  document: ScriptDocument;
  onClose: () => void;
  onJumpToChapter: (chapterId: string) => void;
}

export function ChapterNavigator({
  open,
  document: doc,
  onClose,
  onJumpToChapter,
}: ChapterNavigatorProps) {
  const [query, setQuery] = useState("");
  const chapters = useMemo(() => extractChapters(doc), [doc]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return chapters;
    return chapters.filter(
      (c) => c.title.toLowerCase().includes(q) || String(c.index).includes(q),
    );
  }, [chapters, query]);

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
      className="fixed inset-0 z-40 flex no-print"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Chapter outline"
        data-testid="chapter-navigator"
        onClick={(e) => e.stopPropagation()}
        className="w-80 max-w-[85vw] h-full bg-[var(--bg-surface)] border-r border-[var(--border-color)] shadow-2xl flex flex-col"
      >
        <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-sm font-semibold">
            <BookOpen className="w-4 h-4 text-[var(--accent)]" />
            <span>Chapters ({chapters.length})</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chapters panel"
            className="min-h-10 min-w-10 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-[var(--border-color)]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Jump to chapter..."
              autoFocus
              className="w-full pl-8 pr-3 py-1.5 text-base sm:text-sm rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] p-3 text-center">
              {chapters.length === 0
                ? "Add a Chapter heading (Ctrl/Cmd+Alt+1) to build your outline."
                : "No chapters match your search."}
            </p>
          ) : (
            filtered.map((ch) => {
              const meta = doc.chapterMeta?.[ch.id];
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    onJumpToChapter(ch.id);
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] transition flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-[var(--accent)] font-semibold">
                      Ch. {ch.index}
                    </span>
                    <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                      {ch.wordCount} w
                    </span>
                  </div>
                  <span className="text-sm font-medium break-words text-[var(--text-primary)]">
                    {ch.title}
                  </span>
                  {meta?.status && meta.status !== "draft" && (
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
                      {meta.status}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </aside>
      <div className="flex-1 bg-[var(--overlay-backdrop)]" />
    </div>
  );
}

