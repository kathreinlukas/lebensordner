const test = require("node:test"), assert = require("node:assert/strict"), crypto = require("node:crypto");
const A = require("../www/abgleich.js");
const HOUR = 3600000, T0 = Date.UTC(2026, 11, 26, 8);

// Nachbildung von Drive (nur die Dateien der App) und beliebig vieler Geräte
function world(){
  const w = { files:new Map(), n:1, t:T0, writes:0, offline:new Set() };
  const md5 = b => crypto.createHash("md5").update(b).digest("hex");
  w.drive = dev => { const net = () => { if (w.offline.has(dev)) throw Object.assign(new Error("offline"), { code:"OFFLINE" }); };
    const pub = f => ({ id:f.id, name:f.name, mimeType:f.mimeType, createdTime:f.createdTime, md5Checksum:f.body===undefined ? undefined : md5(f.body) });
    return { list: async () => { net(); return [...w.files.values()].map(pub); },
      read: async (id, as) => { net(); const b = w.files.get(id).body; return as==="text" ? String(b) : b; },
      create: async (meta, body) => { net(); w.writes++; const f = { ...meta, id:"f"+w.n++, createdTime:new Date(w.t).toISOString(), body }; w.files.set(f.id, f); return pub(f); },
      update: async (id, body) => { net(); w.writes++; w.files.get(id).body = body; return pub(w.files.get(id)); },
      trash: async id => { net(); w.files.delete(id); } }; };
  w.device = (me, skew = 0) => {
    const d = { st:Object.assign(A.fresh(me), { on:true }), items:new Map(), docs:new Map(), sheet:false };
    const now = () => w.t + skew, drive = w.drive(me);
    d.put = x => { const p = d.items.get(x.id); d.items.set(x.id, { kind:"notiz", ...p, ...x, updated:A.stamp(d.st, x.id, p, now()) }); w.t += 1000; };
    d.del = id => { A.drop(d.st, id, d.items.get(id), now()); d.items.delete(id); w.t += 1000; };
    d.sync = () => A.run({ drive, st:d.st, items:() => d.items, hold:() => d.sheet, now, today:new Date(now()).toISOString().slice(0,10), name:me,
      persist: async () => { d.st = Object.assign(d.st, JSON.parse(JSON.stringify(d.st))); },
      docs:{ exists: async x => d.docs.has(x.path), read: async x => d.docs.get(x.path), write: async (x,b) => { d.docs.set(x.path, b); }, remove: async x => { d.docs.delete(x.path); } } });
    d.clashes = () => [...d.items.values()].filter(x => x.kind==="konflikt");
    d.titles = () => [...d.items.values()].filter(x => x.kind!=="konflikt").map(x => x.title).sort();
    return d; };
  w.settle = async (...ds) => { for (let i=0;i<2;i++) for (const d of ds) await d.sync(); const n = w.writes; for (const d of ds) await d.sync(); assert.equal(w.writes, n, "kein Hin und Her");
    for (const d of ds.slice(1)) assert.equal(A.canon([...d.items.values()].sort((a,b)=>a.id<b.id?-1:1)), A.canon([...ds[0].items.values()].sort((a,b)=>a.id<b.id?-1:1))); };
  w.names = () => [...w.files.values()].map(f => f.name).sort();
  return w;
}
const pair = async () => { const w = world(), h = w.device("handy"), l = w.device("laptop"); h.put({ id:"a", title:"Milch" }); h.put({ id:"b", title:"Brot" }); await w.settle(h, l); return { w, h, l }; };

