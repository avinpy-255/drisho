import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ScriptDocument, ScriptRecord } from "@/lib/types";
import { DEFAULT_SETTINGS } from "@/lib/types";

const mockScripts = new Map<string, ScriptRecord>();
const mockMeta = new Map<string, unknown>();

vi.mock("@/lib/sync/idb", () => ({
  getScriptLocal: async (id: string) => mockScripts.get(id),
  saveScriptLocal: async (s: ScriptRecord) => {
    mockScripts.set(s.id, structuredClone(s));
  },
  getSettingsLocal: async () => DEFAULT_SETTINGS,
  getStorageMeta: async <T,>(k: string) => mockMeta.get(k) as T | undefined,
  setStorageMeta: async (k: string, v: unknown) => {
    mockMeta.set(k, v);
  },
}));

vi.mock("@/lib/storage", async () => {
  const actual = await vi.importActual<typeof import("@/lib/storage")>("@/lib/storage");
  return {
    ...actual,
    syncScriptToFolder: async () => false,
  };
});

import {
  buildGoogleDocsRequests,
  flushGoogleDocsQueue,
  getGoogleDocsQueue,
  sendScriptToGoogleDocs,
} from "@/lib/google/docsExport";

describe("v3 Google Docs one-way exporter (Milestone 5)", () => {
  const doc: ScriptDocument = {
    schema: 1,
    blocks: [
      { id: "sc1", type: "scene", text: "INT. চা-দোকান - সন্ধ্যা" },
      { id: "n1", type: "note", text: "SECRET_PRIVATE_NOTE_NEVER_EXPORT" },
      { id: "act1", type: "action", text: "বৃষ্টি নামছে।" },
      { id: "ch1", type: "character", text: "রাজু" },
      { id: "par1", type: "parenthetical", text: "(হেসে)" },
      { id: "dlg1", type: "dialogue", text: "এক কাপ চা দাও।" },
      { id: "tr1", type: "transition", text: "CUT TO:" },
    ],
    sceneMeta: {
      sc1: { status: "draft", color: "amber", note: "SECRET_META_NOTE" },
    },
  };

  beforeEach(() => {
    mockScripts.clear();
    mockMeta.clear();
    Object.defineProperty(globalThis.navigator, "onLine", {
      value: true,
      configurable: true,
    });
  });

  it("maps screenplay blocks to indents/fonts and excludes private notes", () => {
    const reqs = buildGoogleDocsRequests(doc, {
      title: "চা-দোকানের সন্ধ্যা",
      author: "আভিন",
      includeTitlePage: true,
      includeSceneNumbers: true,
    });

    const insertedTexts = reqs
      .filter((r) => "insertText" in r)
      .map((r) => (r.insertText as { text: string }).text)
      .join("");

    expect(insertedTexts).toContain("চা-দোকানের সন্ধ্যা");
    expect(insertedTexts).toContain("Written by আভিন");
    expect(insertedTexts).toContain("1. INT. চা-দোকান - সন্ধ্যা");
    expect(insertedTexts).not.toContain("SECRET_PRIVATE_NOTE_NEVER_EXPORT");
    expect(insertedTexts).not.toContain("SECRET_META_NOTE");

    const paraStyles = reqs
      .filter((r) => "updateParagraphStyle" in r)
      .map(
        (r) =>
          (r.updateParagraphStyle as { paragraphStyle: { indentStart: { magnitude: number }; alignment: string } })
            .paragraphStyle,
      );

    // Character indent 144pt, Dialogue indent 72pt, Transition alignment END
    expect(paraStyles.some((p) => p.indentStart.magnitude === 144)).toBe(true);
    expect(paraStyles.some((p) => p.indentStart.magnitude === 72)).toBe(true);
    expect(paraStyles.some((p) => p.alignment === "END")).toBe(true);

    const fontFamilies = reqs
      .filter((r) => "updateTextStyle" in r)
      .map(
        (r) =>
          (
            r.updateTextStyle as {
              textStyle: { weightedFontFamily?: { fontFamily: string } };
            }
          ).textStyle.weightedFontFamily?.fontFamily,
      )
      .filter(Boolean);

    expect(fontFamilies).toContain("Courier Prime");
    expect(fontFamilies).toContain("Noto Sans Bengali");
  });

  it("creates a Doc in Drisho/Docs and supports updating the linked Doc", async () => {
    const script: ScriptRecord = {
      id: "sc-docs-1",
      userId: "local",
      title: "নতুন দৃশ্য",
      content: doc,
      revision: 1,
      createdAt: "2026-12-25T10:00:00.000Z",
      updatedAt: "2026-12-25T10:00:00.000Z",
      deletedAt: null,
    };
    mockScripts.set(script.id, script);

    let batchBodies: Array<{ requests: Array<Record<string, unknown>> }> = [];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method || "GET").toUpperCase();

      if (url.includes("/drive/v3/files?") && method === "GET") {
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      }
      if (url.endsWith("/drive/v3/files") && method === "POST") {
        const body = JSON.parse(String(init?.body || "{}")) as { name: string; mimeType: string };
        if (body.mimeType === "application/vnd.google-apps.folder") {
          return new Response(JSON.stringify({ id: `folder-${body.name}` }), { status: 200 });
        }
        return new Response(JSON.stringify({ id: "gdoc-123" }), { status: 200 });
      }
      if (url.includes("docs.googleapis.com/v1/documents/gdoc-123:batchUpdate")) {
        batchBodies.push(JSON.parse(String(init?.body || "{}")));
        return new Response(JSON.stringify({ documentId: "gdoc-123" }), { status: 200 });
      }
      if (url.includes("docs.googleapis.com/v1/documents/gdoc-123") && method === "GET") {
        return new Response(
          JSON.stringify({ body: { content: [{ endIndex: 1 }, { endIndex: 42 }] } }),
          { status: 200 },
        );
      }
      return new Response("Unexpected URL: " + url, { status: 400 });
    });

    // 1. Create Doc
    const created = await sendScriptToGoogleDocs(
      script,
      { mode: "create", includeTitlePage: false, includeSceneNumbers: true },
      "tok-1",
    );
    expect(created.ok).toBe(true);
    expect(created.docId).toBe("gdoc-123");
    expect(created.url).toBe("https://docs.google.com/document/d/gdoc-123/edit");
    expect(mockScripts.get("sc-docs-1")?.linkedDoc?.docId).toBe("gdoc-123");

    // 2. Update linked Doc -> clears old range (1..41) before inserting new content
    batchBodies = [];
    const updated = await sendScriptToGoogleDocs(
      mockScripts.get("sc-docs-1")!,
      { mode: "update", includeTitlePage: false, includeSceneNumbers: true },
      "tok-1",
    );
    expect(updated.ok).toBe(true);
    expect(batchBodies[0].requests[0]).toEqual({
      deleteContentRange: { range: { startIndex: 1, endIndex: 41 } },
    });

    fetchSpy.mockRestore();
  });

  it("queues Docs send when offline and flushes when back online", async () => {
    const script: ScriptRecord = {
      id: "sc-docs-q",
      userId: "local",
      title: "অফলাইন স্ক্রিপ্ট",
      content: doc,
      revision: 1,
      createdAt: "2026-12-25T10:00:00.000Z",
      updatedAt: "2026-12-25T10:00:00.000Z",
      deletedAt: null,
    };
    mockScripts.set(script.id, script);

    Object.defineProperty(globalThis.navigator, "onLine", { value: false, configurable: true });
    const queuedRes = await sendScriptToGoogleDocs(script, {
      mode: "create",
      includeTitlePage: false,
      includeSceneNumbers: false,
    });
    expect(queuedRes.ok).toBe(true);
    expect(queuedRes.queued).toBe(true);
    expect(await getGoogleDocsQueue()).toHaveLength(1);

    Object.defineProperty(globalThis.navigator, "onLine", { value: true, configurable: true });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/drive/v3/files?") && method === "GET") {
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      }
      if (url.endsWith("/drive/v3/files") && method === "POST") {
        return new Response(JSON.stringify({ id: "gdoc-q-1" }), { status: 200 });
      }
      if (url.includes(":batchUpdate")) {
        return new Response(JSON.stringify({ documentId: "gdoc-q-1" }), { status: 200 });
      }
      return new Response("ok", { status: 200 });
    });

    const flushed = await flushGoogleDocsQueue("tok-online");
    expect(flushed).toBe(1);
    expect(await getGoogleDocsQueue()).toHaveLength(0);

    fetchSpy.mockRestore();
  });
});
