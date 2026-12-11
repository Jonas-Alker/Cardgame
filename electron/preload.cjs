const { contextBridge, ipcRenderer } = require("electron");
const pkg = require("../package.json");

contextBridge.exposeInMainWorld("electronAPI", {
  isDesktop: true,
  platform: process.platform,
  shellVersion: pkg.version,
  reloadFresh: () => ipcRenderer.invoke("app:reload-fresh"),
  navigateTo: (url) => ipcRenderer.invoke("app:navigate", url),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),
});
