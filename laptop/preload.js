/* Stellt der Oberfläche dieselben Schnittstellen bereit wie Capacitor auf dem Handy (siehe P(name) in www/index.html). */
const { contextBridge, ipcRenderer } = require("electron");
const raw = (name, args) => ipcRenderer.invoke("lebensordner", name, args);
const call = async (name, args) => { const r = await raw(name, args); if (r.error) throw new Error(r.error.message); return r.value; };
contextBridge.exposeInMainWorld("Laptop", {
  Preferences: { get: o => call("pref.get", o), set: o => call("pref.set", o) },
  Filesystem: { writeFile: o => call("fs.write", o), readFile: o => call("fs.read", o), deleteFile: o => call("fs.delete", o), stat: o => call("fs.stat", o), getUri: async o => ({ uri:o.path }) },
  FileOpener: { open: o => call("file.open", { path:o.filePath }) },
  Browser: { open: o => call("url.open", o) },
  App: { getInfo: () => call("app.info"), exitApp: () => {}, addListener: (name, cb) => { if (name==="resume") ipcRenderer.on("resume", () => cb()); } },
  Update: { install: () => call("update.install"), onProgress: cb => { ipcRenderer.on("update", (e, pct) => cb(pct)); } },
  DriveAuth: {
    status: () => call("drive.status"), chooseKey: () => call("drive.chooseKey"), signOut: () => call("drive.signOut"),
    // Fehler mit Code: als Wert, weil contextBridge bei Fehlern nur den Text durchlässt
    signIn: async o => { const r = await raw("drive.signIn", o); return r.error || {}; },
    request: async o => { const r = await raw("drive.request", o); return r.error ? { code:r.error.code||"HTTP", message:r.error.message } : r.value; }
  }
});
