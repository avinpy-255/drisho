import type { ScriptDocument, StoryBlock, StoryBlockType } from "@/lib/types";

export interface StoryStats {
  wordCount: number;
  chapterCount: number;
  readingTimeMinutes: number;
  characterCount: number;
  paragraphCount: number;
  blockCount: number;
}

export interface DailyWordGoalProgress {
  wordsWrittenToday: number;
  goal: number;
  percent: number;
  remaining: number;
  reached: boolean;
}

export interface ChapterOutlineItem {
  id: string;
  index: number; // 1-based
  title: string;
  wordCount: number;
  paragraphCount: number;
}

const BENGALI_AND_LATIN_WORD_RE = /[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*/gu;

/**
 * Counts words accurately across Bengali (preserving matras/conjuncts) and Latin text.
 * Excludes private notes and scene breaks from prose word count.
 */
export function countWords(text: string): number {
  const normalized = text.normalize("NFC").trim();
  if (!normalized) return 0;
  // Strip danda/punctuation-only tokens cleanly while keeping Unicode letters, combining marks, and digits
  const matches = normalized.match(BENGALI_AND_LATIN_WORD_RE);
  return matches ? matches.length : 0;
}

export function estimateReadingTimeMinutes(wordCount: number, wpm = 180): number {
  const safeWpm = Number.isFinite(wpm) && wpm >= 60 ? wpm : 180;
  if (wordCount <= 0) return 0;
  return Math.max(1, Math.ceil(wordCount / safeWpm));
}

export function createStoryBlockId(): string {
  return `sb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyStoryDocument(): ScriptDocument {
  return {
    schema: 1,
    kind: "story",
    blocks: [],
    storyBlocks: [
      { id: createStoryBlockId(), type: "chapter", text: "" },
      { id: createStoryBlockId(), type: "paragraph", text: "" },
    ],
  };
}

export function computeStoryStats(doc: ScriptDocument, wpm = 180): StoryStats {
  const blocks = doc.storyBlocks ?? [];
  let wordCount = 0;
  let chapterCount = 0;
  let characterCount = 0;
  let paragraphCount = 0;

  for (const block of blocks) {
    if (block.type === "note" || block.type === "sceneBreak") continue;
    if (block.type === "chapter") {
      chapterCount += 1;
    } else if (block.type === "paragraph" || block.type === "blockquote") {
      paragraphCount += 1;
    }
    const text = block.text.normalize("NFC").trim();
    if (!text) continue;
    wordCount += countWords(text);
    characterCount += Array.from(text).length;
  }

  return {
    wordCount,
    chapterCount,
    readingTimeMinutes: estimateReadingTimeMinutes(wordCount, wpm),
    characterCount,
    paragraphCount,
    blockCount: blocks.length,
  };
}

export function computeDailyGoalProgress(
  wordsWrittenToday: number,
  goal: number,
): DailyWordGoalProgress {
  const safeGoal = Math.max(1, Math.round(goal || 500));
  const safeWords = Math.max(0, Math.round(wordsWrittenToday || 0));
  const percent = Math.min(100, Math.round((safeWords / safeGoal) * 100));
  return {
    wordsWrittenToday: safeWords,
    goal: safeGoal,
    percent,
    remaining: Math.max(0, safeGoal - safeWords),
    reached: safeWords >= safeGoal,
  };
}

export function extractChapters(doc: ScriptDocument): ChapterOutlineItem[] {
  const blocks = doc.storyBlocks ?? [];
  const chapters: ChapterOutlineItem[] = [];
  let current: ChapterOutlineItem | null = null;
  let preamble: ChapterOutlineItem | null = null;

  for (const block of blocks) {
    if (block.type === "chapter") {
      current = {
        id: block.id,
        index: chapters.length + 1,
        title: block.text.normalize("NFC").trim() || `Chapter ${chapters.length + 1}`,
        wordCount: countWords(block.text),
        paragraphCount: 0,
      };
      chapters.push(current);
    } else if (block.type !== "note" && block.type !== "sceneBreak") {
      const wc = countWords(block.text);
      if (current) {
        current.wordCount += wc;
        current.paragraphCount += 1;
      } else if (wc > 0) {
        if (!preamble) {
          preamble = {
            id: block.id,
            index: 0,
            title: "Prologue / Preamble",
            wordCount: 0,
            paragraphCount: 0,
          };
        }
        preamble.wordCount += wc;
        preamble.paragraphCount += 1;
      }
    }
  }

  return preamble ? [preamble, ...chapters] : chapters;
}

/**
 * Splits story blocks into chapter sections for reordering or single-chapter restore.
 */
export function splitStoryIntoChapterRanges(
  blocks: readonly StoryBlock[],
): Array<{ chapterId: string; start: number; end: number }> {
  const ranges: Array<{ chapterId: string; start: number; end: number }> = [];
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].type === "chapter") {
      if (ranges.length > 0) {
        ranges[ranges.length - 1].end = i;
      }
      ranges.push({ chapterId: blocks[i].id, start: i, end: blocks.length });
    }
  }
  return ranges;
}

export function reorderStoryChapters(
  blocks: readonly StoryBlock[],
  fromChapterId: string,
  toChapterId: string,
): StoryBlock[] {
  if (fromChapterId === toChapterId) return [...blocks];
  const ranges = splitStoryIntoChapterRanges(blocks);
  const fromIdx = ranges.findIndex((r) => r.chapterId === fromChapterId);
  const toIdx = ranges.findIndex((r) => r.chapterId === toChapterId);
  if (fromIdx < 0 || toIdx < 0) return [...blocks];

  const preambleEnd = ranges[0]?.start ?? 0;
  const preamble = blocks.slice(0, preambleEnd);
  const sections = ranges.map((r) => blocks.slice(r.start, r.end));
  const [moved] = sections.splice(fromIdx, 1);
  sections.splice(toIdx, 0, moved);
  return [...preamble, ...sections.flat()];
}

export function restoreSingleChapter(
  currentBlocks: readonly StoryBlock[],
  snapshotBlocks: readonly StoryBlock[],
  chapterId: string,
): StoryBlock[] | null {
  const snapRanges = splitStoryIntoChapterRanges(snapshotBlocks);
  const snapIdx = snapRanges.findIndex((r) => r.chapterId === chapterId);
  if (snapIdx < 0) return null;
  const snapTarget = snapRanges[snapIdx];
  const replacement = snapshotBlocks.slice(snapTarget.start, snapTarget.end);

  const curRanges = splitStoryIntoChapterRanges(currentBlocks);
  const curTarget = curRanges.find((r) => r.chapterId === chapterId);
  if (curTarget) {
    return [
      ...currentBlocks.slice(0, curTarget.start),
      ...replacement,
      ...currentBlocks.slice(curTarget.end),
    ];
  }

  // Insert near original position using closest surviving neighbor chapter in snapshot.
  const curRangeById = new Map(curRanges.map((r) => [r.chapterId, r]));
  for (let i = snapIdx - 1; i >= 0; i--) {
    const prevRange = curRangeById.get(snapRanges[i].chapterId);
    if (prevRange) {
      return [
        ...currentBlocks.slice(0, prevRange.end),
        ...replacement,
        ...currentBlocks.slice(prevRange.end),
      ];
    }
  }
  for (let i = snapIdx + 1; i < snapRanges.length; i++) {
    const nextRange = curRangeById.get(snapRanges[i].chapterId);
    if (nextRange) {
      return [
        ...currentBlocks.slice(0, nextRange.start),
        ...replacement,
        ...currentBlocks.slice(nextRange.start),
      ];
    }
  }

  return [...currentBlocks, ...replacement];
}

export function storyBlocksToTiptapDoc(doc: ScriptDocument) {
  const blocks =
    doc.storyBlocks && doc.storyBlocks.length > 0
      ? doc.storyBlocks
      : [
          { id: createStoryBlockId(), type: "chapter" as StoryBlockType, text: "" },
          { id: createStoryBlockId(), type: "paragraph" as StoryBlockType, text: "" },
        ];

  return {
    type: "doc",
    content: blocks.map((block) => {
      if (block.type === "sceneBreak") {
        return {
          type: "sceneBreak",
          attrs: { id: block.id || createStoryBlockId() },
        };
      }
      const inlineContent =
        block.runs && block.runs.length > 0
          ? block.runs
              .filter((r) => r.text.length > 0)
              .map((r) => {
                const marks: Array<{ type: string; attrs?: Record<string, string> }> = [];
                if (r.bold) marks.push({ type: "bold" });
                if (r.italic) marks.push({ type: "italic" });
                if (r.roman) marks.push({ type: "romanOrigin", attrs: { roman: r.roman } });
                return marks.length > 0
                  ? { type: "text", text: r.text, marks }
                  : { type: "text", text: r.text };
              })
          : block.text
            ? block.text.split("\n").flatMap((line, idx) => {
                const items: Array<{ type: string; text?: string }> = [];
                if (idx > 0) items.push({ type: "hardBreak" });
                if (line) items.push({ type: "text", text: line });
                return items;
              })
            : [];

      const nodeType =
        block.type === "chapter"
          ? "chapter"
          : block.type === "blockquote"
            ? "storyQuote"
            : block.type === "note"
              ? "storyNote"
              : "storyParagraph";

      return {
        type: nodeType,
        attrs: { id: block.id || createStoryBlockId() },
        ...(inlineContent.length > 0 ? { content: inlineContent } : {}),
      };
    }),
  };
}

