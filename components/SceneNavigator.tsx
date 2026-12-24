"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import type { SceneMeta, ScriptBlock } from "@/lib/types";

interface SceneNavigatorProps {
  open: boolean;
  blocks: ScriptBlock[];
  sceneMeta?: Record<string, SceneMeta>;
  showSceneNumbers: boolean;
  onClose: () => void;
  onSelectScene: (blockId: string) => void;
}

export function SceneNavigator({
  open,
  blocks,
  sceneMeta,
  showSceneNumbers,
  onClose,
  onSelectScene,
}: SceneNavigatorProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const scenes = useMemo(() => {
    const out: Array<{ id: string; num: number; text: string }> = [];
    let num = 0;
    for (const b of blocks) {
      if (b.type === "scene") {
        num += 1;
        out.push({ id: b.id, num, text: b.text.trim() || "(Untitled scene)" });
      }
    }
    return out;
  }, [blocks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return scenes;
    return scenes.filter(
      (s) => s.text.toLowerCase().includes(q) || String(s.num).includes(q),
    );
  }, [scenes, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-end md:items-center justify-center p-0 md:p-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="scene-navigator-title"
        data-testid="scene-navigator"
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-lg bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-t-2xl md:rounded-xl shadow-2xl max-h-[75vh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-color)]">
          <h2 id="scene-navigator-title" className="font-mono font-semibold text-sm">
            Scenes ({scenes.length})
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            aria-label="Close scene navigator"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--bg-app)] border border-[var(--border-color)]">
            <Search className="w-4 h-4 text-[var(--text-secondary)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Jump to scene..."
              aria-label="Filter scenes"
              autoFocus
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>
        </div>

        <div className="overflow-y-auto divide-y divide-[var(--border-color)]">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-sm text-[var(--text-secondary)]">
              No matching scenes.
            </p>
          ) : (
            filtered.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  onSelectScene(s.id);
                  onClose();
                }}
                className="w-full text-left px-4 min-h-[44px] py-3 hover:bg-[var(--bg-subtle)] flex items-center gap-3 text-sm"
              >
                {showSceneNumbers && (
                  <span className="text-xs font-mono text-[var(--text-secondary)] w-6 shrink-0">
                    {s.num}.
                  </span>
                )}
                <span className="font-medium truncate flex-1">{s.text}</span>
                {sceneMeta?.[s.id]?.status && sceneMeta[s.id].status !== "draft" && (
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)] shrink-0">
                    {sceneMeta[s.id].status}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
