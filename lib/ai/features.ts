import { groupDocumentIntoScenes } from "@/lib/editor/scenes";
import { exportToFountain, parseFountain } from "@/lib/export";
import type { ScriptBlock, ScriptDocument } from "@/lib/types";
import { estimateCostLabel, estimateTokens } from "./client";
import {
  AI_PROVIDER_META,
  type AiFeatureId,
  type AiPromptPreview,
  type AiProvider,
  type BanglishRescueCandidate,
} from "./types";

export interface AiFeatureMeta {
  id: AiFeatureId;
  label: string;
  description: string;
  appliesToDocument: boolean;
}

export const AI_FEATURES: AiFeatureMeta[] = [
  {
    id: "banglish_rescue",
    label: "1. Banglish Rescue",
    description: "Suggest Bengali words for Roman/Banglish words; accepted ones save to your dictionary.",
    appliesToDocument: false,
  },
  {
    id: "proofread",
    label: "2. Bengali Proofreading",
    description: "Fix spelling, matra errors, and character name consistency in the selected scene/text.",
    appliesToDocument: true,
  },
  {
    id: "scene_summary",
    label: "3. Scene Summary",
    description: "Generate a concise 1–2 line summary for your Corkboard card.",
    appliesToDocument: false,
  },
  {
    id: "paste_structure",
    label: "4. Paste & Structure",
    description: "Convert raw prose or notes into properly formatted Fountain screenplay blocks.",
    appliesToDocument: true,
  },
  {
    id: "dialogue_variants",
    label: "5. Dialogue Variants",
    description: "Generate 3 alternative Bengali deliveries for a selected dialogue line.",
    appliesToDocument: false,
  },
  {
    id: "continuity_check",
    label: "6. Continuity Check",
    description: "Check character names, locations, props, and timeline consistency across scenes.",
    appliesToDocument: false,
  },
  {
    id: "brainstorm",
    label: "7. Brainstorm Panel",
    description: "Brainstorm loglines, synopsis, or next beat ideas.",
    appliesToDocument: false,
  },
  {
    id: "translate",
    label: "8. Bengali ↔ English",
    description: "Translate selected scene or dialogue for subtitles and bilingual scripts.",
    appliesToDocument: true,
  },
];

export function extractScopedFountainText(
  doc: ScriptDocument,
  options: {
    selectedText?: string;
    sceneId?: string;
    fullScript?: boolean;
  },
): string {
  if (options.selectedText?.trim()) {
    return options.selectedText.normalize("NFC").trim();
  }
  if (options.sceneId && !options.fullScript) {
    const grouped = groupDocumentIntoScenes(doc);
    const scene = grouped.scenes.find((s) => s.id === options.sceneId);
    if (scene) {
      return exportToFountain({
        schema: 1,
        blocks: scene.blocks.filter((b) => b.type !== "note"),
      });
    }
  }
  return exportToFountain({
    schema: 1,
    blocks: doc.blocks.filter((b) => b.type !== "note"),
  });
}

export function buildFeaturePrompt(options: {
  feature: AiFeatureId;
  provider: AiProvider;
  model?: string;
  inputText: string;
  translateDirection?: "bn_to_en" | "en_to_bn";
  brainstormGoal?: string;
}): AiPromptPreview {
  const model = options.model?.trim() || AI_PROVIDER_META[options.provider].defaultModel;
  const input = options.inputText.normalize("NFC").trim();

  let systemPrompt =
    "You are an assistant for Bengali and English screenwriters using Fountain format. Keep Bengali in Unicode NFC.";
  let userPrompt = input;
  let expectedOutputTokens = Math.max(120, Math.min(1200, estimateTokens(input)));

  switch (options.feature) {
    case "banglish_rescue":
      systemPrompt =
        'Convert the given Banglish/Roman Bengali words or phrase into accurate Bengali script (Unicode NFC). Reply ONLY with a JSON array of objects: [{"roman":"word","bengali":"শব্দ","reason":"short note"}].';
      userPrompt = `Words/phrase to convert:\n${input}`;
      expectedOutputTokens = 250;
      break;

    case "proofread":
      systemPrompt =
        "Proofread the Bengali screenplay text below for spelling, matra/juktakkhor errors, punctuation, and character name consistency. Keep exact Fountain structure (INT./EXT., @Character, (parenthetical), dialogue, action). Return ONLY the corrected Fountain text without markdown fences.";
      userPrompt = input;
      break;

    case "scene_summary":
      systemPrompt =
        "Summarize this screenplay scene in 1 to 2 crisp sentences for a corkboard index card (in the same language as the scene). Return plain text only.";
      userPrompt = input;
      expectedOutputTokens = 120;
      break;

    case "paste_structure":
      systemPrompt =
        "Convert the raw story prose or notes into clean Fountain screenplay format (INT./EXT. scene headings, action, @CHARACTER for Bengali character names or UPPERCASE for English, (parenthetical), dialogue). Return ONLY Fountain text without markdown fences.";
      userPrompt = input;
      expectedOutputTokens = Math.max(200, estimateTokens(input) * 1.4);
      break;

    case "dialogue_variants":
      systemPrompt =
        'Write 3 natural, distinct Bengali screenplay dialogue alternatives for the given line, preserving subtext and character voice. Reply ONLY with a JSON array of 3 strings: ["variant 1", "variant 2", "variant 3"].';
      userPrompt = `Original line / context:\n${input}`;
      expectedOutputTokens = 220;
      break;

    case "continuity_check":
      systemPrompt =
        "Inspect this screenplay excerpt for continuity issues: character name spelling variations, time-of-day jumps, location mismatches, or prop inconsistencies. Reply as concise bullet points.";
      userPrompt = input;
      expectedOutputTokens = 350;
      break;

    case "brainstorm":
      systemPrompt =
        "You are a creative Bengali cinema story consultant. Give concrete loglines, synopsis angles, or dramatic scene beat options grounded in the provided material.";
      userPrompt = options.brainstormGoal?.trim()
        ? `Goal: ${options.brainstormGoal.trim()}\n\nContext:\n${input}`
        : input;
      expectedOutputTokens = 450;
      break;

    case "translate": {
      const dir = options.translateDirection ?? "bn_to_en";
      systemPrompt =
        dir === "bn_to_en"
          ? "Translate this Bengali screenplay excerpt into natural English suitable for subtitles or international pitch scripts. Preserve Fountain structure and return ONLY the Fountain text."
          : "Translate this English screenplay excerpt into natural Bengali (Unicode NFC) suitable for spoken cinema dialogue and action. Preserve Fountain structure and return ONLY the Fountain text.";
      userPrompt = input;
      break;
    }
  }

  const estimatedInputTokens =
    estimateTokens(systemPrompt) + estimateTokens(userPrompt);
  const costEstimateLabel = estimateCostLabel(
    options.provider,
    estimatedInputTokens,
    expectedOutputTokens,
  );

  return {
    feature: options.feature,
    provider: options.provider,
    model,
    systemPrompt,
    userPrompt,
    estimatedInputTokens,
    estimatedOutputTokens: Math.ceil(expectedOutputTokens),
    costEstimateLabel,
  };
}

function stripCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json|fountain|markdown|text)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

export function parseBanglishRescueResponse(
  raw: string,
): BanglishRescueCandidate[] {
  const cleaned = stripCodeFences(raw);
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .filter(
          (item): item is BanglishRescueCandidate =>
            Boolean(
              item &&
                typeof item === "object" &&
                typeof (item as BanglishRescueCandidate).roman === "string" &&
                typeof (item as BanglishRescueCandidate).bengali === "string",
            ),
        )
        .map((c) => ({
          roman: c.roman.trim(),
          bengali: c.bengali.normalize("NFC").trim(),
          reason: typeof c.reason === "string" ? c.reason.trim() : undefined,
        }));
    }
  } catch {
    // Fallback below
  }
  return [];
}

export function parseDialogueVariantsResponse(raw: string): string[] {
  const cleaned = stripCodeFences(raw);
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        .map((s) => s.normalize("NFC").trim());
    }
  } catch {
    // Fallback: split numbered lines
  }
  return cleaned
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:\d+[.)]|[-*])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 5);
}

export function parseFountainCandidateBlocks(raw: string): ScriptBlock[] {
  const cleaned = stripCodeFences(raw);
  return parseFountain(cleaned).document.blocks;
}

/**
 * Produces a candidate ScriptDocument for diff-compare preview without mutating the original.
 */
export function buildCandidateDocumentFromAi(
  currentDoc: ScriptDocument,
  aiBlocks: ScriptBlock[],
  scope: { mode: "full" | "scene" | "append"; sceneId?: string },
): ScriptDocument {
  if (scope.mode === "full") {
    return {
      schema: 1,
      blocks: aiBlocks,
      ...(currentDoc.sceneMeta ? { sceneMeta: currentDoc.sceneMeta } : {}),
    };
  }

  if (scope.mode === "append") {
    return {
      schema: 1,
      blocks: [...currentDoc.blocks, ...aiBlocks],
      ...(currentDoc.sceneMeta ? { sceneMeta: currentDoc.sceneMeta } : {}),
    };
  }

  // Replace only the targeted scene's blocks, keeping surrounding scenes intact
  if (scope.mode === "scene" && scope.sceneId) {
    const grouped = groupDocumentIntoScenes(currentDoc);
    const target = grouped.scenes.find((s) => s.id === scope.sceneId);
    if (target) {
      const nextBlocks: ScriptBlock[] = [...grouped.preamble];
      for (const sc of grouped.scenes) {
        if (sc.id === scope.sceneId) {
          nextBlocks.push(...aiBlocks);
        } else {
          nextBlocks.push(...sc.blocks);
        }
      }
      return {
        schema: 1,
        blocks: nextBlocks,
        ...(currentDoc.sceneMeta ? { sceneMeta: currentDoc.sceneMeta } : {}),
      };
    }
  }

  return {
    schema: 1,
    blocks: aiBlocks,
    ...(currentDoc.sceneMeta ? { sceneMeta: currentDoc.sceneMeta } : {}),
  };
}
