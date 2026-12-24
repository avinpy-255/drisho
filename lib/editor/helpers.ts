import type { ElementType, ScriptBlock, ScriptDocument } from "@/lib/types";

export interface ScriptEntities {
  characters: string[];
  locations: string[];
  timesOfDay: string[];
}

export interface ScriptStats {
  wordCount: number;
  sceneCount: number;
  estimatedPages: number;
  blockCount: number;
}

export const CHARACTER_EXTENSIONS = ["(CONT'D)", "(V.O.)", "(O.S.)"] as const;

const DEFAULT_TIMES_OF_DAY = [
  "রাত",
  "দিন",
  "সকাল",
  "বিকাল",
  "সন্ধ্যা",
  "ভোর",
  "DAY",
  "NIGHT",
  "MORNING",
  "EVENING",
  "DUSK",
  "DAWN",
];

/**
 * Collects unique character names, scene locations, and times of day from a script.
 */
export function collectScriptEntities(blocks: readonly ScriptBlock[]): ScriptEntities {
  const chars = new Set<string>();
  const locs = new Set<string>();
  const times = new Set<string>(DEFAULT_TIMES_OF_DAY);

  for (const b of blocks) {
    const text = b.text.trim();
    if (!text) continue;

    if (b.type === "character") {
      // Strip trailing (CONT'D) / (V.O.) / (O.S.) for base character autocomplete
      const base = text.replace(/\s*\((CONT'D|V\.O\.|O\.S\.)\)\s*$/i, "").trim();
      if (base) chars.add(base);
    } else if (b.type === "scene") {
      // Typical scene heading: "INT. LOCATION - TIME"
      const withoutPrefix = text
        .replace(/^(INT\.\/EXT\.|EXT\.\/INT\.|INT\.|EXT\.|EST\.|I\/E)\s*/i, "")
        .trim();
      const dashParts = withoutPrefix.split(/\s+-\s+/);
      if (dashParts[0]?.trim()) {
        locs.add(dashParts[0].trim());
      }
      if (dashParts.length > 1) {
        const last = dashParts[dashParts.length - 1].trim();
        if (last) times.add(last);
      }
    }
  }

  return {
    characters: Array.from(chars),
    locations: Array.from(locs),
    timesOfDay: Array.from(times),
  };
}

/**
 * Computes word count, scene count, and estimated page count.
 */
export function computeScriptStats(doc: ScriptDocument): ScriptStats {
  let wordCount = 0;
  let sceneCount = 0;
  let estimatedLines = 0;

  for (const block of doc.blocks) {
    const trimmed = block.text.trim();
    if (block.type === "scene") sceneCount += 1;
    if (!trimmed) {
      estimatedLines += 1;
      continue;
    }

    const words = trimmed.split(/\s+/).filter(Boolean);
    wordCount += words.length;

    // Estimate wrapped screenplay lines per element type
    const charsPerLine =
      block.type === "dialogue" ? 35 : block.type === "parenthetical" ? 28 : 55;
    const lines = Math.max(1, Math.ceil(trimmed.length / charsPerLine));
    const spacingBefore = block.type === "dialogue" || block.type === "parenthetical" ? 0 : 1;
    estimatedLines += lines + spacingBefore;
  }

  const estimatedPages = Math.max(1, Math.ceil(estimatedLines / 52));
  return {
    wordCount,
    sceneCount,
    estimatedPages,
    blockCount: doc.blocks.length,
  };
}

export function createBlockId(): string {
  return `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyDocument(): ScriptDocument {
  return {
    schema: 1,
    blocks: [{ id: createBlockId(), type: "scene", text: "" }],
  };
}

export function blocksToTiptapDoc(doc: ScriptDocument) {
  const blocks =
    doc.blocks.length > 0 ? doc.blocks : [{ id: createBlockId(), type: "scene" as ElementType, text: "" }];

  return {
    type: "doc",
    content: blocks.map((block) => ({
      type: "screenplayBlock",
      attrs: {
        id: block.id || createBlockId(),
        elementType: block.type,
      },
      content: block.text
        ? block.text.split("\n").flatMap((line, idx) => {
            const items: Array<{ type: string; text?: string }> = [];
            if (idx > 0) items.push({ type: "hardBreak" });
            if (line) items.push({ type: "text", text: line });
            return items;
          })
        : [],
    })),
  };
}

