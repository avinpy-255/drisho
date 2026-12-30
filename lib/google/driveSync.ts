import {
  deserializeScriptFromFiles,
  serializeScriptToFiles,
  syncScriptToFolder,
} from "@/lib/storage";
import {
  getAllScriptsLocal,
  getScriptLocal,
  getSettingsLocal,
  getStorageMeta,
  getVersionsForScriptLocal,
  saveScriptLocal,
  setStorageMeta,
} from "@/lib/sync/idb";
import {
  getDocumentKind,
  type ScriptRecord,
} from "@/lib/types";
import { getValidGoogleToken } from "./auth";
import {
  downloadDriveFileText,
  ensureDrishoDriveFolders,
  getDriveStartPageToken,
  listDrishoDriveFiles,
  trashDriveFile,
  upsertDriveTextFile,
  type DriveFileEntry,
} from "./driveClient";

export type DriveSyncState =
  | "synced"
  | "syncing"
  | "waiting"
  | "needs_attention";

export interface PendingRemoteDelete {
  scriptId: string;
  title: string;
  fountainFileId?: string;
  sidecarFileId?: string;
}

export interface DriveSyncResult {
  state: DriveSyncState;
  uploaded: number;
  downloaded: number;
  conflicts: ScriptRecord[];
  pendingRemoteDeletes: PendingRemoteDelete[];
  error?: string;
}

const QUEUE_META_KEY = "driveSyncQueue";
const PAGE_TOKEN_META_KEY = "driveChangePageToken";

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function stripVolatileSidecarFields(sidecarText?: string | null): string {
  if (!sidecarText) return "";
  try {
    const parsed = JSON.parse(sidecarText) as Record<string, unknown>;
    delete parsed.driveMeta;
    delete parsed.updatedAt;
    delete parsed.revision;
    return JSON.stringify(parsed);
  } catch {
    return sidecarText;
  }
}

