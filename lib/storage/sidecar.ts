import { exportToFountain, parseFountain } from "@/lib/export/fountain";
import { normalizeDocument } from "@/lib/export/utils";
import { exportStoryToMarkdown, parseStoryMarkdown } from "@/lib/story/markdown";
import {
  getDocumentKind,
  type DocumentKind,
  type GoogleDriveFileMeta,
  type LinkedGoogleDoc,
  type SceneMeta,
  type ScriptBlock,
  type ScriptDocument,
  type ScriptRecord,
  type StoryBlock,
  type SyncTarget,
  type VersionRecord,
} from "@/lib/types";

export interface DrishoNoteRef {
  afterIndex: number;
  block: StoryBlock;
}

export interface DrishoSnapshotRef {
  id: string;
  file: string;
  createdAt: string;
}

export interface DrishoSidecar {
  schema: 1;
  kind?: DocumentKind;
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
  chapterMeta?: Record<string, SceneMeta>;
  notes?: DrishoNoteRef[];
  tiptap?: unknown;
  snapshots?: DrishoSnapshotRef[];
}

export interface SerializedFolderFile {
  relPath: string;
  content: string;
}

export interface SerializedScriptBundle {
  kind: DocumentKind;
  baseName: string;
  /** Primary file path (`.fountain` for screenplays, `.md` for stories) */
  primaryPath: string;
  /** Primary file content (`.fountain` or `.md`) */
  primaryContent: string;
  /** Backwards-compatible alias for primaryPath */
  fountainPath: string;
  /** Backwards-compatible alias for primaryContent */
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
 * Serializes a screenplay (`.fountain`) or story (`.md`) + its snapshots into plain files,
 * `.drisho.json` sidecar, and `snapshots/<base>/<id>.json` files. Never stores secrets or AI keys.
 */
export function serializeScriptToFiles(
  script: ScriptRecord,
  versions: readonly VersionRecord[] = [],
  options?: { author?: string },
): SerializedScriptBundle {
  const kind = getDocumentKind(script);
  const baseName = scriptBaseFilename(script.title, script.id);
  const normDoc = normalizeDocument({ ...script.content, kind });
  const primaryExt = kind === "story" ? "md" : "fountain";
  const primaryPath = `${baseName}.${primaryExt}`;
  const primaryContent =
    kind === "story"
      ? exportStoryToMarkdown(normDoc, {
          title: script.title,
          author: options?.author,
          includeFrontmatter: true,
        })
      : exportToFountain(normDoc, {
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
          kind,
          blocks: v.content.blocks,
          ...(v.content.storyBlocks ? { storyBlocks: v.content.storyBlocks } : {}),
          ...(v.content.sceneMeta ? { sceneMeta: v.content.sceneMeta } : {}),
          ...(v.content.chapterMeta ? { chapterMeta: v.content.chapterMeta } : {}),
        }),
      },
      null,
      2,
    ),
  }));

  const notes: DrishoNoteRef[] = [];
  if (kind === "story") {
    let nonNoteCount = 0;
    for (const block of normDoc.storyBlocks ?? []) {
      if (block.type === "note") {
        notes.push({ afterIndex: nonNoteCount, block });
      } else if (block.type === "sceneBreak" || block.text.trim().length > 0) {
        nonNoteCount += 1;
      }
    }
  }

  const sidecar: DrishoSidecar = {
    schema: 1,
    kind,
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
    ...(normDoc.chapterMeta ? { chapterMeta: normDoc.chapterMeta } : {}),
    ...(notes.length > 0 ? { notes } : {}),
    ...(normDoc.tiptap !== undefined ? { tiptap: normDoc.tiptap } : {}),
    snapshots: versions.slice(0, 50).map((v) => ({
      id: v.id,
      file: `snapshots/${baseName}/${v.id}.json`,
      createdAt: v.createdAt,
    })),
  };

  return {
    kind,
    baseName,
    primaryPath,
    primaryContent,
    fountainPath: primaryPath,
    fountainContent: primaryContent,
    sidecarPath: `${baseName}.drisho.json`,
    sidecarContent: JSON.stringify(sidecar, null, 2),
    snapshotFiles,
  };
}

