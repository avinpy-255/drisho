import { getSettingsLocal, saveSettingsLocal } from "@/lib/sync";
import {
  APP_VERSION,
  UPDATE_BETA_MANIFEST_URL,
  UPDATE_MANIFEST_PUBLIC_KEY_SPKI_B64,
  UPDATE_MANIFEST_URL,
  isNewerVersion,
  validateManifestUrls,
  verifyManifestSignature,
  type UpdateManifest,
} from "./manifest";

export interface UpdateCheckResult {
  status: "up_to_date" | "update_available" | "skipped" | "error";
  currentVersion: string;
  manifest?: UpdateManifest;
  error?: string;
}

export function getNetworkConnectionHints(): {
  online: boolean;
  saveData: boolean;
  isMetered: boolean;
} {
  if (typeof navigator === "undefined") {
    return { online: true, saveData: false, isMetered: false };
  }
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; type?: string };
  };
  return {
    online: navigator.onLine !== false,
    saveData: Boolean(nav.connection?.saveData),
    isMetered: nav.connection?.type === "cellular",
  };
}

export async function checkForUpdates(options?: {
  force?: boolean;
  manifestUrl?: string;
  publicKeySpkiBase64?: string;
  allowUnsigned?: boolean;
}): Promise<UpdateCheckResult> {
  const settings = await getSettingsLocal();
  const hints = getNetworkConnectionHints();

  if (!options?.force && !hints.online) {
    return { status: "error", currentVersion: APP_VERSION, error: "Offline" };
  }

  const channel = settings.updates?.channel ?? "stable";
  const manifestUrl =
    options?.manifestUrl ||
    (channel === "beta" && UPDATE_BETA_MANIFEST_URL
      ? UPDATE_BETA_MANIFEST_URL
      : UPDATE_MANIFEST_URL);
  const pubKey = options?.publicKeySpkiBase64 ?? UPDATE_MANIFEST_PUBLIC_KEY_SPKI_B64;

  if (!pubKey && (!options?.allowUnsigned || process.env.NODE_ENV === "production")) {
    return {
      status: "error",
      currentVersion: APP_VERSION,
      error: "Update signing public key is not configured",
    };
  }

  try {
    const res = await fetch(manifestUrl, { cache: "no-store" });
    if (!res.ok) {
      return {
        status: "error",
        currentVersion: APP_VERSION,
        error: `Update check failed (${res.status})`,
      };
    }
    const manifest = (await res.json()) as UpdateManifest;
    if (!manifest?.version || !manifest?.assets || !validateManifestUrls(manifest)) {
      return {
        status: "error",
        currentVersion: APP_VERSION,
        error: "Invalid update manifest",
      };
    }

    if (pubKey) {
      const valid = await verifyManifestSignature(manifest, pubKey);
      if (!valid) {
        return {
          status: "error",
          currentVersion: APP_VERSION,
          error: "Update manifest signature verification failed",
        };
      }
    }

    const now = new Date().toISOString();
    await saveSettingsLocal({
      ...settings,
      updates: {
        ...settings.updates,
        lastCheckedAt: now,
      },
      updatedAt: now,
    });

    const isPrerelease =
      manifest.channel === "beta" || /-[0-9A-Za-z.-]+$/.test(manifest.version.trim());
    if (channel === "stable" && isPrerelease) {
      return { status: "up_to_date", currentVersion: APP_VERSION, manifest };
    }

    if (!isNewerVersion(manifest.version, APP_VERSION)) {
      return { status: "up_to_date", currentVersion: APP_VERSION, manifest };
    }

    if (!options?.force && settings.updates?.skippedVersion === manifest.version) {
      return { status: "skipped", currentVersion: APP_VERSION, manifest };
    }

    return {
      status: "update_available",
      currentVersion: APP_VERSION,
      manifest,
    };
  } catch (err) {
    return {
      status: "error",
      currentVersion: APP_VERSION,
      error: err instanceof Error ? err.message : "Could not check for updates",
    };
  }
}

export const WHATS_NEW_HIGHLIGHTS: Record<string, string[]> = {
  "0.3.0": [
    "Story mode: write prose & chapters with Noto Serif Bengali in a calm reading column.",
    "Mode switch: toggle between Script and Story with crisp pixel icons and Ctrl/Cmd+Alt+0.",
    "Chapter cards, outline jump, daily word goal, reading time, and book-layout PDF export.",
    "Auto-update checks with Ed25519 manifest verification, SHA-256 checksums, and reload prompt.",
  ],
  "0.2.0": [
    "BYOK AI assistant with local encrypted key storage.",
    "Google Drive two-way sync and one-way Google Docs export.",
    "Local folder storage with .fountain and .drisho.json sidecar files.",
  ],
};

