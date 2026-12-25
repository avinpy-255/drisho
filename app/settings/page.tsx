"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Clock, Download, Sparkles } from "lucide-react";
import { DrishoMark, DrishoWordmark } from "@/components/DrishoLogo";
import {
  DRISHO_ANDROID_APK_URL,
  DRISHO_LINUX_APPIMAGE_URL,
  DRISHO_MAC_DMG_URL,
  DRISHO_WEBSITE_URL,
  DRISHO_WINDOWS_EXE_URL,
  InstallAppButton,
} from "@/components/InstallAppButton";
import { triggerSplashReplay } from "@/components/SplashScreen";
import { formatExportFilename, triggerDownload } from "@/lib/export";
import {
  getAllScriptsLocal,
  getDictionaryLocal,
  getSettingsLocal,
  saveSettingsLocal,
  syncSettingsRemote,
} from "@/lib/sync";
import { applyThemeToDom, resolveEffectiveTheme } from "@/lib/theme";
import {
  DEFAULT_SETTINGS,
  ELEMENT_META,
  ELEMENT_ORDER,
  THEME_META,
  THEME_ORDER,
  type AppSettings,
  type ElementType,
  type PaperSize,
  type ThemeMode,
  type TypingLanguage,
} from "@/lib/types";

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    getSettingsLocal().then((loaded) => {
      setSettings(loaded);
      applyThemeToDom(loaded);
    });
  }, []);

  const updateSettings = async (next: AppSettings) => {
    const withTimestamp: AppSettings = {
      ...next,
      updatedAt: new Date().toISOString(),
    };
    setSettings(withTimestamp);
    applyThemeToDom(withTimestamp);
    await saveSettingsLocal(withTimestamp);
    syncSettingsRemote(withTimestamp).catch(() => {});
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1200);
  };

  const handleDownloadAllBackup = async () => {
    const [scripts, dictionary] = await Promise.all([
      getAllScriptsLocal(true),
      getDictionaryLocal(),
    ]);
    const payload = {
      app: "DRISHO",
      exportedAt: new Date().toISOString(),
      schema: 1,
      scripts,
      dictionary,
      settings,
    };
    triggerDownload(
      formatExportFilename("drisho-backup", "json"),
      JSON.stringify(payload, null, 2),
      "application/json",
    );
  };

  const effectiveTheme = resolveEffectiveTheme(settings);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-[var(--bg-surface)] border-b border-[var(--border-color)] px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              aria-label="Back to scripts"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <DrishoMark size={24} interactive />
            <h1 className="text-base font-mono font-bold tracking-wide">Settings</h1>
          </div>
          {savedNotice && (
            <span className="text-xs font-mono font-medium text-[var(--accent)]">Saved</span>
          )}
        </div>
      </header>

      <main id="main-content" className="flex-1 max-w-2xl w-full mx-auto px-4 py-6 space-y-6">
        <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-mono font-semibold text-sm uppercase tracking-wider">Theme</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                All three v2 themes are tuned for dark, high-contrast outdoor legibility.
              </p>
            </div>
            {settings.autoSwitchThemeByTime && (
              <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                Active: {THEME_META[effectiveTheme].name}
              </span>
            )}
          </div>

          {/* Live preview theme picker */}
          <div
            role="radiogroup"
            aria-label="Theme"
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            {THEME_ORDER.map((themeKey: ThemeMode) => {
              const meta = THEME_META[themeKey];
              const isSelected = settings.theme === themeKey;
              const isActive = effectiveTheme === themeKey;
              return (
                <button
                  key={themeKey}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  data-testid={`theme-option-${themeKey}`}
                  onClick={() =>
                    updateSettings({
                      ...settings,
                      theme: themeKey,
                      autoSwitchThemeByTime: false,
                    })
                  }
                  className={`text-left rounded-xl p-3 border transition ${
                    isSelected
                      ? "border-[var(--accent)] ring-1 ring-[var(--accent)]"
                      : "border-[var(--border-color)] hover:border-[var(--border-strong)]"
                  }`}
                  style={{
                    backgroundColor: meta.bgApp,
                    color: meta.textPrimary,
                  }}
                >
                  {/* Live mini preview box */}
                  <div
                    className="rounded-lg p-3 mb-2.5 border flex flex-col gap-2"
                    style={{
                      backgroundColor: meta.bgSurface,
                      borderColor: meta.borderColor,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        style={{
                          color: meta.logoColor,
                          filter:
                            themeKey === "cyberpunk" && !settings.reducedMotion
                              ? "drop-shadow(0 0 6px rgba(34, 230, 255, 0.45))"
                              : "none",
                        }}
                      >
                        <DrishoWordmark width={120} />
                      </span>
                      {isSelected && (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: meta.accent,
                            color: meta.bgApp,
                          }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono opacity-80">
                      <span>দৃশ্য · INT. ঘর</span>
                      <span
                        className="px-1.5 py-0.5 rounded font-semibold"
                        style={{
                          backgroundColor: meta.accent,
                          color: meta.bgApp,
                        }}
                      >
                        বাং
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold">{meta.name}</span>
                    {isActive && settings.autoSwitchThemeByTime && (
                      <span className="text-[10px] font-mono opacity-75">Now</span>
                    )}
                  </div>
                  <p className="text-[11px] opacity-75 mt-0.5 leading-snug">
                    {meta.logoTreatment}
                  </p>
                </button>
              );
            })}
          </div>

          <label className="flex items-start justify-between gap-4 pt-1 cursor-pointer">
            <div>
              <span className="text-sm font-medium flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[var(--accent)]" />
                Auto-switch theme by time of day
              </span>
              <p className="text-xs font-mono text-[var(--text-secondary)] mt-0.5">
                06:00–18:00 Matte Black · 18:00–22:00 Dracula · 22:00–06:00 Cyberpunk
              </p>
            </div>
            <input
              type="checkbox"
              data-testid="auto-switch-theme-toggle"
              checked={settings.autoSwitchThemeByTime}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  autoSwitchThemeByTime: e.target.checked,
                })
              }
              className="w-5 h-5 mt-0.5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm font-medium">Reduced motion</span>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Disables launch splash animation, Cyberpunk scanline, and logo glow.
              </p>
            </div>
            <input
              type="checkbox"
              data-testid="reduced-motion-toggle"
              checked={settings.reducedMotion}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  reducedMotion: e.target.checked,
                })
              }
              className="w-5 h-5 mt-0.5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <div className="flex items-center justify-between gap-4 pt-1 border-t border-[var(--border-color)]">
            <span className="text-xs font-mono text-[var(--text-secondary)]">
              Preview launch identity
            </span>
            <button
              type="button"
              onClick={triggerSplashReplay}
              className="min-h-[40px] px-3 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-xs font-mono font-medium inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Replay Splash
            </button>
          </div>
        </section>

        <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-4">
          <h2 className="font-mono font-semibold text-sm uppercase tracking-wider">
            Page & Exports
          </h2>

          <div className="flex items-center justify-between gap-4">
            <label htmlFor="paper-size-select" className="text-sm">
              Paper size (PDF)
            </label>
            <select
              id="paper-size-select"
              value={settings.paperSize}
              onChange={(e) =>
                updateSettings({ ...settings, paperSize: e.target.value as PaperSize })
              }
              className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
            >
              <option value="a4">A4 (Default)</option>
              <option value="letter">US Letter</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-4">
            <label htmlFor="font-size-select" className="text-sm">
              Font size (pt)
            </label>
            <select
              id="font-size-select"
              value={settings.fontSize}
              onChange={(e) =>
                updateSettings({ ...settings, fontSize: Number(e.target.value) })
              }
              className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
            >
              <option value={11}>11 pt</option>
              <option value={12}>12 pt (Standard)</option>
              <option value={13}>13 pt</option>
              <option value={14}>14 pt</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm block">Typewriter scroll by default</span>
              <span className="text-xs text-[var(--text-secondary)]">
                Keeps the active screenplay line vertically centered while writing.
              </span>
            </div>
            <input
              type="checkbox"
              data-testid="typewriter-default-toggle"
              checked={settings.typewriterScroll}
              onChange={(e) =>
                updateSettings({ ...settings, typewriterScroll: e.target.checked })
              }
              className="w-5 h-5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm block">Smart quotes &amp; Bengali punctuation</span>
              <span className="text-xs text-[var(--text-secondary)]">
                Converts <code className="font-mono">.</code> to <code className="font-mono">।</code> in বাং mode and uses typographic quotes.
              </span>
            </div>
            <input
              type="checkbox"
              data-testid="smart-punct-toggle"
              checked={settings.smartBengaliPunctuation}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  smartBengaliPunctuation: e.target.checked,
                })
              }
              className="w-5 h-5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm block">Auto dashes &amp; ellipsis</span>
              <span className="text-xs text-[var(--text-secondary)]">
                Converts <code className="font-mono">--</code> to <code className="font-mono">—</code> and <code className="font-mono">...</code> to <code className="font-mono">…</code> in prose blocks.
              </span>
            </div>
            <input
              type="checkbox"
              data-testid="auto-dashes-toggle"
              checked={settings.autoDashesAndEllipsis}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  autoDashesAndEllipsis: e.target.checked,
                })
              }
              className="w-5 h-5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm">Show scene numbers</span>
            <input
              type="checkbox"
              checked={settings.showSceneNumbers}
              onChange={(e) =>
                updateSettings({ ...settings, showSceneNumbers: e.target.checked })
              }
              className="w-5 h-5 accent-[var(--accent)]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm block">Show DRISHO header in exports</span>
              <span className="text-xs text-[var(--text-secondary)]">
                Adds text wordmark header in PDF, Markdown, and TXT exports.
              </span>
            </div>
            <input
              type="checkbox"
              data-testid="export-header-toggle"
              checked={settings.showExportHeader}
              onChange={(e) =>
                updateSettings({ ...settings, showExportHeader: e.target.checked })
              }
              className="w-5 h-5 accent-[var(--accent)] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm">Include title page in PDF</span>
            <input
              type="checkbox"
              checked={settings.showTitlePage}
              onChange={(e) =>
                updateSettings({ ...settings, showTitlePage: e.target.checked })
              }
              className="w-5 h-5 accent-[var(--accent)]"
            />
          </label>

          {settings.showTitlePage && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm">Author name</span>
              <input
                type="text"
                value={settings.titlePageAuthor}
                onChange={(e) =>
                  updateSettings({ ...settings, titlePageAuthor: e.target.value })
                }
                placeholder="Author name"
                className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm w-48"
              />
            </div>
          )}
        </section>

        <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3">
          <h2 className="font-mono font-semibold text-sm uppercase tracking-wider">
            Default Typing Language per Element
          </h2>
          {ELEMENT_ORDER.map((type: ElementType) => (
            <div key={type} className="flex items-center justify-between gap-4">
              <label htmlFor={`default-lang-${type}`} className="text-sm">
                {ELEMENT_META[type].label}
              </label>
              <select
                id={`default-lang-${type}`}
                value={settings.defaultLanguageByElement[type]}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    defaultLanguageByElement: {
                      ...settings.defaultLanguageByElement,
                      [type]: e.target.value as TypingLanguage,
                    },
                  })
                }
                className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
              >
                <option value="bn">বাং (Banglish)</option>
                <option value="en">EN (English)</option>
              </select>
            </div>
          ))}
        </section>

        <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3">
          <h2 className="font-mono font-semibold text-sm uppercase tracking-wider">
            App &amp; Backup
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Install DRISHO on Windows, macOS, Linux, Android, or iOS/PWA for offline writing, or
            export all scripts, dictionary entries, and settings as a single JSON backup file.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <InstallAppButton variant="card" />
            <a
              href={DRISHO_WINDOWS_EXE_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="download-windows-exe"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-[var(--accent)]" />
              Windows (.exe)
            </a>
            <a
              href={DRISHO_MAC_DMG_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="download-mac-dmg"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-[var(--accent)]" />
              macOS (.dmg)
            </a>
            <a
              href={DRISHO_LINUX_APPIMAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="download-linux-appimage"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-[var(--accent)]" />
              Linux (.AppImage)
            </a>
            <a
              href={DRISHO_ANDROID_APK_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="download-android-apk"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-[var(--accent)]" />
              Android (.apk)
            </a>
            <a
              href={`${DRISHO_WEBSITE_URL}/#install`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="visit-website-link"
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2 text-[var(--text-secondary)]"
            >
              All Downloads &amp; iOS
            </a>
            <button
              type="button"
              onClick={handleDownloadAllBackup}
              data-testid="download-all-scripts"
              className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              Download all scripts
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
