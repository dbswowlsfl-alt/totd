const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("totdDesktop", {
  isDesktop: true,
  setCollapsed: (collapsed) => {
    ipcRenderer.send("totd:set-collapsed", Boolean(collapsed));
  },
  setAlwaysOnTop: (enabled) => {
    ipcRenderer.send("totd:set-always-on-top", Boolean(enabled));
  },
  setMinimizeToTray: (enabled) => {
    ipcRenderer.send("totd:set-minimize-to-tray", Boolean(enabled));
  },
  getAutoLaunch: () => ipcRenderer.invoke("totd:get-auto-launch"),
  setAutoLaunch: (enabled) =>
    ipcRenderer.invoke("totd:set-auto-launch", Boolean(enabled)),
});
