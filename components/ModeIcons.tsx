import React from "react";

export interface ModeIconProps {
  size?: number;
  className?: string;
  /** Set true when rendered on an --accent filled button so the accent detail stays visible */
  inverted?: boolean;
}

/**
 * Crisp pixel-aligned Script mode icon (page with indented dialogue lines + cursor).
 * Derived from mode-script.svg with a hand-tuned 16px variant for small viewports.
 */
export function ScriptIcon({ size = 20, className = "", inverted = false }: ModeIconProps) {
  const accentFill = inverted ? "currentColor" : "var(--accent, #bd93f9)";

  if (size <= 16) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 16 16"
        width={size}
        height={size}
        fill="none"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className={className}
      >
        <path d="M3 2h10v12H3z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="miter" />
        <path d="M5 5h6M7 8h4M5 11h3" stroke="currentColor" strokeWidth="1.5" />
        <rect x="9.5" y="10" width="1.5" height="2" fill={accentFill} />
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      <path d="M5 3h14v18H5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="miter" />
      <path d="M8 8h8M11 12h5M8 16h4" stroke="currentColor" strokeWidth="2" />
      <rect x="14" y="15" width="2" height="3" fill={accentFill} />
    </svg>
  );
}

/**
 * Crisp pixel-aligned Story mode icon (open book with bookmark ribbon).
 * Derived from mode-story.svg with a hand-tuned 16px variant for small viewports.
 */
export function StoryIcon({ size = 20, className = "", inverted = false }: ModeIconProps) {
  const accentFill = inverted ? "currentColor" : "var(--accent, #bd93f9)";

  if (size <= 16) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 16 16"
        width={size}
        height={size}
        fill="none"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className={className}
      >
        <path
          d="M1.5 3.5H8v9H1.5zM8 3.5h6.5v9H8z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="miter"
        />
        <path d="M3.5 7h2.5M3.5 9.5h2.5M10 8h2.5M10 10.5h2.5" stroke="currentColor" strokeWidth="1.25" />
        <rect x="10.5" y="2" width="2" height="4" fill={accentFill} />
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M3 5h9v14H3zM12 5h9v14h-9z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="miter"
      />
      <path d="M6 10h3M6 14h3M15 12h3M15 16h3" stroke="currentColor" strokeWidth="2" />
      <rect x="16" y="3" width="2" height="5" fill={accentFill} />
    </svg>
  );
}
