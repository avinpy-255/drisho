import type { ScriptDocument, StoryBlock } from "@/lib/types";
import { createStoryBlockId } from "./helpers";

function renderRunsToMarkdown(block: StoryBlock): string {
  if (!block.runs || block.runs.length === 0) {
    return block.text.normalize("NFC");
  }
  return block.runs
    .map((run) => {
      const txt = run.text.normalize("NFC");
      if (!txt) return "";
      if (run.bold && run.italic) return `***${txt}***`;
      if (run.bold) return `**${txt}**`;
      if (run.italic) return `*${txt}*`;
      return txt;
    })
    .join("");
}

/**
 * Exports a story document to plain Markdown.
 * Chapters become `# Heading`, scene breaks become `---`, blockquotes become `> Quote`.
 * Private `note` blocks are never exported.
 */
export function exportStoryToMarkdown(
  doc: ScriptDocument,
  options: {
    title?: string;
    author?: string;
    includeFrontmatter?: boolean;
    includeBrandHeader?: boolean;
  } = {},
): string {
  const blocks = doc.storyBlocks ?? [];
  const parts: string[] = [];

  if (options.includeFrontmatter && (options.title || options.author)) {
    const fm: string[] = ["---"];
    if (options.title) fm.push(`title: "${options.title.normalize("NFC").replace(/"/g, '\\"')}"`);
    if (options.author) fm.push(`author: "${options.author.normalize("NFC").replace(/"/g, '\\"')}"`);
    fm.push("kind: story", "---", "");
    parts.push(fm.join("\n"));
  } else if (options.includeBrandHeader && options.title) {
    parts.push(`<!-- DRISHO · ${options.title.normalize("NFC")} -->\n`);
  }

  for (const block of blocks) {
    if (block.type === "note") continue;
    if (block.type === "sceneBreak") {
      parts.push("---");
      continue;
    }
    const text = renderRunsToMarkdown(block).trim();
    if (!text) continue;

    switch (block.type) {
      case "chapter":
        parts.push(`# ${text}`);
        break;
      case "blockquote":
        parts.push(
          text
            .split("\n")
            .map((line) => `> ${line}`)
            .join("\n"),
        );
        break;
      case "paragraph":
        parts.push(text);
        break;
    }
  }

  return parts.join("\n\n").normalize("NFC") + (parts.length > 0 ? "\n" : "");
}

/**
 * Exports a story document to clean plain text. Private notes are excluded.
 */
export function exportStoryToTxt(
  doc: ScriptDocument,
  options: {
    title?: string;
    author?: string;
    includeBrandHeader?: boolean;
  } = {},
): string {
  const blocks = doc.storyBlocks ?? [];
  const parts: string[] = [];

  if (options.includeBrandHeader !== false && options.title) {
    const cleanTitle = options.title.normalize("NFC").trim();
    const header = options.author?.trim()
      ? `${cleanTitle}\nby ${options.author.normalize("NFC").trim()}\n${"=".repeat(40)}`
      : `${cleanTitle}\n${"=".repeat(40)}`;
    parts.push(header);
  }

  for (const block of blocks) {
    if (block.type === "note") continue;
    if (block.type === "sceneBreak") {
      parts.push("        * * *");
      continue;
    }
    const text = block.text.normalize("NFC").trim();
    if (!text) continue;

    switch (block.type) {
      case "chapter":
        parts.push(`${text}\n${"-".repeat(Math.min(40, Math.max(8, Array.from(text).length)))}`);
        break;
      case "blockquote":
        parts.push(
          text
            .split("\n")
            .map((line) => `    ${line}`)
            .join("\n"),
        );
        break;
      case "paragraph":
        parts.push(text);
        break;
    }
  }

  return parts.join("\n\n").normalize("NFC") + (parts.length > 0 ? "\n" : "");
}

/**
 * Parses Markdown into a story ScriptDocument.
 * Recognizes optional YAML frontmatter (`title`, `author`), `# Heading` chapters,
 * `---` / `***` / `___` scene breaks, and `> ` blockquotes.
 */
export function parseStoryMarkdown(markdown: string): {
  title?: string;
  author?: string;
  document: ScriptDocument;
} {
  let text = markdown.replace(/\r\n/g, "\n").normalize("NFC");
  let title: string | undefined;
  let author: string | undefined;

  // Optional YAML frontmatter at top of file
  if (text.startsWith("---\n")) {
    const endIdx = text.indexOf("\n---\n", 4);
    if (endIdx !== -1) {
      const fm = text.slice(4, endIdx);
      for (const line of fm.split("\n")) {
        const m = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
        if (!m) continue;
        const key = m[1].toLowerCase();
        const val = m[2].trim().replace(/^"(.*)"$/, "$1").replace(/\\"/g, '"');
        if (key === "title" && val) title = val;
        if (key === "author" && val) author = val;
      }
      text = text.slice(endIdx + 5);
    }
  }

  // Strip optional HTML comment brand header
  text = text.replace(/^<!--\s*DRISHO[^\n]*-->\s*\n?/, "");

  const lines = text.split("\n");
  const blocks: StoryBlock[] = [];
  let paraBuffer: string[] = [];
  let quoteBuffer: string[] = [];

  const flushPara = () => {
    if (paraBuffer.length > 0) {
      const joined = paraBuffer.join("\n").trim();
      if (joined) {
        blocks.push({ id: createStoryBlockId(), type: "paragraph", text: joined });
      }
      paraBuffer = [];
    }
  };

  const flushQuote = () => {
    if (quoteBuffer.length > 0) {
      const joined = quoteBuffer.join("\n").trim();
      if (joined) {
        blocks.push({ id: createStoryBlockId(), type: "blockquote", text: joined });
      }
      quoteBuffer = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushPara();
      flushQuote();
      continue;
    }

    if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
      flushPara();
      flushQuote();
      blocks.push({ id: createStoryBlockId(), type: "sceneBreak", text: "" });
      continue;
    }

    const headingMatch = rawLine.match(/^#\s+(.+)$/);
    if (headingMatch) {
      flushPara();
      flushQuote();
      const headingText = headingMatch[1].trim();
      blocks.push({ id: createStoryBlockId(), type: "chapter", text: headingText });
      continue;
    }

    if (trimmed.startsWith(">")) {
      flushPara();
      quoteBuffer.push(trimmed.replace(/^>\s?/, ""));
      continue;
    }

    flushQuote();
    paraBuffer.push(rawLine);
  }

  flushPara();
  flushQuote();

  if (blocks.length === 0) {
    blocks.push({ id: createStoryBlockId(), type: "chapter", text: "" });
    blocks.push({ id: createStoryBlockId(), type: "paragraph", text: "" });
  }

  return {
    title,
    author,
    document: {
      schema: 1,
      kind: "story",
      blocks: [],
      storyBlocks: blocks,
    },
  };
}
