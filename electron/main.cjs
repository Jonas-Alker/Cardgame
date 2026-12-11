const { app, BrowserWindow, ipcMain, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const pkg = require("../package.json");

const LIVE_URL = "https://anime-tcg-arena.jonas-alker1.workers.dev";
let mainWindow = null;
let lanModule = null;

function getLanModule() {
  if (!lanModule) {
    lanModule = require("./lan-server.cjs");
  }
  return lanModule;
}

function getDecksFilePath() {
  return path.join(app.getPath("userData"), "decks.json");
}

function getStaticClientDir() {
  return path.join(__dirname, "..", "dist", "client");
}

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

  // Offline fallback: if live Cloudflare URL fails to load, start embedded local/LAN server so
  // Deckbuilder (local decks.json), Solo-Test & LAN Play all work 100% offline!
  let fallbackLoaded = false;
  mainWindow.webContents.on("did-fail-load", async (_event, errorCode, _desc, validatedURL) => {
    if (!fallbackLoaded && validatedURL.startsWith("https://") && errorCode !== -3) {
      fallbackLoaded = true;
      try {
        const status = await getLanModule().startLanServer({
          port: 8787,
          staticDir: getStaticClientDir(),
          version: pkg.version,
        });
        if (mainWindow && status.localUrl) {
          await mainWindow.loadURL(status.localUrl);
          return;
        }
      } catch {
        // Fallback to static index.html
      }
      if (mainWindow) {
        mainWindow.loadFile(path.join(getStaticClientDir(), "index.html"));
      }
    }
  });

  const targetUrl = process.env.ELECTRON_DEV_URL || LIVE_URL;
  mainWindow.loadURL(targetUrl);
}

// ==================== APP NAVIGATION & UPDATES ====================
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

// ==================== LOCAL DECKS.JSON STORAGE ====================
ipcMain.handle("decks:load", async () => {
  const filePath = getDecksFilePath();
  try {
    if (!fs.existsSync(filePath)) {
      return { ok: true, decks: null, filePath };
    }
    const raw = fs.readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { ok: true, decks: null, filePath };
    }
    return { ok: true, decks: parsed, filePath };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), filePath };
  }
});

ipcMain.handle("decks:save", async (_event, decks) => {
  const filePath = getDecksFilePath();
  try {
    if (!Array.isArray(decks)) {
      return { ok: false, error: "Ungültige Deck-Liste.", filePath };
    }
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(decks, null, 2), "utf-8");
    fs.renameSync(tmpPath, filePath);
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), filePath };
  }
});

ipcMain.handle("decks:open-folder", async () => {
  const filePath = getDecksFilePath();
  if (fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
  } else {
    await shell.openPath(app.getPath("userData"));
  }
  return true;
});

// ==================== BUILT-IN LAN MULTIPLAYER HOST ====================
ipcMain.handle("lan:start", async (_event, port) => {
  try {
    const status = await getLanModule().startLanServer({
      port: typeof port === "number" ? port : 8787,
      staticDir: getStaticClientDir(),
      version: pkg.version,
    });
    return { ok: true, ...status };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
});

ipcMain.handle("lan:stop", async () => {
  try {
    if (lanModule) {
      await lanModule.stopLanServer();
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
});

ipcMain.handle("lan:status", async () => {
  try {
    if (!lanModule) {
      return { running: false, port: null, ips: [], primaryUrl: null, localUrl: null };
    }
    return lanModule.getLanStatus();
  } catch {
    return { running: false, port: null, ips: [], primaryUrl: null, localUrl: null };
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => {
  if (lanModule) {
    lanModule.stopLanServer().catch(() => {});
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
