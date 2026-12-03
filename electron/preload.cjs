const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("threeForgeAgent", {
  status: () => ipcRenderer.invoke("agent:status"),
  saveConfig: (config) => ipcRenderer.invoke("agent:save-config", config),
  run: (prompt) => ipcRenderer.invoke("agent:run", prompt),
  history: () => ipcRenderer.invoke("agent:history"),
  saveHistory: (messages) => ipcRenderer.invoke("agent:history-save", messages),
  clearHistory: () => ipcRenderer.invoke("agent:history-clear"),
  openWorkspace: () => ipcRenderer.invoke("agent:open-workspace"),
});
