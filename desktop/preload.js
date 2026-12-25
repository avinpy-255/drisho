const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("drishoDesktop", {
  retryConnection: () => ipcRenderer.send("drisho:retry"),
  platform: process.platform,
});

