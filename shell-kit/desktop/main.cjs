const { app, BrowserWindow, ipcMain, shell } = require("electron");
const path = require("node:path");

const WIDTH = 400;
const HEIGHT = 760;
const COLLAPSED_HEIGHT = 76;
const CLOUD = "https://totd.apps.grok.bot";

/** @type {BrowserWindow | null} */
let mainWindow = null;
let expandedHeight = HEIGHT;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    minWidth: 360,
    minHeight: 560,
    show: false,
    frame: false,
    transparent: true,
    resizable: true,
    hasShadow: true,
    roundedCorners: true,
    autoHideMenuBar: true,
    title: "Totd",
    backgroundColor: "#00000000",
    icon: path.join(__dirname, "..", "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.loadURL(`${CLOUD}?desktop=1`);
}

app.whenReady().then(() => {
  ipcMain.on("totd:set-collapsed", (_event, collapsed) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const [w, h] = mainWindow.getSize();
    if (collapsed) {
      if (h > COLLAPSED_HEIGHT + 40) expandedHeight = h;
      mainWindow.setMinimumSize(320, COLLAPSED_HEIGHT);
      mainWindow.setSize(w, COLLAPSED_HEIGHT, true);
    } else {
      mainWindow.setMinimumSize(360, 560);
      mainWindow.setSize(w, Math.max(560, expandedHeight), true);
    }
  });
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
