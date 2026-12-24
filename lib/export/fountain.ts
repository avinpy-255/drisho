import type { ElementType, ScriptBlock, ScriptDocument } from "@/lib/types";

const STANDARD_SCENE_RE = /^(INT\.|EXT\.|EST\.|INT\.\/EXT\.|EXT\.\/INT\.|I\/E\b)/i;
const ASCII_UPPER_RE = /^[A-Z0-9\s.'\-()]+$/;

function isPureAsciiUppercase(text: string): boolean {
  return /[A-Z]/.test(text) && ASCII_UPPER_RE.test(text);
}

export function exportToFountain(
  doc: ScriptDocument,
  metadata?: { title?: string; author?: string },
): string {
  const lines: string[] = [];

  if (metadata?.title || metadata?.author) {
    if (metadata.title) lines.push(`Title: ${metadata.title.normalize("NFC")}`);
    if (metadata.author) lines.push(`Author: ${metadata.author.normalize("NFC")}`);
    lines.push("");
  }

  for (let i = 0; i < doc.blocks.length; i++) {
    const block = doc.blocks[i];
    const text = block.text.normalize("NFC").trim();
    if (!text) continue;

    const prev = i > 0 ? doc.blocks[i - 1] : null;
    const staysAttached =
      (block.type === "dialogue" || block.type === "parenthetical") &&
      prev &&
      (prev.type === "character" || prev.type === "parenthetical" || prev.type === "dialogue");

    if (lines.length > 0 && !staysAttached) {
      lines.push("");
    }

    switch (block.type) {
      case "scene": {
        if (STANDARD_SCENE_RE.test(text)) {
          lines.push(text);
        } else {
          lines.push(`.${text}`);
        }
        break;
      }
      case "character": {
        if (isPureAsciiUppercase(text) && !text.startsWith("@")) {
          lines.push(text);
        } else {
          lines.push(`@${text}`);
        }
        break;
      }
      case "parenthetical": {
        const wrapped = text.startsWith("(") && text.endsWith(")") ? text : `(${text})`;
        lines.push(wrapped);
        break;
      }
      case "dialogue":
        lines.push(text);
        break;
      case "transition": {
        if (text.startsWith(">")) {
          lines.push(text);
        } else {
          lines.push(`> ${text}`);
        }
        break;
      }
      case "note":
        lines.push(`[[${text}]]`);
        break;
      case "action": {
        if (
          /^[.@>!~=#]/.test(text) ||
          text.startsWith("[[") ||
          STANDARD_SCENE_RE.test(text) ||
          isPureAsciiUppercase(text)
        ) {
          lines.push(`!${text}`);
        } else {
          lines.push(text);
        }
        break;
      }
    }
  }

  return lines.join("\n").normalize("NFC") + (lines.length ? "\n" : "");
}

function makeBlockId(index: number): string {
  return `b${index}_${Math.random().toString(36).slice(2, 7)}`;
}

export function parseFountain(rawInput: string): {
  title?: string;
  document: ScriptDocument;
} {
  const input = rawInput.replace(/\r\n?/g, "\n").normalize("NFC");
  const rawLines = input.split("\n");

  let startIdx = 0;
  let title: string | undefined;

  // Check optional Fountain title page header at top
  if (rawLines.length > 0 && /^[A-Za-z][A-Za-z\s]+:\s*/.test(rawLines[0])) {
    let idx = 0;
    while (idx < rawLines.length && rawLines[idx].trim() !== "") {
      const m = rawLines[idx].match(/^Title:\s*(.+)$/i);
      if (m) title = m[1].trim();
      idx++;
    }
    startIdx = idx + 1;
  }

  const blocks: ScriptBlock[] = [];
  let inDialogueBlock = false;

  const pushBlock = (type: ElementType, text: string) => {
    const cleaned = text.normalize("NFC").trim();
    if (!cleaned) return;
    blocks.push({
      id: makeBlockId(blocks.length + 1),
      type,
      text: cleaned,
    });
  };

  for (let i = startIdx; i < rawLines.length; i++) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      inDialogueBlock = false;
      continue;
    }

    // Inline / full-line [[note]]
    if (trimmed.startsWith("[[") && trimmed.endsWith("]]")) {
      pushBlock("note", trimmed.slice(2, -2));
      inDialogueBlock = false;
      continue;
    }

    // Forced action !
    if (trimmed.startsWith("!")) {
      pushBlock("action", trimmed.slice(1));
      inDialogueBlock = false;
      continue;
    }

    // Forced scene heading . (but not ...)
    if (trimmed.startsWith(".") && !trimmed.startsWith("..")) {
      pushBlock("scene", trimmed.slice(1));
      inDialogueBlock = false;
      continue;
    }

    // Standard scene heading INT. / EXT.
    if (STANDARD_SCENE_RE.test(trimmed)) {
      pushBlock("scene", trimmed);
      inDialogueBlock = false;
      continue;
    }

    // Transition > ... (excluding centered > ... <)
    if (trimmed.startsWith(">") && !trimmed.endsWith("<")) {
      pushBlock("transition", trimmed.slice(1));
      inDialogueBlock = false;
      continue;
    }

    // Standard ASCII transition ending in TO:
    if (isPureAsciiUppercase(trimmed) && trimmed.endsWith("TO:")) {
      pushBlock("transition", trimmed);
      inDialogueBlock = false;
      continue;
    }

    // Forced character @
    if (trimmed.startsWith("@")) {
      pushBlock("character", trimmed.slice(1));
      inDialogueBlock = true;
      continue;
    }

    // Parenthetical inside dialogue block
    if (inDialogueBlock && trimmed.startsWith("(") && trimmed.endsWith(")")) {
      pushBlock("parenthetical", trimmed);
      continue;
    }

    // Dialogue inside dialogue block
    if (inDialogueBlock) {
      // Merge consecutive dialogue lines into the previous dialogue block if appropriate,
      // or create a dialogue block if previous was character/parenthetical.
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === "dialogue") {
        prev.text = `${prev.text}\n${trimmed}`.normalize("NFC");
      } else {
        pushBlock("dialogue", trimmed);
      }
      continue;
    }

    // Uppercase ASCII character followed by non-empty line
    const nextLine = i + 1 < rawLines.length ? rawLines[i + 1].trim() : "";
    if (isPureAsciiUppercase(trimmed) && nextLine !== "") {
      pushBlock("character", trimmed);
      inDialogueBlock = true;
      continue;
    }

    // Default: Action (merge adjacent non-empty lines in same paragraph)
    const prev = blocks[blocks.length - 1];
    if (prev && prev.type === "action" && i > startIdx && rawLines[i - 1].trim() !== "") {
      prev.text = `${prev.text}\n${trimmed}`.normalize("NFC");
    } else {
      pushBlock("action", trimmed);
    }
  }

  return {
    title,
    document: {
      schema: 1,
      blocks,
    },
  };
}

