import { describe, expect, it } from "vitest";
import { buildStoryGoogleDocsRequests } from "@/lib/google/storyDocsExport";
import { deserializeScriptFromFiles, serializeScriptToFiles } from "@/lib/storage/sidecar";
import {
  computeDailyGoalProgress,
  computeStoryStats,
  countWords,
  estimateReadingTimeMinutes,
  extractChapters,
  reorderStoryChapters,
  restoreSingleChapter,
} from "@/lib/story/helpers";
import {
  exportStoryToMarkdown,
  exportStoryToTxt,
  parseStoryMarkdown,
} from "@/lib/story/markdown";
import { getDocumentKind, type ScriptDocument, type ScriptRecord } from "@/lib/types";

describe("document kind & story mode core", () => {
  it("defaults legacy documents without kind to screenplay", () => {
    expect(getDocumentKind(undefined)).toBe("screenplay");
    expect(getDocumentKind({})).toBe("screenplay");
    expect(getDocumentKind({ kind: "story" })).toBe("story");
    expect(getDocumentKind({ content: { kind: "story" } })).toBe("story");
  });

  it("counts Bengali and English words accurately and estimates reading time", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   । , !  ")).toBe(0);
    expect(countWords("আমি ভালো আছি। বৃষ্টি পড়ছে!")).toBe(5);
    expect(countWords("Chapter One: Rain in Kolkata — 2026")).toBe(6);

    expect(estimateReadingTimeMinutes(0, 180)).toBe(0);
    expect(estimateReadingTimeMinutes(180, 180)).toBe(1);
    expect(estimateReadingTimeMinutes(361, 180)).toBe(3);
    expect(estimateReadingTimeMinutes(400, 200)).toBe(2);
  });

  it("computes story stats, chapter outline, and daily word goal progress", () => {
    const doc: ScriptDocument = {
      schema: 1,
      kind: "story",
      blocks: [],
      storyBlocks: [
        { id: "c1", type: "chapter", text: "প্রথম অধ্যায়" },
        { id: "p1", type: "paragraph", text: "আকাশ কালো হয়ে এলো।" },
        { id: "n1", type: "note", text: "এই নোটটি গোপন ও গণনায় আসবে না" },
        { id: "b1", type: "sceneBreak", text: "" },
        { id: "c2", type: "chapter", text: "দ্বিতীয় অধ্যায়" },
        { id: "q1", type: "blockquote", text: "পুরনো চিঠি ফিরে এলো।" },
      ],
    };

    const stats = computeStoryStats(doc, 180);
    expect(stats.chapterCount).toBe(2);
    expect(stats.paragraphCount).toBe(2);
    expect(stats.wordCount).toBe(12); // excludes note & sceneBreak
    expect(stats.readingTimeMinutes).toBe(1);

    const chapters = extractChapters(doc);
    expect(chapters).toHaveLength(2);
    expect(chapters[0].title).toBe("প্রথম অধ্যায়");
    expect(chapters[1].index).toBe(2);

    const progress = computeDailyGoalProgress(250, 500);
    expect(progress.percent).toBe(50);
    expect(progress.remaining).toBe(250);
    expect(progress.reached).toBe(false);
  });

  it("reorders chapters and restores a single chapter from snapshot", () => {
    const blocks = [
      { id: "c1", type: "chapter" as const, text: "Ch 1" },
      { id: "p1", type: "paragraph" as const, text: "Old one" },
      { id: "c2", type: "chapter" as const, text: "Ch 2" },
      { id: "p2", type: "paragraph" as const, text: "Second" },
    ];

    const reordered = reorderStoryChapters(blocks, "c2", "c1");
    expect(reordered.map((b) => b.id)).toEqual(["c2", "p2", "c1", "p1"]);

    const snapshotBlocks = [
      { id: "c1", type: "chapter" as const, text: "Ch 1" },
      { id: "p1", type: "paragraph" as const, text: "Original snapshot text" },
    ];
    const restored = restoreSingleChapter(blocks, snapshotBlocks, "c1");
    expect(restored?.find((b) => b.id === "p1")?.text).toBe("Original snapshot text");
    expect(restored?.find((b) => b.id === "p2")?.text).toBe("Second");
  });

  it("exports and parses story Markdown and TXT while excluding private notes", () => {
    const doc: ScriptDocument = {
      schema: 1,
      kind: "story",
      blocks: [],
      storyBlocks: [
        { id: "c1", type: "chapter", text: "বৃষ্টির সন্ধ্যা" },
        { id: "p1", type: "paragraph", text: "চায়ের দোকানে আলো জ্বলছে।" },
        { id: "q1", type: "blockquote", text: "ফিরে এসো।" },
        { id: "b1", type: "sceneBreak", text: "" },
        { id: "n1", type: "note", text: "SECRET_PRIVATE_NOTE" },
        { id: "p2", type: "paragraph", text: "রাত বাড়ছে।" },
      ],
    };

    const md = exportStoryToMarkdown(doc, {
      title: "বৃষ্টির সন্ধ্যা",
      author: "Avin",
      includeFrontmatter: true,
    });
    expect(md).toContain("kind: story");
    expect(md).toContain("# বৃষ্টির সন্ধ্যা");
    expect(md).toContain("> ফিরে এসো।");
    expect(md).toContain("\n---\n");
    expect(md).not.toContain("SECRET_PRIVATE_NOTE");

    const parsed = parseStoryMarkdown(md);
    expect(parsed.title).toBe("বৃষ্টির সন্ধ্যা");
    expect(parsed.author).toBe("Avin");
    expect(parsed.document.kind).toBe("story");
    expect(parsed.document.storyBlocks?.map((b) => b.type)).toEqual([
      "chapter",
      "paragraph",
      "blockquote",
      "sceneBreak",
      "paragraph",
    ]);

    const txt = exportStoryToTxt(doc, { title: "বৃষ্টির সন্ধ্যা" });
    expect(txt).toContain("* * *");
    expect(txt).not.toContain("SECRET_PRIVATE_NOTE");
  });

  it("round-trips .md and .drisho.json sidecar bundles with kind: story", () => {
    const story: ScriptRecord = {
      id: "story-abcd1234",
      userId: "local",
      title: "গল্পের খাতা",
      kind: "story",
      revision: 2,
      createdAt: "2026-12-28T10:00:00.000Z",
      updatedAt: "2026-12-28T12:00:00.000Z",
      deletedAt: null,
      content: {
        schema: 1,
        kind: "story",
        blocks: [],
        storyBlocks: [
          { id: "c1", type: "chapter", text: "শুরু" },
          { id: "p1", type: "paragraph", text: "একদা এক সময়ে।" },
        ],
        chapterMeta: {
          c1: { status: "done", color: "emerald", summary: "Opening" },
        },
      },
    };

    const bundle = serializeScriptToFiles(story, []);
    expect(bundle.kind).toBe("story");
    expect(bundle.primaryPath.endsWith(".md")).toBe(true);
    expect(bundle.sidecarContent).toContain('"kind": "story"');

    const decoded = deserializeScriptFromFiles({
      fountainText: bundle.primaryContent,
      sidecarText: bundle.sidecarContent,
      filename: bundle.primaryPath,
    });

    expect(decoded.script.kind).toBe("story");
    expect(decoded.script.title).toBe("গল্পের খাতা");
    expect(decoded.script.content.chapterMeta?.c1?.summary).toBe("Opening");
    expect(decoded.sidecarMissing).toBe(false);
  });

  it("preserves private note blocks and reconciles chapterMeta across .md + sidecar round-trips", () => {
    const story: ScriptRecord = {
      id: "story-notes-001",
      userId: "local",
      title: "গোপন নোট",
      kind: "story",
      revision: 1,
      createdAt: "2026-12-28T10:00:00.000Z",
      updatedAt: "2026-12-28T12:00:00.000Z",
      deletedAt: null,
      content: {
        schema: 1,
        kind: "story",
        blocks: [],
        storyBlocks: [
          { id: "c1", type: "chapter", text: "প্রথম অধ্যায়" },
          { id: "n1", type: "note", text: "PRIVATE_EDITOR_NOTE" },
          { id: "p1", type: "paragraph", text: "মূল গল্পের লাইন।" },
          { id: "c2", type: "chapter", text: "দ্বিতীয় অধ্যায়" },
          { id: "p2", type: "paragraph", text: "দ্বিতীয় অংশ।" },
        ],
        chapterMeta: {
          c1: { status: "done", color: "emerald", summary: "First" },
          c2: { status: "draft", color: "amber", summary: "Second" },
        },
      },
    };

    const bundle = serializeScriptToFiles(story, []);
    expect(bundle.primaryContent).not.toContain("PRIVATE_EDITOR_NOTE");

    const decoded = deserializeScriptFromFiles({
      fountainText: bundle.primaryContent,
      sidecarText: bundle.sidecarContent,
      filename: bundle.primaryPath,
    });

    const notes = decoded.script.content.storyBlocks?.filter((b) => b.type === "note") ?? [];
    expect(notes).toHaveLength(1);
    expect(notes[0].text).toBe("PRIVATE_EDITOR_NOTE");
    expect(decoded.script.content.chapterMeta?.c1?.summary).toBe("First");
    expect(decoded.script.content.chapterMeta?.c2?.summary).toBe("Second");
    expect(decoded.sidecarStale).toBe(false);

    // Simulate external edit to .md (chapter heading changed + extra paragraph)
    const externallyEditedMd = bundle.primaryContent.replace("দ্বিতীয় অংশ।", "পরিবর্তিত দ্বিতীয় অংশ।\n\nনতুন লাইন।");
    const decodedEdited = deserializeScriptFromFiles({
      fountainText: externallyEditedMd,
      sidecarText: bundle.sidecarContent,
      filename: bundle.primaryPath,
    });
    expect(decodedEdited.script.content.storyBlocks?.some((b) => b.text === "PRIVATE_EDITOR_NOTE")).toBe(true);
    expect(Object.values(decodedEdited.script.content.chapterMeta ?? {}).map((m) => m.summary)).toEqual([
      "First",
      "Second",
    ]);
  });

  it("builds Google Docs requests mapping chapters to HEADING_1 and omitting notes", () => {
    const doc: ScriptDocument = {
      schema: 1,
      kind: "story",
      blocks: [],
      storyBlocks: [
        { id: "c1", type: "chapter", text: "প্রথম অধ্যায়" },
        { id: "n1", type: "note", text: "DO_NOT_EXPORT" },
        { id: "p1", type: "paragraph", text: "গল্পের প্রথম লাইন।" },
      ],
    };

    const reqs = buildStoryGoogleDocsRequests(doc, {
      title: "My Story",
      includeTitlePage: false,
    });

    const json = JSON.stringify(reqs);
    expect(json).toContain("HEADING_1");
    expect(json).toContain("Noto Serif Bengali");
    expect(json).not.toContain("DO_NOT_EXPORT");
  });

  it("round-trips inline markdown bold/italic runs, headings, and escaped leading syntax", () => {
    const doc: ScriptDocument = {
      schema: 1,
      kind: "story",
      blocks: [],
      storyBlocks: [
        { id: "c1", type: "chapter", text: "প্রথম অধ্যায়" },
        {
          id: "p1",
          type: "paragraph",
          text: "এটা গাঢ়, এটা বাঁকা এবং এটা দুটোই।",
          runs: [
            { text: "এটা " },
            { text: "গাঢ়", bold: true },
            { text: ", এটা " },
            { text: "বাঁকা", italic: true },
            { text: " এবং এটা " },
            { text: "দুটোই", bold: true, italic: true },
            { text: "।" },
          ],
        },
        { id: "p2", type: "paragraph", text: "# Not a heading" },
        { id: "p3", type: "paragraph", text: "> Not a quote" },
        { id: "p4", type: "paragraph", text: "---" },
      ],
    };

    const md = exportStoryToMarkdown(doc, { includeFrontmatter: false });
    expect(md).toContain("\\# Not a heading");
    expect(md).toContain("\\> Not a quote");
    expect(md).toContain("\\---");

    const parsed = parseStoryMarkdown(md + "\n\n## দ্বিতীয়\n\n### তৃতীয়\n");
    const blocks = parsed.document.storyBlocks ?? [];
    expect(blocks[0].type).toBe("chapter");
    expect(blocks[1].text).toBe("এটা গাঢ়, এটা বাঁকা এবং এটা দুটোই।");
    expect(blocks[1].runs?.some((r) => r.bold && r.text === "গাঢ়")).toBe(true);
    expect(blocks[1].runs?.some((r) => r.italic && r.text === "বাঁকা")).toBe(true);
    expect(blocks[1].runs?.some((r) => r.bold && r.italic && r.text === "দুটোই")).toBe(true);
    expect(blocks[2]).toMatchObject({ type: "paragraph", text: "# Not a heading" });
    expect(blocks[3]).toMatchObject({ type: "paragraph", text: "> Not a quote" });
    expect(blocks[4]).toMatchObject({ type: "paragraph", text: "---" });
    expect(blocks[5]).toMatchObject({ type: "chapter", text: "দ্বিতীয়" });
    expect(blocks[6]).toMatchObject({ type: "chapter", text: "তৃতীয়" });

    const reqs = buildStoryGoogleDocsRequests(doc, { title: "Runs Test" });
    const reqJson = JSON.stringify(reqs);
    expect(reqJson).toContain('"bold":true');
    expect(reqJson).toContain('"italic":true');
  });

  it("includes preamble blocks in chapter outline and restores deleted chapters near original position", () => {
    const docWithPreamble: ScriptDocument = {
      schema: 1,
      kind: "story",
      blocks: [],
      storyBlocks: [
        { id: "pre1", type: "paragraph", text: "শুরুর ভূমিকা অংশ।" },
        { id: "c1", type: "chapter", text: "অধ্যায় এক" },
        { id: "p1", type: "paragraph", text: "গল্প শুরু।" },
      ],
    };
    const outline = extractChapters(docWithPreamble);
    expect(outline).toHaveLength(2);
    expect(outline[0].id).toBe("pre1");
    expect(outline[0].wordCount).toBe(3);

    const snapshot = [
      { id: "c1", type: "chapter" as const, text: "Ch 1" },
      { id: "p1", type: "paragraph" as const, text: "One" },
      { id: "c2", type: "chapter" as const, text: "Ch 2" },
      { id: "p2", type: "paragraph" as const, text: "Two" },
      { id: "c3", type: "chapter" as const, text: "Ch 3" },
      { id: "p3", type: "paragraph" as const, text: "Three" },
    ];
    const withoutC2 = snapshot.filter((b) => b.id !== "c2" && b.id !== "p2");
    const restored = restoreSingleChapter(withoutC2, snapshot, "c2");
    expect(restored?.map((b) => b.id)).toEqual(["c1", "p1", "c2", "p2", "c3", "p3"]);
  });
});

