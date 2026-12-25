const path = require("path");
const { app, BrowserWindow, Menu, shell, ipcMain } = require("electron");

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

