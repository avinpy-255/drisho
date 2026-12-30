import { normalizeDocument } from "@/lib/export/utils";
import { recordLastSavedAt, syncScriptToFolder } from "@/lib/storage/folderStorage";
import {
  DEFAULT_SETTINGS,
  getDocumentKind,
  normalizeThemeMode,
  type AppSettings,
  type DictionaryEntry,
  type DocumentKind,
  type ScriptDocument,
  type ScriptRecord,
  type SyncStatus,
  type VersionRecord,
} from "@/lib/types";
import {
  clearDeletedDictionaryLocal,
  dictKey,
  getAllScriptsLocal,
  getDeletedDictionaryLocal,
  getDictionaryLocal,
  getScriptLocal,
  getSettingsLocal,
  getVersionsForScriptLocal,
  saveScriptLocal,
  saveSettingsLocal,
  saveVersionLocal,
  upsertDictionaryEntryLocal,
} from "./idb";
import { getSupabaseBrowserClient } from "./supabase";

export interface SyncResult {
  status: SyncStatus;
  script?: ScriptRecord;
  conflictCopy?: ScriptRecord;
  error?: string;
}

export function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function stripTiptapForSync(doc: ScriptDocument): ScriptDocument {
  const norm = normalizeDocument(doc);
  return {
    schema: 1,
    kind: getDocumentKind({ content: norm }),
    blocks: norm.blocks,
    ...(norm.storyBlocks !== undefined ? { storyBlocks: norm.storyBlocks } : {}),
    ...(norm.sceneMeta !== undefined ? { sceneMeta: norm.sceneMeta } : {}),
    ...(norm.chapterMeta !== undefined ? { chapterMeta: norm.chapterMeta } : {}),
  };
}

/**
 * Saves a script or story to IndexedDB immediately (marks dirty for remote sync).
 */
export async function saveLocalDraft(
  script: ScriptRecord,
  content: ScriptDocument,
  title?: string,
): Promise<ScriptRecord> {
  const kind = getDocumentKind(script);
  const updated: ScriptRecord = {
    ...script,
    kind,
    title: (title ?? script.title).normalize("NFC"),
    content: normalizeDocument({ ...content, kind }),
    updatedAt: new Date().toISOString(),
    dirty: true,
  };
  await saveScriptLocal(updated);
  await syncScriptToFolder(updated);
  await recordLastSavedAt(updated.updatedAt);
  return updated;
}

/**
 * Creates a version snapshot locally (max 50) and pushes to Supabase if online & signed in.
 */
export async function createVersionSnapshot(
  scriptId: string,
  content: ScriptDocument,
  userId = "local",
): Promise<VersionRecord> {
  const version: VersionRecord = {
    id: generateUuid(),
    scriptId,
    userId,
    content: stripTiptapForSync(content),
    createdAt: new Date().toISOString(),
  };
  await saveVersionLocal(version);

  try {
    const parentScript = await getScriptLocal(scriptId);
    if (parentScript) {
      await syncScriptToFolder(parentScript);
    }
  } catch {
    // Ignore folder sync failures during snapshot creation
  }

  const supabase = getSupabaseBrowserClient();
  if (supabase && typeof navigator !== "undefined" && navigator.onLine) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { error: insertErr } = await supabase.from("versions").insert({
        id: version.id,
        script_id: scriptId,
        user_id: user.id,
        content: version.content,
        created_at: version.createdAt,
      });
      if (insertErr) {
        console.warn("Failed to upload version snapshot:", insertErr.message);
      }

      // Prune all remote versions beyond latest 50 in batches
      for (;;) {
        const { data: remoteVersions, error: selectErr } = await supabase
          .from("versions")
          .select("id")
          .eq("script_id", scriptId)
          .order("created_at", { ascending: false })
          .range(50, 549);

        if (selectErr) {
          console.warn("Failed to query old version snapshots:", selectErr.message);
          break;
        }
        if (!remoteVersions || remoteVersions.length === 0) break;

        const { error: deleteErr } = await supabase
          .from("versions")
          .delete()
          .in(
            "id",
            remoteVersions.map((v) => v.id),
          );
        if (deleteErr) {
          console.warn("Failed to prune old version snapshots:", deleteErr.message);
          break;
        }
        if (remoteVersions.length < 500) break;
      }
    }
  }

  return version;
}

