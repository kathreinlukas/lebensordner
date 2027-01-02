/* Startet die Laptop-App wirklich und gleicht sie über ein nachgebildetes Google Drive mit der Handy-Oberfläche ab. */
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), http = require("node:http");
const { _electron, chromium } = require("playwright-core"), Google = require("./google.js");
const ROOT = path.join(__dirname, ".."), WWW = path.join(ROOT, "..", "www"), SHOTS = process.env.SHOTS;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "lebensordner-"));
const env = { ...process.env }; delete env.NODE_OPTIONS;

async function laptop(g, dir, key, more){
  const app = await _electron.launch({ cwd:ROOT, args:process.platform==="linux" ? [".","--no-sandbox"] : ["."], env:{ ...env, LEBENSORDNER_TEST:JSON.stringify({ dir, key, ends:g.ends, ...more }) } });
  const page = await app.firstWindow(); page.errors = []; page.on("pageerror", e => page.errors.push(String(e)));
  await page.waitForSelector("#gearBtn"); return { app, page };
}
// Handy: dieselbe Oberfläche mit nachgebildeten Capacitor-Schnittstellen
async function phone(g, browser){
  const site = http.createServer((q, a) => { const f = path.join(WWW, new URL(q.url, "http://x").pathname); fs.readFile(f, (e, b) => { a.writeHead(e ? 404 : 200, { "Content-Type":{ ".html":"text/html", ".js":"text/javascript", ".css":"text/css" }[path.extname(f)]||"font/woff2" }); a.end(b); }); });
  await new Promise(ok => site.listen(0, "127.0.0.1", ok));
  const page = await browser.newPage({ viewport:{ width:412, height:860 }, locale:"de-AT" }); page.errors = []; page.on("pageerror", e => page.errors.push(String(e)));
  g.access.add("handy");
  await page.route("https://www.googleapis.com/**", async r => {
    const q = r.request(); if (g.down) return r.abort();
    const cors = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"*", "Access-Control-Allow-Methods":"*", "Access-Control-Expose-Headers":"Location" };
    if (q.method()==="OPTIONS") return r.fulfill({ status:204, headers:cors });
    const x = await fetch(q.url().replace("https://www.googleapis.com", g.url), { method:q.method(), headers:{ authorization:q.headers().authorization }, body:q.postDataBuffer()||undefined });
    const loc = x.headers.get("location");
    r.fulfill({ status:x.status, headers:{ ...cors, "Content-Type":"application/json", ...(loc ? { Location:loc.replace(g.url, "https://www.googleapis.com") } : {}) }, body:Buffer.from(await x.arrayBuffer()) });
  });
  await page.addInitScript(() => {
    const files = window.__files = {}, on = () => {};
    window.Capacitor = { isNativePlatform:() => true, Plugins:{
      Preferences:{ get:async({key}) => ({ value:localStorage.getItem("p."+key) }), set:async({key,value}) => localStorage.setItem("p."+key, value) },
      Filesystem:{ writeFile:async o => { files[o.path] = o.data; return { uri:o.path }; }, readFile:async o => { if (!(o.path in files)) throw new Error("fehlt"); return { data:files[o.path] }; }, stat:async o => { if (!(o.path in files)) throw new Error("fehlt"); return {}; }, deleteFile:async o => { delete files[o.path]; } },
      App:{ getInfo:async() => ({ version:"1.7.0" }), addListener:on }, DriveAuth:{ token:async() => ({ token:"handy" }), forget:on, signOut:async() => {} } } };
  });
  await page.goto("http://127.0.0.1:"+site.address().port+"/index.html"); await page.waitForSelector("#gearBtn");
  return { page, close:async () => { await page.close(); site.closeAllConnections(); site.close(); } };
}
const settings = async p => { if (await p.locator("#syncCard").count()===0) await p.click("#gearBtn"); };
const home = p => p.locator("nav.tabs button").first().click();
const synced = async p => { await settings(p); await p.locator("#syncCard").getByRole("button", { name:"Jetzt abgleichen" }).click(); await p.waitForTimeout(700); };
async function note(p, title){ await p.locator("nav.tabs button").nth(3).click(); await p.click("#fab"); await p.locator(".sheet input[type=text]").first().fill(title); await p.getByRole("button", { name:"Speichern" }).click(); await p.waitForTimeout(250); }
const seen = async (p, text) => { await p.locator("nav.tabs button").nth(3).click(); await p.waitForTimeout(60); return p.locator("main").getByText(text, { exact:true }).count(); };

