import type { ScriptDocument } from "@/lib/types";
import { computeSceneNumbers } from "./utils";

export function exportToMarkdown(
  doc: ScriptDocument,
  options: {
    showSceneNumbers?: boolean;
    includeBrandHeader?: boolean;
    title?: string;
  } = {},
): string {
  const sceneNumbers = computeSceneNumbers(doc.blocks);
  const lines: string[] = [];
  const includeBrandHeader = options.includeBrandHeader ?? true;

  for (let i = 0; i < doc.blocks.length; i++) {
    const block = doc.blocks[i];
    if (block.type === "note") continue;
    const text = block.text.normalize("NFC").trim();
    if (!text) continue;

    const prev = i > 0 ? doc.blocks[i - 1] : null;
    const isDialogueAfterCue =
      (block.type === "dialogue" || block.type === "parenthetical") &&
      prev &&
      (prev.type === "character" || prev.type === "parenthetical");

    if (lines.length > 0 && !isDialogueAfterCue) {
      lines.push("");
    }

    switch (block.type) {
      case "scene": {
        const num = options.showSceneNumbers ? sceneNumbers.get(block.id) : undefined;
        lines.push(`## ${num ? `${num}. ` : ""}${text}`);
        break;
      }
      case "action":
        lines.push(text);
        break;
      case "character":
        lines.push(`**${text}**`);
        break;
      case "parenthetical": {
        const inner =
          text.startsWith("(") && text.endsWith(")") ? text.slice(1, -1) : text;
        lines.push(`*(${inner})*`);
        break;
      }
      case "dialogue":
        lines.push(text);
        break;
      case "transition":
        lines.push(`> ${text}`);
        break;
    }
  }

  if (includeBrandHeader && lines.length > 0) {
    const cleanTitle = options.title?.normalize("NFC").trim();
    const headerLine = cleanTitle
      ? `DRISHO · দৃশ্য — ${cleanTitle}`
      : "DRISHO · দৃশ্য";
    lines.unshift(headerLine, "---", "");
  }

  return lines.join("\n").normalize("NFC") + (lines.length ? "\n" : "");
}