/**
 * Pushes a single script to Supabase using optimistic revision locking.
 * On conflict, keeps both: saves local copy as a new script marked "conflict"
 * and refreshes the original script ID with server state.
 */
export async function syncScriptWithServer(script: ScriptRecord): Promise<SyncResult> {
  // v3: One cloud per script — scripts targeting Drive or None never push to Supabase
  if (script.syncTarget === "none" || script.syncTarget === "drive") {
    return { status: "saved_local", script };
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { status: "offline", script };
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    return { status: "saved_local", script };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { status: "saved_local", script };
  }

  const payloadContent = stripTiptapForSync(script.content);
  const kind = getDocumentKind(script);
  const now = new Date().toISOString();

  // Check if script already exists on server
  const { data: existingRemote, error: fetchErr } = await supabase
    .from("scripts")
    .select("id, user_id, title, kind, content, revision, created_at, updated_at, deleted_at")
    .eq("id", script.id)
    .maybeSingle();

  if (fetchErr) {
    return { status: "offline", script, error: fetchErr.message };
  }

  if (!existingRemote) {
    const { data: inserted, error: insertErr } = await supabase
      .from("scripts")
      .insert({
        id: script.id,
        user_id: user.id,
        title: script.title,
        kind,
        content: payloadContent,
        revision: script.revision,
        created_at: script.createdAt,
        updated_at: now,
        deleted_at: script.deletedAt,
      })
      .select()
      .single();

    if (insertErr || !inserted) {
      return { status: "offline", script, error: insertErr?.message };
    }

    const synced: ScriptRecord = {
      ...script,
      kind,
      userId: user.id,
      revision: inserted.revision,
      updatedAt: inserted.updated_at,
      dirty: false,
    };
    await saveScriptLocal(synced);
    return { status: "synced", script: synced };
  }

  // Optimistic revision check
  const { data: updated, error: updateErr } = await supabase
    .from("scripts")
    .update({
      title: script.title,
      kind,
      content: payloadContent,
      revision: script.revision + 1,
      updated_at: now,
      deleted_at: script.deletedAt,
    })
    .eq("id", script.id)
    .eq("revision", script.revision)
    .select()
    .maybeSingle();

  if (updateErr) {
    return { status: "offline", script, error: updateErr.message };
  }

  if (updated) {
    const synced: ScriptRecord = {
      ...script,
      kind,
      userId: user.id,
      revision: updated.revision,
      updatedAt: updated.updated_at,
      dirty: false,
    };
    await saveScriptLocal(synced);
    return { status: "synced", script: synced };
  }

  // Conflict detected: server revision !== script.revision
  // Keep both: save local copy as a new script marked "conflict"
  const conflictCopy: ScriptRecord = {
    id: generateUuid(),
    userId: user.id,
    title: `${script.title} (Conflict)`,
    kind,
    content: script.content,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    dirty: true,
    isConflict: true,
    conflictOf: script.id,
  };
  await saveScriptLocal(conflictCopy);

  // Best-effort upload of conflict copy as a distinct script
  await supabase.from("scripts").insert({
    id: conflictCopy.id,
    user_id: user.id,
    title: conflictCopy.title,
    kind,
    content: stripTiptapForSync(conflictCopy.content),
    revision: 1,
    created_at: conflictCopy.createdAt,
    updated_at: conflictCopy.updatedAt,
    deleted_at: null,
  });

  // Refresh original script ID with remote version while preserving local link metadata
  const remoteKind: DocumentKind =
    existingRemote.kind === "story" ? "story" : "screenplay";
  const refreshedOriginal: ScriptRecord = {
    id: existingRemote.id,
    userId: existingRemote.user_id,
    title: existingRemote.title,
    kind: remoteKind,
    content: existingRemote.content as ScriptDocument,
    revision: existingRemote.revision,
    createdAt: existingRemote.created_at,
    updatedAt: existingRemote.updated_at,
    deletedAt: existingRemote.deleted_at,
    dirty: false,
    syncTarget: script.syncTarget,
    driveMeta: script.driveMeta,
    linkedDoc: script.linkedDoc,
  };
  await saveScriptLocal(refreshedOriginal);

  return {
    status: "conflict",
    script: refreshedOriginal,
    conflictCopy,
  };
}

