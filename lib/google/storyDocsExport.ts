import type { ScriptDocument, StoryBlock } from "@/lib/types";

const BENGALI_SPAN_RE = /[\u0980-\u09FF][\u0980-\u09FF\s।॥.,!?;:'"()\-–—…]*/g;

/**
 * Builds Google Docs batchUpdate requests for a story document.
 * Maps chapters to HEADING_1, prose to NORMAL_TEXT, blockquotes to indented italic paragraphs,
 * scene breaks to centered `* * *`, and omits private `note` blocks entirely.
 */
export function buildStoryGoogleDocsRequests(
  doc: ScriptDocument,
  options: {
    title: string;
    author?: string;
    includeTitlePage?: boolean;
    fontSizePt?: number;
    existingEndIndex?: number;
  },
): Array<Record<string, unknown>> {
  const requests: Array<Record<string, unknown>> = [];
  const fontSizePt = options.fontSizePt ?? 12;

  if (options.existingEndIndex && options.existingEndIndex > 2) {
    requests.push({
      deleteContentRange: {
        range: {
          startIndex: 1,
          endIndex: options.existingEndIndex - 1,
        },
      },
    });
  }

  // Book-friendly margins: 1.0 in all around
  requests.push({
    updateDocumentStyle: {
      documentStyle: {
        marginTop: { magnitude: 72, unit: "PT" },
        marginBottom: { magnitude: 72, unit: "PT" },
        marginLeft: { magnitude: 72, unit: "PT" },
        marginRight: { magnitude: 72, unit: "PT" },
      },
      fields: "marginTop,marginBottom,marginLeft,marginRight",
    },
  });

  let cursor = 1;
  let chapterSeen = false;

  const appendParagraph = (
    rawText: string,
    opts: {
      namedStyle?: "NORMAL_TEXT" | "HEADING_1" | "TITLE";
      alignment?: "START" | "CENTER";
      indentStartPt?: number;
      spaceAbovePt?: number;
      spaceBelowPt?: number;
      bold?: boolean;
      italic?: boolean;
      pageBreakBefore?: boolean;
      pageBreakAfter?: boolean;
      fontSize?: number;
      runs?: StoryBlock["runs"];
    } = {},
  ) => {
    if (opts.pageBreakBefore) {
      requests.push({
        insertPageBreak: {
          location: { index: cursor },
        },
      });
      cursor += 1;
    }

    const normalizedRuns =
      opts.runs && opts.runs.length > 0
        ? opts.runs
            .map((r) => ({ ...r, text: r.text.normalize("NFC") }))
            .filter((r) => r.text.length > 0)
        : null;
    const bodyText = normalizedRuns
      ? normalizedRuns.map((r) => r.text).join("")
      : rawText.normalize("NFC");
    const text = `${bodyText}\n`;
    const startIndex = cursor;
    const endIndex = startIndex + text.length;

    requests.push({
      insertText: {
        text,
        location: { index: startIndex },
      },
    });

    requests.push({
      updateParagraphStyle: {
        range: { startIndex, endIndex },
        paragraphStyle: {
          namedStyleType: opts.namedStyle ?? "NORMAL_TEXT",
          alignment: opts.alignment ?? "START",
          indentStart: { magnitude: opts.indentStartPt ?? 0, unit: "PT" },
          spaceAbove: { magnitude: opts.spaceAbovePt ?? 0, unit: "PT" },
          spaceBelow: { magnitude: opts.spaceBelowPt ?? 8, unit: "PT" },
          lineSpacing: 150,
        },
        fields: "namedStyleType,alignment,indentStart,spaceAbove,spaceBelow,lineSpacing",
      },
    });

    if (text.length > 1) {
      requests.push({
        updateTextStyle: {
          range: { startIndex, endIndex: endIndex - 1 },
          textStyle: {
            weightedFontFamily: {
              fontFamily: "Lora",
              weight: opts.bold ? 700 : 400,
            },
            fontSize: { magnitude: opts.fontSize ?? fontSizePt, unit: "PT" },
            bold: Boolean(opts.bold),
            italic: Boolean(opts.italic),
          },
          fields: "weightedFontFamily,fontSize,bold,italic",
        },
      });

      const runRanges: Array<{ start: number; end: number; bold: boolean; italic: boolean }> = [];
      if (normalizedRuns) {
        let offset = 0;
        for (const run of normalizedRuns) {
          const rStart = startIndex + offset;
          const rEnd = rStart + run.text.length;
          const isBold = Boolean(opts.bold || run.bold);
          const isItalic = Boolean(opts.italic || run.italic);
          runRanges.push({ start: rStart, end: rEnd, bold: isBold, italic: isItalic });
          if (run.bold || run.italic) {
            requests.push({
              updateTextStyle: {
                range: { startIndex: rStart, endIndex: rEnd },
                textStyle: {
                  bold: isBold,
                  italic: isItalic,
                  weightedFontFamily: {
                    fontFamily: "Lora",
                    weight: isBold ? 700 : 400,
                  },
                },
                fields: "bold,italic,weightedFontFamily",
              },
            });
          }
          offset += run.text.length;
        }
      }

      const bodyOnly = text.slice(0, -1);
      BENGALI_SPAN_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = BENGALI_SPAN_RE.exec(bodyOnly)) !== null) {
        const spanStart = startIndex + match.index;
        const spanEnd = spanStart + match[0].length;
        const overlapsBold =
          Boolean(opts.bold) ||
          runRanges.some((rr) => rr.bold && rr.start < spanEnd && rr.end > spanStart);
        requests.push({
          updateTextStyle: {
            range: { startIndex: spanStart, endIndex: spanEnd },
            textStyle: {
              weightedFontFamily: {
                fontFamily: "Noto Serif Bengali",
                weight: overlapsBold ? 700 : 400,
              },
            },
            fields: "weightedFontFamily",
          },
        });
      }
    }

    cursor = endIndex;

    if (opts.pageBreakAfter) {
      requests.push({
        insertPageBreak: {
          location: { index: cursor },
        },
      });
      cursor += 1;
    }
  };

  if (options.includeTitlePage) {
    appendParagraph(options.title || "Untitled Story", {
      namedStyle: "TITLE",
      alignment: "CENTER",
      spaceAbovePt: 160,
      spaceBelowPt: 14,
      bold: true,
      fontSize: 24,
      pageBreakAfter: !options.author?.trim(),
    });
    if (options.author?.trim()) {
      appendParagraph(options.author.trim(), {
        alignment: "CENTER",
        spaceAbovePt: 6,
        spaceBelowPt: 12,
        fontSize: 13,
        pageBreakAfter: true,
      });
    }
  }

  for (const block of doc.storyBlocks ?? []) {
    if (block.type === "note") continue;
    if (block.type === "sceneBreak") {
      appendParagraph("* * *", {
        alignment: "CENTER",
        spaceAbovePt: 14,
        spaceBelowPt: 14,
      });
      continue;
    }
    const text = block.text.normalize("NFC").trim();
    if (!text) continue;

    if (block.type === "chapter") {
      appendParagraph(text, {
        namedStyle: "HEADING_1",
        alignment: "START",
        spaceAbovePt: 20,
        spaceBelowPt: 12,
        bold: true,
        fontSize: 18,
        pageBreakBefore: chapterSeen,
        runs: block.runs,
      });
      chapterSeen = true;
    } else if (block.type === "blockquote") {
      appendParagraph(text, {
        indentStartPt: 36,
        spaceAbovePt: 10,
        spaceBelowPt: 10,
        italic: true,
        runs: block.runs,
      });
    } else {
      appendParagraph(text, {
        spaceAbovePt: 0,
        spaceBelowPt: 8,
        runs: block.runs,
      });
    }
  }

  return requests;
}

