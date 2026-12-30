const path = require("path");
const fsSync = require("fs");
const fs = require("fs/promises");
const http = require("http");
const crypto = require("crypto");
const { app, BrowserWindow, Menu, shell, ipcMain, dialog, safeStorage } = require("electron");

const APP_URL = "https://drisho-app.vercel.app";
const WEBSITE_URL = "https://drisho-site.vercel.app";

function getConfiguredSupabaseHostname() {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_HOSTNAME || "";
  if (!raw) return null;
  try {
    return new URL(raw.includes("://") ? raw : `https://${raw}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

const ALLOWED_SUPABASE_HOSTNAME = getConfiguredSupabaseHostname();

let mainWindow = null;

function isAllowedInAppUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol === "file:") return true;
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (host === "drisho-app.vercel.app") return true;
    return Boolean(ALLOWED_SUPABASE_HOSTNAME && host === ALLOWED_SUPABASE_HOSTNAME);
  } catch {
    return false;
  }
}

function buildMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          },
        ]
      : []),
    {
      label: "File",
      submenu: [
        {
          label: "Home Library",
          accelerator: "CmdOrCtrl+Shift+H",
          click: () => mainWindow?.loadURL(APP_URL),
        },
        {
          label: "Reload App",
          accelerator: "CmdOrCtrl+R",
          click: () => mainWindow?.reload(),
        },
        { type: "separator" },
        isMac ? { role: "close" } : { role: "quit" },
      ],
    },
    {
      label: "Mode",
      submenu: [
        {
          label: "Script Mode",
          click: () => mainWindow?.loadURL(`${APP_URL}/script`),
        },
        {
          label: "Story Mode",
          click: () => mainWindow?.loadURL(`${APP_URL}/story`),
        },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Check for Updates",
          click: () => checkDesktopUpdates(true),
        },
        { type: "separator" },
        {
          label: "DRISHO Website & Downloads",
          click: () => shell.openExternal(WEBSITE_URL),
        },
        {
          label: "Source Repository (GitHub)",
          click: () => shell.openExternal("https://github.com/avinpy-255/drisho"),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

let autoUpdaterListenersAttached = false;
let interactiveUpdateCheck = false;

function checkDesktopUpdates(interactive = false) {
  if (!app.isPackaged) {
    if (interactive && mainWindow) {
      void dialog.showMessageBox(mainWindow, {
        type: "info",
        title: "Updates",
        message: `DRISHO v${app.getVersion()} (development build)`,
        detail: "Auto-updates run in packaged NSIS and AppImage releases.",
      });
    }
    return;
  }
  // macOS updates remain manual until signed/notarised with an Apple Developer account.
  if (process.platform === "darwin") {
    if (interactive) void shell.openExternal(`${WEBSITE_URL}/changelog`);
    return;
  }
  interactiveUpdateCheck = interactive;
  try {
    const { autoUpdater } = require("electron-updater");
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    if (!autoUpdaterListenersAttached) {
      autoUpdaterListenersAttached = true;
      autoUpdater.on("update-available", (info) => {
        mainWindow?.webContents.send("drisho:update:status", {
          status: "update-available",
          version: info?.version,
        });
        if (interactiveUpdateCheck && mainWindow) {
          interactiveUpdateCheck = false;
          void dialog.showMessageBox(mainWindow, {
            type: "info",
            title: "Update Available",
            message: `DRISHO v${info?.version || "new"} is downloading.`,
            detail: "It will install automatically when you quit the app.",
          });
        }
      });
      autoUpdater.on("update-downloaded", (info) => {
        mainWindow?.webContents.send("drisho:update:status", {
          status: "update-downloaded",
          version: info?.version,
        });
        if (mainWindow) {
          void dialog
            .showMessageBox(mainWindow, {
              type: "info",
              title: "Update Ready",
              message: `DRISHO v${info?.version || "new"} has been downloaded.`,
              detail: "Restart DRISHO to apply the update.",
              buttons: ["Restart now", "Later"],
              defaultId: 0,
            })
            .then(({ response }) => {
              if (response === 0) autoUpdater.quitAndInstall();
            });
        }
      });
      autoUpdater.on("error", (err) => {
        const message = err?.message || "Failed to check for updates";
        console.error("[autoUpdater]", message);
        mainWindow?.webContents.send("drisho:update:status", {
          status: "error",
          error: message,
        });
        if (interactiveUpdateCheck && mainWindow) {
          interactiveUpdateCheck = false;
          void dialog.showMessageBox(mainWindow, {
            type: "error",
            title: "Update Check Failed",
            message: "Could not check for updates.",
            detail: message,
          });
        }
      });
    }

    autoUpdater.checkForUpdatesAndNotify().catch((err) => {
      const message = err?.message || "Failed to check for updates";
      console.error("[autoUpdater]", message);
      if (interactiveUpdateCheck && mainWindow) {
        interactiveUpdateCheck = false;
        void dialog.showMessageBox(mainWindow, {
          type: "error",
          title: "Update Check Failed",
          message: "Could not check for updates.",
          detail: message,
        });
      }
    });
  } catch (err) {
    console.error("[autoUpdater]", err?.message || err);
    if (interactive) void shell.openExternal(`${WEBSITE_URL}/changelog`);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 420,
    minHeight: 600,
    title: "DRISHO (দৃশ্য)",
    backgroundColor: "#1e1f29",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      partition: "persist:drisho",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https:") || url.startsWith("http:")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isAllowedInAppUrl(url)) {
      event.preventDefault();
      if (url.startsWith("https:") || url.startsWith("http:")) {
        void shell.openExternal(url);
      }
    }
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, _desc, validatedURL, isMainFrame) => {
    // -3 is ERR_ABORTED (normal cancelled navigation)
    if (isMainFrame && errorCode !== -3 && !validatedURL.startsWith("file:")) {
      void mainWindow?.loadFile(path.join(__dirname, "offline.html"));
    }
  });

  void mainWindow.loadURL(APP_URL);
}

ipcMain.on("drisho:retry", () => {
  mainWindow?.loadURL(APP_URL);
});

function resolveCanonicalPath(inputPath) {
  const resolved = path.resolve(inputPath);
  try {
    return fsSync.realpathSync(resolved);
  } catch {
    return resolved;
  }
}

function getDefaultStorageRoot() {
  return path.join(app.getPath("documents"), "DRISHO Scripts");
}

function getAllowedRootsFilePath() {
  return path.join(app.getPath("userData"), "allowed-storage-roots.json");
}

function loadAllowedStorageRoots() {
  const roots = new Set([resolveCanonicalPath(getDefaultStorageRoot())]);
  try {
    const raw = fsSync.readFileSync(getAllowedRootsFilePath(), "utf8");
    const list = JSON.parse(raw);
    if (Array.isArray(list)) {
      for (const entry of list) {
        if (typeof entry === "string" && entry.trim()) {
          roots.add(resolveCanonicalPath(entry));
        }
      }
    }
  } catch {
    // Missing or unreadable file falls back to the default folder only.
  }
  return roots;
}

const allowedStorageRoots = new Set();

function ensureAllowedRootsLoaded() {
  if (allowedStorageRoots.size === 0) {
    for (const root of loadAllowedStorageRoots()) {
      allowedStorageRoots.add(root);
    }
  }
}

async function addAllowedStorageRoot(folderPath) {
  ensureAllowedRootsLoaded();
  const canonical = resolveCanonicalPath(folderPath);
  allowedStorageRoots.add(canonical);
  await fs.writeFile(
    getAllowedRootsFilePath(),
    JSON.stringify(Array.from(allowedStorageRoots)),
    "utf8",
  );
}

function assertAllowedStorageFolder(folderPath) {
  if (!folderPath || typeof folderPath !== "string") {
    throw new Error("Invalid storage folder path");
  }
  ensureAllowedRootsLoaded();
  const candidate = resolveCanonicalPath(folderPath);
  for (const root of allowedStorageRoots) {
    if (candidate === root || candidate.startsWith(root + path.sep)) {
      return candidate;
    }
  }
  throw new Error("Access denied: folder is not in the allowed DRISHO storage roots");
}

function resolveSafeChild(baseDir, relPath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relPath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error(`Unsafe relative path: ${relPath}`);
  }
  return resolvedTarget;
}

function sha256Hex(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

async function collectFolderFiles(baseDir) {
  const files = [];
  const entries = await fs.readdir(baseDir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (
      entry.isFile() &&
      (entry.name.endsWith(".fountain") ||
        entry.name.endsWith(".md") ||
        entry.name.endsWith(".drisho.json"))
    ) {
      const full = path.join(baseDir, entry.name);
      const content = await fs.readFile(full, "utf8");
      files.push({ relPath: entry.name, content });
    }
  }

  const snapshotsDir = path.join(baseDir, "snapshots");
  const snapFolders = await fs.readdir(snapshotsDir, { withFileTypes: true }).catch(() => []);
  for (const folder of snapFolders) {
    if (!folder.isDirectory()) continue;
    const subDir = path.join(snapshotsDir, folder.name);
    const snapEntries = await fs.readdir(subDir, { withFileTypes: true }).catch(() => []);
    for (const snap of snapEntries) {
      if (snap.isFile() && snap.name.endsWith(".json")) {
        const full = path.join(subDir, snap.name);
        const content = await fs.readFile(full, "utf8");
        files.push({
          relPath: path.posix.join("snapshots", folder.name, snap.name),
          content,
        });
      }
    }
  }

  return files;
}

ipcMain.handle("drisho:storage:getDefaultFolder", async () => {
  const defaultPath = getDefaultStorageRoot();
  ensureAllowedRootsLoaded();
  allowedStorageRoots.add(resolveCanonicalPath(defaultPath));
  return {
    path: defaultPath,
    label: path.basename(defaultPath),
  };
});

ipcMain.handle("drisho:storage:pickFolder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Choose DRISHO Scripts Folder",
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || !result.filePaths?.length) {
    return { canceled: true };
  }
  const chosen = result.filePaths[0];
  await fs.mkdir(chosen, { recursive: true });
  await addAllowedStorageRoot(chosen);
  return {
    canceled: false,
    path: chosen,
    label: path.basename(chosen) || chosen,
  };
});

ipcMain.handle("drisho:storage:checkFolder", async (_event, folderPath) => {
  if (!folderPath || typeof folderPath !== "string") {
    return { reachable: false, label: "" };
  }
  try {
    assertAllowedStorageFolder(folderPath);
    const stat = await fs.stat(folderPath);
    if (!stat.isDirectory()) {
      return { reachable: false, label: path.basename(folderPath) };
    }
    await fs.access(folderPath, fsSync.constants.R_OK | fsSync.constants.W_OK);
    return {
      reachable: true,
      label: path.basename(folderPath) || folderPath,
    };
  } catch {
    return {
      reachable: false,
      label: path.basename(folderPath) || folderPath,
    };
  }
});

ipcMain.handle("drisho:storage:readDirectory", async (_event, folderPath) => {
  const safeDir = assertAllowedStorageFolder(folderPath);
  await fs.mkdir(safeDir, { recursive: true });
  const files = await collectFolderFiles(safeDir);
  return { files };
});

ipcMain.handle("drisho:storage:writeFiles", async (_event, folderPath, files) => {
  const safeDir = assertAllowedStorageFolder(folderPath);
  await fs.mkdir(safeDir, { recursive: true });
  for (const file of files) {
    const target = resolveSafeChild(safeDir, file.relPath);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, file.content, "utf8");
  }
  return { written: files.length };
});

ipcMain.handle("drisho:storage:deleteFiles", async (_event, folderPath, relPaths) => {
  const safeDir = assertAllowedStorageFolder(folderPath);
  for (const relPath of relPaths) {
    const target = resolveSafeChild(safeDir, relPath);
    await fs.unlink(target).catch(() => {});
  }
  return { deleted: relPaths.length };
});

ipcMain.handle("drisho:storage:migrateFolder", async (_event, fromPath, toPath, mode) => {
  const safeFrom = assertAllowedStorageFolder(fromPath);
  const safeTo = assertAllowedStorageFolder(toPath);
  await fs.mkdir(safeTo, { recursive: true });
  const files = await collectFolderFiles(safeFrom);
  let verified = 0;

  for (const file of files) {
    const expectedHash = sha256Hex(file.content);
    const dest = resolveSafeChild(safeTo, file.relPath);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, file.content, "utf8");
    const written = await fs.readFile(dest, "utf8");
    if (sha256Hex(written) !== expectedHash) {
      throw new Error(`Verification failed for ${file.relPath}`);
    }
    verified += 1;
  }

  if (mode === "move") {
    for (const file of files) {
      const src = resolveSafeChild(safeFrom, file.relPath);
      await fs.unlink(src).catch(() => {});
    }
  }

  return { migrated: files.length, verified };
});

// --- Google OAuth 2.0 PKCE loopback + OS keychain (safeStorage) ---

let cachedGoogleSession = null;
let cancelActiveGoogleSignIn = null;
let googleTokenRevoked = false;

function getGoogleAuthFilePath() {
  return path.join(app.getPath("userData"), "google-auth.bin");
}

async function saveEncryptedGoogleAuth(payload) {
  if (!safeStorage.isEncryptionAvailable()) {
    return false;
  }
  const encrypted = safeStorage.encryptString(JSON.stringify(payload));
  await fs.writeFile(getGoogleAuthFilePath(), encrypted);
  return true;
}

async function loadEncryptedGoogleAuth() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return null;
    const raw = await fs.readFile(getGoogleAuthFilePath());
    const decrypted = safeStorage.decryptString(raw);
    return JSON.parse(decrypted);
  } catch {
    return null;
  }
}

async function fetchUserEmail(accessToken) {
  try {
    const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return undefined;
    const data = await res.json();
    return data.email;
  } catch {
    return undefined;
  }
}

ipcMain.handle("drisho:google:signIn", async (_event, { clientId, scopes }) => {
  if (!clientId) {
    return { ok: false, error: "Missing Google Desktop Client ID" };
  }

  if (cancelActiveGoogleSignIn) {
    cancelActiveGoogleSignIn("Superseded by a new Google sign-in attempt");
  }

  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const state = crypto.randomBytes(16).toString("hex");

  return new Promise((resolve) => {
    let settled = false;
    let server = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (cancelActiveGoogleSignIn === cancel) {
        cancelActiveGoogleSignIn = null;
      }
      if (server) {
        server.close();
      }
      resolve(result);
    };

    const cancel = (reason) => {
      finish({ ok: false, error: reason });
    };

    cancelActiveGoogleSignIn = cancel;

    server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
        if (reqUrl.pathname !== "/oauth/callback") {
          res.writeHead(404);
          res.end("Not found");
          return;
        }

        const err = reqUrl.searchParams.get("error");
        const code = reqUrl.searchParams.get("code");
        const retState = reqUrl.searchParams.get("state");

        if (err || !code || retState !== state) {
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          res.end("<h3>DRISHO sign-in cancelled or invalid state. You can close this window.</h3>");
          finish({ ok: false, error: err || "Authorization failed" });
          return;
        }

        const address = server.address();
        const redirectUri = `http://127.0.0.1:${address.port}/oauth/callback`;
        const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: clientId,
            code,
            code_verifier: verifier,
            grant_type: "authorization_code",
            redirect_uri: redirectUri,
          }),
        });

        const tokenJson = await tokenRes.json();
        if (!tokenRes.ok || !tokenJson.access_token) {
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          res.end("<h3>Token exchange failed. You can close this window.</h3>");
          finish({ ok: false, error: tokenJson.error_description || "Token exchange failed" });
          return;
        }

        const email = await fetchUserEmail(tokenJson.access_token);
        const expiresAt = Date.now() + (tokenJson.expires_in || 3599) * 1000;
        googleTokenRevoked = false;
        cachedGoogleSession = {
          accessToken: tokenJson.access_token,
          expiresAt,
          refreshToken: tokenJson.refresh_token,
          email,
        };

        let persisted = false;
        if (tokenJson.refresh_token) {
          persisted = await saveEncryptedGoogleAuth({
            refreshToken: tokenJson.refresh_token,
            email,
          });
        }

        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          "<html><body style='font-family:sans-serif;background:#1e1f29;color:#f8f8f2;display:flex;align-items:center;justify-content:center;height:100vh'><div><h2>Connected to DRISHO</h2><p>You can close this browser tab and return to DRISHO.</p></div></body></html>",
        );

        finish({
          ok: true,
          accessToken: tokenJson.access_token,
          expiresAt,
          email,
          persisted,
        });
      } catch (e) {
        res.writeHead(500);
        res.end("Internal error");
        finish({ ok: false, error: String(e) });
      }
    });

    const timeout = setTimeout(() => {
      finish({ ok: false, error: "Google sign-in timed out" });
    }, 5 * 60 * 1000);

    server.on("close", () => clearTimeout(timeout));
    server.on("error", (err) => {
      clearTimeout(timeout);
      finish({ ok: false, error: err?.message || "Failed to start local OAuth server" });
    });

    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        finish({ ok: false, error: "Failed to bind local OAuth callback port" });
        return;
      }
      const redirectUri = `http://127.0.0.1:${address.port}/oauth/callback`;
      const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      authUrl.searchParams.set("client_id", clientId);
      authUrl.searchParams.set("redirect_uri", redirectUri);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("scope", (scopes || []).join(" "));
      authUrl.searchParams.set("code_challenge", challenge);
      authUrl.searchParams.set("code_challenge_method", "S256");
      authUrl.searchParams.set("state", state);
      authUrl.searchParams.set("access_type", "offline");
      authUrl.searchParams.set("prompt", "consent");
      void shell.openExternal(authUrl.toString());
    });
  });
});

