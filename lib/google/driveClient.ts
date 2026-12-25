import { getStorageMeta, setStorageMeta } from "@/lib/sync/idb";

const DRIVE_FILES_API = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3/files";
const DRIVE_CHANGES_API = "https://www.googleapis.com/drive/v3/changes";
const FOLDER_MIME = "application/vnd.google-apps.folder";

export interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  version?: string;
  trashed?: boolean;
  parents?: string[];
  appProperties?: Record<string, string>;
}

export interface DriveChangeEntry {
  fileId: string;
  removed?: boolean;
  file?: DriveFileEntry;
}

export interface DrishoDriveFolders {
  rootId: string;
  docsId: string;
}

async function driveFetch(
  url: string,
  accessToken: string,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    throw new Error(`Drive API ${res.status}: ${bodyText || res.statusText}`);
  }
  return res;
}

async function findFolderByName(
  accessToken: string,
  name: string,
  parentId?: string,
): Promise<DriveFileEntry | null> {
  const safeName = name.replace(/'/g, "\\'");
  const parentClause = parentId ? ` and '${parentId}' in parents` : "";
  const q = encodeURIComponent(
    `name = '${safeName}' and mimeType = '${FOLDER_MIME}' and trashed = false${parentClause}`,
  );
  const fields = encodeURIComponent("files(id,name,mimeType,trashed,parents)");
  const res = await driveFetch(
    `${DRIVE_FILES_API}?q=${q}&fields=${fields}&spaces=drive`,
    accessToken,
  );
  const data = (await res.json()) as { files?: DriveFileEntry[] };
  return data.files?.[0] ?? null;
}

async function createFolder(
  accessToken: string,
  name: string,
  parentId?: string,
): Promise<DriveFileEntry> {
  const res = await driveFetch(DRIVE_FILES_API, accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({
      name,
      mimeType: FOLDER_MIME,
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  return (await res.json()) as DriveFileEntry;
}

async function isFolderValid(accessToken: string, folderId: string): Promise<boolean> {
  try {
    const res = await driveFetch(
      `${DRIVE_FILES_API}/${encodeURIComponent(folderId)}?fields=id,trashed`,
      accessToken,
    );
    const data = (await res.json()) as { id?: string; trashed?: boolean };
    return Boolean(data.id && !data.trashed);
  } catch {
    return false;
  }
}

export async function ensureDrishoDriveFolders(
  accessToken: string,
): Promise<DrishoDriveFolders> {
  let rootId: string | undefined;
  let docsId: string | undefined;

  try {
    rootId = await getStorageMeta<string>("driveRootFolderId");
    docsId = await getStorageMeta<string>("driveDocsFolderId");
  } catch {
    // Ignore IDB meta failures in unit test environments
  }

  if (!rootId || !(await isFolderValid(accessToken, rootId))) {
    const existingRoot = await findFolderByName(accessToken, "Drisho");
    rootId = existingRoot?.id ?? (await createFolder(accessToken, "Drisho")).id;
    try {
      await setStorageMeta("driveRootFolderId", rootId);
    } catch {
      // Ignore
    }
  }

  if (!docsId || !(await isFolderValid(accessToken, docsId))) {
    const existingDocs = await findFolderByName(accessToken, "Docs", rootId);
    docsId = existingDocs?.id ?? (await createFolder(accessToken, "Docs", rootId)).id;
    try {
      await setStorageMeta("driveDocsFolderId", docsId);
    } catch {
      // Ignore
    }
  }

  return { rootId, docsId };
}

export async function listDrishoDriveFiles(
  accessToken: string,
  folderId: string,
  includeTrashed = true,
): Promise<DriveFileEntry[]> {
  const out: DriveFileEntry[] = [];
  let pageToken: string | undefined;
  const trashedFilter = includeTrashed ? "" : " and trashed = false";
  const q = encodeURIComponent(`'${folderId}' in parents${trashedFilter}`);
  const fields = encodeURIComponent(
    "nextPageToken,files(id,name,mimeType,modifiedTime,version,trashed,parents,appProperties)",
  );

  do {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
    const res = await driveFetch(
      `${DRIVE_FILES_API}?q=${q}&fields=${fields}&pageSize=1000&spaces=drive${tokenParam}`,
      accessToken,
    );
    const data = (await res.json()) as {
      files?: DriveFileEntry[];
      nextPageToken?: string;
    };
    if (data.files) out.push(...data.files);
    pageToken = data.nextPageToken;
  } while (pageToken);

  return out;
}

export async function downloadDriveFileText(
  accessToken: string,
  fileId: string,
): Promise<string> {
  const res = await driveFetch(
    `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`,
    accessToken,
  );
  return res.text();
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  content: string,
  mimeType: string,
): { boundary: string; body: string } {
  const boundary = `drisho_mp_${Math.random().toString(36).slice(2, 12)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;
  return { boundary, body };
}

export async function upsertDriveTextFile(
  accessToken: string,
  options: {
    fileId?: string;
    name: string;
    parentId: string;
    content: string;
    mimeType: string;
    appProperties?: Record<string, string>;
  },
): Promise<DriveFileEntry> {
  const fields = encodeURIComponent("id,name,mimeType,modifiedTime,version,trashed,appProperties");

  if (options.fileId) {
    const metadata: Record<string, unknown> = {
      name: options.name,
      trashed: false,
      ...(options.appProperties ? { appProperties: options.appProperties } : {}),
    };
    const { boundary, body } = buildMultipartBody(
      metadata,
      options.content,
      options.mimeType,
    );
    const res = await driveFetch(
      `${DRIVE_UPLOAD_API}/${encodeURIComponent(options.fileId)}?uploadType=multipart&fields=${fields}`,
      accessToken,
      {
        method: "PATCH",
        headers: {
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    );
    return (await res.json()) as DriveFileEntry;
  }

  const metadata: Record<string, unknown> = {
    name: options.name,
    parents: [options.parentId],
    mimeType: options.mimeType,
    ...(options.appProperties ? { appProperties: options.appProperties } : {}),
  };
  const { boundary, body } = buildMultipartBody(
    metadata,
    options.content,
    options.mimeType,
  );
  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=${fields}`,
    accessToken,
    {
      method: "POST",
      headers: {
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  return (await res.json()) as DriveFileEntry;
}

export async function trashDriveFile(
  accessToken: string,
  fileId: string,
): Promise<void> {
  await driveFetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`, accessToken, {
    method: "PATCH",
    headers: { "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({ trashed: true }),
  });
}

export async function getDriveStartPageToken(accessToken: string): Promise<string> {
  const res = await driveFetch(`${DRIVE_CHANGES_API}/startPageToken`, accessToken);
  const data = (await res.json()) as { startPageToken: string };
  return data.startPageToken;
}

export async function listDriveChanges(
  accessToken: string,
  pageToken: string,
): Promise<{ changes: DriveChangeEntry[]; newStartPageToken?: string }> {
  const changes: DriveChangeEntry[] = [];
  let token: string | undefined = pageToken;
  let newStartPageToken: string | undefined;

  const fields = encodeURIComponent(
    "nextPageToken,newStartPageToken,changes(fileId,removed,file(id,name,mimeType,modifiedTime,version,trashed,parents,appProperties))",
  );

  while (token) {
    const res = await driveFetch(
      `${DRIVE_CHANGES_API}?pageToken=${encodeURIComponent(token)}&restrictToMyDrive=true&fields=${fields}`,
      accessToken,
    );
    const data = (await res.json()) as {
      changes?: DriveChangeEntry[];
      nextPageToken?: string;
      newStartPageToken?: string;
    };
    if (data.changes) changes.push(...data.changes);
    if (data.newStartPageToken) newStartPageToken = data.newStartPageToken;
    token = data.nextPageToken;
  }

  return { changes, newStartPageToken };
}
