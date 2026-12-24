import React from "react";
import { DRISHO_MARK_CELLS, DRISHO_WORDMARK_CELLS } from "@/lib/brand";

interface DrishoWordmarkProps {
  /** Minimum rendered width is enforced at >=120px per brand rules */
  width?: number;
  className?: string;
  interactive?: boolean;
  animated?: boolean;
}

export function DrishoWordmark({
  width = 148,
  className = "",
  interactive = false,
  animated = false,
}: DrishoWordmarkProps) {
  const safeWidth = Math.max(120, width);
  const height = Math.round((safeWidth * 70) / 462);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 462 70"
      width={safeWidth}
      height={height}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="DRISHO"
      className={`drisho-logo shrink-0 ${interactive ? "drisho-logo--interactive" : ""} ${className}`}
      style={{ minWidth: "120px" }}
    >
      {DRISHO_WORDMARK_CELLS.map((cell) => (
        <rect
          key={cell.key}
          x={cell.x}
          y={cell.y}
          width={5.5}
          height={9.1}
          fill="currentColor"
          fillOpacity={animated ? undefined : cell.opacity}
          className={animated ? "drisho-dither-cell" : undefined}
          style={
            animated
              ? ({
                  "--cell-op": cell.opacity,
                  "--cell-delay": `${cell.delayMs}ms`,
                } as React.CSSProperties)
              : undefined
          }
        />
      ))}
    </svg>
  );
}

interface DrishoMarkProps {
  size?: number;
  className?: string;
  interactive?: boolean;
}

export function DrishoMark({
  size = 24,
  className = "",
  interactive = false,
}: DrishoMarkProps) {
  const height = Math.round((size * 70) / 84);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 84 70"
      width={size}
      height={height}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="DRISHO"
      className={`drisho-logo shrink-0 ${interactive ? "drisho-logo--interactive" : ""} ${className}`}
    >
      {DRISHO_MARK_CELLS.map((cell) => (
        <rect
          key={cell.key}
          x={cell.x}
          y={cell.y}
          width={5.5}
          height={9.1}
          fill="currentColor"
          fillOpacity={cell.opacity}
        />
      ))}
    </svg>
  );
}

interface DrishoBrandLockupProps {
  wordmarkWidth?: number;
  subtitle?: string;
  interactive?: boolean;
}

/**
 * Displays the full DRISHO wordmark (>=120px) where room permits and falls back
 * to the compact D mark below 360px viewports.
 */
export function DrishoBrandLockup({
  wordmarkWidth = 136,
  subtitle = "দৃশ্য",
  interactive = true,
}: DrishoBrandLockupProps) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="hidden min-[360px]:inline-flex items-center">
        <DrishoWordmark width={wordmarkWidth} interactive={interactive} />
      </span>
      <span className="inline-flex min-[360px]:hidden items-center">
        <DrishoMark size={28} interactive={interactive} />
      </span>
      {subtitle ? (
        <span className="text-xs font-medium text-[var(--text-secondary)] border-l border-[var(--border-color)] pl-2.5 leading-none">
          {subtitle}
        </span>
      ) : null}
    </span>
  );
}

