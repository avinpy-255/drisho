"use client";

import React, { useEffect, useMemo } from "react";
import { BarChart3, Target, X } from "lucide-react";
import {
  computeDailyGoalProgress,
  computeStoryStats,
  extractChapters,
} from "@/lib/story/helpers";
import type { ScriptDocument } from "@/lib/types";

interface StoryStatsModalProps {
  open: boolean;
  document: ScriptDocument;
  readingWpm: number;
  dailyWordGoal: number;
  wordsWrittenToday: number;
  onUpdateGoal: (nextGoal: number, nextWpm: number) => void;
  onClose: () => void;
}

export function StoryStatsModal({
  open,
  document: doc,
  readingWpm,
  dailyWordGoal,
  wordsWrittenToday,
  onUpdateGoal,
  onClose,
}: StoryStatsModalProps) {
  const stats = useMemo(() => computeStoryStats(doc, readingWpm), [doc, readingWpm]);
  const chapters = useMemo(() => extractChapters(doc), [doc]);
  const goal = useMemo(
    () => computeDailyGoalProgress(wordsWrittenToday, dailyWordGoal),
    [wordsWrittenToday, dailyWordGoal],
  );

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
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-3 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="story-stats-title"
        data-testid="story-stats-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 font-mono text-sm font-semibold">
            <BarChart3 className="w-4 h-4 text-[var(--accent)]" />
            <h2 id="story-stats-title">Story Stats & Goal</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stats"
            className="min-h-10 min-w-10 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-5 overflow-y-auto flex-1">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-3 text-center">
              <div className="text-xl font-bold font-mono text-[var(--accent)]">
                {stats.wordCount.toLocaleString()}
              </div>
              <div className="text-[11px] font-mono text-[var(--text-secondary)]">Words</div>
            </div>
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-3 text-center">
              <div className="text-xl font-bold font-mono">{stats.readingTimeMinutes}m</div>
              <div className="text-[11px] font-mono text-[var(--text-secondary)]">Read time</div>
            </div>
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-3 text-center">
              <div className="text-xl font-bold font-mono">{stats.chapterCount}</div>
              <div className="text-[11px] font-mono text-[var(--text-secondary)]">Chapters</div>
            </div>
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-3 text-center">
              <div className="text-xl font-bold font-mono">{stats.paragraphCount}</div>
              <div className="text-[11px] font-mono text-[var(--text-secondary)]">Paragraphs</div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Target className="w-3.5 h-3.5 text-[var(--accent)]" />
                Daily word goal
              </span>
              <span className={goal.reached ? "text-[var(--success)]" : "text-[var(--text-secondary)]"}>
                {goal.wordsWrittenToday} / {goal.goal} ({goal.percent}%)
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${goal.percent}%`,
                  backgroundColor: goal.reached ? "var(--success)" : "var(--accent)",
                }}
              />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <label className="text-xs font-mono text-[var(--text-secondary)] flex flex-col gap-1">
                Goal (words/day)
                <input
                  type="number"
                  min={50}
                  max={20000}
                  step={50}
                  value={dailyWordGoal}
                  onChange={(e) =>
                    onUpdateGoal(Math.max(50, Number(e.target.value) || 500), readingWpm)
                  }
                  className="px-2.5 py-1.5 text-base sm:text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                />
              </label>
              <label className="text-xs font-mono text-[var(--text-secondary)] flex flex-col gap-1">
                Reading speed (WPM)
                <input
                  type="number"
                  min={60}
                  max={600}
                  step={10}
                  value={readingWpm}
                  onChange={(e) =>
                    onUpdateGoal(dailyWordGoal, Math.max(60, Number(e.target.value) || 180))
                  }
                  className="px-2.5 py-1.5 text-base sm:text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                />
              </label>
            </div>
          </div>

          {chapters.length > 0 && (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              <h3 className="text-xs font-mono uppercase tracking-wider text-[var(--text-secondary)]">
                Chapter breakdown
              </h3>
              {chapters.map((ch) => (
                <div
                  key={ch.id}
                  className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border-color)]"
                >
                  <span className="truncate pr-3">
                    {ch.index}. {ch.title}
                  </span>
                  <span className="font-mono text-[var(--text-secondary)] shrink-0">
                    {ch.wordCount} w
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

