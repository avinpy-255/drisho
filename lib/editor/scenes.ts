import type { SceneMeta, ScriptBlock, ScriptDocument } from "@/lib/types";
import { computeScriptStats } from "./helpers";

export interface SceneGroup {
  id: string;
  sceneNumber: number;
  heading: string;
  sceneBlock: ScriptBlock;
  blocks: ScriptBlock[];
  wordCount: number;
  preview: string;
  meta: SceneMeta;
}

export const DEFAULT_SCENE_META: SceneMeta = {
  status: "draft",
  color: "none",
  summary: "",
  note: "",
};

export function getSceneMeta(doc: ScriptDocument, sceneId: string): SceneMeta {
  const raw = doc.sceneMeta?.[sceneId];
  if (!raw) return { ...DEFAULT_SCENE_META };
  return {
    status: raw.status ?? "draft",
    color: raw.color ?? "none",
    summary: raw.summary ?? "",
    note: raw.note ?? "",
  };
}

/**
 * Splits a ScriptDocument into ordered SceneGroup items (each starting at a `scene` block).
 */
export function groupDocumentIntoScenes(doc: ScriptDocument): {
  preamble: ScriptBlock[];
  scenes: SceneGroup[];
} {
  const preamble: ScriptBlock[] = [];
  const rawGroups: Array<{ sceneBlock: ScriptBlock; blocks: ScriptBlock[] }> = [];

  for (const block of doc.blocks) {
    if (block.type === "scene") {
      rawGroups.push({ sceneBlock: block, blocks: [block] });
    } else if (rawGroups.length === 0) {
      preamble.push(block);
    } else {
      rawGroups[rawGroups.length - 1].blocks.push(block);
    }
  }

  const scenes: SceneGroup[] = rawGroups.map((g, idx) => {
    const words = g.blocks
      .map((b) => b.text.trim())
      .filter(Boolean)
      .join(" ")
      .split(/\s+/)
      .filter(Boolean).length;

    const bodyPreview = g.blocks
      .slice(1)
      .filter((b) => b.type !== "note" && b.text.trim())
      .map((b) => b.text.trim())
      .slice(0, 2)
      .join(" · ");

    return {
      id: g.sceneBlock.id,
      sceneNumber: idx + 1,
      heading: g.sceneBlock.text.trim() || "(Untitled scene)",
      sceneBlock: g.sceneBlock,
      blocks: g.blocks,
      wordCount: words,
      preview: bodyPreview,
      meta: getSceneMeta(doc, g.sceneBlock.id),
    };
  });

  return { preamble, scenes };
}

interface TiptapNodeJson {
  type?: string;
  attrs?: { id?: string; elementType?: string; [key: string]: unknown };
  [key: string]: unknown;
}

interface TiptapDocJson {
  type: "doc";
  content: TiptapNodeJson[];
}

function isTiptapDocJson(val: unknown): val is TiptapDocJson {
  return (
    Boolean(val) &&
    typeof val === "object" &&
    (val as TiptapDocJson).type === "doc" &&
    Array.isArray((val as TiptapDocJson).content)
  );
}

/**
 * Reorders scene groups in both `blocks` and `tiptap` JSON (preserving all Roman marks).
 */
export function reorderSceneInDocument(
  doc: ScriptDocument,
  fromSceneId: string,
  toSceneId: string,
): ScriptDocument {
  if (fromSceneId === toSceneId) return doc;

  const { preamble, scenes } = groupDocumentIntoScenes(doc);
  const fromIdx = scenes.findIndex((s) => s.id === fromSceneId);
  const toIdx = scenes.findIndex((s) => s.id === toSceneId);
  if (fromIdx < 0 || toIdx < 0) return doc;

  const reordered = [...scenes];
  const [moved] = reordered.splice(fromIdx, 1);
  reordered.splice(toIdx, 0, moved);

  const nextBlocks: ScriptBlock[] = [
    ...preamble,
    ...reordered.flatMap((s) => s.blocks),
  ];

  let nextTiptap: unknown = doc.tiptap;
  if (isTiptapDocJson(doc.tiptap)) {
    const tiptapPreamble: TiptapNodeJson[] = [];
    const tiptapGroups: Array<{ id: string; nodes: TiptapNodeJson[] }> = [];

    for (const node of doc.tiptap.content) {
      if (node.attrs?.elementType === "scene") {
        tiptapGroups.push({
          id: String(node.attrs.id ?? ""),
          nodes: [node],
        });
      } else if (tiptapGroups.length === 0) {
        tiptapPreamble.push(node);
      } else {
        tiptapGroups[tiptapGroups.length - 1].nodes.push(node);
      }
    }

    const byId = new Map(tiptapGroups.map((g) => [g.id, g.nodes]));
    const reorderedTiptapNodes = reordered.flatMap((s) => byId.get(s.id) ?? []);
    if (reorderedTiptapNodes.length > 0) {
      nextTiptap = {
        type: "doc",
        content: [...tiptapPreamble, ...reorderedTiptapNodes],
      };
    }
  }

  return {
    ...doc,
    blocks: nextBlocks,
    ...(nextTiptap !== undefined ? { tiptap: nextTiptap } : {}),
  };
}

