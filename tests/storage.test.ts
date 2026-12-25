import { describe, expect, it } from "vitest";
import {
  formatRelativeSavedTime,
  isBackupOverdue,
} from "@/lib/storage/folderStorage";
import { detectStorageCapabilities } from "@/lib/storage/platform";
import {
  deserializeScriptFromFiles,
  scriptBaseFilename,
  serializeScriptToFiles,
} from "@/lib/storage/sidecar";
import { buildZipArchive, crc32 } from "@/lib/storage/zip";
import type { ScriptRecord, VersionRecord } from "@/lib/types";

describe("v3 sidecar & fountain serialization", () => {
  const sampleScript: ScriptRecord = {
    id: "script-1234abcd",
    userId: "local",
    title: "চা-দোকানের সন্ধ্যা",
    revision: 3,
    createdAt: "2026-12-20T10:00:00.000Z",
    updatedAt: "2026-12-21T12:00:00.000Z",
    deletedAt: null,
    syncTarget: "drive",
    content: {
      schema: 1,
      blocks: [
        { id: "scene-1", type: "scene", text: "INT. চা-দোকান - সন্ধ্যা" },
        { id: "act-1", type: "action", text: "বৃষ্টি পড়ছে।" },
        { id: "char-1", type: "character", text: "রাজু" },
        { id: "dlg-1", type: "dialogue", text: "এক কাপ চা দে।" },
      ],
      sceneMeta: {
        "scene-1": {
          status: "rewrite",
          color: "amber",
          summary: "Rainy tea stall opening",
          note: "Private director note",
        },
      },
      tiptap: {
        type: "doc",
        content: [
          {
            type: "screenplayBlock",
            attrs: { id: "scene-1", elementType: "scene" },
            content: [{ type: "text", text: "INT. চা-দোকান - সন্ধ্যা" }],
          },
          {
            type: "screenplayBlock",
            attrs: { id: "act-1", elementType: "action" },
            content: [{ type: "text", text: "বৃষ্টি পড়ছে।" }],
          },
          {
            type: "screenplayBlock",
            attrs: { id: "char-1", elementType: "character" },
            content: [{ type: "text", text: "রাজু" }],
          },
          {
            type: "screenplayBlock",
            attrs: { id: "dlg-1", elementType: "dialogue" },
            content: [{ type: "text", text: "এক কাপ চা দে।" }],
          },
        ],
      },
    },
  };

  const versions: VersionRecord[] = [
    {
      id: "ver-1",
      scriptId: sampleScript.id,
      userId: "local",
      createdAt: "2026-12-21T11:30:00.000Z",
      content: {
        schema: 1,
        blocks: [{ id: "scene-1", type: "scene", text: "INT. চা-দোকান - সন্ধ্যা" }],
      },
    },
  ];

  it("builds deterministic base filenames preserving NFC Bengali titles", () => {
    const base = scriptBaseFilename("চা-দোকানের সন্ধ্যা", "script-1234abcd");
    expect(base).toBe("চা-দোকানের-সন্ধ্যা-script12");
  });

  it("round-trips .fountain, .drisho.json sidecar, and snapshots without losing metadata", () => {
    const bundle = serializeScriptToFiles(sampleScript, versions);
    expect(bundle.fountainPath).toBe("চা-দোকানের-সন্ধ্যা-script12.fountain");
    expect(bundle.sidecarPath).toBe("চা-দোকানের-সন্ধ্যা-script12.drisho.json");
    expect(bundle.snapshotFiles).toHaveLength(1);
    expect(bundle.snapshotFiles[0].relPath).toBe(
      "snapshots/চা-দোকানের-সন্ধ্যা-script12/ver-1.json",
    );

    const parsed = deserializeScriptFromFiles({
      fountainText: bundle.fountainContent,
      sidecarText: bundle.sidecarContent,
      filename: bundle.fountainPath,
      snapshots: versions,
    });

    expect(parsed.sidecarMissing).toBe(false);
    expect(parsed.sidecarStale).toBe(false);
    expect(parsed.script.id).toBe(sampleScript.id);
    expect(parsed.script.title).toBe(sampleScript.title);
    expect(parsed.script.syncTarget).toBe("drive");
    expect(parsed.script.content.sceneMeta?.["scene-1"]?.note).toBe("Private director note");
    expect(parsed.script.content.tiptap).toBeDefined();
  });

  it("opens directly from .fountain when the sidecar is missing", () => {
    const bundle = serializeScriptToFiles(sampleScript, []);
    const parsed = deserializeScriptFromFiles({
      fountainText: bundle.fountainContent,
      filename: bundle.fountainPath,
    });

    expect(parsed.sidecarMissing).toBe(true);
    expect(parsed.script.title).toBe("চা-দোকানের সন্ধ্যা");
    expect(parsed.script.content.blocks.length).toBe(4);
    expect(parsed.script.content.blocks[2]).toMatchObject({
      type: "character",
      text: "রাজু",
    });
  });

  it("treats .fountain as source of truth and flags stale sidecar after external edits", () => {
    const bundle = serializeScriptToFiles(sampleScript, []);
    const externallyEditedFountain = `${bundle.fountainContent}\nআরও একটি অ্যাকশন লাইন।\n`;

    const parsed = deserializeScriptFromFiles({
      fountainText: externallyEditedFountain,
      sidecarText: bundle.sidecarContent,
      filename: bundle.fountainPath,
    });

    expect(parsed.sidecarStale).toBe(true);
    expect(parsed.script.sidecarStale).toBe(true);
    expect(parsed.script.content.tiptap).toBeUndefined();
    expect(parsed.script.content.blocks.some((b) => b.text.includes("আরও একটি অ্যাকশন লাইন"))).toBe(
      true,
    );
  });
});