test("Einträge kommen in beide Richtungen an", async () => {
  const { w, h, l } = await pair(); assert.deepEqual(l.titles(), ["Brot","Milch"]);
  l.put({ id:"c", title:"Käse" }); h.put({ id:"a", title:"Hafermilch" }); await w.settle(l, h);
  assert.deepEqual(h.titles(), ["Brot","Hafermilch","Käse"]); assert.equal(h.clashes().length, 0);
  assert.deepEqual(w.names(), ["Lebensordner","lebensordner-daten-handy.json","lebensordner-daten-laptop.json","sicherung-2026-12-26.json"]);
});
test("Abwechselnd geändert ist kein Konflikt", async () => {
  const { w, h, l } = await pair();
  for (let i=0;i<4;i++) { const d = i%2 ? h : l; d.put({ id:"a", title:"Stand "+i }); await d.sync(); await (i%2 ? l : h).sync(); }
  h.put({ id:"a", title:"x" }); await h.sync(); h.put({ id:"a", title:"y" }); await h.sync(); await l.sync(); l.put({ id:"a", title:"z" });
  await w.settle(l, h); assert.equal(h.items.get("a").title, "z"); assert.equal(h.clashes().length, 0);
});
test("Beide offline geändert: der neuere Stand gilt, der ältere bleibt auf beiden Geräten abrufbar", async () => {
  for (const order of [0,1]) {
    const { w, h, l } = await pair(); w.offline.add("handy").add("laptop");
    h.put({ id:"a", title:"vom Handy" }); l.put({ id:"a", title:"vom Laptop" }); l.put({ id:"n", title:"Neu" });
    await assert.rejects(h.sync(), { code:"OFFLINE" }); w.offline.clear();
    await w.settle(...(order ? [h,l] : [l,h]));
    for (const d of [h,l]) { assert.equal(d.items.get("a").title, "vom Laptop"); assert.deepEqual(d.clashes().map(k=>k.item.title), ["vom Handy"]); assert.ok(d.items.has("n")); }
    const k = h.clashes()[0]; h.put(k.item); h.del(k.id); await w.settle(h, l);
    assert.equal(l.items.get("a").title, "vom Handy"); assert.equal(l.clashes().length, 0);
  }
});
test("Gleiche Änderung auf beiden Geräten ist kein Konflikt", async () => {
  const { w, h, l } = await pair(); h.put({ id:"a", done:true }); l.put({ id:"a", done:true }); await w.settle(h, l); assert.equal(h.clashes().length, 0);
});
test("Gelöschtes bleibt gelöscht, Rückgängig holt es zurück", async () => {
  const { w, h, l } = await pair(); const a = h.items.get("a");
  h.del("a"); await w.settle(h, l); assert.deepEqual(l.titles(), ["Brot"]); assert.equal(l.clashes().length, 0);
  h.put(a); await w.settle(h, l); assert.deepEqual(l.titles(), ["Brot","Milch"]);
});
test("Hier gelöscht, dort geändert", async () => {
  let { w, h, l } = await pair(); l.put({ id:"a", title:"geändert" }); h.del("a"); await w.settle(h, l);
  assert.ok(!l.items.has("a")); assert.deepEqual(h.clashes().map(k=>k.item.title), ["geändert"]);
  ({ w, h, l } = await pair()); h.del("a"); l.put({ id:"a", title:"geändert" }); await w.settle(h, l);
  assert.equal(h.items.get("a").title, "geändert"); assert.equal(h.clashes().length, 0);
});
test("Falsch gehende Uhr: eine Änderung nach dem Abgleich gewinnt trotzdem", async () => {
  const w = world(), h = w.device("handy"), l = w.device("laptop", -5*HOUR); h.put({ id:"a", title:"alt" }); await w.settle(h, l);
  l.put({ id:"a", title:"neu" }); await w.settle(l, h); assert.equal(h.items.get("a").title, "neu"); l.del("a"); await w.settle(l, h); assert.ok(!h.items.has("a"));
});
test("Offenes Formular: nichts wird verändert, später kommt alles nach", async () => {
  const { w, h, l } = await pair(); l.put({ id:"a", title:"neu" }); await l.sync(); h.sheet = true;
  assert.deepEqual(await h.sync(), { held:true }); assert.equal(h.items.get("a").title, "Milch"); h.sheet = false; await w.settle(h, l); assert.equal(h.items.get("a").title, "neu");
});
test("Leeres oder neu aufgesetztes Gerät löscht nichts", async () => {
  const { w, h } = await pair(), neu = w.device("laptop2"); await w.settle(neu, h); assert.deepEqual(neu.titles(), ["Brot","Milch"]);
  // Android spielt nach einer Neuinstallation einen alten Stand mit derselben Kennung zurück
  const alt = w.device("handy"); await w.settle(alt, neu); assert.deepEqual(alt.titles(), ["Brot","Milch"]); assert.equal(alt.clashes().length, 0);
});
test("Änderung während des Hochladens geht nicht verloren", async () => {
  const { w, h, l } = await pair(); h.put({ id:"a", title:"eins" }); const p = h.sync(); await Promise.resolve(); h.put({ id:"a", title:"zwei" }); await p; await w.settle(h, l);
  assert.equal(l.items.get("a").title, "zwei"); assert.equal(l.clashes().length, 0);
});
test("Unterlagen werden übertragen und nach dem Löschen aufgeräumt", async () => {
  const { w, h, l } = await pair(), d = { id:"dok1234567", name:"Vertrag.pdf", path:"vertraege/v/dok1234567.pdf" };
  h.docs.set(d.path, Buffer.from("%PDF")); h.put({ id:"v", kind:"vertrag", title:"Strom", docs:[d] }); await w.settle(h, l);
  assert.equal(String(l.docs.get(d.path)), "%PDF"); assert.ok(w.names().includes("dok1234567_Vertrag.pdf"));
  l.put({ id:"v", docs:[] }); l.docs.clear(); w.t += 25*HOUR; await w.settle(l, h); assert.equal(h.docs.size, 0);
  // solange Sicherungskopien darauf verweisen, lässt sich der frühere Stand samt Datei zurückholen
  const there = () => w.names().includes("dok1234567_Vertrag.pdf"), days = async n => { for (let i=0;i<n;i++) { w.t += 24*HOUR; await l.sync(); await h.sync(); } };
  await days(20); assert.ok(there()); h.put({ id:"v", docs:[d] }); await w.settle(h, l); assert.equal(String(l.docs.get(d.path)), "%PDF");
  await days(40); assert.ok(there()); l.put({ id:"v", docs:[] }); await days(28); assert.ok(there());
  const needed = [...w.files.values()].filter(f => f.name.startsWith("sicherung-") && f.body.includes("dok1234567")); assert.ok(needed.length);
  await days(5); assert.ok(!there()); assert.ok(![...w.files.values()].some(f => f.name.startsWith("sicherung-") && f.body.includes("dok1234567")));
});
test("Sicherungskopien: eine am Tag, 30 bleiben", async () => {
  const { w, h } = await pair(); for (let i=0;i<40;i++) { w.t += 24*HOUR; await h.sync(); }
  const s = w.names().filter(n => n.startsWith("sicherung-")); assert.ok(s.length>=30 && s.length<=31, String(s.length));
});
test("Beschädigte Datei und neuere App-Version", async () => {
  const { w, h, l } = await pair(), f = [...w.files.values()].find(x => x.name.includes("laptop")), good = f.body;
  f.body = "{"; await h.sync(); assert.deepEqual(h.titles(), ["Brot","Milch"]); f.body = good.replace('"version":3','"version":4'); await assert.rejects(h.sync(), { code:"VERSION" });
});
test("Zufällige Abläufe enden auf allen Geräten gleich", async () => {
  let seed = 7; const rnd = n => (seed = (seed*48271)%2147483647)%n;
  for (let run=0; run<60; run++) {
    const w = world(), ds = [w.device("handy"), w.device("laptop", (rnd(5)-2)*HOUR)], edits = new Map();
    for (let i=0;i<40;i++) { const d = ds[rnd(2)], id = "x"+rnd(4), k = rnd(10);
      if (k<5) d.put({ id, title:"t"+i }); else if (k<6 && d.items.has(id)) d.del(id); else await d.sync(); }
    await w.settle(...ds);
  }
});
