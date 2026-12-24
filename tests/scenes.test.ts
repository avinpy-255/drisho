import { describe, expect, it } from "vitest";
import {
  computeDetailedScriptStats,
  diffScriptDocuments,
  groupDocumentIntoScenes,
  reorderSceneInDocument,
  restoreSingleSceneFromSnapshot,
} from "@/lib/editor/scenes";
import { exportToFountain, exportToMarkdown, exportToTxt } from "@/lib/export";
import type { ScriptDocument } from "@/lib/types";

const MULTI_SCENE_DOC: ScriptDocument = {
  schema: 1,
  blocks: [
    { id: "s1", type: "scene", text: "INT. ঘর - রাত" },
    { id: "a1", type: "action", text: "বৃষ্টি পড়ছে।" },
    { id: "c1", type: "character", text: "রাজু" },
    { id: "d1", type: "dialogue", text: "আমি যাচ্ছি এখন।" },
    { id: "s2", type: "scene", text: "EXT. রাস্তা - সকাল" },
    { id: "c2", type: "character", text: "রাজু (CONT'D)" },
    { id: "d2", type: "dialogue", text: "দেখা হবে।" },
    { id: "c3", type: "character", text: "অনু" },
    { id: "d3", type: "dialogue", text: "সাবধানে যেও।" },
    { id: "s3", type: "scene", text: "INT. ঘর - সকাল" },
    { id: "a2", type: "action", text: "টেবিলের ওপর চিঠি।" },
  ],
  tiptap: {
    type: "doc",
    content: [
      {
        type: "screenplayBlock",
        attrs: { id: "s1", elementType: "scene" },
        content: [{ type: "text", text: "INT. ঘর - রাত" }],
      },
      {
        type: "screenplayBlock",
        attrs: { id: "a1", elementType: "action" },
        content: [
          {
            type: "text",
            text: "বৃষ্টি",
            marks: [{ type: "romanOrigin", attrs: { roman: "brishti" } }],
          },
          { type: "text", text: " পড়ছে।" },
        ],
      },
      {
        type: "screenplayBlock",
        attrs: { id: "c1", elementType: "character" },
        content: [{ type: "text", text: "রাজু" }],
      },
      {
        type: "screenplayBlock",
        attrs: { id: "d1", elementType: "dialogue" },
        content: [{ type: "text", text: "আমি যাচ্ছি এখন।" }],
      },
      {
        type: "screenplayBlock",
        attrs: { id: "s2", elementType: "scene" },
        content: [{ type: "text", text: "EXT. রাস্তা - সকাল" }],
      },
      {
        type: "screenplayBlock",
        attrs: { id: "c2", elementType: "character" },
        content: [{ type: "text", text: "রাজু (CONT'D)" }],
      },
      {
        type: "screenplayBlock",
        attrs: { id: "d2", elementType: "dialogue" },
        content: [{ type: "text", text: "দেখা হবে।" }],
      },
      {
        type: "screenplayBlock",
        attrs: { id: "c3", elementType: "character" },
        content: [{ type: "text", text: "অনু" }],
      },
      {
        type: "screenplayBlock",
        attrs: { id: "d3", elementType: "dialogue" },
        content: [{ type: "text", text: "সাবধানে যেও।" }],
      },
      {
        type: "screenplayBlock",
        attrs: { id: "s3", elementType: "scene" },
        content: [{ type: "text", text: "INT. ঘর - সকাল" }],
      },
      {
        type: "screenplayBlock",
        attrs: { id: "a2", elementType: "action" },
        content: [{ type: "text", text: "টেবিলের ওপর চিঠি।" }],
      },
    ],
  },
  sceneMeta: {
    s1: {
      status: "rewrite",
      color: "amber",
      summary: "Opening rain",
      note: "PRIVATE_SCENE_NOTE_NEVER_EXPORTS",
    },
    s2: {
      status: "done",
      color: "emerald",
      note: "SECOND_PRIVATE_NOTE",
    },
  },
};

