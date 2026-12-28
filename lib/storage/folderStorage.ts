import { formatExportFilename } from "@/lib/export/utils";
import {
  getAllScriptsLocal,
  getDictionaryLocal,
  getScriptLocal,
  getSettingsLocal,
  getStorageMeta,
  getStoredFolderHandle,
  getVersionsForScriptLocal,
  saveScriptLocal,
  saveSettingsLocal,
  saveVersionLocal,
  setStorageMeta,
  setStoredFolderHandle,
} from "@/lib/sync/idb";
import type { ScriptRecord, StorageMode, VersionRecord } from "@/lib/types";
import { detectStorageCapabilities } from "./platform";
import {
  deserializeScriptFromFiles,
  scriptBaseFilename,
  serializeScriptToFiles,
  type SerializedFolderFile,
} from "./sidecar";
import { buildZipArchive } from "./zip";

export type FolderConnectionStatus =
  | "app_only"
  | "connected"
  | "needs_reconnect"
  | "unreachable";

export interface FolderState {
  mode: StorageMode;
  status: FolderConnectionStatus;
  folderLabel: string;
  folderPath?: string;
  lastSavedAt?: string;
  lastBackupAt?: string;
  error?: string;
}

export const STORAGE_UPDATED_EVENT = "drisho:storage-updated";

type PermissionCapableHandle = FileSystemDirectoryHandle & {
  queryPermission?: (desc?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (desc?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
  entries?: () => AsyncIterable<[string, FileSystemHandle]>;
};

export function emitStorageUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STORAGE_UPDATED_EVENT));
  }
}

export function isBackupOverdue(
  lastBackupAt: string | undefined,
  scriptCount: number,
  nowMs = Date.now(),
): boolean {
  if (scriptCount <= 0) return false;
  if (!lastBackupAt) return true;
  const parsed = Date.parse(lastBackupAt);
  if (Number.isNaN(parsed)) return true;
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  return nowMs - parsed > sevenDaysMs;
}

export function formatRelativeSavedTime(isoString?: string, nowMs = Date.now()): string {
  if (!isoString) return "";
  const ts = Date.parse(isoString);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 3) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export async function recordLastSavedAt(iso = new Date().toISOString()): Promise<void> {
  try {
    await setStorageMeta("lastSavedAt", iso);
    emitStorageUpdated();
  } catch {
    // Ignore storage meta errors in non-browser/test environments
  }
}

async function queryWebDirPermission(
  handle: FileSystemDirectoryHandle,
  requestIfPrompt: boolean,
): Promise<boolean> {
  const permHandle = handle as PermissionCapableHandle;
  if (typeof permHandle.queryPermission !== "function") return true;
  const current = await permHandle.queryPermission({ mode: "readwrite" });
  if (current === "granted") return true;
  if (!requestIfPrompt || typeof permHandle.requestPermission !== "function") return false;
  const requested = await permHandle.requestPermission({ mode: "readwrite" });
  return requested === "granted";
}

async function getSubdirHandle(
  root: FileSystemDirectoryHandle,
  parts: string[],
  create: boolean,
): Promise<FileSystemDirectoryHandle | null> {
  let dir = root;
  for (const part of parts) {
    if (!part) continue;
    try {
      dir = await dir.getDirectoryHandle(part, { create });
    } catch {
      return null;
    }
  }
  return dir;
}

async function writeFilesToWebDir(
  root: FileSystemDirectoryHandle,
  files: readonly SerializedFolderFile[],
): Promise<void> {
  for (const file of files) {
    const segments = file.relPath.split("/").filter(Boolean);
    const fileName = segments.pop();
    if (!fileName) continue;
    const targetDir = await getSubdirHandle(root, segments, true);
    if (!targetDir) continue;
    const fileHandle = await targetDir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(file.content);
    await writable.close();
  }
}