ipcMain.handle("drisho:google:getToken", async (_event, { clientId }) => {
  if (cachedGoogleSession && cachedGoogleSession.expiresAt - 60_000 > Date.now()) {
    return {
      ok: true,
      accessToken: cachedGoogleSession.accessToken,
      expiresAt: cachedGoogleSession.expiresAt,
      email: cachedGoogleSession.email,
    };
  }

  const stored = await loadEncryptedGoogleAuth();
  const refreshToken = cachedGoogleSession?.refreshToken || stored?.refreshToken;
  if (!refreshToken || !clientId) {
    return { ok: false, error: "Not signed in" };
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      if (tokenJson.error === "invalid_grant" || tokenRes.status === 401) {
        googleTokenRevoked = true;
        cachedGoogleSession = null;
        await fs.unlink(getGoogleAuthFilePath()).catch(() => {});
      }
      return { ok: false, error: tokenJson.error_description || "Token refresh failed" };
    }

    const email = stored?.email || (await fetchUserEmail(tokenJson.access_token));
    const expiresAt = Date.now() + (tokenJson.expires_in || 3599) * 1000;
    googleTokenRevoked = false;
    cachedGoogleSession = {
      accessToken: tokenJson.access_token,
      expiresAt,
      refreshToken,
      email,
    };
    return {
      ok: true,
      accessToken: tokenJson.access_token,
      expiresAt,
      email,
    };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
});

