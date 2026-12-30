/* Lebensordner für den Laptop: zeigt dieselbe Oberfläche wie das Handy (www/) und stellt ihr Speicher, Dateien und Google Drive bereit. */
const { app, BrowserWindow, dialog, ipcMain, net, protocol, safeStorage, session, shell, Menu } = require("electron");
const fs = require("node:fs/promises"), fsSync = require("node:fs"), path = require("node:path");
const Zugang = require("./drive-zugang.js"), Aktualisieren = require("./aktualisieren.js");

const test = !app.isPackaged && process.env.LEBENSORDNER_TEST ? JSON.parse(process.env.LEBENSORDNER_TEST) : null; // nur in Tests: Ordner und nachgebildetes Google
if (test) app.setPath("userData", test.dir);
const WWW = test && test.www ? test.www : app.isPackaged ? path.join(__dirname, "www") : path.join(__dirname, "..", "www");
const ORIGIN = "app://lebensordner";
const TYPES = { ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".css":"text/css; charset=utf-8", ".woff2":"font/woff2" };
protocol.registerSchemesAsPrivileged([{ scheme:"app", privileges:{ standard:true, secure:true, supportFetchAPI:true } }]);

const dir = (...p) => path.join(app.getPath("userData"), ...p);
function inside(rel){ // Pfade aus der Oberfläche bleiben im Datenordner
  const base = dir("dateien"), full = path.resolve(base, String(rel));
  if (full===base || !full.startsWith(base+path.sep)) throw new Error("Unzulässiger Pfad");
  return full;
}
async function atomic(file, data){ // erst vollständig schreiben, dann tauschen: ein Absturz hinterlässt nie eine halbe Datei
  await fs.mkdir(path.dirname(file), { recursive:true });
  const tmp = file+".neu", h = await fs.open(tmp, "w"); try { await h.writeFile(data); await h.sync(); } finally { await h.close(); }
  await fs.rename(tmp, file);
}
const prefFile = key => { if (!/^[\w.-]{1,80}$/.test(key)) throw new Error("Unzulässiger Schlüssel"); return dir("daten", key+".json"); };
const missing = e => { if (e.code==="ENOENT") return null; throw e; };
const queue = {}; const inOrder = (key, work) => (queue[key] = (queue[key]||Promise.resolve()).catch(()=>{}).then(work));

let secret;
const secrets = {
  get(){ if (!secret) { secret = {}; try { secret = JSON.parse(safeStorage.decryptString(fsSync.readFileSync(dir("google.bin")))); } catch(e){ /* noch keine oder nicht lesbar: neu anmelden */ } } return secret; },
  set(v){ secret = v; if (!safeStorage.isEncryptionAvailable()) return; fsSync.writeFileSync(dir("google.bin"), safeStorage.encryptString(JSON.stringify(v))); }
};
let win, zugang, updating;
const HANDLERS = {
  "pref.get": async ({ key }) => ({ value: await fs.readFile(prefFile(key), "utf8").catch(missing) }),
  "pref.set": ({ key, value }) => inOrder(key, () => atomic(prefFile(key), String(value))),
  "fs.write": async ({ path:p, data }) => { await atomic(inside(p), Buffer.from(data, "base64")); },
  "fs.read": async ({ path:p }) => ({ data:(await fs.readFile(inside(p))).toString("base64") }),
  "fs.stat": async ({ path:p }) => ({ size:(await fs.stat(inside(p))).size }),
  "fs.delete": async ({ path:p }) => { await fs.unlink(inside(p)); },
  "file.open": async ({ path:p }) => { const f = inside(p); if (![".pdf",".jpg"].includes(path.extname(f))) throw new Error("Nur PDFs und Fotos lassen sich öffnen"); const m = await shell.openPath(f); if (m) throw new Error(m); },
  "app.info": async () => ({ version:app.getVersion() }),
  "update.install": () => updating = updating || (async () => {
    const file = await Aktualisieren.download({ current:app.getVersion(), dir:dir("update"), fetch: test ? fetch : (url, o) => net.fetch(url, o), source: test ? test.update : undefined, progress: pct => { if (win) win.webContents.send("update", pct); } });
    await Promise.allSettled(Object.values(queue)); // laufendes Speichern abwarten
    if (test) return; // im Test nichts installieren
    await Aktualisieren.start(file); app.quit();
  })().finally(() => { updating = null; }),
  "url.open": async ({ url }) => { openWeb(url); },
  "drive.status": async () => ({ ready:zugang.ready(), calendar:zugang.calendar() }),
  "drive.signIn": async o => { await zugang.signIn(o); if (win) { if (win.isMinimized()) win.restore(); win.focus(); } },
  "drive.signOut": () => zugang.signOut(),
  "drive.request": o => zugang.request(o),
  "drive.chooseKey": async () => {
    const r = test ? { filePaths:[test.key] } : await dialog.showOpenDialog(win, { title:"Zugangsdatei von Google auswählen", defaultPath:app.getPath("downloads"), filters:[{ name:"Zugangsdatei", extensions:["json"] }], properties:["openFile"] });
    if (!r.filePaths.length) return { canceled:true };
    try { zugang.setKey(await fs.readFile(r.filePaths[0], "utf8")); return { ok:true }; } catch(e){ return { error:e.message }; }
  }
};
function openWeb(url){ let u; try { u = new URL(url); } catch(e){ return; } if (u.protocol==="https:" || /^tel:\+?\d+$/.test(u.href) || /^mailto:[^?\s]+$/.test(u.href)) shell.openExternal(u.href); }