describe("v3 pure-TS ZIP archive builder", () => {
  it("computes standard CRC-32 and builds a valid ZIP archive with UTF-8 entries", () => {
    const check = crc32(new TextEncoder().encode("123456789"));
    expect(check).toBe(0xcbf43926);

    const zip = buildZipArchive([
      { name: "শিরোনাম.fountain", data: "INT. ঘর - রাত\n\nবৃষ্টি পড়ছে।\n" },
      { name: "snapshots/s1/v1.json", data: '{"id":"v1"}' },
    ]);

    // Local file header magic PK\x03\x04
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
    expect(zip[2]).toBe(0x03);
    expect(zip[3]).toBe(0x04);

    // End of central directory magic PK\x05\x06 near end (22 bytes from end)
    const eocdOffset = zip.length - 22;
    expect(zip[eocdOffset]).toBe(0x50);
    expect(zip[eocdOffset + 1]).toBe(0x4b);
    expect(zip[eocdOffset + 2]).toBe(0x05);
    expect(zip[eocdOffset + 3]).toBe(0x06);

    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(view.getUint16(eocdOffset + 8, true)).toBe(2);
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2);
  });
});

describe("v3 storage capability & backup helpers", () => {
  it("reports backup overdue after 7 days only when scripts exist", () => {
    const now = Date.parse("2026-12-25T12:00:00.000Z");
    expect(isBackupOverdue(undefined, 0, now)).toBe(false);
    expect(isBackupOverdue(undefined, 2, now)).toBe(true);
    expect(isBackupOverdue("2026-12-20T12:00:00.000Z", 2, now)).toBe(false);
    expect(isBackupOverdue("2026-12-10T12:00:00.000Z", 2, now)).toBe(true);
  });

  it("formats relative saved times cleanly", () => {
    const now = Date.parse("2026-12-25T12:00:30.000Z");
    expect(formatRelativeSavedTime("2026-12-25T12:00:29.000Z", now)).toBe("just now");
    expect(formatRelativeSavedTime("2026-12-25T12:00:10.000Z", now)).toBe("20s ago");
    expect(formatRelativeSavedTime("2026-12-25T11:55:30.000Z", now)).toBe("5m ago");
  });

  it("detects storage capabilities without throwing in jsdom", () => {
    const caps = detectStorageCapabilities();
    expect(["electron", "web-fs", "capacitor", "app-only"]).toContain(caps.capability);
  });

  it("detects Capacitor Android DrishoStorage capability when present", () => {
    const prev = window.Capacitor;
    window.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: {
        DrishoStorage: {
          pickFolder: async () => ({ canceled: false, uri: "content://tree/1", label: "DRISHO" }),
          checkFolder: async () => ({ reachable: true, label: "DRISHO" }),
          readDirectory: async () => ({ files: [] }),
          writeFiles: async () => ({ written: 1 }),
          deleteFiles: async () => ({ deleted: 1 }),
          migrateFolder: async () => ({ migrated: 1, verified: 1 }),
        },
      },
    };
    try {
      const caps = detectStorageCapabilities();
      expect(caps.capability).toBe("capacitor");
      expect(caps.supportsFolderPicker).toBe(true);
      expect(caps.browserLabel).toBe("Android App");
    } finally {
      window.Capacitor = prev;
    }
  });
});