async function readFilesFromWebDir(
  root: FileSystemDirectoryHandle,
): Promise<SerializedFolderFile[]> {
  const results: SerializedFolderFile[] = [];
  const iterRoot = root as PermissionCapableHandle;
  if (typeof iterRoot.entries !== "function") return results;

  for await (const [name, handle] of iterRoot.entries()) {
    if (
      handle.kind === "file" &&
      (name.endsWith(".fountain") || name.endsWith(".md") || name.endsWith(".drisho.json"))
    ) {
      const file = await (handle as FileSystemFileHandle).getFile();
      results.push({ relPath: name, content: await file.text() });
    } else if (handle.kind === "directory" && name === "snapshots") {
      const snapRoot = handle as PermissionCapableHandle;
      if (typeof snapRoot.entries !== "function") continue;
      for await (const [scriptDirName, subHandle] of snapRoot.entries()) {
        if (subHandle.kind !== "directory") continue;
        const scriptDir = subHandle as PermissionCapableHandle;
        if (typeof scriptDir.entries !== "function") continue;
        for await (const [snapName, snapFileHandle] of scriptDir.entries()) {
          if (snapFileHandle.kind === "file" && snapName.endsWith(".json")) {
            const file = await (snapFileHandle as FileSystemFileHandle).getFile();
            results.push({
              relPath: `snapshots/${scriptDirName}/${snapName}`,
              content: await file.text(),
            });
          }
        }
      }
    }
  }

  return results;
}

async function deleteFilesFromWebDir(
  root: FileSystemDirectoryHandle,
  relPaths: readonly string[],
): Promise<void> {
  for (const relPath of relPaths) {
    const segments = relPath.split("/").filter(Boolean);
    const fileName = segments.pop();
    if (!fileName) continue;
    const dir = await getSubdirHandle(root, segments, false);
    if (!dir) continue;
    await dir.removeEntry(fileName).catch(() => {});
  }
}

export async function checkFolderReachable(): Promise<FolderState> {
  const [settings, lastSavedAt] = await Promise.all([
    getSettingsLocal(),
    getStorageMeta<string>("lastSavedAt"),
  ]);

  const mode: StorageMode = settings.storageMode ?? "app";
  if (mode !== "folder") {
    return {
      mode: "app",
      status: "app_only",
      folderLabel: "App storage",
      lastSavedAt,
      lastBackupAt: settings.lastBackupAt,
    };
  }

  const caps = detectStorageCapabilities();
  if (caps.capability === "electron" && window.drishoDesktop?.storage) {
    if (!settings.storageFolderPath) {
      return {
        mode: "folder",
        status: "unreachable",
        folderLabel: settings.storageFolderLabel || "Folder",
        lastSavedAt,
        lastBackupAt: settings.lastBackupAt,
      };
    }
    const check = await window.drishoDesktop.storage.checkFolder(settings.storageFolderPath);
    return {
      mode: "folder",
      status: check.reachable ? "connected" : "unreachable",
      folderLabel: check.label || settings.storageFolderLabel || "Folder",
      folderPath: settings.storageFolderPath,
      lastSavedAt,
      lastBackupAt: settings.lastBackupAt,
    };
  }

  if (caps.capability === "capacitor" && window.Capacitor?.Plugins?.DrishoStorage) {
    if (!settings.storageFolderPath) {
      return {
        mode: "folder",
        status: "unreachable",
        folderLabel: settings.storageFolderLabel || "Android Folder",
        lastSavedAt,
        lastBackupAt: settings.lastBackupAt,
      };
    }
    const check = await window.Capacitor.Plugins.DrishoStorage.checkFolder({
      uri: settings.storageFolderPath,
    });
    return {
      mode: "folder",
      status: check.reachable ? "connected" : "needs_reconnect",
      folderLabel: check.label || settings.storageFolderLabel || "Android Folder",
      folderPath: settings.storageFolderPath,
      lastSavedAt,
      lastBackupAt: settings.lastBackupAt,
    };
  }

  if (caps.capability === "web-fs") {
    const handle = await getStoredFolderHandle();
    if (!handle) {
      return {
        mode: "folder",
        status: "unreachable",
        folderLabel: settings.storageFolderLabel || "Folder",
        lastSavedAt,
        lastBackupAt: settings.lastBackupAt,
      };
    }
    try {
      const granted = await queryWebDirPermission(handle, false);
      return {
        mode: "folder",
        status: granted ? "connected" : "needs_reconnect",
        folderLabel: handle.name || settings.storageFolderLabel || "Folder",
        lastSavedAt,
        lastBackupAt: settings.lastBackupAt,
      };
    } catch {
      return {
        mode: "folder",
        status: "unreachable",
        folderLabel: settings.storageFolderLabel || "Folder",
        lastSavedAt,
        lastBackupAt: settings.lastBackupAt,
      };
    }
  }

  return {
    mode: "app",
    status: "app_only",
    folderLabel: "App storage",
    lastSavedAt,
    lastBackupAt: settings.lastBackupAt,
  };
}