export async function computePairSyncHash(
  fountainText: string,
  sidecarText?: string | null,
): Promise<string> {
  const canonical = `${fountainText.normalize("NFC")}\u0000${stripVolatileSidecarFields(sidecarText)}`;
  if (typeof crypto !== "undefined" && crypto.subtle?.digest) {
    const data = new TextEncoder().encode(canonical);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Deterministic FNV-1a fallback when subtle crypto is unavailable
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `fnv-${(h >>> 0).toString(16)}`;
}

export function getDeviceLabel(): string {
  if (typeof window !== "undefined") {
    if (window.drishoDesktop) return `${window.drishoDesktop.platform || "desktop"}`;
    if (window.Capacitor?.isNativePlatform?.()) {
      return window.Capacitor.getPlatform?.() || "android";
    }
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    if (/Android/i.test(ua)) return "android-web";
    if (/iPhone|iPad/i.test(ua)) return "ios-web";
    if (/Mac/i.test(ua)) return "mac-web";
    if (/Win/i.test(ua)) return "win-web";
    if (/Linux/i.test(ua)) return "linux-web";
  }
  return "device";
}

function formatConflictDate(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export async function getDriveSyncQueue(): Promise<string[]> {
  try {
    const queue = await getStorageMeta<string[]>(QUEUE_META_KEY);
    return Array.isArray(queue) ? queue : [];
  } catch {
    return [];
  }
}

export async function enqueueDriveSync(scriptId: string): Promise<void> {
  try {
    const current = await getDriveSyncQueue();
    if (!current.includes(scriptId)) {
      await setStorageMeta(QUEUE_META_KEY, [...current, scriptId]);
    }
  } catch {
    // Ignore IDB errors
  }
}

async function clearDriveSyncQueue(scriptIds?: readonly string[]): Promise<void> {
  try {
    if (!scriptIds) {
      await setStorageMeta(QUEUE_META_KEY, []);
      return;
    }
    const current = await getDriveSyncQueue();
    const removeSet = new Set(scriptIds);
    await setStorageMeta(
      QUEUE_META_KEY,
      current.filter((id) => !removeSet.has(id)),
    );
  } catch {
    // Ignore
  }
}

interface RemoteScriptPair {
  key: string;
  scriptId?: string;
  fountain?: DriveFileEntry;
  sidecar?: DriveFileEntry;
}

function groupRemotePairs(files: readonly DriveFileEntry[]): RemoteScriptPair[] {
  const byKey = new Map<string, RemoteScriptPair>();

  for (const f of files) {
    if (f.mimeType === "application/vnd.google-apps.folder") continue;
    const isPrimary = f.name.endsWith(".fountain") || f.name.endsWith(".md");
    const isSidecar = f.name.endsWith(".drisho.json");
    if (!isPrimary && !isSidecar) continue;

    const baseKey = f.name.replace(/\.(fountain|md|drisho\.json)$/, "");
    const scriptId = f.appProperties?.drishoScriptId;
    const mapKey = scriptId ? `id:${scriptId}` : `name:${baseKey}`;
    const pair = byKey.get(mapKey) ?? { key: mapKey, scriptId };
    if (isPrimary) pair.fountain = f;
    if (isSidecar) pair.sidecar = f;
    if (scriptId && !pair.scriptId) pair.scriptId = scriptId;
    byKey.set(mapKey, pair);
  }

  return Array.from(byKey.values());
}

async function uploadScriptPairToDrive(
  accessToken: string,
  rootFolderId: string,
  script: ScriptRecord,
  author?: string,
): Promise<ScriptRecord> {
  const versions = await getVersionsForScriptLocal(script.id).catch(() => []);
  const bundle = serializeScriptToFiles(script, versions, { author });
  const pairHash = await computePairSyncHash(
    bundle.fountainContent,
    bundle.sidecarContent,
  );
  const appProps = { drishoScriptId: script.id };

  const uploadedFountain = await upsertDriveTextFile(accessToken, {
    fileId: script.driveMeta?.fountainFileId,
    name: bundle.primaryPath,
    parentId: rootFolderId,
    content: bundle.primaryContent,
    mimeType: bundle.kind === "story" ? "text/markdown" : "text/plain",
    appProperties: appProps,
  });

  const uploadedSidecar = await upsertDriveTextFile(accessToken, {
    fileId: script.driveMeta?.sidecarFileId,
    name: bundle.sidecarPath,
    parentId: rootFolderId,
    content: bundle.sidecarContent,
    mimeType: "application/json",
    appProperties: appProps,
  });

  const synced: ScriptRecord = {
    ...script,
    syncTarget: "drive",
    dirty: false,
    driveMeta: {
      fountainFileId: uploadedFountain.id,
      sidecarFileId: uploadedSidecar.id,
      lastSyncedHash: pairHash,
      modifiedTime: uploadedFountain.modifiedTime || uploadedSidecar.modifiedTime,
    },
  };
  await saveScriptLocal(synced);
  await syncScriptToFolder(synced, versions);
  return synced;
}

export async function syncAllWithDrive(options?: {
  accessToken?: string;
  deviceLabel?: string;
}): Promise<DriveSyncResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      state: "waiting",
      uploaded: 0,
      downloaded: 0,
      conflicts: [],
      pendingRemoteDeletes: [],
    };
  }

  let accessToken = options?.accessToken;
  if (!accessToken) {
    const session = await getValidGoogleToken();
    accessToken = session?.accessToken;
  }
  if (!accessToken) {
    return {
      state: "waiting",
      uploaded: 0,
      downloaded: 0,
      conflicts: [],
      pendingRemoteDeletes: [],
    };
  }

  const settings = await getSettingsLocal();
  const author = settings.titlePageAuthor || undefined;
  const folders = await ensureDrishoDriveFolders(accessToken);
  const remoteFiles = await listDrishoDriveFiles(accessToken, folders.rootId, true);
  const remotePairs = groupRemotePairs(remoteFiles);

  const localScripts = await getAllScriptsLocal(true);
  const localById = new Map(localScripts.map((s) => [s.id, s]));
  const handledRemoteKeys = new Set<string>();

  let uploaded = 0;
  let downloaded = 0;
  const conflicts: ScriptRecord[] = [];
  const pendingRemoteDeletes: PendingRemoteDelete[] = [];
  const syncedIds: string[] = [];

  // 1. Reconcile local scripts targeting Drive (or default Drive)
  for (const local of localScripts) {
    const targetsDrive =
      local.syncTarget === "drive" ||
      (!local.syncTarget && settings.defaultSyncTarget === "drive");
    if (!targetsDrive) continue;

    // Match remote pair by fileId or scriptId
    const matchedPair = remotePairs.find(
      (p) =>
        (local.driveMeta?.fountainFileId &&
          p.fountain?.id === local.driveMeta.fountainFileId) ||
        p.scriptId === local.id,
    );
    if (matchedPair) handledRemoteKeys.add(matchedPair.key);

    // Case A: Deleted locally -> move remote files to Drive trash (never permanent delete)
    if (local.deletedAt) {
      if (matchedPair?.fountain && !matchedPair.fountain.trashed) {
        await trashDriveFile(accessToken, matchedPair.fountain.id);
      }
      if (matchedPair?.sidecar && !matchedPair.sidecar.trashed) {
        await trashDriveFile(accessToken, matchedPair.sidecar.id);
      }
      if (local.dirty) {
        await saveScriptLocal({ ...local, dirty: false });
      }
      syncedIds.push(local.id);
      continue;
    }

    // Case B: Deleted on Drive -> ask user before removing local copy
    if (matchedPair?.fountain?.trashed) {
      pendingRemoteDeletes.push({
        scriptId: local.id,
        title: local.title,
        fountainFileId: matchedPair.fountain.id,
        sidecarFileId: matchedPair.sidecar?.id,
      });
      continue;
    }

    // Case C: Not on Drive yet -> upload pair
    if (!matchedPair?.fountain) {
      await uploadScriptPairToDrive(accessToken, folders.rootId, local, author);
      uploaded += 1;
      syncedIds.push(local.id);
      continue;
    }

    // Compute local and remote hashes
    const localBundle = serializeScriptToFiles(local, [], { author });
    const localHash = await computePairSyncHash(
      localBundle.fountainContent,
      localBundle.sidecarContent,
    );

    const remoteFountainText = await downloadDriveFileText(
      accessToken,
      matchedPair.fountain.id,
    );
    const remoteSidecarText = matchedPair.sidecar
      ? await downloadDriveFileText(accessToken, matchedPair.sidecar.id)
      : null;
    const remoteHash = await computePairSyncHash(remoteFountainText, remoteSidecarText);

    const lastHash = local.driveMeta?.lastSyncedHash;
    const localChanged = !lastHash ? Boolean(local.dirty) : localHash !== lastHash;
    const remoteChanged = !lastHash ? remoteHash !== localHash : remoteHash !== lastHash;

    if (!localChanged && !remoteChanged) {
      if (local.dirty) {
        await saveScriptLocal({
          ...local,
          dirty: false,
          driveMeta: {
            fountainFileId: matchedPair.fountain.id,
            sidecarFileId: matchedPair.sidecar?.id,
            lastSyncedHash: localHash,
            modifiedTime: matchedPair.fountain.modifiedTime,
          },
        });
      }
      syncedIds.push(local.id);
      continue;
    }

    // Only local changed -> upload
    if (localChanged && !remoteChanged) {
      const withMeta: ScriptRecord = {
        ...local,
        driveMeta: {
          ...local.driveMeta,
          fountainFileId: matchedPair.fountain.id,
          sidecarFileId: matchedPair.sidecar?.id,
        },
      };
      await uploadScriptPairToDrive(accessToken, folders.rootId, withMeta, author);
      uploaded += 1;
      syncedIds.push(local.id);
      continue;
    }

    // Only remote changed -> download
    if (!localChanged && remoteChanged) {
      const parsed = deserializeScriptFromFiles({
        fountainText: remoteFountainText,
        sidecarText: remoteSidecarText,
        filename: matchedPair.fountain.name,
        fallbackId: local.id,
      });
      const updatedLocal: ScriptRecord = {
        ...parsed.script,
        id: local.id,
        userId: local.userId,
        syncTarget: "drive",
        dirty: false,
        driveMeta: {
          fountainFileId: matchedPair.fountain.id,
          sidecarFileId: matchedPair.sidecar?.id,
          lastSyncedHash: remoteHash,
          modifiedTime: matchedPair.fountain.modifiedTime,
        },
      };
      await saveScriptLocal(updatedLocal);
      await syncScriptToFolder(updatedLocal);
      downloaded += 1;
      syncedIds.push(local.id);
      continue;
    }

    // Both changed -> Conflict! Never overwrite: preserve both!
    const deviceLabel = options?.deviceLabel || getDeviceLabel();
    const conflictTitle = `${local.title} (conflict, ${deviceLabel}, ${formatConflictDate()})`;
    const now = new Date().toISOString();
    const conflictCopy: ScriptRecord = {
      id: createUuid(),
      userId: local.userId,
      title: conflictTitle,
      kind: getDocumentKind(local),
      content: structuredClone(local.content),
      revision: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      dirty: true,
      isConflict: true,
      conflictOf: local.id,
      syncTarget: "drive",
    };
    await saveScriptLocal(conflictCopy);
    const uploadedConflict = await uploadScriptPairToDrive(
      accessToken,
      folders.rootId,
      conflictCopy,
      author,
    );
    conflicts.push(uploadedConflict);

    const parsedRemote = deserializeScriptFromFiles({
      fountainText: remoteFountainText,
      sidecarText: remoteSidecarText,
      filename: matchedPair.fountain.name,
      fallbackId: local.id,
    });
    const refreshedLocal: ScriptRecord = {
      ...parsedRemote.script,
      id: local.id,
      userId: local.userId,
      syncTarget: "drive",
      dirty: false,
      driveMeta: {
        fountainFileId: matchedPair.fountain.id,
        sidecarFileId: matchedPair.sidecar?.id,
        lastSyncedHash: remoteHash,
        modifiedTime: matchedPair.fountain.modifiedTime,
      },
    };
    await saveScriptLocal(refreshedLocal);
    await syncScriptToFolder(refreshedLocal);
    downloaded += 1;
    syncedIds.push(local.id);
  }

  // 2. Pull any remote scripts created on another device
  for (const pair of remotePairs) {
    if (handledRemoteKeys.has(pair.key)) continue;
    if (!pair.fountain || pair.fountain.trashed) continue;
    if (pair.scriptId && localById.has(pair.scriptId)) continue;

    const fountainText = await downloadDriveFileText(accessToken, pair.fountain.id);
    const sidecarText = pair.sidecar
      ? await downloadDriveFileText(accessToken, pair.sidecar.id)
      : null;
    const hash = await computePairSyncHash(fountainText, sidecarText);
    const parsed = deserializeScriptFromFiles({
      fountainText,
      sidecarText,
      filename: pair.fountain.name,
      fallbackId: pair.scriptId,
    });
    const existing = await getScriptLocal(parsed.script.id);
    if (existing) continue;

    const imported: ScriptRecord = {
      ...parsed.script,
      syncTarget: "drive",
      dirty: false,
      driveMeta: {
        fountainFileId: pair.fountain.id,
        sidecarFileId: pair.sidecar?.id,
        lastSyncedHash: hash,
        modifiedTime: pair.fountain.modifiedTime,
      },
    };
    await saveScriptLocal(imported);
    await syncScriptToFolder(imported);
    downloaded += 1;
  }

  await clearDriveSyncQueue(syncedIds);

  try {
    const startToken = await getDriveStartPageToken(accessToken);
    await setStorageMeta(PAGE_TOKEN_META_KEY, startToken);
  } catch {
    // Ignore change token refresh failures
  }

  const state: DriveSyncState =
    conflicts.length > 0 || pendingRemoteDeletes.length > 0
      ? "needs_attention"
      : "synced";

  return {
    state,
    uploaded,
    downloaded,
    conflicts,
    pendingRemoteDeletes,
  };
}

