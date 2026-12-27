const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), crypto = require("node:crypto");
const { download } = require("../aktualisieren.js");
const data = crypto.randomBytes(300000), digest = "sha256:"+crypto.createHash("sha256").update(data).digest("hex");
const source = (over = {}, tag = "v1.8.0", body = data) => async url => url==="quelle" ? Response.json({ tag_name:tag, assets:[{ name:"Lebensordner-1.8.0.apk" }, { name:"Lebensordner-1.8.0-Setup.exe", size:data.length, digest, browser_download_url:"datei", ...over }] }) : new Response(body);
const run = (fetch, seen = []) => { const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "update-")), "update"); return download({ current:"1.7.0", dir, fetch, source:"quelle", progress:p => seen.push(p) }); };

test("Update laden und prüfen", async () => {
  const seen = [], file = await run(source(), seen);
  assert.equal(path.basename(file), "Lebensordner-1.8.0-Setup.exe"); assert.ok(fs.readFileSync(file).equals(data)); assert.equal(seen.at(-1), 100);
});
test("Beschädigte, unprüfbare oder alte Dateien werden nicht installiert", async () => {
  const bad = Buffer.from(data); bad[5] ^= 1;
  await assert.rejects(run(source({}, "v1.8.0", bad)), /nicht vollständig/);
  await assert.rejects(run(source({}, "v1.8.0", data.subarray(0, 1000))), /nicht vollständig/);
  await assert.rejects(run(source({}, "v1.8.0", Buffer.concat([data, data]))), /größer/);
  await assert.rejects(run(source({ digest:null })), /Prüfsumme/);
  await assert.rejects(run(source({}, "v1.7.0")), /keine neuere/);
  await assert.rejects(run(source({ name:"..\\fremd.exe" })), /keine neuere/);
});
