import { exportToFountain, parseFountain } from "@/lib/export/fountain";
import { normalizeDocument } from "@/lib/export/utils";
import type {
  GoogleDriveFileMeta,
  LinkedGoogleDoc,
  SceneMeta,
  ScriptBlock,
  ScriptDocument,
  ScriptRecord,
  SyncTarget,
  VersionRecord,
} from "@/lib/types";

export interface DrishoSnapshotRef {
  id: string;
  file: string;
  createdAt: string;
}

export interface DrishoSidecar {
  schema: 1;
  id: string;
  title: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncTarget?: SyncTarget;
  linkedDoc?: LinkedGoogleDoc;
  driveMeta?: GoogleDriveFileMeta;
  sceneMeta?: Record<string, SceneMeta>;
  tiptap?: unknown;
  snapshots?: DrishoSnapshotRef[];
}

export interface SerializedFolderFile {
  relPath: string;
  content: string;
}

export interface SerializedScriptBundle {
  baseName: string;
  fountainPath: string;
  fountainContent: string;
  sidecarPath: string;
  sidecarContent: string;
  snapshotFiles: SerializedFolderFile[];
}

export interface DeserializedScriptResult {
  script: ScriptRecord;
  snapshots: VersionRecord[];
  sidecarMissing: boolean;
  sidecarStale: boolean;
}

export function scriptBaseFilename(title: string, id: string): string {
  const cleaned = (title || "untitled")
    .normalize("NFC")
    .trim()
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const slug = Array.from(cleaned || "untitled").slice(0, 48).join("");
  const shortId = id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "local";
  return `${slug}-${shortId}`;
}

function blocksMatchTiptap(blocks: readonly ScriptBlock[], tiptap: unknown): boolean {
  if (!tiptap || typeof tiptap !== "object") return false;
  const doc = tiptap as { type?: unknown; content?: unknown[] };
  if (doc.type !== "doc" || !Array.isArray(doc.content)) return false;

  const tiptapNodes = doc.content.filter(
    (node): node is { attrs?: { elementType?: string }; content?: Array<{ text?: string }> } =>
      Boolean(node && typeof node === "object"),
  );
  const nonEmptyBlocks = blocks.filter((b) => b.text.trim().length > 0);
  const nonEmptyNodes = tiptapNodes.filter((n) => {
    const txt = (n.content ?? []).map((c) => c.text ?? "").join("").trim();
    return txt.length > 0;
  });

  if (nonEmptyBlocks.length !== nonEmptyNodes.length) return false;

  for (let i = 0; i < nonEmptyBlocks.length; i++) {
    const b = nonEmptyBlocks[i];
    const n = nonEmptyNodes[i];
    const nType = n.attrs?.elementType ?? "action";
    const nText = (n.content ?? [])
      .map((c) => c.text ?? "")
      .join("")
      .normalize("NFC")
      .trim();
    if (b.type !== nType || b.text.normalize("NFC").trim() !== nText) {
      return false;
    }
  }

  return true;
}

function reconcileSceneMeta(
  fountainBlocks: ScriptBlock[],
  sidecar: Partial<DrishoSidecar>,
): { sceneMeta?: Record<string, SceneMeta>; stale: boolean } {
  const sourceMeta = sidecar.sceneMeta;
  if (!sourceMeta || Object.keys(sourceMeta).length === 0) {
    return { sceneMeta: undefined, stale: false };
  }

  const fountainScenes = fountainBlocks.filter((b) => b.type === "scene");
  if (fountainScenes.length === 0) {
    return { sceneMeta: undefined, stale: true };
  }

  // If tiptap matches fountain blocks, preserve block IDs from tiptap so sceneMeta stays aligned.
  if (blocksMatchTiptap(fountainBlocks, sidecar.tiptap)) {
    const doc = sidecar.tiptap as {
      content: Array<{ attrs?: { id?: string; elementType?: string }; content?: Array<{ text?: string }> }>;
    };
    const tiptapIds: string[] = [];
    for (const node of doc.content) {
      const txt = (node.content ?? []).map((c) => c.text ?? "").join("").trim();
      if (txt.length > 0 && node.attrs?.id) {
        tiptapIds.push(node.attrs.id);
      }
    }
    const nonEmptyFountain = fountainBlocks.filter((b) => b.text.trim().length > 0);
    if (tiptapIds.length === nonEmptyFountain.length) {
      for (let i = 0; i < nonEmptyFountain.length; i++) {
        nonEmptyFountain[i].id = tiptapIds[i];
      }
      return { sceneMeta: sourceMeta, stale: false };
    }
  }

  // If tiptap was not included and scene count matches, preserve stable scene IDs.
  const metaPairs = Object.entries(sourceMeta);
  if (sidecar.tiptap === undefined && fountainScenes.length === metaPairs.length) {
    const out: Record<string, SceneMeta> = {};
    for (let i = 0; i < metaPairs.length; i++) {
      const [origId, meta] = metaPairs[i];
      fountainScenes[i].id = origId;
      out[origId] = meta;
    }
    return { sceneMeta: out, stale: false };
  }

  // Otherwise .fountain was edited externally: remap sceneMeta by scene order if counts match,
  // and flag stale so UI can warn that line-level metadata may have shifted.
  const out: Record<string, SceneMeta> = {};
  const metaEntries = Object.values(sourceMeta);
  const count = Math.min(fountainScenes.length, metaEntries.length);
  for (let i = 0; i < count; i++) {
    out[fountainScenes[i].id] = metaEntries[i];
  }
  return {
    sceneMeta: Object.keys(out).length > 0 ? out : undefined,
    stale: true,
  };
}

