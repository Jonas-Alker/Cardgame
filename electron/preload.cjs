const { contextBridge, ipcRenderer } = require("electron");
const pkg = require("../package.json");

contextBridge.exposeInMainWorld("electronAPI", {
  isDesktop: true,
  platform: process.platform,
  shellVersion: pkg.version,
  reloadFresh: () => ipcRenderer.invoke("app:reload-fresh"),
  navigateTo: (url) => ipcRenderer.invoke("app:navigate", url),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),
  // Local persistent decks.json on disk
  loadLocalDecks: () => ipcRenderer.invoke("decks:load"),
  saveLocalDecks: (decks) => ipcRenderer.invoke("decks:save", decks),
  openDecksFolder: () => ipcRenderer.invoke("decks:open-folder"),
  // Built-in LAN multiplayer server
  startLanHost: (port) => ipcRenderer.invoke("lan:start", port),
  stopLanHost: () => ipcRenderer.invoke("lan:stop"),
  getLanStatus: () => ipcRenderer.invoke("lan:status"),
});
