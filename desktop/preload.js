const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("drishoDesktop", {
  retryConnection: () => ipcRenderer.send("drisho:retry"),
  platform: process.platform,
  storage: {
    getDefaultFolder: () => ipcRenderer.invoke("drisho:storage:getDefaultFolder"),
    pickFolder: () => ipcRenderer.invoke("drisho:storage:pickFolder"),
    checkFolder: (folderPath) => ipcRenderer.invoke("drisho:storage:checkFolder", folderPath),
    readDirectory: (folderPath) => ipcRenderer.invoke("drisho:storage:readDirectory", folderPath),
    writeFiles: (folderPath, files) =>
      ipcRenderer.invoke("drisho:storage:writeFiles", folderPath, files),
    deleteFiles: (folderPath, relPaths) =>
      ipcRenderer.invoke("drisho:storage:deleteFiles", folderPath, relPaths),
    migrateFolder: (fromPath, toPath, mode) =>
      ipcRenderer.invoke("drisho:storage:migrateFolder", fromPath, toPath, mode),
  },
  googleAuth: {
    signIn: (args) => ipcRenderer.invoke("drisho:google:signIn", args),
    getToken: (args) => ipcRenderer.invoke("drisho:google:getToken", args),
    status: () => ipcRenderer.invoke("drisho:google:status"),
    signOut: () => ipcRenderer.invoke("drisho:google:signOut"),
  },
  aiKeys: {
    saveKey: (provider, apiKey) => ipcRenderer.invoke("drisho:ai:saveKey", provider, apiKey),
    getKey: (provider) => ipcRenderer.invoke("drisho:ai:getKey", provider),
    deleteKey: (provider) => ipcRenderer.invoke("drisho:ai:deleteKey", provider),
    hasKey: (provider) => ipcRenderer.invoke("drisho:ai:hasKey", provider),
  },
});
