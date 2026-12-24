import { describe, expect, it } from "vitest";
import { DRISHO_MARK_GRID, DRISHO_WORDMARK_GRID } from "@/lib/brand";
import { createSampleScriptDocument } from "@/lib/editor/sample";
import { resolveEffectiveTheme, resolveThemeForTime } from "@/lib/theme";
import { normalizeThemeMode } from "@/lib/types";

describe("DRISHO v2 themes & brand assets", () => {
  it("normalizes legacy v1 theme modes to v2 dark themes", () => {
    expect(normalizeThemeMode("dracula")).toBe("dracula");
    expect(normalizeThemeMode("cyberpunk")).toBe("cyberpunk");
    expect(normalizeThemeMode("matte")).toBe("matte");
    expect(normalizeThemeMode("light")).toBe("dracula");
    expect(normalizeThemeMode("dark")).toBe("matte");
    expect(normalizeThemeMode("unknown")).toBe("dracula");
  });

  it("resolves time-of-day auto theme across day, evening, and late night", () => {
    expect(resolveThemeForTime(new Date(2026, 11, 25, 10, 0))).toBe("matte");
    expect(resolveThemeForTime(new Date(2026, 11, 25, 17, 59))).toBe("matte");
    expect(resolveThemeForTime(new Date(2026, 11, 25, 18, 0))).toBe("dracula");
    expect(resolveThemeForTime(new Date(2026, 11, 25, 21, 59))).toBe("dracula");
    expect(resolveThemeForTime(new Date(2026, 11, 25, 22, 0))).toBe("cyberpunk");
    expect(resolveThemeForTime(new Date(2026, 11, 25, 3, 15))).toBe("cyberpunk");
  });

  it("uses manual theme unless autoSwitchThemeByTime is enabled", () => {
    const night = new Date(2026, 11, 25, 23, 0);
    expect(
      resolveEffectiveTheme({ theme: "matte", autoSwitchThemeByTime: false }, night),
    ).toBe("matte");
    expect(
      resolveEffectiveTheme({ theme: "matte", autoSwitchThemeByTime: true }, night),
    ).toBe("cyberpunk");
  });

  it("keeps compact D mark aligned with first 14 columns of the DRISHO wordmark", () => {
    expect(DRISHO_WORDMARK_GRID.length).toBe(7);
    expect(DRISHO_MARK_GRID.length).toBe(7);
    for (let r = 0; r < 7; r++) {
      expect(DRISHO_WORDMARK_GRID[r].startsWith(DRISHO_MARK_GRID[r])).toBe(true);
    }
  });

  it("builds a valid Unicode NFC sample screenplay covering screenplay elements", () => {
    const sample = createSampleScriptDocument();
    expect(sample.schema).toBe(1);
    expect(sample.blocks.length).toBeGreaterThanOrEqual(6);
    const types = new Set(sample.blocks.map((b) => b.type));
    expect(types.has("scene")).toBe(true);
    expect(types.has("action")).toBe(true);
    expect(types.has("character")).toBe(true);
    expect(types.has("dialogue")).toBe(true);
    for (const block of sample.blocks) {
      expect(block.text).toBe(block.text.normalize("NFC"));
    }
  });
});