/**
 * Full bidirectional sync of scripts & dictionary with Supabase when online.
 */
export async function syncAllWithServer(): Promise<{
  status: SyncStatus;
  scripts: ScriptRecord[];
}> {
  const localScripts = await getAllScriptsLocal(true);

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { status: "offline", scripts: localScripts.filter((s) => !s.deletedAt) };
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    return { status: "saved_local", scripts: localScripts.filter((s) => !s.deletedAt) };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { status: "saved_local", scripts: localScripts.filter((s) => !s.deletedAt) };
  }

  let overallStatus: SyncStatus = "synced";

  // 1. Push dirty local scripts
  for (const local of localScripts) {
    if (local.dirty) {
      const res = await syncScriptWithServer(local);
      if (res.status === "conflict") overallStatus = "conflict";
      else if (res.status === "offline") overallStatus = "offline";
    }
  }

  // 2. Pull remote scripts and merge into IndexedDB
  const { data: remoteScripts, error } = await supabase
    .from("scripts")
    .select("id, user_id, title, kind, content, revision, created_at, updated_at, deleted_at")
    .order("updated_at", { ascending: false });

  if (!error && remoteScripts) {
    for (const r of remoteScripts) {
      const existing = await getScriptLocal(r.id);
      if (!existing || (!existing.dirty && r.revision >= existing.revision)) {
        const remoteKind: DocumentKind =
          r.kind === "story" || (r.content as ScriptDocument)?.kind === "story"
            ? "story"
            : "screenplay";
        await saveScriptLocal({
          id: r.id,
          userId: r.user_id,
          title: r.title,
          kind: remoteKind,
          content: { ...(r.content as ScriptDocument), kind: remoteKind },
          revision: r.revision,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at,
          dirty: false,
          isConflict: existing?.isConflict,
          conflictOf: existing?.conflictOf,
          syncTarget: existing?.syncTarget,
          driveMeta: existing?.driveMeta,
          linkedDoc: existing?.linkedDoc,
        });
      }
    }
  }

  // 3. Sync dictionary (push tombstones, batch upsert local entries, pull remote)
  const tombstones = await getDeletedDictionaryLocal();
  const tombstoneKeys = new Set<string>();
  const clearedTombstones: string[] = [];
  for (const t of tombstones) {
    const key = dictKey(t.roman, t.bengali);
    tombstoneKeys.add(key);
    const { error: delErr } = await supabase
      .from("dictionary")
      .delete()
      .eq("user_id", user.id)
      .eq("roman", t.roman)
      .eq("bengali", t.bengali.normalize("NFC"));
    if (!delErr) clearedTombstones.push(key);
  }
  if (clearedTombstones.length > 0) {
    await clearDeletedDictionaryLocal(clearedTombstones);
  }

  const localDict = await getDictionaryLocal();
  if (localDict.length > 0) {
    await supabase.from("dictionary").upsert(
      localDict.map((d) => ({
        user_id: user.id,
        roman: d.roman,
        bengali: d.bengali.normalize("NFC"),
        uses: d.uses,
      })),
      { onConflict: "user_id,roman,bengali" },
    );
  }

  const { data: remoteDict } = await supabase
    .from("dictionary")
    .select("user_id, roman, bengali, uses");

  if (remoteDict) {
    for (const rd of remoteDict as Array<{
      user_id: string;
      roman: string;
      bengali: string;
      uses: number;
    }>) {
      if (tombstoneKeys.has(dictKey(rd.roman, rd.bengali))) continue;
      await upsertDictionaryEntryLocal({
        userId: rd.user_id,
        roman: rd.roman,
        bengali: rd.bengali,
        uses: rd.uses,
      });
    }
  }

  const updatedList = await getAllScriptsLocal(false);
  return { status: overallStatus, scripts: updatedList };
}

export async function syncDictionaryEntryRemote(entry: DictionaryEntry): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase || (typeof navigator !== "undefined" && !navigator.onLine)) return;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from("dictionary").upsert(
    {
      user_id: user.id,
      roman: entry.roman,
      bengali: entry.bengali.normalize("NFC"),
      uses: entry.uses,
    },
    { onConflict: "user_id,roman,bengali" },
  );
}