test("Laptop und Handy gleichen sich ab", async t => {
  const g = await Google.start(), dir = tmp(), key = path.join(dir, "client_secret.json"); fs.writeFileSync(key, JSON.stringify(Google.KEY));
  let browser, H; const L = await laptop(g, dir, key); t.after(async () => { await L.app.close().catch(()=>{}); if (H) await H.close().catch(()=>{}); if (browser) await browser.close(); g.stop(); });
  const l = L.page;
  await note(l, "Dachrinne reinigen");
  await settings(l); if (SHOTS) await l.screenshot({ path:SHOTS+"/laptop-vorher.png" });
  await l.getByRole("button", { name:"Zugangsdatei auswählen" }).click(); await l.click("#syncConnect");
  await l.getByText("Zuletzt abgeglichen").waitFor();
  assert.ok(g.names().some(n => n.startsWith("lebensordner-daten-")), g.names().join());
  assert.equal(await l.evaluate(() => typeof require + typeof process), "undefinedundefined");
  const stored = fs.readdirSync(dir).includes("google.bin") ? fs.readFileSync(path.join(dir, "google.bin"), "latin1") : ""; assert.ok(!stored.includes("geheim"), "Zugang liegt verschlüsselt");

  const exe = "/opt/pw-browsers/chromium";
  browser = await chromium.launch(fs.existsSync(exe) ? { executablePath:exe } : { channel: process.platform==="win32" ? "msedge" : "chrome" });
  H = await phone(g, browser); const h = H.page;
  await note(h, "Reifen wechseln"); await settings(h); await h.click("#syncConnect"); await h.getByText("Zuletzt abgeglichen").waitFor();
  assert.equal(await seen(h, "Dachrinne reinigen"), 1); await synced(l); assert.equal(await seen(l, "Reifen wechseln"), 1);

  // PDF vom Laptop zum Handy
  await l.locator("nav.tabs button").nth(2).click(); await l.click("#fab"); await l.locator(".sheet input[type=text]").first().fill("Stromvertrag");
  const pdf = path.join(dir, "Strom.pdf"); fs.writeFileSync(pdf, Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(300000, 0xe4)]));
  await l.locator("#f_docs").setInputFiles(pdf); await l.getByText("Strom.pdf").waitFor({ state:"attached" }); await l.getByRole("button", { name:"Speichern" }).click(); await l.waitForTimeout(250);
  await synced(l); await synced(h);
  assert.equal(await h.evaluate(() => Object.values(window.__files).map(b => atob(b).length).join()), String(300009));

  // beide offline am selben Eintrag
  g.down = true; const edit = async (p, from, to) => { await p.locator("nav.tabs button").nth(3).click(); await p.locator("main").getByText(from, { exact:true }).click(); await p.locator(".sheet input[type=text]").first().fill(to); await p.getByRole("button", { name:"Speichern" }).click(); await p.waitForTimeout(250); };
  await edit(h, "Dachrinne reinigen", "Dachrinne im März reinigen"); await edit(l, "Dachrinne reinigen", "Dachrinne reinigen lassen");
  await synced(l); assert.match(await l.locator("#syncStatus").textContent(), /offline/);
  g.down = false; await synced(l); await synced(h); await synced(l);
  for (const p of [h, l]) { assert.equal(await seen(p, "Dachrinne reinigen lassen"), 1); await home(p); assert.equal(await p.getByText("auf beiden Geräten geändert").count(), 1); }
  if (SHOTS) { await l.screenshot({ path:SHOTS+"/laptop-heute.png" }); await h.screenshot({ path:SHOTS+"/handy-heute.png" }); }
  await h.getByRole("button", { name:"Ansehen" }).click(); if (SHOTS) await h.screenshot({ path:SHOTS+"/handy-konflikt.png" });
  await h.getByRole("button", { name:"Ältere zurückholen" }).click(); await h.waitForTimeout(250); await synced(h); await synced(l);
  assert.equal(await seen(l, "Dachrinne im März reinigen"), 1); await home(l); assert.equal(await l.getByText("auf beiden Geräten geändert").count(), 0);

  // Anmeldung widerrufen
  g.refresh.clear(); g.access.clear(); g.access.add("handy"); await synced(l); assert.match(await l.locator("#syncStatus").textContent(), /abgelaufen/);
  await l.locator("#syncCard").getByRole("button", { name:"Anmelden" }).click(); await l.getByText("Zuletzt abgeglichen").waitFor();
  if (SHOTS) for (const [n, name] of [[1,"termine"],[2,"vertraege"],[4,"finanzen"]]) { await l.locator("nav.tabs button").nth(n).click(); await l.screenshot({ path:SHOTS+"/laptop-"+name+".png" }); }
  assert.deepEqual([...l.errors, ...h.errors], []);
  await H.close(); await L.app.close();

  // Neustart: alles noch da
  const again = await laptop(g, dir, key); try { assert.equal(await seen(again.page, "Reifen wechseln"), 1); await synced(again.page); assert.match(await again.page.locator("#syncStatus").textContent(), /Zuletzt/); } finally { await again.app.close(); }
});