function extractNotesFromSidecar(sidecar: Partial<DrishoSidecar>): DrishoNoteRef[] {
  if (Array.isArray(sidecar.notes) && sidecar.notes.length > 0) {
    return sidecar.notes.filter(
      (n): n is DrishoNoteRef =>
        Boolean(n && typeof n.afterIndex === "number" && n.block && n.block.type === "note"),
    );
  }
  const tiptap = sidecar.tiptap as
    | { type?: unknown; content?: Array<{ type?: string; attrs?: { id?: string }; content?: Array<{ text?: string }> }> }
    | undefined;
  if (!tiptap || tiptap.type !== "doc" || !Array.isArray(tiptap.content)) {
    return [];
  }
  const extracted: DrishoNoteRef[] = [];
  let nonNoteCount = 0;
  for (const node of tiptap.content) {
    if (!node || typeof node !== "object") continue;
    const text = (node.content ?? []).map((c) => c.text ?? "").join("");
    if (node.type === "storyNote") {
      extracted.push({
        afterIndex: nonNoteCount,
        block: {
          id: node.attrs?.id || `note-${extracted.length + 1}`,
          type: "note",
          text,
        },
      });
    } else if (node.type === "sceneBreak" || text.trim().length > 0) {
      nonNoteCount += 1;
    }
  }
  return extracted;
}

function mergeStoryNotes(blocks: StoryBlock[], notes: readonly DrishoNoteRef[]): StoryBlock[] {
  if (notes.length === 0) return blocks;
  const merged = [...blocks];
  const sorted = [...notes].sort((a, b) => a.afterIndex - b.afterIndex);
  let inserted = 0;
  for (const entry of sorted) {
    const pos = Math.max(0, Math.min(entry.afterIndex + inserted, merged.length));
    merged.splice(pos, 0, entry.block);
    inserted += 1;
  }
  return merged;
}

function reconcileChapterMeta(
  storyBlocks: StoryBlock[],
  sidecar: Partial<DrishoSidecar>,
): { chapterMeta?: Record<string, SceneMeta>; stale: boolean } {
  const sourceMeta = sidecar.chapterMeta;
  if (!sourceMeta || Object.keys(sourceMeta).length === 0) {
    return { chapterMeta: undefined, stale: false };
  }

  const chapters = storyBlocks.filter((b) => b.type === "chapter");
  if (chapters.length === 0) {
    return { chapterMeta: undefined, stale: true };
  }

  if (storyBlocksMatchTiptap(storyBlocks, sidecar.tiptap)) {
    const doc = sidecar.tiptap as {
      content: Array<{
        type?: string;
        attrs?: { id?: string };
        content?: Array<{ text?: string }>;
      }>;
    };
    const tiptapIds: string[] = [];
    for (const node of doc.content) {
      if (node.type === "storyNote") continue;
      if (node.type === "sceneBreak") {
        tiptapIds.push(node.attrs?.id || "");
        continue;
      }
      const txt = (node.content ?? []).map((c) => c.text ?? "").join("").trim();
      if (txt.length > 0) {
        tiptapIds.push(node.attrs?.id || "");
      }
    }
    const nonEmptyBlocks = storyBlocks.filter(
      (b) => b.type !== "note" && (b.type === "sceneBreak" || b.text.trim().length > 0),
    );
    if (tiptapIds.length === nonEmptyBlocks.length) {
      for (let i = 0; i < nonEmptyBlocks.length; i++) {
        if (tiptapIds[i]) nonEmptyBlocks[i].id = tiptapIds[i];
      }
      return { chapterMeta: sourceMeta, stale: false };
    }
  }

  const metaPairs = Object.entries(sourceMeta);
  if (sidecar.tiptap === undefined && chapters.length === metaPairs.length) {
    const out: Record<string, SceneMeta> = {};
    for (let i = 0; i < metaPairs.length; i++) {
      const [origId, meta] = metaPairs[i];
      chapters[i].id = origId;
      out[origId] = meta;
    }
    return { chapterMeta: out, stale: false };
  }

  const out: Record<string, SceneMeta> = {};
  const metaEntries = Object.values(sourceMeta);
  const count = Math.min(chapters.length, metaEntries.length);
  for (let i = 0; i < count; i++) {
    out[chapters[i].id] = metaEntries[i];
  }
  return {
    chapterMeta: Object.keys(out).length > 0 ? out : undefined,
    stale: true,
  };
}

