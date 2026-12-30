"use client";

import React, { useEffect, useMemo, useState } from "react";
import { GitCompare, History, RotateCcw, X } from "lucide-react";
import { computeStoryStats, extractChapters } from "@/lib/story/helpers";
import type { ScriptDocument, StoryBlock, VersionRecord } from "@/lib/types";

interface StoryDiffRow {
  status: "added" | "removed" | "changed";
  before: string;
  after: string;
}

function diffStoryBlocksLcs(
  oldBlocks: readonly StoryBlock[],
  newBlocks: readonly StoryBlock[],
): StoryDiffRow[] {
  const m = oldBlocks.length;
  const n = newBlocks.length;
  const keyOf = (b: StoryBlock) => `${b.type}\u0000${b.text}`;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (keyOf(oldBlocks[i]) === keyOf(newBlocks[j])) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const raw: Array<{ status: "added" | "removed"; text: string }> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (keyOf(oldBlocks[i]) === keyOf(newBlocks[j])) {
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ status: "removed", text: oldBlocks[i].text });
      i += 1;
    } else {
      raw.push({ status: "added", text: newBlocks[j].text });
      j += 1;
    }
  }
  while (i < m) raw.push({ status: "removed", text: oldBlocks[i++].text });
  while (j < n) raw.push({ status: "added", text: newBlocks[j++].text });

  const rows: StoryDiffRow[] = [];
  let k = 0;
  while (k < raw.length) {
    const cur = raw[k];
    const next = raw[k + 1];
    if (cur.status === "removed" && next?.status === "added") {
      rows.push({ status: "changed", before: cur.text, after: next.text });
      k += 2;
    } else if (cur.status === "removed") {
      if (cur.text) rows.push({ status: "removed", before: cur.text, after: "" });
      k += 1;
    } else {
      if (cur.text) rows.push({ status: "added", before: "", after: cur.text });
      k += 1;
    }
  }
  return rows;
}

interface StoryVersionsDialogProps {
  open: boolean;
  versions: VersionRecord[];
  currentDoc: ScriptDocument;
  onClose: () => void;
  onSaveSnapshot: () => void;
  onRestoreVersion: (ver: VersionRecord) => void;
  onRestoreSingleChapter: (snapshotDoc: ScriptDocument, chapterId: string) => void;
}

export function StoryVersionsDialog({
  open,
  versions,
  currentDoc,
  onClose,
  onSaveSnapshot,
  onRestoreVersion,
  onRestoreSingleChapter,
}: StoryVersionsDialogProps) {
  const [tab, setTab] = useState<"list" | "compare" | "chapter">("list");
  const [leftVersionId, setLeftVersionId] = useState("");
  const [chapterSnapId, setChapterSnapId] = useState("");

  const effectiveLeftId =
    leftVersionId && versions.some((v) => v.id === leftVersionId)
      ? leftVersionId
      : versions[0]?.id ?? "";

  const effectiveChapId =
    chapterSnapId && versions.some((v) => v.id === chapterSnapId)
      ? chapterSnapId
      : versions[0]?.id ?? "";

  const leftDoc = useMemo(
    () => versions.find((v) => v.id === effectiveLeftId)?.content ?? null,
    [versions, effectiveLeftId],
  );

  const diffRows = useMemo(() => {
    if (!leftDoc) return [];
    return diffStoryBlocksLcs(leftDoc.storyBlocks ?? [], currentDoc.storyBlocks ?? []);
  }, [leftDoc, currentDoc]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const snapshotChapters = useMemo(() => {
    const snap = versions.find((v) => v.id === effectiveChapId);
    if (!snap) return [];
    return extractChapters(snap.content);
  }, [versions, effectiveChapId]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-2 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="story-versions-title"
        data-testid="story-versions-dialog"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl shadow-2xl max-h-[85vh] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--accent)]" />
            <h2 id="story-versions-title" className="font-mono font-semibold text-sm">
              Snapshots ({versions.length} / 50)
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onSaveSnapshot}
              className="min-h-9 text-xs font-mono font-semibold px-3 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)]"
            >
              Save Snapshot Now
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close snapshots"
              className="min-h-10 min-w-10 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-4 pt-2 border-b border-[var(--border-color)] flex items-center gap-1 bg-[var(--bg-app)] font-mono text-xs">
          {(
            [
              ["list", "History"],
              ["compare", "Compare"],
              ["chapter", "Restore Chapter"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-2 border-b-2 transition ${
                tab === id
                  ? "border-[var(--accent)] text-[var(--accent)] font-semibold"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {versions.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)] text-center py-8">
              No snapshots yet. Click “Save Snapshot Now” to capture this draft.
            </p>
          ) : tab === "list" ? (
            versions.map((ver) => {
              const st = computeStoryStats(ver.content);
              return (
                <div
                  key={ver.id}
                  className="p-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-mono font-semibold">
                      {new Date(ver.createdAt).toLocaleString()}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                      {st.wordCount} words · {st.chapterCount} chapters
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onRestoreVersion(ver);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-lg border border-[var(--border-color)] hover:border-[var(--accent)]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore
                  </button>
                </div>
              );
            })
          ) : tab === "compare" ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <GitCompare className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>Compare snapshot:</span>
                <select
                  value={effectiveLeftId}
                  onChange={(e) => setLeftVersionId(e.target.value)}
                  className="max-w-full px-2 py-1 text-base sm:text-xs rounded border border-[var(--border-color)] bg-[var(--bg-app)]"
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {new Date(v.createdAt).toLocaleString()}
                    </option>
                  ))}
                </select>
                <span className="text-[var(--text-secondary)]">→ Current draft</span>
              </div>
              {diffRows.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)] py-4">
                  No differences between the selected snapshot and your current draft.
                </p>
              ) : (
                <div className="space-y-2">
                  {diffRows.map((row, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] p-2.5 text-xs space-y-1"
                    >
                      {row.before && (
                        <div className="px-2 py-1 rounded bg-[var(--danger-soft)] text-[var(--danger)] line-through whitespace-pre-wrap">
                          {row.before}
                        </div>
                      )}
                      {row.after && (
                        <div className="px-2 py-1 rounded bg-[var(--success-soft)] text-[var(--success)] whitespace-pre-wrap">
                          {row.after}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-mono">
                <span>Snapshot:</span>
                <select
                  value={effectiveChapId}
                  onChange={(e) => setChapterSnapId(e.target.value)}
                  className="px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-app)]"
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {new Date(v.createdAt).toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>
              {snapshotChapters.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)] py-4">
                  No chapter headings found in this snapshot.
                </p>
              ) : (
                snapshotChapters.map((ch) => (
                  <div
                    key={ch.id}
                    className="p-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-semibold">
                        {ch.index}. {ch.title}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                        {ch.wordCount} words
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const snap = versions.find((v) => v.id === effectiveChapId);
                        if (snap) {
                          onRestoreSingleChapter(snap.content, ch.id);
                          onClose();
                        }
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-lg border border-[var(--border-color)] hover:border-[var(--accent)]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore chapter
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

