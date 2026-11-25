const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("totdDesktop", {
  isDesktop: true,
});
