/* Holt die neueste Installationsdatei von GitHub, prüft sie und startet sie. Die Quelle steht fest hier und kommt nie aus der Oberfläche. */
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto"), { spawn } = require("node:child_process");
const QUELLE = "https://api.github.com/repos/kathreinlukas/lebensordner/releases/latest";

const newer = (a, b) => { const x = String(a).replace(/^v/, "").split(".").map(Number), y = String(b).replace(/^v/, "").split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i]||0)!==(y[i]||0)) return (x[i]||0) > (y[i]||0); return false; };

async function download({ current, dir, fetch, source = QUELLE, progress = () => {} }){
  const r = await fetch(source, { headers:{ Accept:"application/vnd.github+json" }, cache:"no-store" });
  if (!r.ok) throw new Error("GitHub antwortet mit "+r.status);
  const rel = await r.json(), a = (rel.assets||[]).find(x => /^Lebensordner-[\d.]+-Setup\.exe$/.test(x.name));
  if (!a || !newer(rel.tag_name, current)) throw new Error("Es gibt keine neuere Version");
  const sum = /^sha256:([0-9a-f]{64})$/.exec(a.digest||""); if (!sum) throw new Error("Die Prüfsumme fehlt");
  fs.rmSync(dir, { recursive:true, force:true }); fs.mkdirSync(dir, { recursive:true });
  const file = path.join(dir, a.name), part = file+".teil", hash = crypto.createHash("sha256"), out = fs.openSync(part, "w");
  let got = 0, last = -1;
  try {
    const d = await fetch(a.browser_download_url); if (!d.ok) throw new Error("Download fehlgeschlagen ("+d.status+")");
    for await (const chunk of d.body) {
      got += chunk.length; if (got > a.size) throw new Error("Die Datei ist größer als angegeben");
      hash.update(chunk); fs.writeSync(out, chunk);
      const pct = Math.floor(got/a.size*100); if (pct!==last) progress(last = pct);
    }
  } finally { fs.closeSync(out); }
  if (hash.digest("hex")!==sum[1]) { fs.rmSync(part, { force:true }); throw new Error("Die Datei wurde nicht vollständig geladen"); }
  fs.renameSync(part, file); return file;
}
// Ohne /S: Windows zeigt den Fortschritt der Installation. --force-run öffnet die App danach wieder.
const start = file => new Promise((ok, no) => { const p = spawn(file, ["--updated", "--force-run"], { detached:true, stdio:"ignore" }); p.once("error", no); p.once("spawn", () => { p.unref(); ok(); }); });
module.exports = { download, start };
