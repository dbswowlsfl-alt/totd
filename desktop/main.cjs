/**
 * totd desktop shell — Cursor 없이 로컬 Next + PGlite 를 띄우는 Electron 창
 */
const { app, BrowserWindow, shell } = require("electron");
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs");

const PORT = Number(process.env.TOTD_PORT || 3847);
const WIDTH = 400;
const HEIGHT = 760;

/** @type {import('node:child_process').ChildProcess | null} */
let serverProc = null;
/** @type {BrowserWindow | null} */
let mainWindow = null;
let startingServer = false;

function isDev() {
  return !app.isPackaged;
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
  if (serverProc || startingServer) return serverProc;
  startingServer = true;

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
    // 개발: 이미 `next start`/`next dev`가 떠 있으면 재사용, 없으면 next start
    serverProc = null;
    startingServer = false;
    return null;
  }

  const serverJs = path.join(root, "server.js");
  // Electron 바이너리를 Node처럼 써서 standalone server 실행 (별도 node 설치 불필요)
  serverProc = spawn(process.execPath, [serverJs], {
    cwd: root,
    env,
    stdio: "inherit",
  });
  serverProc.on("exit", (code) => {
    serverProc = null;
    if (code && code !== 0) {
      console.error("totd server exited", code);
    }
  });
  startingServer = false;
  return serverProc;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    minWidth: 360,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    title: "totd",
    backgroundColor: "#FFFFFF",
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

  const url = `http://127.0.0.1:${PORT}/?desktop=1`;
  mainWindow.loadURL(url);
}

async function boot() {
  startLocalServer();
  const url = `http://127.0.0.1:${PORT}/`;
  try {
    await waitForServer(url);
  } catch (error) {
    if (isDev()) {
      console.error(
        "개발 모드: 먼저 다른 터미널에서 `npm run desktop:server` 를 실행하세요.",
      );
    }
    throw error;
  }
  createWindow();
}

app.whenReady().then(() => {
  boot().catch((error) => {
    console.error(error);
    app.quit();
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      boot().catch(console.error);
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
    serverProc = null;
  }
});
