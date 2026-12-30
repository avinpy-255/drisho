import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppSettings, ScriptRecord, VersionRecord } from "@/lib/types";
import { DEFAULT_SETTINGS } from "@/lib/types";

interface DeviceStore {
  scripts: Map<string, ScriptRecord>;
  meta: Map<string, unknown>;
  settings: AppSettings;
}

function createDeviceStore(defaultSyncTarget: "none" | "drive" = "drive"): DeviceStore {
  return {
    scripts: new Map(),
    meta: new Map(),
    settings: { ...DEFAULT_SETTINGS, defaultSyncTarget },
  };
}

let activeDevice: DeviceStore = createDeviceStore();

vi.mock("@/lib/sync/idb", () => ({
  getAllScriptsLocal: async (includeDeleted = false) =>
    Array.from(activeDevice.scripts.values()).filter((s) => includeDeleted || !s.deletedAt),
  getScriptLocal: async (id: string) => activeDevice.scripts.get(id),
  saveScriptLocal: async (s: ScriptRecord) => {
    activeDevice.scripts.set(s.id, structuredClone(s));
  },
  getSettingsLocal: async () => activeDevice.settings,
  getVersionsForScriptLocal: async (): Promise<VersionRecord[]> => [],
  getStorageMeta: async <T,>(key: string) => activeDevice.meta.get(key) as T | undefined,
  setStorageMeta: async (key: string, val: unknown) => {
    activeDevice.meta.set(key, val);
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
  resolveRemoteDriveDelete,
  syncAllWithDrive,
  syncAllWithDriveWithRetry,
} from "@/lib/google/driveSync";

interface MockDriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  content: string;
  modifiedTime: string;
  version: string;
  trashed: boolean;
  appProperties?: Record<string, string>;
}

function createMockDriveServer(failFirstRequests = 0) {
  const files = new Map<string, MockDriveFile>();
  let nextId = 1;
  let tick = 1;
  let remainingFailures = failFirstRequests;

  const nextTimestamp = () => new Date(Date.UTC(2026, 11, 25, 10, 0, tick++)).toISOString();

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (remainingFailures > 0) {
      remainingFailures -= 1;
      return new Response("Service Unavailable", { status: 503, statusText: "Service Unavailable" });
    }

    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method || "GET").toUpperCase();

    // 1. changes/startPageToken
    if (url.includes("/drive/v3/changes/startPageToken")) {
      return new Response(JSON.stringify({ startPageToken: "tok-1" }), { status: 200 });
    }

    // 2. Multipart upload create / update
    if (url.includes("/upload/drive/v3/files")) {
      const body = String(init?.body || "");
      const boundaryMatch = body.match(/^--([^\r\n]+)/);
      const boundary = boundaryMatch ? boundaryMatch[1] : "";
      const parts = body.split(`--${boundary}`).slice(1, -1);
      const metaRaw = parts[0].split("\r\n\r\n")[1]?.trim() || "{}";
      const contentRaw = parts[1].split("\r\n\r\n").slice(1).join("\r\n\r\n").replace(/\r\n$/, "");
      const meta = JSON.parse(metaRaw) as {
        name?: string;
        parents?: string[];
        mimeType?: string;
        trashed?: boolean;
        appProperties?: Record<string, string>;
      };

      if (method === "POST") {
        const id = `drv-${nextId++}`;
        const created: MockDriveFile = {
          id,
          name: meta.name || "untitled",
          mimeType: meta.mimeType || "text/plain",
          parents: meta.parents || [],
          content: contentRaw,
          modifiedTime: nextTimestamp(),
          version: "1",
          trashed: false,
          appProperties: meta.appProperties,
        };
        files.set(id, created);
        return new Response(JSON.stringify(created), { status: 200 });
      }

      if (method === "PATCH") {
        const match = url.match(/\/upload\/drive\/v3\/files\/([^?]+)/);
        const fileId = decodeURIComponent(match?.[1] || "");
        const existing = files.get(fileId);
        if (!existing) return new Response("Not found", { status: 404 });
        existing.name = meta.name ?? existing.name;
        existing.content = contentRaw;
        existing.trashed = meta.trashed ?? false;
        existing.version = String(Number(existing.version) + 1);
        existing.modifiedTime = nextTimestamp();
        if (meta.appProperties) existing.appProperties = meta.appProperties;
        return new Response(JSON.stringify(existing), { status: 200 });
      }
    }

    // 3. Create folder or list files
    if (url.endsWith("/drive/v3/files") && method === "POST") {
      const meta = JSON.parse(String(init?.body || "{}")) as {
        name: string;
        mimeType: string;
        parents?: string[];
      };
      const id = `drv-${nextId++}`;
      const folder: MockDriveFile = {
        id,
        name: meta.name,
        mimeType: meta.mimeType,
        parents: meta.parents || [],
        content: "",
        modifiedTime: nextTimestamp(),
        version: "1",
        trashed: false,
      };
      files.set(id, folder);
      return new Response(JSON.stringify(folder), { status: 200 });
    }

    if (url.includes("/drive/v3/files?") && method === "GET") {
      const u = new URL(url);
      const q = decodeURIComponent(u.searchParams.get("q") || "");
      const list = Array.from(files.values()).filter((f) => {
        if (q.includes("trashed = false") && f.trashed) return false;
        const nameMatch = q.match(/name = '([^']+)'/);
        if (nameMatch && f.name !== nameMatch[1]) return false;
        const mimeMatch = q.match(/mimeType = '([^']+)'/);
        if (mimeMatch && f.mimeType !== mimeMatch[1]) return false;
        const parentMatches = Array.from(q.matchAll(/'([^']+)' in parents/g));
        for (const pm of parentMatches) {
          if (!f.parents.includes(pm[1])) return false;
        }
        return true;
      });
      return new Response(JSON.stringify({ files: list }), { status: 200 });
    }

    // 4. Individual file metadata / download / trash
    const fileMatch = url.match(/\/drive\/v3\/files\/([^?]+)/);
    if (fileMatch) {
      const fileId = decodeURIComponent(fileMatch[1]);
      const file = files.get(fileId);
      if (!file) return new Response("Not found", { status: 404 });

      if (method === "GET" && url.includes("alt=media")) {
        return new Response(file.content, { status: 200 });
      }
      if (method === "GET") {
        return new Response(JSON.stringify(file), { status: 200 });
      }
      if (method === "PATCH") {
        const patch = JSON.parse(String(init?.body || "{}")) as { trashed?: boolean };
        if (typeof patch.trashed === "boolean") {
          file.trashed = patch.trashed;
          file.modifiedTime = nextTimestamp();
        }
        return new Response(JSON.stringify(file), { status: 200 });
      }
    }

    return new Response("Unhandled mock Drive request: " + url, { status: 400 });
  });

  return { files, fetchMock };
}