export async function syncAllWithDriveWithRetry(options?: {
  accessToken?: string;
  deviceLabel?: string;
  maxRetries?: number;
  baseDelayMs?: number;
  scriptIdToQueueOnFail?: string;
}): Promise<DriveSyncResult> {
  const maxRetries = options?.maxRetries ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 1000;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await syncAllWithDrive({
        accessToken: options?.accessToken,
        deviceLabel: options?.deviceLabel,
      });
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        const delay = baseDelayMs * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  if (options?.scriptIdToQueueOnFail) {
    await enqueueDriveSync(options.scriptIdToQueueOnFail);
  }

  return {
    state: "waiting",
    uploaded: 0,
    downloaded: 0,
    conflicts: [],
    pendingRemoteDeletes: [],
    error: lastError instanceof Error ? lastError.message : "Drive sync failed",
  };
}

export async function resolveRemoteDriveDelete(
  item: PendingRemoteDelete,
  action: "keep_local" | "trash_local",
  accessToken?: string,
): Promise<void> {
  const local = await getScriptLocal(item.scriptId);
  if (!local) return;

  if (action === "trash_local") {
    await saveScriptLocal({
      ...local,
      deletedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      dirty: false,
    });
    return;
  }

  // Keep local: clear old driveMeta fileIds and re-upload as active copy
  const updated: ScriptRecord = {
    ...local,
    dirty: true,
    driveMeta: undefined,
    updatedAt: new Date().toISOString(),
  };
  await saveScriptLocal(updated);
  if (accessToken) {
    const folders = await ensureDrishoDriveFolders(accessToken);
    const settings = await getSettingsLocal();
    await uploadScriptPairToDrive(
      accessToken,
      folders.rootId,
      updated,
      settings.titlePageAuthor || undefined,
    );
  }
}
