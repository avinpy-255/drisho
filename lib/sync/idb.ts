import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import {
  DEFAULT_SETTINGS,
  getDocumentKind,
  normalizeThemeMode,
  type AppSettings,
  type DictionaryEntry,
  type ScriptRecord,
  type VersionRecord,
} from "@/lib/types";

interface ScriptAppDB extends DBSchema {
  scripts: {
    key: string;
    value: ScriptRecord;
    indexes: { "by-updated": string };
  };
  versions: {
    key: string;
    value: VersionRecord;
    indexes: { "by-script": string };
  };
  dictionary: {
    key: string; // `${roman}\u0000${bengali}`
    value: DictionaryEntry & { key: string };
  };
  settings: {
    key: string;
    value: AppSettings;
  };
  handles: {
    key: string;
    value: unknown;
  };
  meta: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = "script-app-db";
const DB_VERSION = 3;

let dbPromise: Promise<IDBPDatabase<ScriptAppDB>> | null = null;

function normalizeScriptKind(record: ScriptRecord): ScriptRecord {
  const kind = getDocumentKind(record);
  const contentKind = record.content?.kind === "story" ? "story" : kind;
  if (record.kind === kind && record.content?.kind === contentKind) {
    return record;
  }
  return {
    ...record,
    kind,
    content: {
      ...record.content,
      kind: contentKind,
    },
  };
}

function getDb(): Promise<IDBPDatabase<ScriptAppDB>> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("IndexedDB is only available in the browser"));
  }
  if (!dbPromise) {
    dbPromise = openDB<ScriptAppDB>(DB_NAME, DB_VERSION, {
      async upgrade(db, oldVersion, _newVersion, transaction) {
        if (!db.objectStoreNames.contains("scripts")) {
          const scriptStore = db.createObjectStore("scripts", { keyPath: "id" });
          scriptStore.createIndex("by-updated", "updatedAt");
        }
        if (!db.objectStoreNames.contains("versions")) {
          const versionStore = db.createObjectStore("versions", { keyPath: "id" });
          versionStore.createIndex("by-script", "scriptId");
        }
        if (!db.objectStoreNames.contains("dictionary")) {
          db.createObjectStore("dictionary", { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains("settings")) {
          db.createObjectStore("settings");
        }
        if (!db.objectStoreNames.contains("handles")) {
          db.createObjectStore("handles");
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta");
        }

        // Migration v3: stamp existing documents with kind: "screenplay"
        if (oldVersion < 3) {
          const store = transaction.objectStore("scripts");
          let cursor = await store.openCursor();
          while (cursor) {
            const val = cursor.value;
            const normalized = normalizeScriptKind(val);
            if (normalized !== val) {
              await cursor.update(normalized);
            }
            cursor = await cursor.continue();
          }
        }
      },
    });
  }
  return dbPromise;
}

export function dictKey(roman: string, bengali: string): string {
  return `${roman}\u0000${bengali.normalize("NFC")}`;
}

export async function getAllScriptsLocal(includeDeleted = false): Promise<ScriptRecord[]> {
  const db = await getDb();
  const all = await db.getAll("scripts");
  return all
    .map(normalizeScriptKind)
    .filter((s) => includeDeleted || !s.deletedAt)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getScriptLocal(id: string): Promise<ScriptRecord | undefined> {
  const db = await getDb();
  const rec = await db.get("scripts", id);
  return rec ? normalizeScriptKind(rec) : undefined;
}

export async function saveScriptLocal(script: ScriptRecord): Promise<void> {
  const db = await getDb();
  await db.put("scripts", normalizeScriptKind(script));
}

export async function deleteScriptPermanentlyLocal(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(["scripts", "versions"], "readwrite");
  await tx.objectStore("scripts").delete(id);
  const versionIndex = tx.objectStore("versions").index("by-script");
  const versionKeys = await versionIndex.getAllKeys(id);
  await Promise.all(versionKeys.map((k) => tx.objectStore("versions").delete(k)));
  await tx.done;
}

export async function getVersionsForScriptLocal(scriptId: string): Promise<VersionRecord[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex("versions", "by-script", scriptId);
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveVersionLocal(version: VersionRecord): Promise<void> {
  const db = await getDb();
  await db.put("versions", version);

  // Enforce max 50 versions per script
  const existing = await getVersionsForScriptLocal(version.scriptId);
  if (existing.length > 50) {
    const toDelete = existing.slice(50);
    const tx = db.transaction("versions", "readwrite");
    await Promise.all([...toDelete.map((v) => tx.store.delete(v.id)), tx.done]);
  }
}

export async function getDictionaryLocal(): Promise<DictionaryEntry[]> {
  const db = await getDb();
  const rows = await db.getAll("dictionary");
  return rows
    .map(({ roman, bengali, uses, userId }) => ({ roman, bengali, uses, userId }))
    .sort((a, b) => b.uses - a.uses);
}

export async function upsertDictionaryEntryLocal(entry: DictionaryEntry): Promise<void> {
  const db = await getDb();
  const bengali = entry.bengali.normalize("NFC");
  const key = dictKey(entry.roman, bengali);
  const existing = await db.get("dictionary", key);
  await db.put("dictionary", {
    key,
    roman: entry.roman,
    bengali,
    uses: existing ? Math.max(existing.uses, entry.uses) : entry.uses,
    userId: entry.userId,
  });
}

export async function incrementDictionaryUsageLocal(
  roman: string,
  bengali: string,
): Promise<DictionaryEntry> {
  const db = await getDb();
  const normBn = bengali.normalize("NFC");
  const key = dictKey(roman, normBn);
  const existing = await db.get("dictionary", key);
  const next: DictionaryEntry & { key: string } = {
    key,
    roman,
    bengali: normBn,
    uses: (existing?.uses ?? 0) + 1,
    userId: existing?.userId,
  };
  await db.put("dictionary", next);
  return { roman: next.roman, bengali: next.bengali, uses: next.uses, userId: next.userId };
}

const DICT_TOMBSTONES_META_KEY = "dictionaryTombstones";

export interface DictionaryTombstone {
  roman: string;
  bengali: string;
  deletedAt: string;
}

export async function getDeletedDictionaryLocal(): Promise<DictionaryTombstone[]> {
  const raw = await getStorageMeta<DictionaryTombstone[]>(DICT_TOMBSTONES_META_KEY);
  return Array.isArray(raw) ? raw : [];
}

export async function clearDeletedDictionaryLocal(keys?: readonly string[]): Promise<void> {
  if (!keys) {
    await setStorageMeta(DICT_TOMBSTONES_META_KEY, []);
    return;
  }
  const removeSet = new Set(keys);
  const current = await getDeletedDictionaryLocal();
  await setStorageMeta(
    DICT_TOMBSTONES_META_KEY,
    current.filter((t) => !removeSet.has(dictKey(t.roman, t.bengali))),
  );
}

export async function deleteDictionaryEntryLocal(
  roman: string,
  bengali: string,
  options?: { recordTombstone?: boolean },
): Promise<void> {
  const db = await getDb();
  const normBn = bengali.normalize("NFC");
  await db.delete("dictionary", dictKey(roman, normBn));
  if (options?.recordTombstone !== false) {
    const current = await getDeletedDictionaryLocal();
    const targetKey = dictKey(roman, normBn);
    const filtered = current.filter((t) => dictKey(t.roman, t.bengali) !== targetKey);
    filtered.push({ roman, bengali: normBn, deletedAt: new Date().toISOString() });
    await setStorageMeta(DICT_TOMBSTONES_META_KEY, filtered);
  }
}

export async function getSettingsLocal(): Promise<AppSettings> {
  const db = await getDb();
  const saved = await db.get("settings", "app");
  if (!saved) return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    theme: normalizeThemeMode(saved.theme),
    defaultLanguageByElement: {
      ...DEFAULT_SETTINGS.defaultLanguageByElement,
      ...(saved.defaultLanguageByElement || {}),
    },
    integrations: {
      ...DEFAULT_SETTINGS.integrations,
      ...(saved.integrations || {}),
    },
    ai: {
      ...DEFAULT_SETTINGS.ai,
      ...(saved.ai || {}),
    },
    updates: {
      ...DEFAULT_SETTINGS.updates,
      ...(saved.updates || {}),
    },
  };
}

export async function getStoredFolderHandle(): Promise<FileSystemDirectoryHandle | null> {
  const db = await getDb();
  const handle = await db.get("handles", "folderHandle");
  return (handle as FileSystemDirectoryHandle | undefined) ?? null;
}

export async function setStoredFolderHandle(
  handle: FileSystemDirectoryHandle | null,
): Promise<void> {
  const db = await getDb();
  if (!handle) {
    await db.delete("handles", "folderHandle");
    return;
  }
  await db.put("handles", handle, "folderHandle");
}

export async function getStorageMeta<T = unknown>(key: string): Promise<T | undefined> {
  const db = await getDb();
  return (await db.get("meta", key)) as T | undefined;
}

export async function setStorageMeta(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db.put("meta", value, key);
}

export async function saveSettingsLocal(settings: AppSettings): Promise<void> {
  const db = await getDb();
  await db.put(
    "settings",
    {
      ...settings,
      theme: normalizeThemeMode(settings.theme),
      updatedAt: settings.updatedAt ?? new Date().toISOString(),
    },
    "app",
  );
}

