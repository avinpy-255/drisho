"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, GripVertical, LayoutGrid, StickyNote, X } from "lucide-react";
import { extractChapters } from "@/lib/story/helpers";
import type { SceneMeta, SceneStatus, SceneTagColor, ScriptDocument } from "@/lib/types";

interface ChapterCardsPanelProps {
  open: boolean;
  document: ScriptDocument;
  onClose: () => void;
  onReorderChapters: (fromChapterId: string, toChapterId: string) => void;
  onUpdateChapterMeta: (chapterId: string, meta: SceneMeta) => void;
  onJumpToChapter: (chapterId: string) => void;
}

const STATUS_OPTIONS: Array<{ value: SceneStatus; label: string }> = [
  { value: "draft", label: "Draft" },
  { value: "rewrite", label: "Rewrite" },
  { value: "done", label: "Done" },
];

const TAG_COLORS: Array<{ value: SceneTagColor; label: string; hex: string }> = [
  { value: "none", label: "None", hex: "transparent" },
  { value: "violet", label: "Violet", hex: "#bd93f9" },
  { value: "cyan", label: "Cyan", hex: "#22e6ff" },
  { value: "amber", label: "Amber", hex: "#f59e0b" },
  { value: "emerald", label: "Emerald", hex: "#2ee6a8" },
  { value: "rose", label: "Rose", hex: "#ff6e6e" },
];

function getTagHex(color: SceneTagColor): string {
  return TAG_COLORS.find((c) => c.value === color)?.hex ?? "transparent";
}