/**
 * Serializes a script + its snapshots into plain `.fountain`, `.drisho.json` sidecar,
 * and `snapshots/<base>/<id>.json` files. Never stores secrets or AI keys.
 */
export function serializeScriptToFiles(
  script: ScriptRecord,
  versions: readonly VersionRecord[] = [],
  options?: { author?: string },
): SerializedScriptBundle {
  const baseName = scriptBaseFilename(script.title, script.id);
  const normDoc = normalizeDocument(script.content);
  const fountainContent = exportToFountain(normDoc, {
    title: script.title,
    author: options?.author,
  });

  const snapshotFiles: SerializedFolderFile[] = versions.slice(0, 50).map((v) => ({
    relPath: `snapshots/${baseName}/${v.id}.json`,
    content: JSON.stringify(
      {
        id: v.id,
        scriptId: script.id,
        userId: v.userId,
        createdAt: v.createdAt,
        content: normalizeDocument({
          schema: 1,
          blocks: v.content.blocks,
          ...(v.content.sceneMeta ? { sceneMeta: v.content.sceneMeta } : {}),
        }),
      },
      null,
      2,
    ),
  }));

  const sidecar: DrishoSidecar = {
    schema: 1,
    id: script.id,
    title: script.title.normalize("NFC"),
    revision: script.revision,
    createdAt: script.createdAt,
    updatedAt: script.updatedAt,
    deletedAt: script.deletedAt,
    ...(script.syncTarget ? { syncTarget: script.syncTarget } : {}),
    ...(script.linkedDoc ? { linkedDoc: script.linkedDoc } : {}),
    ...(script.driveMeta ? { driveMeta: script.driveMeta } : {}),
    ...(normDoc.sceneMeta ? { sceneMeta: normDoc.sceneMeta } : {}),
    ...(normDoc.tiptap !== undefined ? { tiptap: normDoc.tiptap } : {}),
    snapshots: versions.slice(0, 50).map((v) => ({
      id: v.id,
      file: `snapshots/${baseName}/${v.id}.json`,
      createdAt: v.createdAt,
    })),
  };

  return {
    baseName,
    fountainPath: `${baseName}.fountain`,
    fountainContent,
    sidecarPath: `${baseName}.drisho.json`,
    sidecarContent: JSON.stringify(sidecar, null, 2),
    snapshotFiles,
  };
}

/**
 * Reconstructs a ScriptRecord from `.fountain` (source of truth) + optional `.drisho.json` sidecar.
 * Works cleanly when the sidecar is missing or when `.fountain` was edited outside DRISHO.
 */
export function deserializeScriptFromFiles(options: {
  fountainText: string;
  sidecarText?: string | null;
  filename?: string;
  fallbackId?: string;
  snapshots?: VersionRecord[];
}): DeserializedScriptResult {
  const parsed = parseFountain(options.fountainText);
  const now = new Date().toISOString();
  const baseTitle = options.filename
    ? options.filename
        .replace(/\.fountain$/i, "")
        .replace(/-[a-zA-Z0-9]{4,8}$/, "")
        .replace(/-/g, " ")
        .trim()
    : undefined;

  let sidecar: Partial<DrishoSidecar> | null = null;
  if (options.sidecarText) {
    try {
      const raw = JSON.parse(options.sidecarText) as Partial<DrishoSidecar>;
      if (raw && typeof raw === "object") {
        sidecar = raw;
      }
    } catch {
      sidecar = null;
    }
  }

  if (!sidecar) {
    const id =
      options.fallbackId ||
      `fountain-${Math.random().toString(36).slice(2, 10)}`;
    const document: ScriptDocument = {
      schema: 1,
      blocks:
        parsed.document.blocks.length > 0
          ? parsed.document.blocks
          : [{ id: "b1", type: "scene", text: "" }],
    };
    return {
      script: {
        id,
        userId: "local",
        title: (parsed.title || baseTitle || "Untitled").normalize("NFC"),
        content: document,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        dirty: false,
        sidecarStale: false,
      },
      snapshots: options.snapshots ?? [],
      sidecarMissing: true,
      sidecarStale: false,
    };
  }

  const fountainBlocks =
    parsed.document.blocks.length > 0
      ? parsed.document.blocks
      : [{ id: "b1", type: "scene" as const, text: "" }];

  const tiptapMatches = blocksMatchTiptap(fountainBlocks, sidecar.tiptap);
  const { sceneMeta, stale: sceneMetaStale } = reconcileSceneMeta(
    fountainBlocks,
    sidecar,
  );
  const sidecarStale =
    (sidecar.tiptap !== undefined && !tiptapMatches) || sceneMetaStale;

  const doc: ScriptDocument = {
    schema: 1,
    blocks: fountainBlocks,
    ...(tiptapMatches && sidecar.tiptap !== undefined ? { tiptap: sidecar.tiptap } : {}),
    ...(sceneMeta ? { sceneMeta } : {}),
  };

  return {
    script: {
      id: sidecar.id || options.fallbackId || `fountain-${Math.random().toString(36).slice(2, 10)}`,
      userId: "local",
      title: (parsed.title || sidecar.title || baseTitle || "Untitled").normalize("NFC"),
      content: doc,
      revision: typeof sidecar.revision === "number" ? sidecar.revision : 1,
      createdAt: sidecar.createdAt || now,
      updatedAt: sidecar.updatedAt || now,
      deletedAt: sidecar.deletedAt ?? null,
      syncTarget: sidecar.syncTarget,
      linkedDoc: sidecar.linkedDoc,
      driveMeta: sidecar.driveMeta,
      dirty: false,
      sidecarStale,
    },
    snapshots: options.snapshots ?? [],
    sidecarMissing: false,
    sidecarStale,
  };
}

