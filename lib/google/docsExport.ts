import { computeSceneNumbers } from "@/lib/export/utils";
import { syncScriptToFolder } from "@/lib/storage";
import {
  getScriptLocal,
  getSettingsLocal,
  getStorageMeta,
  saveScriptLocal,
  setStorageMeta,
} from "@/lib/sync/idb";
import { getDocumentKind, type ElementType, type ScriptDocument, type ScriptRecord } from "@/lib/types";
import { getValidGoogleToken } from "./auth";
import { ensureDrishoDriveFolders } from "./driveClient";
import { buildStoryGoogleDocsRequests } from "./storyDocsExport";

const DRIVE_FILES_API = "https://www.googleapis.com/drive/v3/files";
const DOCS_API = "https://docs.googleapis.com/v1/documents";
const DOCS_QUEUE_KEY = "googleDocsQueue";
const BENGALI_SPAN_RE = /[\u0980-\u09FF][\u0980-\u09FF\s।॥.,!?;:'"()\-–—…]*/g;

export interface SendToDocsOptions {
  mode: "create" | "update";
  includeTitlePage: boolean;
  includeSceneNumbers: boolean;
  author?: string;
}

export interface SendToDocsResult {
  ok: boolean;
  queued?: boolean;
  docId?: string;
  url?: string;
  message: string;
}

export interface QueuedDocsJob {
  scriptId: string;
  options: SendToDocsOptions;
  queuedAt: string;
}

interface ParagraphLayoutSpec {
  indentStartPt: number;
  indentEndPt: number;
  alignment: "START" | "CENTER" | "END";
  spaceAbovePt: number;
  spaceBelowPt: number;
  bold?: boolean;
  italic?: boolean;
}

const BLOCK_LAYOUT: Record<Exclude<ElementType, "note">, ParagraphLayoutSpec> = {
  scene: {
    indentStartPt: 0,
    indentEndPt: 0,
    alignment: "START",
    spaceAbovePt: 14,
    spaceBelowPt: 6,
    bold: true,
  },
  action: {
    indentStartPt: 0,
    indentEndPt: 0,
    alignment: "START",
    spaceAbovePt: 6,
    spaceBelowPt: 6,
  },
  character: {
    indentStartPt: 144, // 2.0 in
    indentEndPt: 0,
    alignment: "START",
    spaceAbovePt: 12,
    spaceBelowPt: 0,
    bold: true,
  },
  parenthetical: {
    indentStartPt: 108, // 1.5 in
    indentEndPt: 108,
    alignment: "START",
    spaceAbovePt: 0,
    spaceBelowPt: 0,
    italic: true,
  },
  dialogue: {
    indentStartPt: 72, // 1.0 in
    indentEndPt: 90, // 1.25 in
    alignment: "START",
    spaceAbovePt: 0,
    spaceBelowPt: 6,
  },
  transition: {
    indentStartPt: 0,
    indentEndPt: 0,
    alignment: "END",
    spaceAbovePt: 10,
    spaceBelowPt: 10,
    bold: true,
  },
};

export function buildGoogleDocsRequests(
  doc: ScriptDocument,
  options: {
    title: string;
    author?: string;
    includeTitlePage: boolean;
    includeSceneNumbers: boolean;
    fontSizePt?: number;
    existingEndIndex?: number;
  },
): Array<Record<string, unknown>> {
  const requests: Array<Record<string, unknown>> = [];
  const fontSizePt = options.fontSizePt ?? 12;

  // Clear previous body content when updating an existing linked Doc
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

  // Screenplay page margins: 1.5in left (108pt), 1.0in top/bottom/right (72pt)
  requests.push({
    updateDocumentStyle: {
      documentStyle: {
        marginTop: { magnitude: 72, unit: "PT" },
        marginBottom: { magnitude: 72, unit: "PT" },
        marginLeft: { magnitude: 108, unit: "PT" },
        marginRight: { magnitude: 72, unit: "PT" },
      },
      fields: "marginTop,marginBottom,marginLeft,marginRight",
    },
  });

  let cursor = 1;
  const sceneNumbers = computeSceneNumbers(doc.blocks);

  const appendParagraph = (
    rawText: string,
    layout: ParagraphLayoutSpec,
    addPageBreakAfter = false,
  ) => {
    const text = `${rawText.normalize("NFC")}\n`;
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
          alignment: layout.alignment,
          indentStart: { magnitude: layout.indentStartPt, unit: "PT" },
          indentEnd: { magnitude: layout.indentEndPt, unit: "PT" },
          spaceAbove: { magnitude: layout.spaceAbovePt, unit: "PT" },
          spaceBelow: { magnitude: layout.spaceBelowPt, unit: "PT" },
          lineSpacing: 115,
        },
        fields:
          "alignment,indentStart,indentEnd,spaceAbove,spaceBelow,lineSpacing",
      },
    });

    // Default paragraph font: Courier Prime
    requests.push({
      updateTextStyle: {
        range: { startIndex, endIndex: endIndex - 1 },
        textStyle: {
          weightedFontFamily: {
            fontFamily: "Courier Prime",
            weight: layout.bold ? 700 : 400,
          },
          fontSize: { magnitude: fontSizePt, unit: "PT" },
          bold: Boolean(layout.bold),
          italic: Boolean(layout.italic),
        },
        fields: "weightedFontFamily,fontSize,bold,italic",
      },
    });

    // Apply Noto Sans Bengali to every Bengali script span
    const bodyOnly = text.slice(0, -1);
    BENGALI_SPAN_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = BENGALI_SPAN_RE.exec(bodyOnly)) !== null) {
      const spanStart = startIndex + match.index;
      const spanEnd = spanStart + match[0].length;
      requests.push({
        updateTextStyle: {
          range: { startIndex: spanStart, endIndex: spanEnd },
          textStyle: {
            weightedFontFamily: {
              fontFamily: "Noto Sans Bengali",
              weight: layout.bold ? 700 : 400,
            },
          },
          fields: "weightedFontFamily",
        },
      });
    }

    cursor = endIndex;

    if (addPageBreakAfter) {
      requests.push({
        insertPageBreak: {
          location: { index: cursor },
        },
      });
      cursor += 1;
    }
  };

  if (options.includeTitlePage) {
    appendParagraph(
      options.title || "Untitled",
      {
        indentStartPt: 0,
        indentEndPt: 0,
        alignment: "CENTER",
        spaceAbovePt: 140,
        spaceBelowPt: 14,
        bold: true,
      },
      false,
    );
    if (options.author?.trim()) {
      appendParagraph(
        `Written by ${options.author.trim()}`,
        {
          indentStartPt: 0,
          indentEndPt: 0,
          alignment: "CENTER",
          spaceAbovePt: 6,
          spaceBelowPt: 12,
        },
        true,
      );
    } else {
      requests.push({
        insertPageBreak: {
          location: { index: cursor },
        },
      });
      cursor += 1;
    }
  }

  for (const block of doc.blocks) {
    // Private note blocks and sceneMeta notes never leave the device in Docs export
    if (block.type === "note") continue;
    const cleaned = block.text.normalize("NFC").trim();
    if (!cleaned) continue;

    let displayText = cleaned;
    if (block.type === "scene" && options.includeSceneNumbers) {
      const num = sceneNumbers.get(block.id);
      if (num !== undefined) {
        displayText = `${num}. ${cleaned}`;
      }
    }

    appendParagraph(displayText, BLOCK_LAYOUT[block.type], false);
  }

  return requests;
}

