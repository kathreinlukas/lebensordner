/* Nur unter Windows (CI): installiert die gebaute Datei zweimal über den Weg des Updates, beim zweiten Mal über die laufende App: node test/installieren.js <Setup.exe> */
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), crypto = require("node:crypto"), { execSync } = require("node:child_process");
const { download, start } = require("../aktualisieren.js");
const setup = path.resolve(process.argv[2]), data = fs.readFileSync(setup), EXE = path.join(process.env.LOCALAPPDATA, "Programs", "lebensordner-laptop", "Lebensordner.exe");
const wait = ms => new Promise(ok => setTimeout(ok, ms)), list = name => execSync(`tasklist /FI "IMAGENAME eq ${name}" /NH /FO CSV`).toString().split("\n").filter(l => l.includes(name)).map(l => l.split('","')[1]);
const fetch = async url => url==="quelle" ? Response.json({ tag_name:"v999.0.0", assets:[{ name:"Lebensordner-999.0.0-Setup.exe", size:data.length, digest:"sha256:"+crypto.createHash("sha256").update(data).digest("hex"), browser_download_url:"datei" }] }) : new Response(data);
(async () => {
  let before = [];
  for (const round of [1, 2]) {
    await start(await download({ current:"1.0.0", dir:path.join(os.tmpdir(), "lebensordner-update"), fetch, source:"quelle" }));
    const end = Date.now()+120000; let now = [];
    for (;;) { // fertig, wenn das Installationsprogramm beendet ist und die App neu läuft
      await wait(1000); now = list("Lebensordner.exe");
      if (fs.existsSync(EXE) && now.length && !now.some(p => before.includes(p)) && !list("Lebensordner-999.0.0-Setup.exe").length) break;
      if (Date.now() > end) throw new Error("Durchgang "+round+": App läuft nach der Installation nicht. Vorhanden: "+fs.existsSync(EXE)+", Prozesse: "+now);
    }
    before = now; console.log("Durchgang", round, "installiert und gestartet");
  }
  execSync("taskkill /F /IM Lebensordner.exe");
})().catch(e => { console.error(e); process.exit(1); });