ipcMain.handle("drisho:google:status", async () => {
  if (googleTokenRevoked) {
    return { connected: false };
  }
  if (cachedGoogleSession) {
    const accessValid = cachedGoogleSession.expiresAt - 60_000 > Date.now();
    if (accessValid || cachedGoogleSession.refreshToken) {
      return { connected: true, email: cachedGoogleSession.email };
    }
    return { connected: false };
  }
  if (!safeStorage.isEncryptionAvailable()) {
    return { connected: false, encryptionUnavailable: true };
  }
  const stored = await loadEncryptedGoogleAuth();
  if (stored?.refreshToken) {
    return { connected: true, email: stored.email };
  }
  return { connected: false };
});

ipcMain.handle("drisho:google:signOut", async () => {
  const stored = await loadEncryptedGoogleAuth();
  const tokenToRevoke =
    stored?.refreshToken ||
    cachedGoogleSession?.refreshToken ||
    cachedGoogleSession?.accessToken;

  cachedGoogleSession = null;
  await fs.unlink(getGoogleAuthFilePath()).catch(() => {});

  if (tokenToRevoke) {
    await fetch(
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`,
      { method: "POST" },
    ).catch(() => {});
  }

  return { ok: true };
});

// --- BYOK AI API Key Storage (OS keychain via safeStorage) ---

function getAiKeysFilePath() {
  return path.join(app.getPath("userData"), "ai-keys.bin");
}

async function readAiKeyMap() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return {};
    const raw = await fs.readFile(getAiKeysFilePath());
    const decrypted = safeStorage.decryptString(raw);
    const parsed = JSON.parse(decrypted);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeAiKeyMap(map) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("OS keychain encryption is not available on this device.");
  }
  const encrypted = safeStorage.encryptString(JSON.stringify(map));
  await fs.writeFile(getAiKeysFilePath(), encrypted);
}

const ALLOWED_AI_PROVIDERS = new Set(["gemini", "openai", "anthropic", "ollama"]);

function assertValidAiProvider(provider) {
  if (typeof provider !== "string" || !ALLOWED_AI_PROVIDERS.has(provider)) {
    throw new Error(`Invalid AI provider: ${String(provider)}`);
  }
}

ipcMain.handle("drisho:ai:saveKey", async (_event, provider, apiKey) => {
  assertValidAiProvider(provider);
  if (typeof apiKey !== "string" || apiKey.trim().length === 0) {
    throw new Error("API key must be a non-empty string");
  }
  const map = await readAiKeyMap();
  map[provider] = apiKey.trim();
  await writeAiKeyMap(map);
  return { ok: true };
});

ipcMain.handle("drisho:ai:getKey", async (_event, provider) => {
  assertValidAiProvider(provider);
  const map = await readAiKeyMap();
  return { apiKey: typeof map[provider] === "string" ? map[provider] : null };
});

ipcMain.handle("drisho:ai:deleteKey", async (_event, provider) => {
  assertValidAiProvider(provider);
  const map = await readAiKeyMap();
  delete map[provider];
  if (Object.keys(map).length === 0) {
    await fs.unlink(getAiKeysFilePath()).catch(() => {});
  } else {
    await writeAiKeyMap(map);
  }
  return { ok: true };
});

ipcMain.handle("drisho:ai:hasKey", async (_event, provider) => {
  assertValidAiProvider(provider);
  const map = await readAiKeyMap();
  return { hasKey: typeof map[provider] === "string" && map[provider].length > 0 };
});

app.whenReady().then(() => {
  buildMenu();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