export function ChapterCardsPanel({
  open,
  document: doc,
  onClose,
  onReorderChapters,
  onUpdateChapterMeta,
  onJumpToChapter,
}: ChapterCardsPanelProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const chapters = useMemo(() => extractChapters(doc), [doc]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-2 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="chapter-cards-title"
        data-testid="chapter-cards-panel"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <LayoutGrid className="w-4 h-4 text-[var(--accent)]" />
            <h2 id="chapter-cards-title" className="font-mono font-semibold text-sm">
              Chapter Cards ({chapters.length})
            </h2>
            <span className="hidden sm:inline text-xs font-mono text-[var(--text-secondary)]">
              · Drag cards or use arrows to reorder chapters
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            aria-label="Close chapter cards"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {chapters.length === 0 ? (
            <div className="border border-dashed border-[var(--border-color)] rounded-xl p-10 text-center text-sm text-[var(--text-secondary)]">
              Add at least one <strong>Chapter</strong> heading (Ctrl/Cmd+Alt+1) to organize chapter cards here.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {chapters.map((ch, idx) => {
                const meta: SceneMeta = doc.chapterMeta?.[ch.id] ?? {
                  status: "draft",
                  color: "none",
                };
                const isExpanded = editingId === ch.id;
                const tagHex = getTagHex(meta.color);
                const isDropTarget = dragOverId === ch.id && draggingId !== ch.id;

                return (
                  <div
                    key={ch.id}
                    data-testid="chapter-card"
                    draggable
                    onDragStart={(e) => {
                      setDraggingId(ch.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", ch.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverId !== ch.id) setDragOverId(ch.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverId === ch.id) setDragOverId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const sourceId = draggingId || e.dataTransfer.getData("text/plain");
                      if (sourceId && sourceId !== ch.id) {
                        onReorderChapters(sourceId, ch.id);
                      }
                      setDraggingId(null);
                      setDragOverId(null);
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDragOverId(null);
                    }}
                    className={`rounded-xl border bg-[var(--bg-app)] flex flex-col overflow-hidden transition ${
                      isDropTarget
                        ? "border-[var(--accent)] ring-2 ring-[var(--accent)]"
                        : "border-[var(--border-color)]"
                    } ${draggingId === ch.id ? "opacity-55" : ""}`}
                  >
                    <div
                      className="h-1.5 w-full"
                      style={{
                        backgroundColor: meta.color === "none" ? "var(--border-color)" : tagHex,
                      }}
                    />

                    <div className="p-3.5 flex-1 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-1.5 min-w-0">
                          <span
                            className="mt-0.5 text-[var(--text-secondary)] cursor-grab shrink-0 hidden [@media(hover:hover)_and_(pointer:fine)]:inline-flex"
                            aria-hidden="true"
                          >
                            <GripVertical className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                                Ch. {ch.index}
                              </span>
                              <span
                                className={`text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                  meta.status === "done"
                                    ? "bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/30"
                                    : meta.status === "rewrite"
                                      ? "bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/30"
                                      : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-color)]"
                                }`}
                              >
                                {STATUS_OPTIONS.find((o) => o.value === meta.status)?.label ??
                                  "Draft"}
                              </span>
                            </div>
                            <h3 className="text-sm font-semibold mt-1 break-words">
                              {ch.title}
                            </h3>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => idx > 0 && onReorderChapters(ch.id, chapters[idx - 1].id)}
                            aria-label={`Move chapter ${ch.index} earlier`}
                            className="min-h-11 min-w-11 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === chapters.length - 1}
                            onClick={() =>
                              idx < chapters.length - 1 &&
                              onReorderChapters(ch.id, chapters[idx + 1].id)
                            }
                            aria-label={`Move chapter ${ch.index} later`}
                            className="min-h-11 min-w-11 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2 min-h-[2rem]">
                        {meta.summary?.trim() || "Click Edit details to add a chapter summary."}
                      </p>

                      {meta.note?.trim() && !isExpanded && (
                        <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-[var(--note-soft)] border-l-2 border-[var(--story-note)] text-[var(--text-secondary)] flex items-start gap-1.5">
                          <StickyNote className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--story-note)]" />
                          <span className="line-clamp-2">{meta.note}</span>
                        </div>
                      )}

                      {isExpanded && (
                        <div className="pt-2 mt-1 border-t border-[var(--border-color)] space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={`ch-status-${ch.id}`}
                              className="text-[11px] font-mono text-[var(--text-secondary)]"
                            >
                              Status
                            </label>
                            <select
                              id={`ch-status-${ch.id}`}
                              value={meta.status}
                              onChange={(e) =>
                                onUpdateChapterMeta(ch.id, {
                                  ...meta,
                                  status: e.target.value as SceneStatus,
                                })
                              }
                              className="px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-base sm:text-xs font-mono"
                            >
                              {STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                              Tag color
                            </span>
                            <div className="flex items-center gap-1">
                              {TAG_COLORS.map((tag) => (
                                <button
                                  key={tag.value}
                                  type="button"
                                  onClick={() =>
                                    onUpdateChapterMeta(ch.id, {
                                      ...meta,
                                      color: tag.value,
                                    })
                                  }
                                  aria-label={`Tag color ${tag.label}`}
                                  title={tag.label}
                                  className={`w-6 h-6 rounded-full border flex items-center justify-center text-[9px] font-mono ${
                                    meta.color === tag.value
                                      ? "ring-2 ring-[var(--accent)] border-[var(--text-primary)]"
                                      : "border-[var(--border-color)]"
                                  }`}
                                  style={{
                                    backgroundColor:
                                      tag.value === "none" ? "var(--bg-subtle)" : tag.hex,
                                  }}
                                >
                                  {tag.value === "none" ? "×" : ""}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor={`ch-summary-${ch.id}`}
                              className="block text-[11px] font-mono text-[var(--text-secondary)] mb-1"
                            >
                              Summary
                            </label>
                            <input
                              id={`ch-summary-${ch.id}`}
                              type="text"
                              value={meta.summary ?? ""}
                              onChange={(e) =>
                                onUpdateChapterMeta(ch.id, {
                                  ...meta,
                                  summary: e.target.value,
                                })
                              }
                              placeholder="One-line chapter summary..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-base sm:text-xs outline-none focus:border-[var(--accent)]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`ch-note-${ch.id}`}
                              className="block text-[11px] font-mono text-[var(--text-secondary)] mb-1"
                            >
                              Chapter note (never exports)
                            </label>
                            <textarea
                              id={`ch-note-${ch.id}`}
                              rows={2}
                              value={meta.note ?? ""}
                              onChange={(e) =>
                                onUpdateChapterMeta(ch.id, {
                                  ...meta,
                                  note: e.target.value,
                                })
                              }
                              placeholder="Private reminder..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-base sm:text-xs outline-none focus:border-[var(--accent)] resize-y"
                            />
                          </div>
                        </div>
                      )}

                      <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-[var(--border-color)] text-[11px] font-mono text-[var(--text-secondary)]">
                        <span>
                          {ch.wordCount} words · {ch.paragraphCount} ¶
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(isExpanded ? null : ch.id)}
                            className="text-[var(--accent)] hover:underline"
                          >
                            {isExpanded ? "Done" : "Edit details"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onJumpToChapter(ch.id);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 text-[var(--text-primary)] hover:text-[var(--accent)]"
                          >
                            <span>Open</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

