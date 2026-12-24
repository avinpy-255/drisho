"use client";

import React, { useCallback, useEffect, useState } from "react";
import { DrishoWordmark } from "./DrishoLogo";

export const SPLASH_SEEN_KEY = "drisho:splash-seen";
export const REPLAY_SPLASH_EVENT = "drisho:replay-splash";

export function triggerSplashReplay() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SPLASH_SEEN_KEY);
  } catch {
    // Ignore storage access errors
  }
  window.dispatchEvent(new CustomEvent(REPLAY_SPLASH_EVENT));
}

export function SplashScreen({ reducedMotion = false }: { reducedMotion?: boolean }) {
  const [phase, setPhase] = useState<"hidden" | "showing" | "fading">("hidden");
  const [replayNonce, setReplayNonce] = useState(0);

  const dismiss = useCallback(() => {
    setPhase((prev) => (prev === "hidden" ? "hidden" : "fading"));
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const prefersReduced =
      reducedMotion ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.reducedMotion === "true";

    const alreadySeen = (() => {
      try {
        return window.sessionStorage.getItem(SPLASH_SEEN_KEY) === "1";
      } catch {
        return false;
      }
    })();

    if (alreadySeen || prefersReduced) {
      try {
        window.sessionStorage.setItem(SPLASH_SEEN_KEY, "1");
      } catch {
        // Ignore
      }
      return;
    }

    const startTimer = setTimeout(() => {
      setPhase("showing");
      try {
        window.sessionStorage.setItem(SPLASH_SEEN_KEY, "1");
      } catch {
        // Ignore
      }
    }, 0);

    const fadeTimer = setTimeout(() => setPhase("fading"), 1050);
    const hideTimer = setTimeout(() => setPhase("hidden"), 1280);

    return () => {
      clearTimeout(startTimer);
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, [reducedMotion, replayNonce]);

  useEffect(() => {
    const onReplay = () => {
      setPhase("showing");
      setReplayNonce((n) => n + 1);
    };
    window.addEventListener(REPLAY_SPLASH_EVENT, onReplay);
    return () => window.removeEventListener(REPLAY_SPLASH_EVENT, onReplay);
  }, []);

  useEffect(() => {
    if (phase === "hidden") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        dismiss();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, dismiss]);

  if (phase === "hidden") return null;

  return (
    <div
      data-testid="drisho-splash"
      role="status"
      aria-label="DRISHO loading"
      onClick={dismiss}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--bg-app)] drisho-dither-bg transition-opacity duration-200 select-none ${
        phase === "fading" ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Optional slow scanline visible in Cyberpunk theme (hidden in Matte & reduced motion via CSS) */}
      <div
        aria-hidden="true"
        className="hidden [[data-theme=cyberpunk]_&]:block pointer-events-none absolute inset-x-0 h-28 drisho-cyber-scanline"
      />

      {/* Clear space >= 1 letter height around the wordmark */}
      <div className="relative flex flex-col items-center gap-4 px-10 py-12">
        <DrishoWordmark width={280} animated />
        <div className="flex items-center gap-2.5 text-xs font-mono tracking-widest uppercase text-[var(--text-secondary)]">
          <span className="font-sans text-sm normal-case tracking-normal text-[var(--text-primary)]">
            দৃশ্য
          </span>
          <span aria-hidden="true">·</span>
          <span>Banglish Screenplay Studio</span>
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          dismiss();
        }}
        className="mt-4 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-mono uppercase tracking-wider text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        Skip
      </button>
    </div>
  );
}

