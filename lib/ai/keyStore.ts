import type { AiProvider } from "./types";

const BROWSER_KEY_PREFIX = "drisho:byok-key:";

export interface AiKeySecurityInfo {
  storageKind: "os_keychain" | "android_keystore" | "browser_unencrypted";
  encryptedAtRest: boolean;
  warning?: string;
}

export function getAiKeyStorageSecurityInfo(): AiKeySecurityInfo {
  if (typeof window !== "undefined") {
    if (window.drishoDesktop?.aiKeys) {
      return {
        storageKind: "os_keychain",
        encryptedAtRest: true,
      };
    }
    if (window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.DrishoKeystore) {
      return {
        storageKind: "android_keystore",
        encryptedAtRest: true,
      };
    }
  }
  return {
    storageKind: "browser_unencrypted",
    encryptedAtRest: false,
    warning:
      "Browser storage is not encrypted. Your key stays in this browser only and is never synced, or use the desktop/Android app for OS keychain storage.",
  };
}

/**
 * Stores a BYOK AI key on-device ONLY. Never synced to IndexedDB scripts,
 * sidecar files, Google Drive, or Supabase.
 */
export async function saveAiApiKey(provider: AiProvider, apiKey: string): Promise<void> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    await deleteAiApiKey(provider);
    return;
  }

  if (typeof window !== "undefined" && window.drishoDesktop?.aiKeys) {
    await window.drishoDesktop.aiKeys.saveKey(provider, trimmed);
    return;
  }

  if (
    typeof window !== "undefined" &&
    window.Capacitor?.isNativePlatform?.() &&
    window.Capacitor?.Plugins?.DrishoKeystore
  ) {
    await window.Capacitor.Plugins.DrishoKeystore.saveKey({
      provider,
      apiKey: trimmed,
    });
    return;
  }

  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.setItem(`${BROWSER_KEY_PREFIX}${provider}`, trimmed);
  }
}

export async function getAiApiKey(provider: AiProvider): Promise<string | null> {
  if (typeof window !== "undefined" && window.drishoDesktop?.aiKeys) {
    const res = await window.drishoDesktop.aiKeys.getKey(provider);
    return res.apiKey;
  }

  if (
    typeof window !== "undefined" &&
    window.Capacitor?.isNativePlatform?.() &&
    window.Capacitor?.Plugins?.DrishoKeystore
  ) {
    const res = await window.Capacitor.Plugins.DrishoKeystore.getKey({ provider });
    return res.apiKey;
  }

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      return window.localStorage.getItem(`${BROWSER_KEY_PREFIX}${provider}`);
    } catch {
      return null;
    }
  }

  return null;
}

export async function hasAiApiKey(provider: AiProvider): Promise<boolean> {
  if (typeof window !== "undefined" && window.drishoDesktop?.aiKeys) {
    const res = await window.drishoDesktop.aiKeys.hasKey(provider);
    return res.hasKey;
  }

  if (
    typeof window !== "undefined" &&
    window.Capacitor?.isNativePlatform?.() &&
    window.Capacitor?.Plugins?.DrishoKeystore
  ) {
    const res = await window.Capacitor.Plugins.DrishoKeystore.hasKey({ provider });
    return res.hasKey;
  }

  const key = await getAiApiKey(provider);
  return Boolean(key);
}

export async function deleteAiApiKey(provider: AiProvider): Promise<void> {
  if (typeof window !== "undefined" && window.drishoDesktop?.aiKeys) {
    await window.drishoDesktop.aiKeys.deleteKey(provider);
    return;
  }

  if (
    typeof window !== "undefined" &&
    window.Capacitor?.isNativePlatform?.() &&
    window.Capacitor?.Plugins?.DrishoKeystore
  ) {
    await window.Capacitor.Plugins.DrishoKeystore.deleteKey({ provider });
    return;
  }

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem(`${BROWSER_KEY_PREFIX}${provider}`);
    } catch {
      // Ignore
    }
  }
}
