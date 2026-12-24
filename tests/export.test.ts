import { describe, expect, it } from "vitest";
import {
  exportToFountain,
  exportToMarkdown,
  exportToTxt,
  formatExportFilename,
  normalizeDocument,
  parseFountain,
} from "@/lib/export";
import type { ScriptDocument } from "@/lib/types";

const SAMPLE_DOC: ScriptDocument = {
  schema: 1,
  blocks: [
    { id: "b1", type: "scene", text: "INT. ঘর - রাত" },
    { id: "b2", type: "action", text: "বাইরে বৃষ্টি পড়ছে।" },
    { id: "b3", type: "character", text: "রাজু" },
    { id: "b4", type: "parenthetical", text: "আস্তে" },
    { id: "b5", type: "dialogue", text: "আমি যাবো।" },
    { id: "b6", type: "note", text: "এখানে মিউজিক যোগ করতে হবে" },
    { id: "b7", type: "transition", text: "CUT TO:" },
  ],
};

describe("export formats", () => {
  it("formats filename as title-YYYY-MM-DD.ext", () => {
    const d = new Date("2026-12-21T10:00:00Z");
    expect(formatExportFilename("My Script", "pdf", d)).toBe("My-Script-2026-12-21.pdf");
    expect(formatExportFilename("আমার গল্প", "fountain", d)).toBe("আমার-গল্প-2026-12-21.fountain");
  });

  it("exports Markdown per spec table and excludes notes", () => {
    const md = exportToMarkdown(SAMPLE_DOC);
    expect(md).toContain("## INT. ঘর - রাত");
    expect(md).toContain("বাইরে বৃষ্টি পড়ছে।".normalize("NFC"));
    expect(md).toContain("**রাজু**");
    expect(md).toContain("*(আস্তে)*");
    expect(md).toContain("**রাজু**\n*(আস্তে)*\nআমি যাবো।");
    expect(md).toContain("> CUT TO:");
    expect(md).not.toContain("মিউজিক");
  });

  it("exports TXT with indentation and blank lines between blocks", () => {
    const txt = exportToTxt(SAMPLE_DOC);
    expect(txt).toContain("INT. ঘর - রাত\n\nবাইরে বৃষ্টি পড়ছে।".normalize("NFC"));
    expect(txt).toContain("                    রাজু");
    expect(txt).toContain("               (আস্তে)");
    expect(txt).toContain("          আমি যাবো।");
    expect(txt).not.toContain("মিউজিক");
  });

  it("exports and imports Fountain with Bengali forced markers", () => {
    const fountain = exportToFountain(SAMPLE_DOC, { title: "রাতের গল্প" });
    expect(fountain).toContain("Title: রাতের গল্প");
    expect(fountain).toContain("INT. ঘর - রাত");
    expect(fountain).toContain("@রাজু");
    expect(fountain).toContain("(আস্তে)");
    expect(fountain).toContain("আমি যাবো।");
    expect(fountain).toContain("[[এখানে মিউজিক যোগ করতে হবে]]");
    expect(fountain).toContain("> CUT TO:");

    const parsed = parseFountain(fountain);
    expect(parsed.title).toBe("রাতের গল্প");
    expect(parsed.document.blocks.map((b) => [b.type, b.text])).toEqual([
      ["scene", "INT. ঘর - রাত"],
      ["action", "বাইরে বৃষ্টি পড়ছে।".normalize("NFC")],
      ["character", "রাজু"],
      ["parenthetical", "(আস্তে)"],
      ["dialogue", "আমি যাবো।"],
      ["note", "এখানে মিউজিক যোগ করতে হবে"],
      ["transition", "CUT TO:"],
    ]);
  });

  it("handles forced scene and forced action in Fountain round-trip", () => {
    const doc: ScriptDocument = {
      schema: 1,
      blocks: [
        { id: "1", type: "scene", text: "রাস্তা - সকাল" },
        { id: "2", type: "action", text: ".এটা অ্যাকশন লাইন" },
        { id: "3", type: "action", text: "ALL CAPS ACTION" },
      ],
    };
    const fountain = exportToFountain(doc);
    expect(fountain).toContain(".রাস্তা - সকাল");
    expect(fountain).toContain("!.এটা অ্যাকশন লাইন");
    expect(fountain).toContain("!ALL CAPS ACTION");

    const parsed = parseFountain(fountain);
    expect(parsed.document.blocks.map((b) => [b.type, b.text])).toEqual([
      ["scene", "রাস্তা - সকাল"],
      ["action", ".এটা অ্যাকশন লাইন"],
      ["action", "ALL CAPS ACTION"],
    ]);
  });

  it("normalizes document text to Unicode NFC", () => {
    const nfd = "কে\u09BEথায়";
    const norm = normalizeDocument({
      schema: 1,
      blocks: [{ id: "1", type: "action", text: nfd }],
    });
    expect(norm.blocks[0].text).toBe(nfd.normalize("NFC"));
  });

  it("includes text wordmark header in Markdown and TXT by default and can toggle it off", () => {
    const mdWithHeader = exportToMarkdown(SAMPLE_DOC, { title: "রাতের গল্প" });
    expect(mdWithHeader).toContain("DRISHO · দৃশ্য — রাতের গল্প");
    expect(mdWithHeader).not.toContain("<img");
    expect(mdWithHeader).not.toContain("<svg");

    const mdWithoutHeader = exportToMarkdown(SAMPLE_DOC, {
      includeBrandHeader: false,
      title: "রাতের গল্প",
    });
    expect(mdWithoutHeader).not.toContain("DRISHO");

    const txtWithHeader = exportToTxt(SAMPLE_DOC, { title: "রাতের গল্প" });
    expect(txtWithHeader).toContain("DRISHO (দৃশ্য) — রাতের গল্প");

    const txtWithoutHeader = exportToTxt(SAMPLE_DOC, {
      includeBrandHeader: false,
      title: "রাতের গল্প",
    });
    expect(txtWithoutHeader).not.toContain("DRISHO");
  });
});
