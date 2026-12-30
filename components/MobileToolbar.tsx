"use client";

import React, { useEffect, useState } from "react";
import { Undo2 } from "lucide-react";
import type { SuggestionState } from "@/lib/editor/extensions";
import type { ElementType, TypingLanguage } from "@/lib/types";
import { SuggestionStrip } from "./SuggestionStrip";

interface MobileToolbarProps {
  activeElement: ElementType;
  language: TypingLanguage;
  canUndo: boolean;
  suggestion: SuggestionState;
  autocompleteItems: string[];
  onSelectElement: (el: ElementType) => void;
  onToggleLanguage: () => void;
  onUndo: () => void;
  onPickCandidate: (bengali: string) => void;
  onPickOriginalRoman: () => void;
  onPickAutocomplete: (value: string) => void;
}

const MOBILE_ELEMENTS: Array<{ type: ElementType; label: string }> = [
  { type: "scene", label: "Scene" },
  { type: "action", label: "Action" },
  { type: "character", label: "Character" },
  { type: "dialogue", label: "Dialogue" },
  { type: "parenthetical", label: "( )" },
  { type: "transition", label: "Transition" },
  { type: "note", label: "Note" },
];

export function MobileToolbar({
  activeElement,
  language,
  canUndo,
  suggestion,
  autocompleteItems,
  onSelectElement,
  onToggleLanguage,
  onUndo,
  onPickCandidate,
  onPickOriginalRoman,
  onPickAutocomplete,
}: MobileToolbarProps) {
  const [bottomOffset, setBottomOffset] = useState(0);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const updateOffset = () => {
      const keyboardHeight = Math.max(
        0,
        window.innerHeight - vv.height - vv.offsetTop,
      );
      setBottomOffset(keyboardHeight);
    };

    updateOffset();
    vv.addEventListener("resize", updateOffset);
    vv.addEventListener("scroll", updateOffset);
    return () => {
      vv.removeEventListener("resize", updateOffset);
      vv.removeEventListener("scroll", updateOffset);
    };
  }, []);

  return (
    <div
      data-testid="mobile-toolbar"
      className="fixed left-0 right-0 z-40 lg:hidden bg-[var(--bg-surface)] border-t border-[var(--border-color)] shadow-lg pb-[env(safe-area-inset-bottom)] no-print"
      style={{ bottom: `${bottomOffset}px` }}
    >
      <SuggestionStrip
        suggestion={suggestion}
        autocompleteItems={autocompleteItems}
        onPickCandidate={onPickCandidate}
        onPickOriginalRoman={onPickOriginalRoman}
        onPickAutocomplete={onPickAutocomplete}
      />
      <div className="flex items-center gap-1.5 overflow-x-auto px-2 py-1.5">
        {MOBILE_ELEMENTS.map((item) => {
          const active = activeElement === item.type;
          return (
            <button
              key={item.type}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onSelectElement(item.type)}
              className={`min-h-[44px] min-w-[44px] px-3 rounded-lg text-xs font-mono font-semibold shrink-0 transition ${
                active
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
              }`}
            >
              {item.label}
            </button>
          );
        })}

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onToggleLanguage}
          aria-label="Toggle Banglish or English"
          className="min-h-[44px] min-w-[52px] px-3 rounded-lg text-xs font-mono font-bold shrink-0 border border-[var(--border-color)] bg-[var(--bg-app)] text-[var(--accent)]"
        >
          {language === "bn" ? "বাং" : "EN"}
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo"
          className="min-h-[44px] min-w-[44px] px-3 rounded-lg flex items-center justify-center shrink-0 bg-[var(--bg-subtle)] disabled:opacity-40"
        >
          <Undo2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