test("Update direkt in der App", async t => {
  const data = Buffer.alloc(200000, 7); let digest = "sha256:"+"0".repeat(64);
  const s = http.createServer((q, a) => { if (q.url.startsWith("/datei")) return a.end(data); a.end(JSON.stringify({ tag_name:"v99.0.0", assets:[{ name:"Lebensordner-99.0.0-Setup.exe", size:data.length, digest, browser_download_url:base+"/datei?Setup.exe" }] })); });
  await new Promise(ok => s.listen(0, "127.0.0.1", ok)); const base = "http://127.0.0.1:"+s.address().port, dir = tmp();
  const www = path.join(tmp(), "www"), html = path.join(www, "index.html"); fs.cpSync(WWW, www, { recursive:true });
  fs.writeFileSync(html, fs.readFileSync(html, "utf8").replace("__UPDATE_REPO__", "x/y")); // die Quelle trägt sonst der Release-Build ein
  const { app, page } = await laptop({}, dir, "", { update:base+"/neueste", www }); t.after(async () => { await app.close().catch(()=>{}); s.closeAllConnections(); s.close(); });
  await page.route("https://api.github.com/**", async r => r.fulfill({ headers:{ "Access-Control-Allow-Origin":"*" }, json:await (await fetch(base+"/neueste")).json() }));
  await page.reload();
  await page.getByRole("button", { name:"Jetzt installieren" }).first().click(); await page.getByText("Das hat nicht geklappt").first().waitFor();
  assert.equal(await page.getByRole("button", { name:"Im Browser laden" }).count(), 1);
  digest = "sha256:"+require("node:crypto").createHash("sha256").update(data).digest("hex");
  await page.getByRole("button", { name:"Jetzt installieren" }).first().click(); await page.getByText("Installation startet").first().waitFor();
  if (SHOTS) await page.screenshot({ path:SHOTS+"/laptop-update.png" });
  assert.ok(fs.readFileSync(path.join(dir, "update", "Lebensordner-99.0.0-Setup.exe")).equals(data)); assert.deepEqual(page.errors, []);
});