export async function deleteScriptRemote(scriptId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase || (typeof navigator !== "undefined" && !navigator.onLine)) return;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from("versions").delete().eq("script_id", scriptId).eq("user_id", user.id);
  await supabase.from("scripts").delete().eq("id", scriptId).eq("user_id", user.id);
}

export async function deleteDictionaryEntryRemote(
  roman: string,
  bengali: string,
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase || (typeof navigator !== "undefined" && !navigator.onLine)) return;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase
    .from("dictionary")
    .delete()
    .eq("user_id", user.id)
    .eq("roman", roman)
    .eq("bengali", bengali.normalize("NFC"));
  if (!error) {
    await clearDeletedDictionaryLocal([dictKey(roman, bengali)]);
  }
}

export async function getVersionsForScriptMerged(scriptId: string): Promise<VersionRecord[]> {
  const local = await getVersionsForScriptLocal(scriptId);
  const supabase = getSupabaseBrowserClient();
  if (!supabase || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return local;
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return local;

  const { data } = await supabase
    .from("versions")
    .select("id, script_id, user_id, content, created_at")
    .eq("script_id", scriptId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (!data) return local;

  const byId = new Map<string, VersionRecord>();
  for (const v of local) byId.set(v.id, v);
  for (const rv of data) {
    if (!byId.has(rv.id)) {
      const rec: VersionRecord = {
        id: rv.id,
        scriptId: rv.script_id,
        userId: rv.user_id,
        content: rv.content as ScriptDocument,
        createdAt: rv.created_at,
      };
      byId.set(rv.id, rec);
      await saveVersionLocal(rec);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50);
}

/**
 * Syncs theme & app settings to Supabase (`user_settings` table + auth metadata fallback).
 */
export async function syncSettingsRemote(settings: AppSettings): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase || (typeof navigator !== "undefined" && !navigator.onLine)) return;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const normalized: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...settings,
    theme: normalizeThemeMode(settings.theme),
    updatedAt: settings.updatedAt ?? new Date().toISOString(),
  };

  try {
    await supabase.from("user_settings").upsert(
      {
        user_id: user.id,
        settings: normalized,
        updated_at: normalized.updatedAt,
      },
      { onConflict: "user_id" },
    );
  } catch {
    // Table may not exist yet before running 0002_user_settings.sql
  }

  try {
    await supabase.auth.updateUser({
      data: { drisho_settings: normalized },
    });
  } catch {
    // Ignore metadata sync errors cleanly
  }
}

/**
 * Pulls newer settings from Supabase account if available and saves locally.
 */
export async function pullSettingsRemote(): Promise<AppSettings> {
  const local = await getSettingsLocal();
  const supabase = getSupabaseBrowserClient();
  if (!supabase || (typeof navigator !== "undefined" && !navigator.onLine)) return local;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return local;

  let remoteSettings: AppSettings | null = null;

  try {
    const { data } = await supabase
      .from("user_settings")
      .select("settings, updated_at")
      .eq("user_id", user.id)
      .maybeSingle();
    if (data?.settings && typeof data.settings === "object") {
      remoteSettings = {
        ...DEFAULT_SETTINGS,
        ...(data.settings as Partial<AppSettings>),
        theme: normalizeThemeMode((data.settings as Partial<AppSettings>).theme),
        updatedAt: data.updated_at ?? (data.settings as Partial<AppSettings>).updatedAt,
      };
    }
  } catch {
    // Fallback to auth user metadata below
  }

  if (!remoteSettings) {
    const meta = user.user_metadata?.drisho_settings as Partial<AppSettings> | undefined;
    if (meta && typeof meta === "object") {
      remoteSettings = {
        ...DEFAULT_SETTINGS,
        ...meta,
        theme: normalizeThemeMode(meta.theme),
      };
    }
  }

  if (!remoteSettings) return local;

  const localTs = local.updatedAt ? Date.parse(local.updatedAt) : 0;
  const remoteTs = remoteSettings.updatedAt ? Date.parse(remoteSettings.updatedAt) : 0;
  if (!local.updatedAt || remoteTs > localTs) {
    await saveSettingsLocal(remoteSettings);
    return remoteSettings;
  }

  return local;
}

