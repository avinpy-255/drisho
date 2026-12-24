import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectScriptEntities, computeScriptStats } from "@/lib/editor/helpers";
import type { ScriptDocument, ScriptRecord } from "@/lib/types";

const mockLocalScripts = new Map<string, ScriptRecord>();
let mockSupabaseClient: unknown = null;

vi.mock("@/lib/sync/idb", async () => {
  const actual = await vi.importActual<typeof import("@/lib/sync/idb")>("@/lib/sync/idb");
  return {
    ...actual,
    getScriptLocal: async (id: string) => mockLocalScripts.get(id),
    saveScriptLocal: async (s: ScriptRecord) => {
      mockLocalScripts.set(s.id, s);
    },
    getAllScriptsLocal: async (includeDeleted = false) =>
      Array.from(mockLocalScripts.values()).filter((s) => includeDeleted || !s.deletedAt),
  };
});

vi.mock("@/lib/sync/supabase", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseBrowserClient: () => mockSupabaseClient,
}));

import { syncScriptWithServer } from "@/lib/sync/syncEngine";

describe("editor helpers", () => {
  const doc: ScriptDocument = {
    schema: 1,
    blocks: [
      { id: "1", type: "scene", text: "INT. ঘর - রাত" },
      { id: "2", type: "action", text: "বৃষ্টি পড়ছে।" },
      { id: "3", type: "character", text: "রাজু (CONT'D)" },
      { id: "4", type: "dialogue", text: "আমি যাবো।" },
      { id: "5", type: "scene", text: "EXT. রাস্তা - সকাল" },
      { id: "6", type: "character", text: "অনু" },
      { id: "7", type: "dialogue", text: "চলো যাই।" },
    ],
  };

  it("collects unique characters, locations, and times of day", () => {
    const entities = collectScriptEntities(doc.blocks);
    expect(entities.characters).toEqual(["রাজু", "অনু"]);
    expect(entities.locations).toEqual(["ঘর", "রাস্তা"]);
    expect(entities.timesOfDay).toContain("রাত");
    expect(entities.timesOfDay).toContain("সকাল");
  });

  it("computes word count, scene count, and estimated pages", () => {
    const stats = computeScriptStats(doc);
    expect(stats.sceneCount).toBe(2);
    expect(stats.wordCount).toBeGreaterThan(10);
    expect(stats.estimatedPages).toBe(1);
    expect(stats.blockCount).toBe(7);
  });
});

describe("sync conflict resolution (Milestone 3)", () => {
  beforeEach(() => {
    mockLocalScripts.clear();
    Object.defineProperty(globalThis.navigator, "onLine", {
      value: true,
      configurable: true,
    });
  });

  it("keeps both local conflict copy and server original when revisions diverge", async () => {
    const localScript: ScriptRecord = {
      id: "script-1",
      userId: "user-1",
      title: "রাতের গল্প",
      content: { schema: 1, blocks: [{ id: "b1", type: "action", text: "ফোন থেকে লেখা" }] },
      revision: 1,
      createdAt: "2026-12-21T10:00:00Z",
      updatedAt: "2026-12-21T10:05:00Z",
      deletedAt: null,
      dirty: true,
    };
    mockLocalScripts.set(localScript.id, localScript);

    const insertedCopies: unknown[] = [];

    mockSupabaseClient = {
      auth: {
        getUser: async () => ({ data: { user: { id: "user-1" } } }),
      },
      from: (table: string) => {
        if (table !== "scripts") throw new Error("unexpected table");
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "script-1",
                  user_id: "user-1",
                  title: "রাতের গল্প",
                  content: { schema: 1, blocks: [{ id: "b1", type: "action", text: "পিসি থেকে লেখা" }] },
                  revision: 2,
                  created_at: "2026-12-21T10:00:00Z",
                  updated_at: "2026-12-21T10:04:00Z",
                  deleted_at: null,
                },
                error: null,
              }),
            }),
          }),
          update: () => ({
            eq: () => ({
              eq: () => ({
                select: () => ({
                  maybeSingle: async () => ({ data: null, error: null }),
                }),
              }),
            }),
          }),
          insert: async (payload: unknown) => {
            insertedCopies.push(payload);
            return { data: payload, error: null };
          },
        };
      },
    };

    const result = await syncScriptWithServer(localScript);

    expect(result.status).toBe("conflict");
    expect(result.conflictCopy).toBeDefined();
    expect(result.conflictCopy?.isConflict).toBe(true);
    expect(result.conflictCopy?.title).toContain("(Conflict)");
    expect(result.conflictCopy?.content.blocks[0].text).toBe("ফোন থেকে লেখা");

    // Original script is refreshed with remote content (revision 2)
    expect(result.script?.revision).toBe(2);
    expect(result.script?.content.blocks[0].text).toBe("পিসি থেকে লেখা");
    expect(mockLocalScripts.size).toBe(2);
    expect(insertedCopies.length).toBe(1);
  });
});