test("Google Kalender und Ersatzteile am Laptop", async t => {
  const g = await Google.start(), dir = tmp(), key = path.join(dir, "client_secret.json"); fs.writeFileSync(key, JSON.stringify(Google.KEY));
  const { app, page } = await laptop(g, dir, key); t.after(async () => { await app.close().catch(()=>{}); g.stop(); });
  const day = n => { const d = new Date(); d.setDate(d.getDate()+n); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }, button = name => page.getByRole("button", { name, exact:true });
  g.put("k", { summary:"Kaffee mit Eva", start:{ date:day(2) }, end:{ date:day(3) } });
  // zuerst nur Drive, der Kalender kommt mit einer zweiten Anmeldung dazu
  await settings(page); await button("Zugangsdatei auswählen").click(); await page.click("#syncConnect"); await page.getByText("Zuletzt abgeglichen:").waitFor();
  g.calendarScope = false; await page.locator("#calCard").getByRole("button", { name:"Verbinden" }).click(); await page.getByText("Setze bei der Anmeldung alle Häkchen").waitFor();
  g.calendarScope = true; await page.locator("#calCard").getByRole("button", { name:"Verbinden" }).click(); await page.locator("#calTarget").waitFor();
  if (SHOTS) await page.locator("#calCard").screenshot({ path:SHOTS+"/laptop-kalender.png" });
  await page.locator("nav.tabs button").nth(1).click(); await page.getByText("Kaffee mit Eva").first().waitFor();

  await page.locator("nav.tabs button").nth(5).click(); await button("Ersatzteile").click(); await page.click("#fab");
  await page.fill("#h_name", "Luftfilter G4"); await page.fill("#h_category", "Filter"); await button("Speichern").click();
  await page.getByRole("heading", { name:"Vorrat" }).or(page.getByRole("heading", { name:"Filter" })).first().waitFor(); assert.equal(await page.getByRole("heading", { name:"Filter" }).count(), 1);
  await page.locator("main button.main", { hasText:"Luftfilter G4" }).click(); await button("+ Erinnerung").click();
  await page.fill("#f_title", "Luftfilter G4: wechseln"); await page.fill("#f_due", day(30)); await button("Speichern").click();
  await page.locator(".sheet").getByText("Luftfilter G4: wechseln").waitFor(); await button("+ Termin").click(); await page.fill("#f_date", day(5)); await button("Speichern").click();
  await page.locator(".sheet .row", { hasText:"Termin" }).first().waitFor(); if (SHOTS) await page.screenshot({ path:SHOTS+"/laptop-teil.png" });
  await button("Schließen").click();
  // eigener Reiter: alles fürs Haus, auch ohne Zuordnung
  await page.locator(".chip", { hasText:"Termine" }).click(); assert.equal(await page.locator("main .row").count(), 2);
  await page.click("#fab"); await page.locator(".kinds").getByRole("button", { name:"Termin" }).click(); await page.fill("#f_title", "Rauchfangkehrer"); await page.fill("#f_date", day(9)); await button("Speichern").click();
  await page.locator("main .row", { hasText:"Rauchfangkehrer" }).waitFor(); assert.equal(await page.locator("main .row").count(), 3); if (SHOTS) await page.screenshot({ path:SHOTS+"/laptop-haustermine.png" });
  for (let i = 0; i < 40 && g.titles().length < 4; i++) await page.waitForTimeout(100);
  assert.deepEqual(g.titles(), ["Erinnerung: Luftfilter G4: wechseln", "Kaffee mit Eva", "Luftfilter G4", "Rauchfangkehrer"]);
  // Verschieben in Google kommt zurück, und die Kennung liegt für das Handy in Drive
  const e = [...g.events.values()].find(x => x.summary==="Luftfilter G4"); g.put(e.id, { summary:"Luftfilter G4 tauschen" });
  await settings(page); await page.locator("#calCard").getByRole("button", { name:"Jetzt abgleichen" }).click();
  await page.locator("nav.tabs button").nth(1).click(); await page.locator("main").getByText("Luftfilter G4 tauschen").first().waitFor(); assert.equal(await page.locator("main").getByText("Luftfilter G4 tauschen").count(), 1);
  await synced(page); const own = JSON.parse(String([...g.files.values()].find(f => f.name.startsWith("lebensordner-daten-")).body));
  assert.ok(own.items.some(x => x.kind==="gcal" && x.gid===e.id)); assert.deepEqual(page.errors, []);
});

