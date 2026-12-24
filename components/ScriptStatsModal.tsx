"use client";

import React, { useEffect, useMemo } from "react";
import { BarChart3, X } from "lucide-react";
import { computeDetailedScriptStats } from "@/lib/editor/scenes";
import type { ScriptDocument } from "@/lib/types";

interface ScriptStatsModalProps {
  open: boolean;
  document: ScriptDocument;
  onClose: () => void;
  onJumpToScene: (sceneId: string) => void;
}

export function ScriptStatsModal({
  open,
  document: doc,
  onClose,
  onJumpToScene,
}: ScriptStatsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const stats = useMemo(() => computeDetailedScriptStats(doc), [doc]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-2 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="stats-modal-title"
        data-testid="stats-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl shadow-2xl max-h-[85vh] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between">
          <h2 id="stats-modal-title" className="font-mono font-semibold text-sm flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[var(--accent)]" />
            Script Statistics
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            aria-label="Close statistics"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* Top overview cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Est. Pages", value: `~${stats.estimatedPages}` },
              { label: "Scenes", value: String(stats.sceneCount) },
              { label: "Words", value: String(stats.wordCount) },
              { label: "Characters", value: String(stats.speakingCharactersCount) },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-3.5"
              >
                <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
                  {card.label}
                </p>
                <p className="text-2xl font-mono font-bold mt-1">{card.value}</p>
              </div>
            ))}
          </div>

          {/* Dialogue share per character */}
          <section className="space-y-2.5">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Dialogue Share per Character
            </h3>
            {stats.dialogueShare.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                No character dialogue blocks yet.
              </p>
            ) : (
              <div className="space-y-2 bg-[var(--bg-app)] border border-[var(--border-color)] rounded-xl p-3.5">
                {stats.dialogueShare.map((item) => (
                  <div key={item.character} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold">{item.character}</span>
                      <span className="font-mono text-[var(--text-secondary)]">
                        {item.sharePercent}% · {item.words} words ({item.dialogueBlocks} lines)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent)]"
                        style={{ width: `${Math.max(4, item.sharePercent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Longest scenes */}
            <section className="space-y-2.5">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Longest Scenes
              </h3>
              {stats.longestScenes.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No scenes yet.</p>
              ) : (
                <div className="divide-y divide-[var(--border-color)] border border-[var(--border-color)] rounded-xl overflow-hidden bg-[var(--bg-app)]">
                  {stats.longestScenes.slice(0, 6).map((scene) => (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => {
                        onJumpToScene(scene.id);
                        onClose();
                      }}
                      className="w-full text-left px-3 py-2.5 hover:bg-[var(--bg-subtle)] flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate font-mono">
                        {scene.sceneNumber}. {scene.heading}
                      </span>
                      <span className="font-mono text-[var(--text-secondary)] shrink-0">
                        {scene.wordCount}w
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Scenes per location */}
            <section className="space-y-2.5">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Scenes per Location
              </h3>
              {stats.scenesPerLocation.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  Use <code className="font-mono">INT. LOCATION - TIME</code> headings to track
                  locations.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-color)] border border-[var(--border-color)] rounded-xl overflow-hidden bg-[var(--bg-app)]">
                  {stats.scenesPerLocation.map((loc) => (
                    <div
                      key={loc.location}
                      className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate font-medium">{loc.location}</span>
                      <span className="font-mono text-[var(--text-secondary)] shrink-0">
                        {loc.scenes} {loc.scenes === 1 ? "scene" : "scenes"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

