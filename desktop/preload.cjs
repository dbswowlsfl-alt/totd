const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("totdDesktop", {
  isDesktop: true,
  setCollapsed: (collapsed) => {
    ipcRenderer.send("totd:set-collapsed", Boolean(collapsed));
  },
});