test("Haus Teil 2: Serie im Google Kalender, Wartung, Vorhaben, Zähler, Handwerker", async t => {
  const g = await Google.start(), dir = tmp(), key = path.join(dir, "client_secret.json"); fs.writeFileSync(key, JSON.stringify(Google.KEY));
  const { app, page } = await laptop(g, dir, key); t.after(async () => { await app.close().catch(()=>{}); g.stop(); }); page.setDefaultTimeout(8000);
  const day = n => { const d = new Date(); d.setDate(d.getDate()+n); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }, de = s => s.split("-").reverse().join(".");
  const button = name => page.getByRole("button", { name, exact:true }), sheet = page.locator(".sheet"), tab = n => page.locator("nav.tabs button").nth(n).click(), save = () => button("Speichern").click();
  const chip = name => page.locator("#lead .chip", { hasText:name }).click(), live = title => [...g.events.values()].filter(e => e.status!=="cancelled" && e.summary===title).map(e => e.start.date).sort();
  const until = async (fn, want) => { for (let i = 0; i < 50 && JSON.stringify(fn())!==JSON.stringify(want); i++) await page.waitForTimeout(100); assert.deepEqual(fn(), want); };
  const calSync = async () => { await settings(page); await page.locator("#calCard").getByRole("button", { name:"Jetzt abgleichen" }).click(); await page.waitForTimeout(500); };
  await settings(page); await button("Zugangsdatei auswählen").click(); await page.click("#syncConnect"); await page.getByText("Zuletzt abgeglichen:").waitFor();
  await page.locator("#calCard").getByRole("button", { name:"Verbinden" }).click(); await page.locator("#calTarget").waitFor();

  // Termin alle zwei Wochen: zwölf Einträge in Google, einzelne fallen aus oder wandern
  await tab(1); await page.click("#fab"); await page.fill("#f_title", "Restmüll"); await page.fill("#f_date", day(1)); await page.selectOption("#f_every", "2 wochen"); await save();
  const all = Array.from({ length:12 }, (_, k) => day(1+14*k)); await until(() => live("Restmüll"), all);
  await page.locator("main .ev", { hasText:"Restmüll" }).first().locator(".open").click(); await page.click("#skipOne");
  await until(() => live("Restmüll"), [...all.slice(1), day(1+14*12)]);
  const second = [...g.events.values()].find(e => e.status!=="cancelled" && e.start.date===day(15)), gone = [...g.events.values()].find(e => e.status!=="cancelled" && e.start.date===day(29));
  g.put(second.id, { start:{ date:day(16) }, end:{ date:day(17) } }); g.put(gone.id, { status:"cancelled" }); await calSync(); await page.waitForTimeout(700);
  await until(() => live("Restmüll").slice(0,3), [day(16), day(43), day(57)]);
  await tab(1); assert.equal(await page.locator("main .ev", { hasText:"Restmüll" }).count(), 2); // der verschobene und der nächste der Serie
  const events = g.rev; await calSync(); assert.equal(g.rev, events, "ein weiterer Abgleich ändert nichts");

  // Aufgabe mit Wiederholung springt weiter und lässt sich zurücknehmen
  await tab(3); await page.click("#fab"); await sheet.getByRole("button", { name:"Aufgabe" }).click(); await page.fill("#f_title", "Blumen gießen"); await page.fill("#f_due", day(-1)); await page.selectOption("#f_every", "own"); await page.fill("#f_everyN", "3"); await page.selectOption("#f_everyUnit", "tage"); await save();
  const task = page.locator("main .row", { hasText:"Blumen gießen" }); await task.locator(".check").click(); await task.getByText(de(day(2))).waitFor(); await button("Rückgängig").click(); await task.getByText(de(day(-1))).waitFor();

  // Handwerker, Gerät, Ersatzteil, Wartung
  await tab(5); await chip("Handwerker"); await page.click("#fab"); await page.fill("#h_name", "Installateur Huber"); await page.fill("#h_phone", "+43 (0)512 / 000-11"); await save();
  assert.equal(await page.locator("main a[href='tel:+4351200011']").count(), 1);
  await chip("Inventar"); await page.click("#fab"); await page.fill("#h_name", "Lüftung"); await sheet.locator("summary").click(); await page.selectOption("#h_firm", { label:"Installateur Huber" }); await save();
  await chip("Ersatzteile"); await page.click("#fab"); await page.fill("#h_name", "Luftfilter"); await save();
  await chip("Inventar"); await page.locator("main .row", { hasText:"Lüftung" }).click(); assert.equal(await sheet.getByText("Anrufen").count(), 1);
  await button("+ Wartung").click(); await page.fill("#h_name", "Filterwechsel"); await page.selectOption("#f_every", "6 monate"); await page.fill("#h_due", day(0)); await page.selectOption("#h_addPart", { label:"Luftfilter" }); await save();
  await sheet.locator(".row", { hasText:"Filterwechsel" }).waitFor(); await button("Schließen").click();
  await until(() => live("Wartung: Filterwechsel, Lüftung"), [day(0)]);
  await tab(0); await button("Erledigt: Filterwechsel, Lüftung").click(); await page.getByText("Auf der Einkaufsliste: Luftfilter").waitFor();
  const d = new Date(), next = new Date(d.getFullYear(), d.getMonth()+7, 0), due = new Date(d.getFullYear(), d.getMonth()+6, Math.min(d.getDate(), next.getDate())), dueIso = due.getFullYear()+"-"+String(due.getMonth()+1).padStart(2,"0")+"-"+String(due.getDate()).padStart(2,"0");
  await until(() => live("Wartung: Filterwechsel, Lüftung"), [dueIso]);
  await tab(5); await chip("Übersicht"); await page.getByRole("heading", { name:"Einkaufsliste" }).waitFor(); await button("Rückgängig").click();
  await page.locator("main .row", { hasText:"Filterwechsel" }).waitFor(); assert.equal(await page.getByRole("heading", { name:"Einkaufsliste" }).count(), 0);

  // Vorhaben mit Budget, Angebot, Rechnung und Aufgabe
  await chip("Vorhaben"); await page.click("#fab"); await page.fill("#h_name", "Bad"); await page.fill("#h_budget", "1.000"); await save();
  await button("+ Angebot").click(); await page.fill("#h_shop", "Installateur Huber"); await page.fill("#h_amount", "1200,50"); await page.check("#h_chosen"); await save();
  await sheet.getByText("200,50 € über dem Budget").waitFor(); assert.equal(await sheet.getByText("Anrufen").count(), 1);
  await sheet.locator(".row", { hasText:"beauftragt" }).locator(".main").click(); await button("Rechnung dazu eintragen").click(); await page.fill("#b_amount", "400"); await save(); await sheet.getByText("Noch 600,00 € übrig.").waitFor();
  await page.fill("#h_task", "Fliesen wählen"); await button("+ Aufgabe").click(); await sheet.locator(".row", { hasText:"Fliesen wählen" }).locator(".check").click(); await sheet.getByText("1 von 1 erledigt").waitFor();
  if (SHOTS) await page.screenshot({ path:SHOTS+"/laptop-vorhaben.png" }); await button("Schließen").click();

  // Zähler: Vergleich mit dem Vorjahr, Tippfehler werden abgewiesen
  await chip("Zähler"); await page.click("#fab"); await save();
  const read = async (n, v) => { await page.fill("#h_value", v); await page.fill("#h_date", day(n)); await save(); };
  await read(-730, "10.000"); await page.click("#readNow"); await read(-365, "14.000"); await page.click("#readNow"); await read(0, "1.760"); await page.getByText("Passt nicht zum Stand").waitFor();
  await page.fill("#h_value", "17600"); await save(); await sheet.getByText("−10 %").waitFor(); if (SHOTS) await page.screenshot({ path:SHOTS+"/laptop-zaehler.png" });
  await button("Schließen").click(); await page.locator("main .pill", { hasText:"−10 % zum Vorjahr" }).waitFor();

  await synced(page); const own = JSON.parse(String([...g.files.values()].find(f => f.name.startsWith("lebensordner-daten-")).body));
  for (const k of ["wartung","firma","vorhaben","angebot","zaehler","stand"]) assert.ok(own.items.some(x => x.kind===k), k); assert.deepEqual(page.errors, []);
});