export async function getGoogleDocsQueue(): Promise<QueuedDocsJob[]> {
  try {
    const q = await getStorageMeta<QueuedDocsJob[]>(DOCS_QUEUE_KEY);
    return Array.isArray(q) ? q : [];
  } catch {
    return [];
  }
}

async function enqueueGoogleDocsJob(job: QueuedDocsJob): Promise<void> {
  try {
    const current = await getGoogleDocsQueue();
    const filtered = current.filter((j) => j.scriptId !== job.scriptId);
    await setStorageMeta(DOCS_QUEUE_KEY, [...filtered, job]);
  } catch {
    // Ignore IDB meta failures
  }
}

async function docsFetch(
  url: string,
  accessToken: string,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google Docs API ${res.status}: ${errText || res.statusText}`);
  }
  return res;
}

export async function sendScriptToGoogleDocs(
  script: ScriptRecord,
  options: SendToDocsOptions,
  overrideToken?: string,
): Promise<SendToDocsResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await enqueueGoogleDocsJob({
      scriptId: script.id,
      options,
      queuedAt: new Date().toISOString(),
    });
    return {
      ok: true,
      queued: true,
      message: "Offline: queued to send to Google Docs when connected.",
    };
  }

  const accessToken = overrideToken || (await getValidGoogleToken())?.accessToken;
  if (!accessToken) {
    return {
      ok: false,
      message: "Please connect your Google account first.",
    };
  }

  const settings = await getSettingsLocal().catch(() => null);
  const author = options.author ?? settings?.titlePageAuthor;
  const fontSizePt = settings?.fontSize ?? 12;

  let docId = options.mode === "update" ? script.linkedDoc?.docId : undefined;
  let existingEndIndex: number | undefined;

  if (docId) {
    try {
      const getRes = await docsFetch(
        `${DOCS_API}/${encodeURIComponent(docId)}`,
        accessToken,
      );
      const docJson = (await getRes.json()) as {
        body?: { content?: Array<{ endIndex?: number }> };
      };
      const contentArr = docJson.body?.content ?? [];
      existingEndIndex = contentArr[contentArr.length - 1]?.endIndex;
    } catch {
      // If linked doc was deleted or inaccessible, fall back to creating a fresh doc
      docId = undefined;
      existingEndIndex = undefined;
    }
  }

  if (!docId) {
    const folders = await ensureDrishoDriveFolders(accessToken);
    const createRes = await docsFetch(DRIVE_FILES_API, accessToken, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        name: script.title || "Untitled",
        mimeType: "application/vnd.google-apps.document",
        parents: [folders.docsId],
        appProperties: { drishoScriptId: script.id },
      }),
    });
    const created = (await createRes.json()) as { id: string };
    docId = created.id;
  }

  const requests =
    getDocumentKind(script) === "story"
      ? buildStoryGoogleDocsRequests(script.content, {
          title: script.title,
          author,
          includeTitlePage: options.includeTitlePage,
          fontSizePt,
          existingEndIndex,
        })
      : buildGoogleDocsRequests(script.content, {
          title: script.title,
          author,
          includeTitlePage: options.includeTitlePage,
          includeSceneNumbers: options.includeSceneNumbers,
          fontSizePt,
          existingEndIndex,
        });

  if (requests.length > 0) {
    await docsFetch(
      `${DOCS_API}/${encodeURIComponent(docId)}:batchUpdate`,
      accessToken,
      {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ requests }),
      },
    );
  }

  const url = `https://docs.google.com/document/d/${docId}/edit`;
  const updatedScript: ScriptRecord = {
    ...script,
    linkedDoc: {
      docId,
      url,
      title: script.title,
      lastSentAt: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
  };

  try {
    await saveScriptLocal(updatedScript);
    await syncScriptToFolder(updatedScript);
  } catch {
    // Ignore IDB errors in isolated test runs
  }

  return {
    ok: true,
    docId,
    url,
    message:
      options.mode === "update" && existingEndIndex !== undefined
        ? "Updated linked Google Doc in Drisho/Docs."
        : "Created Google Doc in Drisho/Docs.",
  };
}

export async function flushGoogleDocsQueue(
  overrideToken?: string,
): Promise<number> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return 0;
  const queue = await getGoogleDocsQueue();
  if (queue.length === 0) return 0;

  const token = overrideToken || (await getValidGoogleToken())?.accessToken;
  if (!token) return 0;

  let sent = 0;
  const remaining: QueuedDocsJob[] = [];
  for (const job of queue) {
    const script = await getScriptLocal(job.scriptId);
    if (!script) continue;
    try {
      const res = await sendScriptToGoogleDocs(script, job.options, token);
      if (res.ok && !res.queued) {
        sent += 1;
      } else {
        remaining.push(job);
      }
    } catch {
      remaining.push(job);
    }
  }

  try {
    await setStorageMeta(DOCS_QUEUE_KEY, remaining);
  } catch {
    // Ignore
  }
  return sent;
}
