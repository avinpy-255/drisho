"use client";

import React from "react";
import type { SuggestionState } from "@/lib/editor/extensions";

interface SuggestionStripProps {
  suggestion: SuggestionState;
  autocompleteItems: string[];
  onPickCandidate: (bengali: string) => void;
  onPickOriginalRoman: () => void;
  onPickAutocomplete: (value: string) => void;
  fontFamily?: string;
}

export function SuggestionStrip({
  suggestion,
  autocompleteItems,
  onPickCandidate,
  onPickOriginalRoman,
  onPickAutocomplete,
  fontFamily = "var(--sp-font-screenplay)",
}: SuggestionStripProps) {
  const hasCandidates = suggestion.active && suggestion.candidates.length > 0;
  const hasAutocomplete = autocompleteItems.length > 0;

  if (!hasCandidates && !hasAutocomplete) {
    return null;
  }

  return (
    <div
      data-testid="suggestion-strip"
      className="flex items-center gap-1.5 overflow-x-auto px-2 py-1.5 bg-[var(--bg-surface)] border-t border-[var(--border-color)] no-scrollbar"
    >
      {hasCandidates && (
        <>
          {suggestion.candidates.slice(0, 4).map((cand) => (
            <button
              key={cand.bengali}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPickCandidate(cand.bengali)}
              className="min-h-[44px] px-3 py-1.5 rounded-lg text-sm font-medium shrink-0 border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--accent-soft)] active:scale-95 transition"
              style={{ fontFamily }}
            >
              {cand.bengali}
            </button>
          ))}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onPickOriginalRoman}
            title="Keep original Roman word"
            className="min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-mono shrink-0 border border-dashed border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:scale-95 transition"
          >
            {suggestion.roman}
          </button>
        </>
      )}

      {hasAutocomplete && (
        <div className="flex items-center gap-1.5 pl-1">
          {autocompleteItems.map((item) => (
            <button
              key={item}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPickAutocomplete(item)}
              className="min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90 active:scale-95 transition"
            >
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

