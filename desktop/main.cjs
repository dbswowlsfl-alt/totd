/**
 * totd desktop shell
 * - 기본(패키지): 클라우드 웹(https://totd.apps.grok.bot) → 카카오 계정 데이터
 * - 로컬 개발: TOTD_CLOUD_URL 없으면 로컬 Next + PGlite
 */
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
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs");

const PORT = Number(process.env.TOTD_PORT || 3847);
const WIDTH = 400;
const HEIGHT = 760;
const COLLAPSED_HEIGHT = 76;
const DEFAULT_CLOUD = "https://totd.apps.grok.bot";

/** @type {import('node:child_process').ChildProcess | null} */
let serverProc = null;
/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {Tray | null} */
let tray = null;
let expandedHeight = HEIGHT;
let minimizeToTray = true;
let isQuitting = false;

function isDev() {
  return !app.isPackaged;
}

function cloudUrl() {
  const fromEnv = process.env.TOTD_CLOUD_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (app.isPackaged) return DEFAULT_CLOUD;
  return "";
}

function appRoot() {
  if (isDev()) return path.join(__dirname, "..");
  return path.join(process.resourcesPath, "app-server");
}

function dataDir() {
  return path.join(app.getPath("userData"), "pglite");
}

function waitForServer(url, tries = 80) {
  return new Promise((resolve, reject) => {
    let left = tries;
    const tick = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        left -= 1;
        if (left <= 0) reject(new Error("totd 서버가 준비되지 않았습니다"));
        else setTimeout(tick, 250);
      });
    };
    tick();
  });
}

function startLocalServer() {
  if (serverProc) return serverProc;

  const root = appRoot();
  const env = {
    ...process.env,
    PORT: String(PORT),
    HOSTNAME: "127.0.0.1",
    DATABASE_URL: "",
    TOTD_DATA_DIR: dataDir(),
    TOTD_ROOT: root,
    TOTD_DESKTOP: "1",
    ELECTRON_RUN_AS_NODE: "1",
  };

  fs.mkdirSync(dataDir(), { recursive: true });

  if (isDev()) {
    return null;
  }

  const serverJs = path.join(root, "server.js");
  serverProc = spawn(process.execPath, [serverJs], {
    cwd: root,
    env,
    stdio: "inherit",
  });
  serverProc.on("exit", () => {
    serverProc = null;
  });
  return serverProc;
}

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
  const iconCandidates = [
    path.join(__dirname, "..", "build", "icon.png"),
    path.join(__dirname, "..", "public", "icon.png"),
  ];
  let icon = nativeImage.createEmpty();
  for (const candidate of iconCandidates) {
    if (fs.existsSync(candidate)) {
      icon = nativeImage.createFromPath(candidate).resize({ width: 16, height: 16 });
      break;
    }
  }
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

function createWindow(targetUrl) {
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

  const sep = targetUrl.includes("?") ? "&" : "?";
  mainWindow.loadURL(`${targetUrl}${sep}desktop=1`);
}

async function boot() {
  const cloud = cloudUrl();
  if (cloud) {
    createWindow(cloud);
    return;
  }

  startLocalServer();
  const local = `http://127.0.0.1:${PORT}`;
  try {
    await waitForServer(`${local}/`);
  } catch (error) {
    if (isDev()) {
      console.error(
        "개발 모드: `npm run desktop:dev` 후 `npm run desktop`, 또는 TOTD_CLOUD_URL 로 클라우드 접속",
      );
    }
    throw error;
  }
  createWindow(local);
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

  boot().catch((error) => {
    console.error(error);
    app.quit();
  });

  app.on("activate", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    } else if (BrowserWindow.getAllWindows().length === 0) {
      boot().catch(console.error);
    }
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && !minimizeToTray) app.quit();
});

app.on("before-quit", () => {
  isQuitting = true;
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
    serverProc = null;
  }
});
