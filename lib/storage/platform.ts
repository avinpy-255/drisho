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

export interface DrishoDesktopBridge {
  retryConnection: () => void;
  platform: string;
  storage?: DesktopStorageBridge;
}

declare global {
  interface Window {
    drishoDesktop?: DrishoDesktopBridge;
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
