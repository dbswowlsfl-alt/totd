const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  shell,
  Tray,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const WIDTH = 400;
const HEIGHT = 760;
const COLLAPSED_HEIGHT = 76;
const CLOUD = "https://totd.apps.grok.bot";

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {Tray | null} */
let tray = null;
let expandedHeight = HEIGHT;
let minimizeToTray = true;
let isQuitting = false;

function toggleWindowVisible() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    mainWindow.show();
    mainWindow.focus();
  }
}

function setupTray() {
  if (tray) return;
  const iconPath = path.join(__dirname, "..", "build", "icon.png");
  const icon = fs.existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip("Totd — Task of the Day");
  const rebuildMenu = () => {
    const pinned = mainWindow && !mainWindow.isDestroyed() ? mainWindow.isAlwaysOnTop() : false;
    tray?.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: "Totd 열기 / 숨기기 (Ctrl+Shift+Space)",
          click: () => toggleWindowVisible(),
        },
        {
          label: pinned ? "✓ 항상 위 고정" : "항상 위 고정",
          click: () => {
            if (!mainWindow || mainWindow.isDestroyed()) return;
            mainWindow.setAlwaysOnTop(!mainWindow.isAlwaysOnTop());
            rebuildMenu();
          },
        },
        { type: "separator" },
        {
          label: "Totd 완전 종료",
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ]),
    );
  };
  rebuildMenu();
  tray.on("click", () => toggleWindowVisible());
}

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
  mainWindow.webContents.on("did-finish-load", () => {
    mainWindow?.webContents.setZoomFactor(1);
    mainWindow?.webContents.setVisualZoomLevelLimits(1, 1);
  });
  mainWindow.webContents.on("zoom-changed", () => {
    mainWindow?.webContents.setZoomFactor(1);
  });
  mainWindow.on("resize", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.webContents.getZoomFactor() !== 1) {
      mainWindow.webContents.setZoomFactor(1);
    }
  });
  mainWindow.on("close", (event) => {
    if (!isQuitting && minimizeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.includes("kauth.kakao.com") ||
      url.includes("accounts.kakao.com") ||
      url.includes("/api/auth/kakao")
    ) {
      return { action: "allow" };
    }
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

  ipcMain.on("totd:set-always-on-top", (_event, enabled) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setAlwaysOnTop(Boolean(enabled));
  });

  ipcMain.on("totd:set-minimize-to-tray", (_event, enabled) => {
    minimizeToTray = Boolean(enabled);
  });

  ipcMain.handle("totd:get-auto-launch", () => {
    try {
      return Boolean(app.getLoginItemSettings().openAtLogin);
    } catch {
      return false;
    }
  });

  ipcMain.handle("totd:set-auto-launch", (_event, enabled) => {
    try {
      app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
      return Boolean(app.getLoginItemSettings().openAtLogin);
    } catch {
      return false;
    }
  });

  setupTray();
  try {
    globalShortcut.register("CommandOrControl+Shift+Space", () => {
      toggleWindowVisible();
    });
  } catch {
    // ignore if hotkey is already claimed
  }

  createWindow();
  app.on("activate", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    } else if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && !minimizeToTray) app.quit();
});
