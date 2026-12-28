import {
  getScriptLocal,
  getSettingsLocal,
  saveSettingsLocal,
  syncSettingsRemote,
} from "@/lib/sync";
import { getDocumentKind, type AppMode } from "@/lib/types";

export const LAST_MODE_KEY = "drisho:last-mode";

export function applyDocumentTitleForMode(mode: AppMode, docTitle?: string): void {
  if (typeof document === "undefined") return;
  const modeLabel = mode === "story" ? "Story" : "Script";
  const cleanTitle = docTitle?.trim();
  document.title = cleanTitle
    ? `${cleanTitle} · Drisho · ${modeLabel}`
    : `Drisho · ${modeLabel}`;
}

export function readLastModeFast(): AppMode {
  if (typeof window === "undefined") return "script";
  try {
    const val = window.localStorage.getItem(LAST_MODE_KEY);
    return val === "story" ? "story" : "script";
  } catch {
    return "script";
  }
}

export async function persistLastMode(
  mode: AppMode,
  openDocId?: string,
): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LAST_MODE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }
  const settings = await getSettingsLocal();
  const next = {
    ...settings,
    lastMode: mode,
    ...(openDocId
      ? mode === "story"
        ? { lastStoryId: openDocId }
        : { lastScriptId: openDocId }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  await saveSettingsLocal(next);
  void syncSettingsRemote(next);
}

/**
 * Resolves the route to navigate to when switching modes, restoring the last
 * open document in the target mode if it still exists and is not trashed.
 */
export async function resolveModeSwitchHref(
  targetMode: AppMode,
  options?: { currentDocId?: string; currentMode?: AppMode; preferLibrary?: boolean },
): Promise<string> {
  const settings = await getSettingsLocal();

  // Save the current open doc ID for the mode we're leaving
  if (options?.currentMode && options?.currentDocId) {
    const next = {
      ...settings,
      lastMode: targetMode,
      ...(options.currentMode === "story"
        ? { lastStoryId: options.currentDocId }
        : { lastScriptId: options.currentDocId }),
      updatedAt: new Date().toISOString(),
    };
    await saveSettingsLocal(next);
    void syncSettingsRemote(next);
  } else {
    await persistLastMode(targetMode);
  }

  if (options?.preferLibrary) {
    return targetMode === "story" ? "/story" : "/script";
  }

  const candidateId =
    targetMode === "story" ? settings.lastStoryId : settings.lastScriptId;
  if (candidateId) {
    const rec = await getScriptLocal(candidateId);
    const expectedKind = targetMode === "story" ? "story" : "screenplay";
    if (rec && !rec.deletedAt && getDocumentKind(rec) === expectedKind) {
      return targetMode === "story"
        ? `/story/${rec.id}`
        : `/script/${rec.id}`;
    }
  }

  return targetMode === "story" ? "/story" : "/script";
}