function storyBlocksMatchTiptap(
  blocks: readonly { type: string; text: string }[],
  tiptap: unknown,
): boolean {
  if (!tiptap || typeof tiptap !== "object") return false;
  const doc = tiptap as { type?: unknown; content?: unknown[] };
  if (doc.type !== "doc" || !Array.isArray(doc.content)) return false;

  const nodes = doc.content.filter(
    (n): n is { type?: string; content?: Array<{ text?: string }> } =>
      Boolean(n && typeof n === "object"),
  );
  const nonEmptyBlocks = blocks.filter(
    (b) => b.type !== "note" && (b.type === "sceneBreak" || b.text.trim().length > 0),
  );
  const nonEmptyNodes = nodes.filter((n) => {
    if (n.type === "storyNote") return false;
    if (n.type === "sceneBreak") return true;
    const txt = (n.content ?? []).map((c) => c.text ?? "").join("").trim();
    return txt.length > 0;
  });

  if (nonEmptyBlocks.length !== nonEmptyNodes.length) return false;
  for (let i = 0; i < nonEmptyBlocks.length; i++) {
    const b = nonEmptyBlocks[i];
    const n = nonEmptyNodes[i];
    if (b.type === "sceneBreak") {
      if (n.type !== "sceneBreak") return false;
      continue;
    }
    const nText = (n.content ?? [])
      .map((c) => c.text ?? "")
      .join("")
      .normalize("NFC")
      .trim();
    if (b.text.normalize("NFC").trim() !== nText) return false;
  }
  return true;
}

/**
 * Reconstructs a ScriptRecord from `.fountain` or `.md` (source of truth) + optional `.drisho.json` sidecar.
 * Works cleanly when the sidecar is missing or when the file was edited outside DRISHO.
 */
export function deserializeScriptFromFiles(options: {
  fountainText: string;
  sidecarText?: string | null;
  filename?: string;
  fallbackId?: string;
  snapshots?: VersionRecord[];
}): DeserializedScriptResult {
  const now = new Date().toISOString();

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

  const isMarkdown =
    Boolean(options.filename && /\.md$/i.test(options.filename)) ||
    sidecar?.kind === "story";

  if (isMarkdown) {
    const parsed = parseStoryMarkdown(options.fountainText);
    const baseTitle = options.filename
      ? options.filename
          .replace(/\.md$/i, "")
          .replace(/-[a-zA-Z0-9]{4,8}$/, "")
          .replace(/-/g, " ")
          .trim()
      : undefined;
    const storyBlocks = parsed.document.storyBlocks ?? [];

    if (!sidecar) {
      const id =
        options.fallbackId ||
        `story-${Math.random().toString(36).slice(2, 10)}`;
      return {
        script: {
          id,
          userId: "local",
          title: (parsed.title || baseTitle || "Untitled Story").normalize("NFC"),
          kind: "story",
          content: {
            schema: 1,
            kind: "story",
            blocks: [],
            storyBlocks,
          },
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

    const tiptapMatches = storyBlocksMatchTiptap(storyBlocks, sidecar.tiptap);
    const { chapterMeta, stale: chapterMetaStale } = reconcileChapterMeta(
      storyBlocks,
      sidecar,
    );
    const preservedNotes = extractNotesFromSidecar(sidecar);
    const mergedStoryBlocks = mergeStoryNotes(storyBlocks, preservedNotes);
    const sidecarStale =
      (sidecar.tiptap !== undefined && !tiptapMatches) || chapterMetaStale;
    const doc: ScriptDocument = {
      schema: 1,
      kind: "story",
      blocks: [],
      storyBlocks: mergedStoryBlocks,
      ...(tiptapMatches && sidecar.tiptap !== undefined ? { tiptap: sidecar.tiptap } : {}),
      ...(chapterMeta ? { chapterMeta } : {}),
    };

    return {
      script: {
        id: sidecar.id || options.fallbackId || `story-${Math.random().toString(36).slice(2, 10)}`,
        userId: "local",
        title: (parsed.title || sidecar.title || baseTitle || "Untitled Story").normalize("NFC"),
        kind: "story",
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

  const parsed = parseFountain(options.fountainText);
  const baseTitle = options.filename
    ? options.filename
        .replace(/\.fountain$/i, "")
        .replace(/-[a-zA-Z0-9]{4,8}$/, "")
        .replace(/-/g, " ")
        .trim()
    : undefined;

  if (!sidecar) {
    const id =
      options.fallbackId ||
      `fountain-${Math.random().toString(36).slice(2, 10)}`;
    const document: ScriptDocument = {
      schema: 1,
      kind: "screenplay",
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
        kind: "screenplay",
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
    kind: "screenplay",
    blocks: fountainBlocks,
    ...(tiptapMatches && sidecar.tiptap !== undefined ? { tiptap: sidecar.tiptap } : {}),
    ...(sceneMeta ? { sceneMeta } : {}),
  };

  return {
    script: {
      id: sidecar.id || options.fallbackId || `fountain-${Math.random().toString(36).slice(2, 10)}`,
      userId: "local",
      title: (parsed.title || sidecar.title || baseTitle || "Untitled").normalize("NFC"),
      kind: "screenplay",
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

