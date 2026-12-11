const { app, BrowserWindow, ipcMain, shell } = require("electron");
const path = require("node:path");
const pkg = require("../package.json");

const LIVE_URL = "https://anime-tcg-arena.jonas-alker1.workers.dev";
let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 720,
    title: `Anime TCG Arena v${pkg.version}`,
    icon: path.join(__dirname, "..", "build", "icon.png"),
    backgroundColor: "#030712",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  // Fallback to bundled offline client if live Cloudflare URL fails to load
  let fallbackLoaded = false;
  mainWindow.webContents.on("did-fail-load", (_event, errorCode, _desc, validatedURL) => {
    if (!fallbackLoaded && validatedURL.startsWith("http") && errorCode !== -3) {
      fallbackLoaded = true;
      mainWindow.loadFile(path.join(__dirname, "..", "dist", "client", "index.html"));
    }
  });

  const targetUrl = process.env.ELECTRON_DEV_URL || LIVE_URL;
  mainWindow.loadURL(targetUrl);
}

ipcMain.handle("app:reload-fresh", async () => {
  if (!mainWindow) return false;
  await mainWindow.webContents.session.clearCache();
  await mainWindow.loadURL(process.env.ELECTRON_DEV_URL || LIVE_URL);
  return true;
});

ipcMain.handle("app:navigate", async (_event, url) => {
  if (!mainWindow || typeof url !== "string") return false;
  if (!url.startsWith("http://") && !url.startsWith("https://")) return false;
  await mainWindow.webContents.session.clearCache();
  await mainWindow.loadURL(url);
  return true;
});

ipcMain.handle("app:open-external", async (_event, url) => {
  if (typeof url === "string" && (url.startsWith("https://") || url.startsWith("http://"))) {
    await shell.openExternal(url);
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
