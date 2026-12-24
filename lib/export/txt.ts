import type { ScriptDocument } from "@/lib/types";
import { computeSceneNumbers } from "./utils";

function wrapText(text: string, width: number, indentSpaces: number): string {
  const pad = " ".repeat(indentSpaces);
  const paragraphs = text.split("\n");
  const out: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      out.push(pad);
      continue;
    }
    const words = para.split(/\s+/);
    let line = "";
    for (const w of words) {
      if (!line) {
        line = w;
      } else if (line.length + 1 + w.length <= width) {
        line += " " + w;
      } else {
        out.push(pad + line);
        line = w;
      }
    }
    if (line) {
      out.push(pad + line);
    }
  }

  return out.join("\n");
}

export function exportToTxt(
  doc: ScriptDocument,
  options: {
    showSceneNumbers?: boolean;
    includeBrandHeader?: boolean;
    title?: string;
  } = {},
): string {
  const sceneNumbers = computeSceneNumbers(doc.blocks);
  const parts: string[] = [];
  const includeBrandHeader = options.includeBrandHeader ?? true;

  for (const block of doc.blocks) {
    if (block.type === "note") continue;
    const text = block.text.normalize("NFC").trim();
    if (!text) continue;

    switch (block.type) {
      case "scene": {
        const num = options.showSceneNumbers ? sceneNumbers.get(block.id) : undefined;
        const prefix = num ? `${num}. ` : "";
        parts.push(wrapText(`${prefix}${text}`, 60, 0));
        break;
      }
      case "action":
        parts.push(wrapText(text, 60, 0));
        break;
      case "character":
        parts.push(wrapText(text, 35, 20));
        break;
      case "parenthetical": {
        const inner = text.startsWith("(") && text.endsWith(")") ? text : `(${text})`;
        parts.push(wrapText(inner, 30, 15));
        break;
      }
      case "dialogue":
        parts.push(wrapText(text, 35, 10));
        break;
      case "transition": {
        const indent = Math.max(0, 60 - text.length);
        parts.push(" ".repeat(indent) + text);
        break;
      }
    }
  }

  if (includeBrandHeader && parts.length > 0) {
    const cleanTitle = options.title?.normalize("NFC").trim();
    const header = cleanTitle ? `DRISHO (দৃশ্য) — ${cleanTitle}` : "DRISHO (দৃশ্য)";
    parts.unshift(`${header}\n${"-".repeat(60)}`);
  }

  return parts.join("\n\n").normalize("NFC") + (parts.length ? "\n" : "");
}