function createWindow(){
  let state = {}; try { state = JSON.parse(fsSync.readFileSync(dir("fenster.json"), "utf8")); } catch(e){ /* erster Start */ }
  win = new BrowserWindow({ width:state.width||1180, height:state.height||820, minWidth:420, minHeight:520, show:false, backgroundColor:"#ffffff", title:"Lebensordner",
    webPreferences:{ preload:path.join(__dirname, "preload.js"), contextIsolation:true, sandbox:true, nodeIntegration:false, spellcheck:true } });
  if (state.max) win.maximize();
  win.once("ready-to-show", () => win.show());
  win.on("close", () => { try { const b = win.getNormalBounds(); fsSync.writeFileSync(dir("fenster.json"), JSON.stringify({ width:b.width, height:b.height, max:win.isMaximized() })); } catch(e){ /* unwichtig */ } });
  win.on("closed", () => { win = null; });
  win.on("focus", () => win.webContents.send("resume"));
  win.webContents.setWindowOpenHandler(({ url }) => { openWeb(url); return { action:"deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(ORIGIN+"/")) { e.preventDefault(); openWeb(url); } });
  win.loadURL(ORIGIN+"/index.html");
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(() => {
    if (test && process.platform==="linux") safeStorage.setUsePlainTextEncryption(true);
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label:"Bearbeiten", submenu:[{ role:"undo", label:"Rückgängig" }, { role:"redo", label:"Wiederholen" }, { type:"separator" }, { role:"cut", label:"Ausschneiden" }, { role:"copy", label:"Kopieren" }, { role:"paste", label:"Einfügen" }, { role:"selectAll", label:"Alles auswählen" }] },
      { label:"Ansicht", submenu:[{ role:"zoomIn", label:"Größer", accelerator:"CmdOrCtrl+Plus" }, { role:"zoomOut", label:"Kleiner" }, { role:"resetZoom", label:"Normale Größe" }, { type:"separator" }, { role:"togglefullscreen", label:"Vollbild" }] }]));
    protocol.handle("app", async req => {
      const u = new URL(req.url), rel = decodeURIComponent(u.pathname).replace(/^\/+/, "") || "index.html", file = path.resolve(WWW, rel);
      if (u.host!=="lebensordner" || !file.startsWith(WWW+path.sep)) return new Response("", { status:404 });
      try {
        return new Response(await fs.readFile(file), { headers:{ "Content-Type":TYPES[path.extname(file)]||"application/octet-stream",
          "Content-Security-Policy":"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://api.github.com; object-src 'none'; base-uri 'none'; form-action 'none'" } });
      } catch(e){ return new Response("", { status:404 }); }
    });
    session.defaultSession.setPermissionRequestHandler((wc, permission, done) => done(false));
    zugang = Zugang.create({ secrets, fetch: test ? fetch : (url, o) => net.fetch(url, o), open: test ? url => fetch(url) : url => shell.openExternal(url), ends: test ? test.ends : undefined });
    ipcMain.handle("lebensordner", async (e, name, args) => {
      if (!e.senderFrame || !e.senderFrame.url.startsWith(ORIGIN+"/") || !Object.hasOwn(HANDLERS, name)) throw new Error("Unzulässiger Aufruf");
      // Fehler als Wert zurückgeben: über die Prozessgrenze ginge der Fehlercode verloren
      try { return { value: await HANDLERS[name](args||{}) }; } catch(x){ return { error:{ message:x.message, code:x.code } }; }
    });
    createWindow();
  });
}
