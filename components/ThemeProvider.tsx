"use client";

import React, { useEffect, useState } from "react";
import { getSettingsLocal, pullSettingsRemote } from "@/lib/sync";
import { applyThemeToDom } from "@/lib/theme";
import { SplashScreen } from "./SplashScreen";
import { UpdateBanner } from "./UpdateBanner";

export function ThemeAndPwaBoot({ children }: { children: React.ReactNode }) {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    let active = true;
    let currentAuto = false;
    let currentTheme: Parameters<typeof applyThemeToDom>[0] | null = null;

    const syncDom = (settings: {
      theme: "dracula" | "cyberpunk" | "matte";
      autoSwitchThemeByTime: boolean;
      reducedMotion: boolean;
    }) => {
      if (!active) return;
      currentAuto = settings.autoSwitchThemeByTime;
      currentTheme = settings;
      setReducedMotion(settings.reducedMotion);
      applyThemeToDom(settings);
    };

    getSettingsLocal()
      .then((local) => {
        syncDom(local);
        return pullSettingsRemote();
      })
      .then((merged) => {
        syncDom(merged);
      })
      .catch(() => {});

    const interval = setInterval(() => {
      if (currentAuto && currentTheme) {
        applyThemeToDom(currentTheme);
      }
    }, 60_000);

    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  return (
    <>
      <SplashScreen reducedMotion={reducedMotion} />
      {children}
      <UpdateBanner />
    </>
  );
}
