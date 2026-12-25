export interface DesktopStorageBridge {
  getDefaultFolder: () => Promise<{ path: string; label: string }>;
  pickFolder: () => Promise<{ canceled: boolean; path?: string; label?: string }>;
  checkFolder: (folderPath: string) => Promise<{ reachable: boolean; label: string }>;
  readDirectory: (
    folderPath: string,
  ) => Promise<{ files: Array<{ relPath: string; content: string }> }>;
  writeFiles: (
    folderPath: string,
    files: Array<{ relPath: string; content: string }>,
  ) => Promise<{ written: number }>;
  deleteFiles: (folderPath: string, relPaths: string[]) => Promise<{ deleted: number }>;
  migrateFolder: (
    fromPath: string,
    toPath: string,
    mode: "copy" | "move",
  ) => Promise<{ migrated: number; verified: number }>;
}

export interface CapacitorDrishoStoragePlugin {
  pickFolder: () => Promise<{ canceled: boolean; uri?: string; label?: string }>;
  checkFolder: (args: { uri: string }) => Promise<{ reachable: boolean; label: string }>;
  readDirectory: (args: {
    uri: string;
  }) => Promise<{ files: Array<{ relPath: string; content: string }> }>;
  writeFiles: (args: {
    uri: string;
    files: Array<{ relPath: string; content: string }>;
  }) => Promise<{ written: number }>;
  deleteFiles: (args: { uri: string; relPaths: string[] }) => Promise<{ deleted: number }>;
  migrateFolder: (args: {
    fromUri: string;
    toUri: string;
    mode: "copy" | "move";
  }) => Promise<{ migrated: number; verified: number }>;
}

export interface DesktopGoogleAuthBridge {
  signIn: (args: {
    clientId: string;
    scopes: string[];
  }) => Promise<{ ok: boolean; accessToken?: string; expiresAt?: number; email?: string; error?: string }>;
  getToken: (args: {
    clientId: string;
  }) => Promise<{ ok: boolean; accessToken?: string; expiresAt?: number; email?: string; error?: string }>;
  status: () => Promise<{ connected: boolean; email?: string }>;
  signOut: () => Promise<{ ok: boolean }>;
}

export interface CapacitorGoogleAuthPlugin {
  authorize: (args: {
    scopes: string[];
  }) => Promise<{ accessToken: string; email?: string; expiresIn?: number }>;
  signOut: () => Promise<{ ok: boolean }>;
}

export interface DesktopAiKeysBridge {
  saveKey: (provider: string, apiKey: string) => Promise<{ ok: boolean }>;
  getKey: (provider: string) => Promise<{ apiKey: string | null }>;
  deleteKey: (provider: string) => Promise<{ ok: boolean }>;
  hasKey: (provider: string) => Promise<{ hasKey: boolean }>;
}

export interface CapacitorKeystorePlugin {
  saveKey: (args: { provider: string; apiKey: string }) => Promise<{ ok: boolean }>;
  getKey: (args: { provider: string }) => Promise<{ apiKey: string | null }>;
  deleteKey: (args: { provider: string }) => Promise<{ ok: boolean }>;
  hasKey: (args: { provider: string }) => Promise<{ hasKey: boolean }>;
}

export interface CapacitorBridge {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    DrishoStorage?: CapacitorDrishoStoragePlugin;
    DrishoGoogleAuth?: CapacitorGoogleAuthPlugin;
    DrishoKeystore?: CapacitorKeystorePlugin;
  };
}

export interface DrishoDesktopBridge {
  retryConnection: () => void;
  platform: string;
  storage?: DesktopStorageBridge;
  googleAuth?: DesktopGoogleAuthBridge;
  aiKeys?: DesktopAiKeysBridge;
}

declare global {
  interface Window {
    drishoDesktop?: DrishoDesktopBridge;
    Capacitor?: CapacitorBridge;
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: {
              access_token?: string;
              expires_in?: number;
              error?: string;
              error_description?: string;
            }) => void;
            error_callback?: (err: { type: string; message?: string }) => void;
          }) => {
            requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
          };
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: "read" | "readwrite";
      startIn?: "desktop" | "documents" | "downloads" | "music" | "pictures" | "videos";
    }) => Promise<FileSystemDirectoryHandle>;
  }
}

export type StorageCapability = "electron" | "web-fs" | "capacitor" | "app-only";

export interface StorageCapabilityInfo {
  capability: StorageCapability;
  supportsFolderPicker: boolean;
  isMobileBrowser: boolean;
  browserLabel: string;
}

export function detectStorageCapabilities(): StorageCapabilityInfo {
  if (typeof window === "undefined") {
    return {
      capability: "app-only",
      supportsFolderPicker: false,
      isMobileBrowser: false,
      browserLabel: "Server",
    };
  }

  if (window.drishoDesktop?.storage) {
    return {
      capability: "electron",
      supportsFolderPicker: true,
      isMobileBrowser: false,
      browserLabel: "Desktop App",
    };
  }

  if (window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.DrishoStorage) {
    const plat = window.Capacitor.getPlatform?.() ?? "android";
    return {
      capability: "capacitor",
      supportsFolderPicker: true,
      isMobileBrowser: true,
      browserLabel: plat === "ios" ? "iOS App" : "Android App",
    };
  }

  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isMobile = /Android|iPhone|iPad|iPod/i.test(ua);

  if (typeof window.showDirectoryPicker === "function") {
    return {
      capability: "web-fs",
      supportsFolderPicker: true,
      isMobileBrowser: isMobile,
      browserLabel: isMobile ? "Mobile Browser" : "Desktop Browser",
    };
  }

  return {
    capability: "app-only",
    supportsFolderPicker: false,
    isMobileBrowser: isMobile,
    browserLabel: /Firefox/i.test(ua)
      ? "Firefox"
      : /Safari/i.test(ua) && !/Chrome/i.test(ua)
        ? "Safari"
        : "Browser",
  };
}