describe("v3 Google Drive bidirectional sync engine (Milestone 4)", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis.navigator, "onLine", {
      value: true,
      configurable: true,
    });
  });

  it("syncs a script from Device A to Device B across offline/online transitions", async () => {
    const server = createMockDriveServer();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(server.fetchMock);

    const deviceA = createDeviceStore("drive");
    const deviceB = createDeviceStore("drive");

    const scriptA: ScriptRecord = {
      id: "sc-1",
      userId: "local",
      title: "রাতের ট্রেন",
      revision: 1,
      createdAt: "2026-12-25T10:00:00.000Z",
      updatedAt: "2026-12-25T10:05:00.000Z",
      deletedAt: null,
      dirty: true,
      syncTarget: "drive",
      content: {
        schema: 1,
        blocks: [
          { id: "s1", type: "scene", text: "INT. স্টেশন - রাত" },
          { id: "a1", type: "action", text: "শেষ ট্রেন চলে যাচ্ছে।" },
        ],
        sceneMeta: {
          s1: { status: "done", color: "emerald", note: "Keep quiet ambience" },
        },
      },
    };
    deviceA.scripts.set(scriptA.id, scriptA);

    // Device A syncs online
    activeDevice = deviceA;
    const resA = await syncAllWithDrive({ accessToken: "tok-a", deviceLabel: "laptop" });
    expect(resA.state).toBe("synced");
    expect(resA.uploaded).toBe(1);

    // Device B syncs online -> receives script + sidecar metadata
    activeDevice = deviceB;
    const resB = await syncAllWithDrive({ accessToken: "tok-b", deviceLabel: "phone" });
    expect(resB.state).toBe("synced");
    expect(resB.downloaded).toBe(1);

    const scriptB = deviceB.scripts.get("sc-1");
    expect(scriptB?.title).toBe("রাতের ট্রেন");
    expect(scriptB?.content.blocks[1].text).toBe("শেষ ট্রেন চলে যাচ্ছে।");
    expect(scriptB?.content.sceneMeta?.s1?.note).toBe("Keep quiet ambience");

    fetchSpy.mockRestore();
  });

  it("never overwrites on two-device offline conflict and keeps both copies", async () => {
    const server = createMockDriveServer();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(server.fetchMock);

    const deviceA = createDeviceStore("drive");
    const deviceB = createDeviceStore("drive");

    const baseScript: ScriptRecord = {
      id: "sc-conflict",
      userId: "local",
      title: "ভোরের আলো",
      revision: 1,
      createdAt: "2026-12-25T09:00:00.000Z",
      updatedAt: "2026-12-25T09:00:00.000Z",
      deletedAt: null,
      dirty: true,
      syncTarget: "drive",
      content: {
        schema: 1,
        blocks: [{ id: "b1", type: "action", text: "প্রথম খসড়া।" }],
      },
    };

    deviceA.scripts.set(baseScript.id, baseScript);
    activeDevice = deviceA;
    await syncAllWithDrive({ accessToken: "tok", deviceLabel: "laptop" });

    activeDevice = deviceB;
    await syncAllWithDrive({ accessToken: "tok", deviceLabel: "phone" });

    // Both devices edit offline independently
    const editedA = structuredClone(deviceA.scripts.get("sc-conflict")!);
    editedA.content.blocks[0].text = "ল্যাপটপ থেকে নতুন দৃশ্য।";
    editedA.dirty = true;
    deviceA.scripts.set(editedA.id, editedA);

    const editedB = structuredClone(deviceB.scripts.get("sc-conflict")!);
    editedB.content.blocks[0].text = "ফোন থেকে আলাদা দৃশ্য।";
    editedB.dirty = true;
    deviceB.scripts.set(editedB.id, editedB);

    // Device A syncs first
    activeDevice = deviceA;
    const syncA = await syncAllWithDrive({ accessToken: "tok", deviceLabel: "laptop" });
    expect(syncA.state).toBe("synced");

    // Device B syncs second -> forced conflict preserves both!
    activeDevice = deviceB;
    const syncB = await syncAllWithDrive({ accessToken: "tok", deviceLabel: "phone" });
    expect(syncB.state).toBe("needs_attention");
    expect(syncB.conflicts).toHaveLength(1);

    const conflictCopy = syncB.conflicts[0];
    expect(conflictCopy.title).toContain("(conflict, phone,");
    expect(conflictCopy.isConflict).toBe(true);
    expect(conflictCopy.content.blocks[0].text).toBe("ফোন থেকে আলাদা দৃশ্য।");

    const refreshedOriginal = deviceB.scripts.get("sc-conflict");
    expect(refreshedOriginal?.content.blocks[0].text).toBe("ল্যাপটপ থেকে নতুন দৃশ্য।");
    expect(deviceB.scripts.size).toBe(2);

    fetchSpy.mockRestore();
  });

  it("moves local deletes to Drive trash and prompts on remote Drive deletes", async () => {
    const server = createMockDriveServer();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(server.fetchMock);

    const deviceA = createDeviceStore("drive");
    const deviceB = createDeviceStore("drive");

    deviceA.scripts.set("sc-del", {
      id: "sc-del",
      userId: "local",
      title: "পুরনো স্ক্রিপ্ট",
      revision: 1,
      createdAt: "2026-12-25T09:00:00.000Z",
      updatedAt: "2026-12-25T09:00:00.000Z",
      deletedAt: null,
      dirty: true,
      syncTarget: "drive",
      content: { schema: 1, blocks: [{ id: "b1", type: "action", text: "মুছে ফেলার টেস্ট।" }] },
    });

    activeDevice = deviceA;
    await syncAllWithDrive({ accessToken: "tok" });
    activeDevice = deviceB;
    await syncAllWithDrive({ accessToken: "tok" });

    // Device A deletes locally -> Drive files move to trash (not permanently deleted)
    const deletedA = structuredClone(deviceA.scripts.get("sc-del")!);
    deletedA.deletedAt = "2026-12-25T10:30:00.000Z";
    deletedA.dirty = true;
    deviceA.scripts.set("sc-del", deletedA);

    activeDevice = deviceA;
    await syncAllWithDrive({ accessToken: "tok" });
    const trashedDriveFiles = Array.from(server.files.values()).filter((f) => f.trashed);
    expect(trashedDriveFiles.length).toBe(2);

    // Device B syncs -> keeps local copy and returns pendingRemoteDeletes
    activeDevice = deviceB;
    const resB = await syncAllWithDrive({ accessToken: "tok" });
    expect(resB.state).toBe("needs_attention");
    expect(resB.pendingRemoteDeletes).toHaveLength(1);
    expect(deviceB.scripts.get("sc-del")?.deletedAt).toBeNull();

    // User chooses to keep local copy -> re-uploads
    await resolveRemoteDriveDelete(resB.pendingRemoteDeletes[0], "keep_local", "tok");
    const activeDriveFountains = Array.from(server.files.values()).filter(
      (f) => !f.trashed && f.name.endsWith(".fountain"),
    );
    expect(activeDriveFountains.length).toBe(1);

    fetchSpy.mockRestore();
  });

  it("retries flaky Drive responses with backoff and drains offline queue", async () => {
    const server = createMockDriveServer(2);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(server.fetchMock);

    const device = createDeviceStore("drive");
    device.scripts.set("sc-retry", {
      id: "sc-retry",
      userId: "local",
      title: "নেটওয়ার্ক টেস্ট",
      revision: 1,
      createdAt: "2026-12-25T09:00:00.000Z",
      updatedAt: "2026-12-25T09:00:00.000Z",
      deletedAt: null,
      dirty: true,
      syncTarget: "drive",
      content: { schema: 1, blocks: [{ id: "b1", type: "action", text: "রিট্রাই টেস্ট।" }] },
    });

    activeDevice = device;
    const res = await syncAllWithDriveWithRetry({
      accessToken: "tok",
      maxRetries: 3,
      baseDelayMs: 5,
    });
    expect(res.state).toBe("synced");
    expect(res.uploaded).toBe(1);

    fetchSpy.mockRestore();
  });

  it("preserves Story kind and chapterMeta on Drive conflict copy", async () => {
    const server = createMockDriveServer();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(server.fetchMock);

    const deviceA = createDeviceStore("drive");
    const deviceB = createDeviceStore("drive");

    const baseStory: ScriptRecord = {
      id: "st-conflict",
      userId: "local",
      title: "গল্পের দ্বন্দ্ব",
      kind: "story",
      revision: 1,
      createdAt: "2026-12-25T09:00:00.000Z",
      updatedAt: "2026-12-25T09:00:00.000Z",
      deletedAt: null,
      dirty: true,
      syncTarget: "drive",
      content: {
        schema: 1,
        kind: "story",
        blocks: [],
        storyBlocks: [
          { id: "c1", type: "chapter", text: "প্রথম" },
          { id: "p1", type: "paragraph", text: "মূল লেখা।" },
        ],
        chapterMeta: {
          c1: { status: "done", color: "emerald", summary: "Intro" },
        },
      },
    };

    deviceA.scripts.set(baseStory.id, baseStory);
    activeDevice = deviceA;
    await syncAllWithDrive({ accessToken: "tok", deviceLabel: "laptop" });

    activeDevice = deviceB;
    await syncAllWithDrive({ accessToken: "tok", deviceLabel: "phone" });

    const editedA = structuredClone(deviceA.scripts.get("st-conflict")!);
    editedA.content.storyBlocks![1].text = "ল্যাপটপ সংস্করণ।";
    editedA.dirty = true;
    deviceA.scripts.set(editedA.id, editedA);

    const editedB = structuredClone(deviceB.scripts.get("st-conflict")!);
    editedB.content.storyBlocks![1].text = "ফোন সংস্করণ।";
    editedB.dirty = true;
    deviceB.scripts.set(editedB.id, editedB);

    activeDevice = deviceA;
    await syncAllWithDrive({ accessToken: "tok", deviceLabel: "laptop" });

    activeDevice = deviceB;
    const syncB = await syncAllWithDrive({ accessToken: "tok", deviceLabel: "phone" });
    expect(syncB.conflicts).toHaveLength(1);
    const conflict = syncB.conflicts[0];
    expect(conflict.kind).toBe("story");
    expect(conflict.content.kind).toBe("story");
    expect(conflict.content.chapterMeta?.c1?.summary).toBe("Intro");

    fetchSpy.mockRestore();
  });
});
