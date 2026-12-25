import {
  THEME_META,
  normalizeThemeMode,
  type AppSettings,
  type ThemeMode,
} from "@/lib/types";

export const THEME_STORAGE_KEY = "drisho:theme-prefs";

export interface ThemeDomConfig {
  theme: ThemeMode;
  autoSwitchThemeByTime?: boolean;
  reducedMotion?: boolean;
}

/**
 * Maps local wall-clock hour to one of the three dark DRISHO themes:
 * - 06:00–17:59: Matte Black (cleanest daytime/outdoor contrast)
 * - 18:00–21:59: Dracula (evening purple & slate)
 * - 22:00–05:59: Cyberpunk (late-night deep void & cyan)
 */
export function resolveThemeForTime(date = new Date()): ThemeMode {
  const hour = date.getHours();
  if (hour >= 6 && hour < 18) return "matte";
  if (hour >= 18 && hour < 22) return "dracula";
  return "cyberpunk";
}

export function resolveEffectiveTheme(
  config: Pick<AppSettings, "theme" | "autoSwitchThemeByTime">,
  date = new Date(),
): ThemeMode {
  if (config.autoSwitchThemeByTime) {
    return resolveThemeForTime(date);
  }
  return normalizeThemeMode(config.theme);
}

export function applyThemeToDom(input: ThemeMode | ThemeDomConfig): ThemeMode {
  const config: ThemeDomConfig =
    typeof input === "string"
      ? { theme: normalizeThemeMode(input) }
      : {
          theme: normalizeThemeMode(input.theme),
          autoSwitchThemeByTime: Boolean(input.autoSwitchThemeByTime),
          reducedMotion: Boolean(input.reducedMotion),
        };

  const effectiveTheme = resolveEffectiveTheme({
    theme: config.theme,
    autoSwitchThemeByTime: Boolean(config.autoSwitchThemeByTime),
  });

  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.dataset.theme = effectiveTheme;
    root.classList.add("dark");
    if (config.reducedMotion) {
      root.dataset.reducedMotion = "true";
    } else {
      delete root.dataset.reducedMotion;
    }

    const themeMetaEl = document.querySelector('meta[name="theme-color"]');
    if (themeMetaEl) {
      themeMetaEl.setAttribute("content", THEME_META[effectiveTheme].themeColorMeta);
    }
  }

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        THEME_STORAGE_KEY,
        JSON.stringify({
          theme: config.theme,
          autoSwitchThemeByTime: Boolean(config.autoSwitchThemeByTime),
          reducedMotion: Boolean(config.reducedMotion),
        }),
      );
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  return effectiveTheme;
}

/**
 * Tiny synchronous boot script injected in <head> to prevent wrong-theme FOUC
 * before IndexedDB hydrates and capture early PWA install prompts.
 */
export const THEME_BOOT_INLINE_SCRIPT = `(function(){try{var r=document.documentElement;r.classList.add("dark");var raw=localStorage.getItem("${THEME_STORAGE_KEY}");var p=raw?JSON.parse(raw):{};var t=p.theme;if(p.autoSwitchThemeByTime){var h=new Date().getHours();t=h>=6&&h<18?"matte":h>=18&&h<22?"dracula":"cyberpunk";}if(t!=="dracula"&&t!=="cyberpunk"&&t!=="matte"){t="dracula";}r.dataset.theme=t;if(p.reducedMotion){r.dataset.reducedMotion="true";}}catch(e){document.documentElement.dataset.theme="dracula";document.documentElement.classList.add("dark");}try{window.addEventListener("beforeinstallprompt",function(ev){ev.preventDefault();window.__drishoInstallPrompt=ev;window.dispatchEvent(new Event("drisho-install-prompt-change"));});window.addEventListener("appinstalled",function(){window.__drishoInstallPrompt=null;window.dispatchEvent(new Event("drisho-install-prompt-change"));});}catch(e){}})();`;

