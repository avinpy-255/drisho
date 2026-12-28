import { getDocumentKind, type SceneMeta, type ScriptBlock, type ScriptDocument, type StoryBlock } from "@/lib/types";

export function formatExportFilename(title: string, ext: string, date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const cleanTitle = (title || "Untitled")
    .normalize("NFC")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, "-");
  return `${cleanTitle || "Untitled"}-${yyyy}-${mm}-${dd}.${ext}`;
}

function normalizeSceneMeta(
  sceneMeta: Record<string, SceneMeta> | undefined,
): Record<string, SceneMeta> | undefined {
  if (!sceneMeta) return undefined;
  const out: Record<string, SceneMeta> = {};
  for (const [id, meta] of Object.entries(sceneMeta)) {
    if (!meta) continue;
    out[id] = {
      status: meta.status === "rewrite" || meta.status === "done" ? meta.status : "draft",
      color: meta.color ?? "none",
      ...(meta.summary !== undefined ? { summary: meta.summary.normalize("NFC") } : {}),
      ...(meta.note !== undefined ? { note: meta.note.normalize("NFC") } : {}),
    };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeStoryBlocks(
  storyBlocks: readonly StoryBlock[] | undefined,
): StoryBlock[] | undefined {
  if (!storyBlocks) return undefined;
  return storyBlocks.map((b) => ({
    id: b.id,
    type: b.type,
    text: b.text.normalize("NFC"),
    ...(b.runs && b.runs.length > 0
      ? {
          runs: b.runs.map((r) => ({
            text: r.text.normalize("NFC"),
            ...(r.bold ? { bold: true } : {}),
            ...(r.italic ? { italic: true } : {}),
            ...(r.roman ? { roman: r.roman } : {}),
          })),
        }
      : {}),
  }));
}

export function normalizeDocument(doc: ScriptDocument): ScriptDocument {
  const kind = getDocumentKind({ content: doc });
  const normalizedMeta = normalizeSceneMeta(doc.sceneMeta);
  const normalizedChapterMeta = normalizeSceneMeta(doc.chapterMeta);
  const normalizedStoryBlocks = normalizeStoryBlocks(doc.storyBlocks);
  return {
    schema: 1,
    kind,
    blocks: doc.blocks.map((b) => ({
      id: b.id,
      type: b.type,
      text: b.text.normalize("NFC"),
    })),
    ...(normalizedStoryBlocks !== undefined ? { storyBlocks: normalizedStoryBlocks } : {}),
    ...(doc.tiptap !== undefined ? { tiptap: doc.tiptap } : {}),
    ...(normalizedMeta !== undefined ? { sceneMeta: normalizedMeta } : {}),
    ...(normalizedChapterMeta !== undefined ? { chapterMeta: normalizedChapterMeta } : {}),
  };
}

export function computeSceneNumbers(blocks: readonly ScriptBlock[]): Map<string, number> {
  const map = new Map<string, number>();
  let count = 0;
  for (const b of blocks) {
    if (b.type === "scene") {
      count += 1;
      map.set(b.id, count);
    }
  }
  return map;
}

export function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