/**
 * Restores a single scene from an older version snapshot into the current document.
 * Replaces the matching scene (by block ID) if present, or appends it at the end.
 */
export function restoreSingleSceneFromSnapshot(
  currentDoc: ScriptDocument,
  snapshotDoc: ScriptDocument,
  targetSceneId: string,
): { document: ScriptDocument; mode: "replaced" | "appended" } | null {
  const { scenes: snapScenes } = groupDocumentIntoScenes(snapshotDoc);
  const target = snapScenes.find((s) => s.id === targetSceneId);
  if (!target) return null;

  const restoredBlocks = target.blocks.map((b) => ({
    ...b,
    text: b.text.normalize("NFC"),
  }));

  const { preamble, scenes: currentScenes } = groupDocumentIntoScenes(currentDoc);
  const existingIdx = currentScenes.findIndex((s) => s.id === targetSceneId);

  let nextBlocks: ScriptBlock[];
  let mode: "replaced" | "appended";
  if (existingIdx >= 0) {
    const updatedScenes = [...currentScenes];
    updatedScenes[existingIdx] = { ...target, blocks: restoredBlocks };
    nextBlocks = [...preamble, ...updatedScenes.flatMap((s) => s.blocks)];
    mode = "replaced";
  } else {
    nextBlocks = [...currentDoc.blocks, ...restoredBlocks];
    mode = "appended";
  }

  const snapMeta = snapshotDoc.sceneMeta?.[targetSceneId];
  const nextSceneMeta =
    snapMeta || currentDoc.sceneMeta
      ? {
          ...(currentDoc.sceneMeta ?? {}),
          ...(snapMeta ? { [targetSceneId]: snapMeta } : {}),
        }
      : undefined;

  // Drop stale tiptap cache so caller reloads restored blocks cleanly
  return {
    mode,
    document: {
      schema: 1,
      blocks: nextBlocks,
      ...(nextSceneMeta ? { sceneMeta: nextSceneMeta } : {}),
    },
  };
}

export type DiffRowStatus = "unchanged" | "modified" | "added" | "removed";

export interface VersionDiffRow {
  key: string;
  status: DiffRowStatus;
  left?: ScriptBlock;
  right?: ScriptBlock;
}

export interface VersionDiffSummary {
  rows: VersionDiffRow[];
  added: number;
  removed: number;
  modified: number;
  unchanged: number;
}

/**
 * Produces an aligned side-by-side block diff between two ScriptDocuments using LCS on block IDs/text.
 */
