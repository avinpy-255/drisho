"use client";

import React, { useRef } from "react";
import type { AppMode } from "@/lib/types";
import { ScriptIcon, StoryIcon } from "./ModeIcons";

export interface ModeSwitchProps {
  mode: AppMode;
  onChange: (nextMode: AppMode) => void;
  disabled?: boolean;
  /** Optional Bengali subtitle/tooltip hints */
  bengaliLabels?: boolean;
  className?: string;
}

const ITEMS: Array<{
  id: AppMode;
  label: string;
  bnLabel: string;
  ariaLabel: string;
  shortcut: string;
  Icon: typeof ScriptIcon;
}> = [
  {
    id: "script",
    label: "Script",
    bnLabel: "চিত্রনাট্য",
    ariaLabel: "Script mode",
    shortcut: "Ctrl/Cmd+Alt+0",
    Icon: ScriptIcon,
  },
  {
    id: "story",
    label: "Story",
    bnLabel: "গল্প",
    ariaLabel: "Story mode",
    shortcut: "Ctrl/Cmd+Alt+0",
    Icon: StoryIcon,
  },
];

export function ModeSwitch({
  mode,
  onChange,
  disabled = false,
  bengaliLabels = false,
  className = "",
}: ModeSwitchProps) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectAndFocus = (index: number) => {
    const wrapped = (index + ITEMS.length) % ITEMS.length;
    const item = ITEMS[wrapped];
    buttonRefs.current[wrapped]?.focus();
    if (item.id !== mode && !disabled) {
      onChange(item.id);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        e.preventDefault();
        selectAndFocus(idx + 1);
        break;
      case "ArrowLeft":
      case "ArrowUp":
        e.preventDefault();
        selectAndFocus(idx - 1);
        break;
      case "Home":
        e.preventDefault();
        selectAndFocus(0);
        break;
      case "End":
        e.preventDefault();
        selectAndFocus(ITEMS.length - 1);
        break;
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label="Mode"
      data-testid="mode-switch"
      className={`drisho-mode-switch relative inline-grid grid-cols-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] p-0.5 ${className}`}
    >
      {/* Animated active pill (disabled under reduced motion / matte theme via CSS) */}
      <span
        aria-hidden="true"
        className={`drisho-mode-switch__thumb pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-[var(--accent)] ${
          mode === "story" ? "translate-x-full" : "translate-x-0"
        }`}
      />
      {ITEMS.map(({ id, label, bnLabel, ariaLabel, shortcut, Icon }, idx) => {
        const active = mode === id;
        return (
          <button
            key={id}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={ariaLabel}
            title={`${ariaLabel} (${shortcut})`}
            tabIndex={active ? 0 : -1}
            disabled={disabled}
            data-testid={`mode-switch-${id}`}
            onClick={() => {
              if (!active && !disabled) onChange(id);
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`drisho-mode-switch__btn relative z-10 flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md px-2.5 sm:px-3 text-xs font-mono font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50 ${
              active
                ? "text-[var(--accent-fg)]"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/70"
            }`}
          >
            <Icon size={20} inverted={active} className="shrink-0" />
            <span className="hidden sm:inline">{bengaliLabels ? bnLabel : label}</span>
          </button>
        );
      })}
    </div>
  );
}