describe("Milestone 4 & 5 scene structure, diff, stats, and exports", () => {
  it("groups document into scenes and preserves scene metadata", () => {
    const { preamble, scenes } = groupDocumentIntoScenes(MULTI_SCENE_DOC);
    expect(preamble.length).toBe(0);
    expect(scenes.length).toBe(3);
    expect(scenes[0].meta.status).toBe("rewrite");
    expect(scenes[0].meta.note).toBe("PRIVATE_SCENE_NOTE_NEVER_EXPORTS");
    expect(scenes[1].blocks.map((b) => b.id)).toEqual(["s2", "c2", "d2", "c3", "d3"]);
  });

  it("reorders scenes in both blocks and tiptap JSON while preserving romanOrigin marks", () => {
    const reordered = reorderSceneInDocument(MULTI_SCENE_DOC, "s2", "s1");
    expect(reordered.blocks.map((b) => b.id)).toEqual([
      "s2",
      "c2",
      "d2",
      "c3",
      "d3",
      "s1",
      "a1",
      "c1",
      "d1",
      "s3",
      "a2",
    ]);

    const tiptapContent = (reordered.tiptap as { content: Array<{ attrs: { id: string }; content?: Array<{ marks?: unknown[] }> }> }).content;
    expect(tiptapContent.map((n) => n.attrs.id)).toEqual(reordered.blocks.map((b) => b.id));
    const movedAction = tiptapContent.find((n) => n.attrs.id === "a1");
    expect(movedAction?.content?.[0]?.marks).toEqual([
      { type: "romanOrigin", attrs: { roman: "brishti" } },
    ]);
  });

  it("restores a single scene without overwriting other scenes", () => {
    const editedDoc: ScriptDocument = {
      schema: 1,
      blocks: [
        { id: "s1", type: "scene", text: "INT. ঘর - রাত" },
        { id: "a1", type: "action", text: "পরিবর্তিত লাইন" },
        { id: "s2", type: "scene", text: "EXT. রাস্তা - সকাল" },
        { id: "c2", type: "character", text: "রাজু" },
        { id: "d2", type: "dialogue", text: "নতুন সংলাপ।" },
      ],
    };

    const restored = restoreSingleSceneFromSnapshot(editedDoc, MULTI_SCENE_DOC, "s1");
    expect(restored?.mode).toBe("replaced");
    expect(restored?.document.blocks.map((b) => b.id)).toEqual([
      "s1",
      "a1",
      "c1",
      "d1",
      "s2",
      "c2",
      "d2",
    ]);
    // Scene 2 stayed untouched
    expect(restored?.document.blocks.find((b) => b.id === "d2")?.text).toBe("নতুন সংলাপ।");

    // Restoring deleted scene s3 appends it
    const restoredDeleted = restoreSingleSceneFromSnapshot(editedDoc, MULTI_SCENE_DOC, "s3");
    expect(restoredDeleted?.mode).toBe("appended");
    expect(restoredDeleted?.document.blocks.slice(-2).map((b) => b.id)).toEqual(["s3", "a2"]);
  });

  it("computes aligned side-by-side version diffs", () => {
    const older: ScriptDocument = {
      schema: 1,
      blocks: [
        { id: "b1", type: "scene", text: "INT. ঘর - রাত" },
        { id: "b2", type: "action", text: "পুরনো অ্যাকশন" },
        { id: "b3", type: "action", text: "মুছে যাওয়া লাইন" },
      ],
    };
    const newer: ScriptDocument = {
      schema: 1,
      blocks: [
        { id: "b1", type: "scene", text: "INT. ঘর - রাত" },
        { id: "b2", type: "action", text: "নতুন অ্যাকশন" },
        { id: "b4", type: "dialogue", text: "যোগ হওয়া সংলাপ" },
      ],
    };

    const diff = diffScriptDocuments(older, newer);
    expect(diff.unchanged).toBe(1);
    expect(diff.modified).toBe(1);
    expect(diff.removed).toBe(1);
    expect(diff.added).toBe(1);
    expect(diff.rows.map((r) => r.status)).toEqual([
      "unchanged",
      "modified",
      "removed",
      "added",
    ]);
  });

  it("computes dialogue share per character, longest scenes, and scenes per location", () => {
    const stats = computeDetailedScriptStats(MULTI_SCENE_DOC);
    expect(stats.sceneCount).toBe(3);
    expect(stats.speakingCharactersCount).toBe(2);
    expect(stats.dialogueShare[0].character).toBe("রাজু");
    expect(stats.dialogueShare[0].dialogueBlocks).toBe(2);
    expect(stats.dialogueShare[0].words).toBe(5);
    expect(stats.dialogueShare[1].character).toBe("অনু");
    expect(stats.dialogueShare[0].sharePercent + stats.dialogueShare[1].sharePercent).toBe(100);
    expect(stats.scenesPerLocation).toEqual([
      { location: "ঘর", scenes: 2 },
      { location: "রাস্তা", scenes: 1 },
    ]);
    expect(stats.longestScenes[0].id).toBe("s2");
  });

  it("never leaks private per-scene notes into TXT, Markdown, or Fountain exports", () => {
    const txt = exportToTxt(MULTI_SCENE_DOC);
    const md = exportToMarkdown(MULTI_SCENE_DOC);
    const fountain = exportToFountain(MULTI_SCENE_DOC);

    for (const out of [txt, md, fountain]) {
      expect(out).not.toContain("PRIVATE_SCENE_NOTE_NEVER_EXPORTS");
      expect(out).not.toContain("SECOND_PRIVATE_NOTE");
      expect(out).not.toContain("Opening rain");
    }
  });
});