export function diffScriptDocuments(
  leftDoc: ScriptDocument,
  rightDoc: ScriptDocument,
): VersionDiffSummary {
  const left = leftDoc.blocks;
  const right = rightDoc.blocks;

  // Match by block ID first (stable across edits), fallback to exact type+text match via LCS
  const m = left.length;
  const n = right.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  const sameIdentity = (a: ScriptBlock, b: ScriptBlock) =>
    a.id === b.id || (a.type === b.type && a.text.trim() === b.text.trim());

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (sameIdentity(left[i], right[j])) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const rows: VersionDiffRow[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  let modified = 0;
  let unchanged = 0;

  while (i < m && j < n) {
    if (sameIdentity(left[i], right[j])) {
      const isSame =
        left[i].type === right[j].type &&
        left[i].text.normalize("NFC") === right[j].text.normalize("NFC");
      if (isSame) {
        unchanged += 1;
        rows.push({
          key: `u-${i}-${j}`,
          status: "unchanged",
          left: left[i],
          right: right[j],
        });
      } else {
        modified += 1;
        rows.push({
          key: `m-${i}-${j}`,
          status: "modified",
          left: left[i],
          right: right[j],
        });
      }
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      removed += 1;
      rows.push({ key: `r-${i}-${j}`, status: "removed", left: left[i] });
      i += 1;
    } else {
      added += 1;
      rows.push({ key: `a-${i}-${j}`, status: "added", right: right[j] });
      j += 1;
    }
  }

  while (i < m) {
    removed += 1;
    rows.push({ key: `r-${i}-${j}`, status: "removed", left: left[i] });
    i += 1;
  }
  while (j < n) {
    added += 1;
    rows.push({ key: `a-${i}-${j}`, status: "added", right: right[j] });
    j += 1;
  }

  return { rows, added, removed, modified, unchanged };
}

export interface CharacterDialogueShare {
  character: string;
  dialogueBlocks: number;
  words: number;
  sharePercent: number;
}

export interface LocationSceneCount {
  location: string;
  scenes: number;
}

export interface LongestSceneStat {
  id: string;
  sceneNumber: number;
  heading: string;
  wordCount: number;
  blockCount: number;
}

export interface DetailedScriptStats {
  wordCount: number;
  sceneCount: number;
  estimatedPages: number;
  blockCount: number;
  speakingCharactersCount: number;
  dialogueShare: CharacterDialogueShare[];
  longestScenes: LongestSceneStat[];
  scenesPerLocation: LocationSceneCount[];
}

export function computeDetailedScriptStats(doc: ScriptDocument): DetailedScriptStats {
  const base = computeScriptStats(doc);
  const { scenes } = groupDocumentIntoScenes(doc);

  const charMap = new Map<string, { dialogueBlocks: number; words: number }>();
  let totalDialogueWords = 0;
  let currentSpeaker: string | null = null;

  for (const block of doc.blocks) {
    const trimmed = block.text.trim();
    if (block.type === "character") {
      const cleanName = trimmed
        .replace(/\s*\((CONT'D|V\.O\.|O\.S\.)\)\s*$/i, "")
        .trim();
      currentSpeaker = cleanName || null;
      if (currentSpeaker && !charMap.has(currentSpeaker)) {
        charMap.set(currentSpeaker, { dialogueBlocks: 0, words: 0 });
      }
    } else if (block.type === "dialogue" && currentSpeaker && trimmed) {
      const wc = trimmed.split(/\s+/).filter(Boolean).length;
      const entry = charMap.get(currentSpeaker) ?? { dialogueBlocks: 0, words: 0 };
      entry.dialogueBlocks += 1;
      entry.words += wc;
      charMap.set(currentSpeaker, entry);
      totalDialogueWords += wc;
    } else if (block.type !== "parenthetical") {
      currentSpeaker = null;
    }
  }

  const dialogueShare: CharacterDialogueShare[] = Array.from(charMap.entries())
    .map(([character, stats]) => ({
      character,
      dialogueBlocks: stats.dialogueBlocks,
      words: stats.words,
      sharePercent:
        totalDialogueWords > 0
          ? Math.round((stats.words / totalDialogueWords) * 100)
          : 0,
    }))
    .filter((item) => item.words > 0 || item.dialogueBlocks > 0)
    .sort((a, b) => b.words - a.words || b.dialogueBlocks - a.dialogueBlocks);

  const longestScenes: LongestSceneStat[] = scenes
    .map((s) => ({
      id: s.id,
      sceneNumber: s.sceneNumber,
      heading: s.heading,
      wordCount: s.wordCount,
      blockCount: s.blocks.length,
    }))
    .sort((a, b) => b.wordCount - a.wordCount);

  const locMap = new Map<string, number>();
  for (const s of scenes) {
    const withoutPrefix = s.heading
      .replace(/^(INT\.\/EXT\.|EXT\.\/INT\.|INT\.|EXT\.|EST\.|I\/E)\s*/i, "")
      .trim();
    const loc = withoutPrefix.split(/\s+-\s+/)[0]?.trim();
    if (loc && loc !== "(Untitled scene)") {
      locMap.set(loc, (locMap.get(loc) ?? 0) + 1);
    }
  }

  const scenesPerLocation: LocationSceneCount[] = Array.from(locMap.entries())
    .map(([location, count]) => ({ location, scenes: count }))
    .sort((a, b) => b.scenes - a.scenes || a.location.localeCompare(b.location));

  return {
    ...base,
    speakingCharactersCount: dialogueShare.length,
    dialogueShare,
    longestScenes,
    scenesPerLocation,
  };
}

