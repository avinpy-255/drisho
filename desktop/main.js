const path = require("path");
const fsSync = require("fs");
const fs = require("fs/promises");
const crypto = require("crypto");
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require("electron");

const APP_URL = "https://drisho-app.vercel.app";
const WEBSITE_URL = "https://drisho-site.vercel.app";

let mainWindow = null;

function isAllowedInAppUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol === "file:") return true;
    if (u.protocol !== "https:") return false;
    return (
      u.hostname === "drisho-app.vercel.app" ||
      u.hostname.endsWith(".supabase.co")
    );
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
    if (entry.isFile() && (entry.name.endsWith(".fountain") || entry.name.endsWith(".drisho.json"))) {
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
  const defaultPath = path.join(app.getPath("documents"), "DRISHO Scripts");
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
  await fs.mkdir(folderPath, { recursive: true });
  const files = await collectFolderFiles(folderPath);
  return { files };
});

ipcMain.handle("drisho:storage:writeFiles", async (_event, folderPath, files) => {
  await fs.mkdir(folderPath, { recursive: true });
  for (const file of files) {
    const target = resolveSafeChild(folderPath, file.relPath);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, file.content, "utf8");
  }
  return { written: files.length };
});

ipcMain.handle("drisho:storage:deleteFiles", async (_event, folderPath, relPaths) => {
  for (const relPath of relPaths) {
    const target = resolveSafeChild(folderPath, relPath);
    await fs.unlink(target).catch(() => {});
  }
  return { deleted: relPaths.length };
});

ipcMain.handle("drisho:storage:migrateFolder", async (_event, fromPath, toPath, mode) => {
  await fs.mkdir(toPath, { recursive: true });
  const files = await collectFolderFiles(fromPath);
  let verified = 0;

  for (const file of files) {
    const expectedHash = sha256Hex(file.content);
    const dest = resolveSafeChild(toPath, file.relPath);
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
      const src = resolveSafeChild(fromPath, file.relPath);
      await fs.unlink(src).catch(() => {});
    }
  }

  return { migrated: files.length, verified };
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