export async function syncScriptToFolder(
  script: ScriptRecord,
  versions?: readonly VersionRecord[],
): Promise<boolean> {
  try {
    const settings = await getSettingsLocal();
    if (settings.storageMode !== "folder") return false;

    const vers = versions ?? (await getVersionsForScriptLocal(script.id));
    const bundle = serializeScriptToFiles(script, vers, {
      author: settings.titlePageAuthor || undefined,
    });
    const files: SerializedFolderFile[] = [
      { relPath: bundle.fountainPath, content: bundle.fountainContent },
      { relPath: bundle.sidecarPath, content: bundle.sidecarContent },
      ...bundle.snapshotFiles,
    ];

    const caps = detectStorageCapabilities();
    if (caps.capability === "electron" && window.drishoDesktop?.storage && settings.storageFolderPath) {
      await window.drishoDesktop.storage.writeFiles(settings.storageFolderPath, files);
      return true;
    }

    if (
      caps.capability === "capacitor" &&
      window.Capacitor?.Plugins?.DrishoStorage &&
      settings.storageFolderPath
    ) {
      await window.Capacitor.Plugins.DrishoStorage.writeFiles({
        uri: settings.storageFolderPath,
        files,
      });
      return true;
    }

    if (caps.capability === "web-fs") {
      const handle = await getStoredFolderHandle();
      if (!handle) return false;
      const granted = await queryWebDirPermission(handle, false);
      if (!granted) return false;
      await writeFilesToWebDir(handle, files);
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

export async function deleteScriptFromFolder(script: ScriptRecord): Promise<void> {
  try {
    const settings = await getSettingsLocal();
    if (settings.storageMode !== "folder") return;
    const base = scriptBaseFilename(script.title, script.id);
    const relPaths = [`${base}.fountain`, `${base}.md`, `${base}.drisho.json`];

    const caps = detectStorageCapabilities();
    if (caps.capability === "electron" && window.drishoDesktop?.storage && settings.storageFolderPath) {
      await window.drishoDesktop.storage.deleteFiles(settings.storageFolderPath, relPaths);
      return;
    }

    if (
      caps.capability === "capacitor" &&
      window.Capacitor?.Plugins?.DrishoStorage &&
      settings.storageFolderPath
    ) {
      await window.Capacitor.Plugins.DrishoStorage.deleteFiles({
        uri: settings.storageFolderPath,
        relPaths,
      });
      return;
    }

    if (caps.capability === "web-fs") {
      const handle = await getStoredFolderHandle();
      if (!handle) return;
      const granted = await queryWebDirPermission(handle, false);
      if (!granted) return;
      await deleteFilesFromWebDir(handle, relPaths);
    }
  } catch {
    // Best-effort folder cleanup
  }
}

/**
 * Reconciles `.fountain` + `.drisho.json` files from the connected folder into IndexedDB.
 */
export async function reconcileFilesIntoLocalStore(
  files: readonly SerializedFolderFile[],
): Promise<{ imported: number; updated: number; staleCount: number }> {
  const primaryFiles = files.filter(
    (f) => f.relPath.endsWith(".fountain") || f.relPath.endsWith(".md"),
  );
  const sidecarMap = new Map<string, string>();
  const snapshotMap = new Map<string, VersionRecord[]>();

  for (const f of files) {
    if (f.relPath.endsWith(".drisho.json")) {
      const base = f.relPath.replace(/\.drisho\.json$/, "");
      sidecarMap.set(base, f.content);
    } else if (f.relPath.startsWith("snapshots/") && f.relPath.endsWith(".json")) {
      try {
        const parsed = JSON.parse(f.content) as VersionRecord;
        if (parsed?.id && parsed?.scriptId && parsed?.content) {
          const list = snapshotMap.get(parsed.scriptId) ?? [];
          list.push(parsed);
          snapshotMap.set(parsed.scriptId, list);
        }
      } catch {
        // Ignore invalid snapshot JSON
      }
    }
  }

  let imported = 0;
  let updated = 0;
  let staleCount = 0;

  for (const f of primaryFiles) {
    const base = f.relPath.replace(/\.(fountain|md)$/, "");
    const sidecarText = sidecarMap.get(base);
    const parsed = deserializeScriptFromFiles({
      fountainText: f.content,
      sidecarText,
      filename: f.relPath,
    });

    if (parsed.sidecarStale) staleCount += 1;
    const script = parsed.script;
    const existing = await getScriptLocal(script.id);

    if (!existing) {
      await saveScriptLocal(script);
      imported += 1;
    } else if (!existing.dirty || parsed.sidecarStale) {
      const existingBundle = serializeScriptToFiles(existing, []);
      if (existingBundle.primaryContent !== f.content) {
        await saveScriptLocal({
          ...script,
          userId: existing.userId,
          dirty: false,
        });
        updated += 1;
      }
    }

    const snaps = snapshotMap.get(script.id) ?? [];
    for (const snap of snaps) {
      await saveVersionLocal(snap);
    }
  }

  return { imported, updated, staleCount };
}

export async function loadScriptsFromFolder(): Promise<{
  imported: number;
  updated: number;
  staleCount: number;
}> {
  const settings = await getSettingsLocal();
  if (settings.storageMode !== "folder") {
    return { imported: 0, updated: 0, staleCount: 0 };
  }

  const caps = detectStorageCapabilities();
  let files: SerializedFolderFile[] = [];

  if (caps.capability === "electron" && window.drishoDesktop?.storage && settings.storageFolderPath) {
    const res = await window.drishoDesktop.storage.readDirectory(settings.storageFolderPath);
    files = res.files;
  } else if (
    caps.capability === "capacitor" &&
    window.Capacitor?.Plugins?.DrishoStorage &&
    settings.storageFolderPath
  ) {
    const res = await window.Capacitor.Plugins.DrishoStorage.readDirectory({
      uri: settings.storageFolderPath,
    });
    files = res.files;
  } else if (caps.capability === "web-fs") {
    const handle = await getStoredFolderHandle();
    if (!handle) return { imported: 0, updated: 0, staleCount: 0 };
    const granted = await queryWebDirPermission(handle, false);
    if (!granted) return { imported: 0, updated: 0, staleCount: 0 };
    files = await readFilesFromWebDir(handle);
  }

  return reconcileFilesIntoLocalStore(files);
}

export async function pickAndConnectFolder(options?: {
  useDefaultDesktopFolder?: boolean;
}): Promise<{ ok: boolean; state: FolderState; imported: number }> {
  const caps = detectStorageCapabilities();
  const settings = await getSettingsLocal();

  if (caps.capability === "electron" && window.drishoDesktop?.storage) {
    let chosenPath = "";
    let chosenLabel = "";
    if (options?.useDefaultDesktopFolder) {
      const def = await window.drishoDesktop.storage.getDefaultFolder();
      chosenPath = def.path;
      chosenLabel = def.label;
    } else {
      const picked = await window.drishoDesktop.storage.pickFolder();
      if (picked.canceled || !picked.path) {
        return { ok: false, state: await checkFolderReachable(), imported: 0 };
      }
      chosenPath = picked.path;
      chosenLabel = picked.label || "DRISHO Scripts";
    }

    const nextSettings = {
      ...settings,
      storageMode: "folder" as const,
      storageFolderPath: chosenPath,
      storageFolderLabel: chosenLabel,
      updatedAt: new Date().toISOString(),
    };
    await saveSettingsLocal(nextSettings);

    // Load any pre-existing scripts in that folder, then mirror local scripts into it
    const loaded = await loadScriptsFromFolder();
    const localScripts = await getAllScriptsLocal(true);
    for (const s of localScripts) {
      if (!s.deletedAt) {
        await syncScriptToFolder(s);
      }
    }
    await recordLastSavedAt();
    return { ok: true, state: await checkFolderReachable(), imported: loaded.imported };
  }

  if (caps.capability === "capacitor" && window.Capacitor?.Plugins?.DrishoStorage) {
    try {
      const picked = await window.Capacitor.Plugins.DrishoStorage.pickFolder();
      if (picked.canceled || !picked.uri) {
        return { ok: false, state: await checkFolderReachable(), imported: 0 };
      }
      await saveSettingsLocal({
        ...settings,
        storageMode: "folder",
        storageFolderPath: picked.uri,
        storageFolderLabel: picked.label || "Android Folder",
        updatedAt: new Date().toISOString(),
      });
      const loaded = await loadScriptsFromFolder();
      const localScripts = await getAllScriptsLocal(true);
      for (const s of localScripts) {
        if (!s.deletedAt) {
          await syncScriptToFolder(s);
        }
      }
      await recordLastSavedAt();
      return { ok: true, state: await checkFolderReachable(), imported: loaded.imported };
    } catch {
      return { ok: false, state: await checkFolderReachable(), imported: 0 };
    }
  }

  if (caps.capability === "web-fs" && typeof window.showDirectoryPicker === "function") {
    try {
      const handle = await window.showDirectoryPicker({
        id: "drisho-scripts",
        mode: "readwrite",
        startIn: "documents",
      });
      const granted = await queryWebDirPermission(handle, true);
      if (!granted) {
        return { ok: false, state: await checkFolderReachable(), imported: 0 };
      }
      await setStoredFolderHandle(handle);
      const nextSettings = {
        ...settings,
        storageMode: "folder" as const,
        storageFolderLabel: handle.name || "Scripts Folder",
        storageFolderPath: undefined,
        updatedAt: new Date().toISOString(),
      };
      await saveSettingsLocal(nextSettings);

      const loaded = await loadScriptsFromFolder();
      const localScripts = await getAllScriptsLocal(true);
      for (const s of localScripts) {
        if (!s.deletedAt) {
          await syncScriptToFolder(s);
        }
      }
      await recordLastSavedAt();
      return { ok: true, state: await checkFolderReachable(), imported: loaded.imported };
    } catch {
      return { ok: false, state: await checkFolderReachable(), imported: 0 };
    }
  }

  return { ok: false, state: await checkFolderReachable(), imported: 0 };
}

export async function reconnectFolder(): Promise<{ ok: boolean; state: FolderState }> {
  const caps = detectStorageCapabilities();
  if (caps.capability === "web-fs") {
    const handle = await getStoredFolderHandle();
    if (handle) {
      const granted = await queryWebDirPermission(handle, true).catch(() => false);
      if (granted) {
        await loadScriptsFromFolder();
        emitStorageUpdated();
        return { ok: true, state: await checkFolderReachable() };
      }
    }
  }

  const picked = await pickAndConnectFolder();
  return { ok: picked.ok, state: picked.state };
}

export async function changeFolderLocation(
  mode: "copy" | "move",
): Promise<{ ok: boolean; verifiedCount: number; state: FolderState; error?: string }> {
  const caps = detectStorageCapabilities();
  const settings = await getSettingsLocal();

  if (caps.capability === "electron" && window.drishoDesktop?.storage) {
    const oldPath = settings.storageFolderPath;
    const picked = await window.drishoDesktop.storage.pickFolder();
    if (picked.canceled || !picked.path) {
      return { ok: false, verifiedCount: 0, state: await checkFolderReachable() };
    }
    if (oldPath && oldPath !== picked.path) {
      const res = await window.drishoDesktop.storage.migrateFolder(
        oldPath,
        picked.path,
        mode,
      );
      if (res.verified !== res.migrated) {
        return {
          ok: false,
          verifiedCount: res.verified,
          state: await checkFolderReachable(),
          error: "Verification mismatch while moving files.",
        };
      }
    }

    await saveSettingsLocal({
      ...settings,
      storageMode: "folder",
      storageFolderPath: picked.path,
      storageFolderLabel: picked.label || "Scripts Folder",
      updatedAt: new Date().toISOString(),
    });

    const scripts = await getAllScriptsLocal(true);
    let verifiedCount = 0;
    for (const s of scripts) {
      if (!s.deletedAt && (await syncScriptToFolder(s))) {
        verifiedCount += 1;
      }
    }
    await recordLastSavedAt();
    return { ok: true, verifiedCount, state: await checkFolderReachable() };
  }

  if (caps.capability === "capacitor" && window.Capacitor?.Plugins?.DrishoStorage) {
    const oldUri = settings.storageFolderPath;
    const picked = await window.Capacitor.Plugins.DrishoStorage.pickFolder();
    if (picked.canceled || !picked.uri) {
      return { ok: false, verifiedCount: 0, state: await checkFolderReachable() };
    }
    if (oldUri && oldUri !== picked.uri) {
      const res = await window.Capacitor.Plugins.DrishoStorage.migrateFolder({
        fromUri: oldUri,
        toUri: picked.uri,
        mode,
      });
      if (res.verified !== res.migrated) {
        return {
          ok: false,
          verifiedCount: res.verified,
          state: await checkFolderReachable(),
          error: "Verification mismatch while moving files on Android.",
        };
      }
    }
    await saveSettingsLocal({
      ...settings,
      storageMode: "folder",
      storageFolderPath: picked.uri,
      storageFolderLabel: picked.label || "Android Folder",
      updatedAt: new Date().toISOString(),
    });
    const scripts = await getAllScriptsLocal(true);
    let verifiedCount = 0;
    for (const s of scripts) {
      if (!s.deletedAt && (await syncScriptToFolder(s))) {
        verifiedCount += 1;
      }
    }
    await recordLastSavedAt();
    return { ok: true, verifiedCount, state: await checkFolderReachable() };
  }

  if (caps.capability === "web-fs" && typeof window.showDirectoryPicker === "function") {
    const oldHandle = await getStoredFolderHandle();
    try {
      const newHandle = await window.showDirectoryPicker({
        id: "drisho-scripts",
        mode: "readwrite",
        startIn: "documents",
      });
      const granted = await queryWebDirPermission(newHandle, true);
      if (!granted) {
        return { ok: false, verifiedCount: 0, state: await checkFolderReachable() };
      }

      const scripts = await getAllScriptsLocal(true);
      const filesToCopy: SerializedFolderFile[] = [];
      for (const s of scripts) {
        if (s.deletedAt) continue;
        const vers = await getVersionsForScriptLocal(s.id);
        const bundle = serializeScriptToFiles(s, vers, {
          author: settings.titlePageAuthor || undefined,
        });
        filesToCopy.push(
          { relPath: bundle.fountainPath, content: bundle.fountainContent },
          { relPath: bundle.sidecarPath, content: bundle.sidecarContent },
          ...bundle.snapshotFiles,
        );
      }

      await writeFilesToWebDir(newHandle, filesToCopy);
      const readBack = await readFilesFromWebDir(newHandle);
      const readBackMap = new Map(readBack.map((f) => [f.relPath, f.content]));
      for (const f of filesToCopy) {
        if (readBackMap.get(f.relPath) !== f.content) {
          return {
            ok: false,
            verifiedCount: 0,
            state: await checkFolderReachable(),
            error: `Verification failed for ${f.relPath}`,
          };
        }
      }

      if (mode === "move" && oldHandle) {
        const oldGranted = await queryWebDirPermission(oldHandle, false).catch(() => false);
        if (oldGranted) {
          await deleteFilesFromWebDir(
            oldHandle,
            filesToCopy.map((f) => f.relPath),
          );
        }
      }

      await setStoredFolderHandle(newHandle);
      await saveSettingsLocal({
        ...settings,
        storageMode: "folder",
        storageFolderLabel: newHandle.name || "Scripts Folder",
        updatedAt: new Date().toISOString(),
      });
      await recordLastSavedAt();
      return {
        ok: true,
        verifiedCount: filesToCopy.length,
        state: await checkFolderReachable(),
      };
    } catch {
      return { ok: false, verifiedCount: 0, state: await checkFolderReachable() };
    }
  }

  return { ok: false, verifiedCount: 0, state: await checkFolderReachable() };
}

export async function switchToAppStorage(): Promise<FolderState> {
  const settings = await getSettingsLocal();
  await setStoredFolderHandle(null);
  await saveSettingsLocal({
    ...settings,
    storageMode: "app",
    storageFolderLabel: undefined,
    storageFolderPath: undefined,
    updatedAt: new Date().toISOString(),
  });
  emitStorageUpdated();
  return checkFolderReachable();
}

export async function buildEverythingZipPayload(): Promise<{
  filename: string;
  bytes: Uint8Array;
  fileCount: number;
  exportedAt: string;
}> {
  const [scripts, dictionary, settings] = await Promise.all([
    getAllScriptsLocal(true),
    getDictionaryLocal(),
    getSettingsLocal(),
  ]);

  const entries: Array<{ name: string; data: string }> = [];

  for (const script of scripts) {
    const versions = await getVersionsForScriptLocal(script.id);
    const bundle = serializeScriptToFiles(script, versions, {
      author: settings.titlePageAuthor || undefined,
    });
    const folderPrefix = script.deletedAt ? "trash/" : "";
    entries.push({
      name: `${folderPrefix}${bundle.primaryPath}`,
      data: bundle.primaryContent,
    });
    entries.push({
      name: `${folderPrefix}${bundle.sidecarPath}`,
      data: bundle.sidecarContent,
    });
    for (const snap of bundle.snapshotFiles) {
      entries.push({
        name: `${folderPrefix}${snap.relPath}`,
        data: snap.content,
      });
    }
  }

  entries.push({
    name: "dictionary.json",
    data: JSON.stringify(dictionary, null, 2),
  });
  entries.push({
    name: "settings.json",
    data: JSON.stringify(settings, null, 2),
  });

  const bytes = buildZipArchive(entries);
  const exportedAt = new Date().toISOString();
  return {
    filename: formatExportFilename("drisho-backup", "zip"),
    bytes,
    fileCount: entries.length,
    exportedAt,
  };
}

export async function exportEverythingAsZip(): Promise<{
  filename: string;
  fileCount: number;
  exportedAt: string;
}> {
  const payload = await buildEverythingZipPayload();
  const copy = new Uint8Array(payload.bytes.byteLength);
  copy.set(payload.bytes);
  const blob = new Blob([copy.buffer], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = payload.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  const settings = await getSettingsLocal();
  await saveSettingsLocal({
    ...settings,
    lastBackupAt: payload.exportedAt,
    updatedAt: payload.exportedAt,
  });
  emitStorageUpdated();

  return {
    filename: payload.filename,
    fileCount: payload.fileCount,
    exportedAt: payload.exportedAt,
  };
}

