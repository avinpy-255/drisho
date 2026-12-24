"use client";

import React, { useEffect, useMemo, useState } from "react";
import { GitCompare, History, RotateCcw, X } from "lucide-react";
import {
  diffScriptDocuments,
  groupDocumentIntoScenes,
  type SceneGroup,
} from "@/lib/editor/scenes";
import { ELEMENT_META, type ScriptDocument, type VersionRecord } from "@/lib/types";

interface VersionsDialogProps {
  open: boolean;
  versions: VersionRecord[];
  currentDoc: ScriptDocument;
  onClose: () => void;
  onSaveSnapshot: () => void;
  onRestoreVersion: (ver: VersionRecord) => void;
  onRestoreSingleScene: (snapshotDoc: ScriptDocument, sceneId: string) => void;
}

export function VersionsDialog({
  open,
  versions,
  currentDoc,
  onClose,
  onSaveSnapshot,
  onRestoreVersion,
  onRestoreSingleScene,
}: VersionsDialogProps) {
  const [tab, setTab] = useState<"list" | "compare" | "scene">("list");
  const [leftVersionId, setLeftVersionId] = useState<string>("");
  const [rightTargetId, setRightTargetId] = useState<string>("current");
  const [changesOnly, setChangesOnly] = useState(true);
  const [sceneSnapshotId, setSceneSnapshotId] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const effectiveLeftId =
    leftVersionId && versions.some((v) => v.id === leftVersionId)
      ? leftVersionId
      : versions[0]?.id ?? "";

  const effectiveSceneSnapId =
    sceneSnapshotId && versions.some((v) => v.id === sceneSnapshotId)
      ? sceneSnapshotId
      : versions[0]?.id ?? "";

  const leftDoc = useMemo(
    () => versions.find((v) => v.id === effectiveLeftId)?.content ?? null,
    [versions, effectiveLeftId],
  );

  const rightDoc = useMemo(() => {
    if (rightTargetId === "current") return currentDoc;
    return versions.find((v) => v.id === rightTargetId)?.content ?? currentDoc;
  }, [versions, rightTargetId, currentDoc]);

  const diff = useMemo(() => {
    if (!leftDoc) return null;
    return diffScriptDocuments(leftDoc, rightDoc);
  }, [leftDoc, rightDoc]);

  const snapshotScenes: SceneGroup[] = useMemo(() => {
    const snap = versions.find((v) => v.id === effectiveSceneSnapId);
    if (!snap) return [];
    return groupDocumentIntoScenes(snap.content).scenes;
  }, [versions, effectiveSceneSnapId]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-2 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="versions-modal-title"
        data-testid="versions-dialog"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl shadow-2xl max-h-[85vh] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--accent)]" />
            <h2 id="versions-modal-title" className="font-mono font-semibold text-sm">
              Versions ({versions.length} / 50)
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onSaveSnapshot}
              className="min-h-[36px] text-xs font-mono font-semibold px-3 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)]"
            >
              Save Snapshot Now
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              aria-label="Close versions dialog"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="px-4 pt-2 border-b border-[var(--border-color)] flex items-center gap-1 bg-[var(--bg-app)] font-mono text-xs">
          <button
            type="button"
            onClick={() => setTab("list")}
            className={`px-3 py-2 border-b-2 transition ${
              tab === "list"
                ? "border-[var(--accent)] text-[var(--accent)] font-semibold"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Snapshots
          </button>
          <button
            type="button"
            onClick={() => setTab("compare")}
            disabled={versions.length === 0}
            data-testid="versions-compare-tab"
            className={`px-3 py-2 border-b-2 transition inline-flex items-center gap-1.5 disabled:opacity-40 ${
              tab === "compare"
                ? "border-[var(--accent)] text-[var(--accent)] font-semibold"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" />
            Compare
          </button>
          <button
            type="button"
            onClick={() => setTab("scene")}
            disabled={versions.length === 0}
            data-testid="versions-scene-tab"
            className={`px-3 py-2 border-b-2 transition inline-flex items-center gap-1.5 disabled:opacity-40 ${
              tab === "scene"
                ? "border-[var(--accent)] text-[var(--accent)] font-semibold"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore Single Scene
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {versions.length === 0 ? (
            <p className="p-8 text-center text-sm text-[var(--text-secondary)]">
              No snapshots yet. Press <kbd className="font-mono">Ctrl+S</kbd> or click{" "}
              <strong>Save Snapshot Now</strong>.
            </p>
          ) : tab === "list" ? (
            <div className="divide-y divide-[var(--border-color)]">
              {versions.map((v) => (
                <div
                  key={v.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <p className="font-medium font-mono text-xs">
                      {new Date(v.createdAt).toLocaleString()}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {v.content.blocks.length} blocks ·{" "}
                      {groupDocumentIntoScenes(v.content).scenes.length} scenes
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setLeftVersionId(v.id);
                        setRightTargetId("current");
                        setTab("compare");
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)]"
                    >
                      Compare
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSceneSnapshotId(v.id);
                        setTab("scene");
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)]"
                    >
                      Pick Scene
                    </button>
                    <button
                      type="button"
                      onClick={() => onRestoreVersion(v)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-semibold"
                    >
                      Restore All
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : tab === "compare" && diff ? (
            <div className="p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-app)] p-3 rounded-xl border border-[var(--border-color)]">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <label htmlFor="diff-left-select" className="text-[var(--text-secondary)]">
                    Older:
                  </label>
                  <select
                    id="diff-left-select"
                    value={effectiveLeftId}
                    onChange={(e) => setLeftVersionId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]"
                  >
                    {versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {new Date(v.createdAt).toLocaleString()}
                      </option>
                    ))}
                  </select>

                  <label htmlFor="diff-right-select" className="text-[var(--text-secondary)] ml-1">
                    Compare with:
                  </label>
                  <select
                    id="diff-right-select"
                    value={rightTargetId}
                    onChange={(e) => setRightTargetId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]"
                  >
                    <option value="current">Current Draft</option>
                    {versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {new Date(v.createdAt).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-3 text-xs font-mono">
                  <span className="text-[var(--success)]">+{diff.added}</span>
                  <span className="text-[var(--danger)]">-{diff.removed}</span>
                  <span className="text-[var(--warning)]">~{diff.modified}</span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={changesOnly}
                      onChange={(e) => setChangesOnly(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    Changes only
                  </label>
                </div>
              </div>

              <div className="border border-[var(--border-color)] rounded-xl overflow-hidden divide-y divide-[var(--border-color)]">
                {diff.rows
                  .filter((r) => !changesOnly || r.status !== "unchanged")
                  .map((row) => (
                    <div
                      key={row.key}
                      data-testid={`diff-row-${row.status}`}
                      className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--border-color)] text-xs"
                    >
                      <div
                        className={`p-3 ${
                          row.status === "removed"
                            ? "bg-[var(--danger-soft)]"
                            : row.status === "modified"
                              ? "bg-[var(--warning-soft)]"
                              : "bg-[var(--bg-surface)]"
                        }`}
                      >
                        {row.left ? (
                          <div>
                            <span className="font-mono text-[10px] uppercase text-[var(--text-secondary)]">
                              {ELEMENT_META[row.left.type].shortLabel}
                            </span>
                            <p className="mt-0.5 whitespace-pre-wrap break-words">
                              {row.left.text || "(empty)"}
                            </p>
                          </div>
                        ) : (
                          <span className="text-[var(--text-secondary)] italic">—</span>
                        )}
                      </div>

                      <div
                        className={`p-3 ${
                          row.status === "added"
                            ? "bg-[var(--success-soft)]"
                            : row.status === "modified"
                              ? "bg-[var(--warning-soft)]"
                              : "bg-[var(--bg-surface)]"
                        }`}
                      >
                        {row.right ? (
                          <div>
                            <span className="font-mono text-[10px] uppercase text-[var(--text-secondary)]">
                              {ELEMENT_META[row.right.type].shortLabel}
                            </span>
                            <p className="mt-0.5 whitespace-pre-wrap break-words">
                              {row.right.text || "(empty)"}
                            </p>
                          </div>
                        ) : (
                          <span className="text-[var(--text-secondary)] italic">—</span>
                        )}
                      </div>
                    </div>
                  ))}
                {diff.rows.filter((r) => !changesOnly || r.status !== "unchanged").length === 0 && (
                  <p className="p-6 text-center text-xs font-mono text-[var(--text-secondary)]">
                    No differences between these two versions.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="p-4 space-y-4">
              <div className="flex items-center gap-2 text-xs font-mono bg-[var(--bg-app)] p-3 rounded-xl border border-[var(--border-color)]">
                <label htmlFor="scene-snap-select" className="text-[var(--text-secondary)]">
                  Snapshot:
                </label>
                <select
                  id="scene-snap-select"
                  value={effectiveSceneSnapId}
                  onChange={(e) => setSceneSnapshotId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]"
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {new Date(v.createdAt).toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>

              {snapshotScenes.length === 0 ? (
                <p className="p-6 text-center text-xs text-[var(--text-secondary)]">
                  No scene headings found in this snapshot.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-color)] border border-[var(--border-color)] rounded-xl overflow-hidden">
                  {snapshotScenes.map((scene) => {
                    const snap = versions.find((v) => v.id === effectiveSceneSnapId);
                    return (
                      <div
                        key={scene.id}
                        className="p-3.5 flex items-center justify-between gap-3 bg-[var(--bg-app)]"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-bold uppercase truncate">
                            {scene.sceneNumber}. {scene.heading}
                          </p>
                          <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                            {scene.preview || `${scene.blocks.length} blocks`}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => snap && onRestoreSingleScene(snap.content, scene.id)}
                          data-testid="restore-single-scene-btn"
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold"
                        >
                          Restore Scene
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

