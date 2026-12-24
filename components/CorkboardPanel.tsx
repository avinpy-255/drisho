"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, GripVertical, LayoutGrid, StickyNote, X } from "lucide-react";
import { groupDocumentIntoScenes } from "@/lib/editor/scenes";
import type { SceneMeta, SceneStatus, SceneTagColor, ScriptDocument } from "@/lib/types";

interface CorkboardPanelProps {
  open: boolean;
  document: ScriptDocument;
  showSceneNumbers: boolean;
  onClose: () => void;
  onReorderScenes: (fromSceneId: string, toSceneId: string) => void;
  onUpdateSceneMeta: (sceneId: string, meta: SceneMeta) => void;
  onJumpToScene: (sceneId: string) => void;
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

export function CorkboardPanel({
  open,
  document: doc,
  showSceneNumbers,
  onClose,
  onReorderScenes,
  onUpdateSceneMeta,
  onJumpToScene,
}: CorkboardPanelProps) {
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

  const { scenes } = useMemo(() => groupDocumentIntoScenes(doc), [doc]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-2 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="corkboard-title"
        data-testid="corkboard-panel"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <LayoutGrid className="w-4 h-4 text-[var(--accent)]" />
            <h2 id="corkboard-title" className="font-mono font-semibold text-sm">
              Scene Corkboard ({scenes.length})
            </h2>
            <span className="hidden sm:inline text-xs font-mono text-[var(--text-secondary)]">
              · Drag cards or use arrows to reorder scenes
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            aria-label="Close corkboard"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {scenes.length === 0 ? (
            <div className="border border-dashed border-[var(--border-color)] rounded-xl p-10 text-center text-sm text-[var(--text-secondary)]">
              Add at least one <strong>Scene heading</strong> block (e.g.{" "}
              <code className="font-mono">INT. ঘর - রাত</code>) to organize scenes here.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {scenes.map((scene, idx) => {
                const isExpanded = editingId === scene.id;
                const tagHex = getTagHex(scene.meta.color);
                const isDropTarget = dragOverId === scene.id && draggingId !== scene.id;

                return (
                  <div
                    key={scene.id}
                    data-testid="corkboard-card"
                    draggable
                    onDragStart={(e) => {
                      setDraggingId(scene.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", scene.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverId !== scene.id) setDragOverId(scene.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverId === scene.id) setDragOverId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const sourceId = draggingId || e.dataTransfer.getData("text/plain");
                      if (sourceId && sourceId !== scene.id) {
                        onReorderScenes(sourceId, scene.id);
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
                    } ${draggingId === scene.id ? "opacity-55" : ""}`}
                  >
                    {/* Color tag stripe */}
                    <div
                      className="h-1.5 w-full"
                      style={{
                        backgroundColor:
                          scene.meta.color === "none" ? "var(--border-color)" : tagHex,
                      }}
                    />

                    <div className="p-3.5 flex-1 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-1.5 min-w-0">
                          <span
                            className="mt-0.5 text-[var(--text-secondary)] cursor-grab shrink-0"
                            title="Drag to reorder"
                            aria-hidden="true"
                          >
                            <GripVertical className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {showSceneNumbers && (
                                <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                                  #{scene.sceneNumber}
                                </span>
                              )}
                              <span
                                className={`text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                  scene.meta.status === "done"
                                    ? "bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/30"
                                    : scene.meta.status === "rewrite"
                                      ? "bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/30"
                                      : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-color)]"
                                }`}
                              >
                                {STATUS_OPTIONS.find((o) => o.value === scene.meta.status)?.label ??
                                  "Draft"}
                              </span>
                            </div>
                            <h3 className="font-mono text-xs font-bold uppercase mt-1 break-words">
                              {scene.heading}
                            </h3>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              idx > 0 && onReorderScenes(scene.id, scenes[idx - 1].id)
                            }
                            data-testid="corkboard-move-up"
                            aria-label={`Move scene ${scene.sceneNumber} earlier`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === scenes.length - 1}
                            onClick={() =>
                              idx < scenes.length - 1 &&
                              onReorderScenes(scene.id, scenes[idx + 1].id)
                            }
                            data-testid="corkboard-move-down"
                            aria-label={`Move scene ${scene.sceneNumber} later`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-[var(--text-secondary)] line-clamp-3 min-h-[2.25rem]">
                        {scene.meta.summary?.trim() ||
                          scene.preview ||
                          "Empty scene — click Edit details to add a beat summary."}
                      </p>

                      {scene.meta.note?.trim() && !isExpanded && (
                        <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-[var(--note-soft)] border-l-2 border-[var(--note-accent)] text-[var(--text-secondary)] flex items-start gap-1.5">
                          <StickyNote className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--note-accent)]" />
                          <span className="line-clamp-2">{scene.meta.note}</span>
                        </div>
                      )}

                      {isExpanded && (
                        <div className="pt-2 mt-1 border-t border-[var(--border-color)] space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={`scene-status-${scene.id}`}
                              className="text-[11px] font-mono text-[var(--text-secondary)]"
                            >
                              Status
                            </label>
                            <select
                              id={`scene-status-${scene.id}`}
                              value={scene.meta.status}
                              onChange={(e) =>
                                onUpdateSceneMeta(scene.id, {
                                  ...scene.meta,
                                  status: e.target.value as SceneStatus,
                                })
                              }
                              className="px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-mono"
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
                                    onUpdateSceneMeta(scene.id, {
                                      ...scene.meta,
                                      color: tag.value,
                                    })
                                  }
                                  aria-label={`Tag color ${tag.label}`}
                                  title={tag.label}
                                  className={`w-6 h-6 rounded-full border flex items-center justify-center text-[9px] font-mono ${
                                    scene.meta.color === tag.value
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
                              htmlFor={`scene-summary-${scene.id}`}
                              className="block text-[11px] font-mono text-[var(--text-secondary)] mb-1"
                            >
                              Summary
                            </label>
                            <input
                              id={`scene-summary-${scene.id}`}
                              type="text"
                              value={scene.meta.summary ?? ""}
                              onChange={(e) =>
                                onUpdateSceneMeta(scene.id, {
                                  ...scene.meta,
                                  summary: e.target.value,
                                })
                              }
                              placeholder="One-line scene beat..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs outline-none focus:border-[var(--accent)]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`scene-note-${scene.id}`}
                              className="block text-[11px] font-mono text-[var(--text-secondary)] mb-1"
                            >
                              Scene note (never exports)
                            </label>
                            <textarea
                              id={`scene-note-${scene.id}`}
                              rows={2}
                              value={scene.meta.note ?? ""}
                              onChange={(e) =>
                                onUpdateSceneMeta(scene.id, {
                                  ...scene.meta,
                                  note: e.target.value,
                                })
                              }
                              placeholder="Private reminder or rewrite note..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs outline-none focus:border-[var(--accent)] resize-y"
                            />
                          </div>
                        </div>
                      )}

                      <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-[var(--border-color)] text-[11px] font-mono text-[var(--text-secondary)]">
                        <span>
                          {scene.wordCount} words · {scene.blocks.length} blocks
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(isExpanded ? null : scene.id)}
                            className="text-[var(--accent)] hover:underline"
                          >
                            {isExpanded ? "Done" : "Edit details"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onJumpToScene(scene.id);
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

