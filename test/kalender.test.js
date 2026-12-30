process.env.TZ = "Europe/Vienna";
const test = require("node:test"), assert = require("node:assert/strict");
const K = require("../www/kalender.js");
const NOW = +new Date(2026, 2, 10, 12), G = 7, FAM = 8;

// Nachbildung des Handy-Kalenders und einer kleinen App darum
function world(){
  const w = { cal:new Map(), items:new Map(), links:{}, calendars:[{id:G,synced:true,writable:true},{id:FAM,synced:true,writable:false}], n:1, writes:0, target:G, shown:[G,FAM], now:NOW };
  const full = e => ({ sync:"", title:"", location:"", note:"", recurring:false, guests:false, ...e });
  w.google = (e, cal=G) => { const id = String(w.n++); w.cal.set(id, full({ id, cal, sync:"s"+id, ...K.toEvent({ title:"", location:"", note:"", dur:60, ...e }), ...(e.recurring ? {recurring:true} : {}) })); return id; };
  w.bridge = {
    getEvents: async ({ids,syncIds}) => ({ events:[...w.cal.values()].filter(e => ids.includes(e.id) || (e.sync && syncIds.includes(e.sync))).map(e=>({...e})) }),
    listInstances: async ({from,to,calendarIds}) => ({ events:[...w.cal.values()].filter(e => calendarIds.includes(String(e.cal)) && e.end>=from && e.begin<=to).map(e=>({...e})) }),
    createEvent: async ({calendarId, ...e}) => { w.writes++; const id = String(w.n++); w.cal.set(id, full({ ...e, id, cal:calendarId })); return { id }; },
    updateEvent: async ({id, ...e}) => { w.writes++; Object.assign(w.cal.get(id), e); return { ok:true }; },
    removeEvent: async ({id}) => { w.writes++; w.cal.delete(id); return { ok:true }; } };
  w.put = x => w.items.set(x.id, { kind:"termin", ...x });
  w.edit = (id, x) => Object.assign(w.items.get(id), x);
  w.sync = decision => K.run({ bridge:w.bridge, calendars:w.calendars, target:w.target, shown:w.shown, links:w.links, now:w.now, days:365, decision,
    entries:[...w.items.values()].map(x => x.kind==="termin" ? { id:x.id, type:"termin", ev:K.fromTermin(x) } : x.kind==="notiz" ? { id:x.id, type:"notiz", ev:K.fromNotiz(x) } : { id:x.id, type:"vertrag", ev:x.ev }),
    cb:{ save:async()=>{}, drop:e=>w.items.delete(e.id), apply:(e,v,c)=>{ const x = w.items.get(e.id); w.items.set(e.id, (x.kind==="termin"?K.applyTermin:K.applyNotiz)(x,v,c)); } } });
  w.only = () => { assert.equal(w.cal.size, 1); return [...w.cal.values()][0]; };
  // zweiter Durchlauf darf nichts mehr schreiben
  w.settled = async () => { const n = w.writes; await w.sync(); assert.equal(w.writes, n); };
  return w;
}
const arzt = { id:"a", title:"Zahnarzt", date:"2026-03-20", time:"08:30", endTime:"09:15", location:"Wien", note:"Karte" };

test("App → Google: anlegen, ändern, löschen", async () => {
  const w = world(); w.put(arzt); w.put({ id:"alt", title:"Alt", date:"2026-03-01" });
  await w.sync(); let e = w.only();
  assert.equal(e.title, "Zahnarzt"); assert.equal(e.begin, +new Date(2026,2,20,8,30)); assert.equal(e.end-e.begin, 45*60000);
  await w.settled();
  w.edit("a", { time:"10:00", endTime:"11:00" }); await w.sync(); assert.equal(w.only().begin, +new Date(2026,2,20,10)); await w.settled();
  w.items.delete("a"); await w.sync(); assert.equal(w.cal.size, 0); assert.deepEqual(w.links, {});
});
test("Google → App: verschieben, umbenennen, löschen", async () => {
  const w = world(); w.put({ ...arzt, remind:60 }); await w.sync(); const e = w.only(); e.sync = "x1";
  Object.assign(e, K.toEvent({ title:"Zahnarzt neu", date:"2026-03-21", time:"09:00", dur:90, location:"Wien", note:"" }), { note:"<b>Karte</b><br>Befund &amp; Bild" });
  await w.sync(); const x = w.items.get("a");
  assert.deepEqual([x.title,x.date,x.time,x.endTime,x.note,x.remind], ["Zahnarzt neu","2026-03-21","09:00","10:30","Karte\nBefund & Bild",60]);
  await w.settled();
  w.cal.clear(); const r = await w.sync(); assert.equal(w.items.size, 0); assert.equal(r.dropped.length, 1); assert.equal(w.cal.size, 0);
});
test("auf beiden Seiten geändert: Felder werden zusammengeführt, bei Streit gewinnt die App", async () => {
  const w = world(); w.put(arzt); await w.sync();
  Object.assign(w.only(), { location:"Graz", title:"Google" }); w.edit("a", { title:"App" }); await w.sync();
  assert.equal(w.items.get("a").location, "Graz"); assert.equal(w.items.get("a").title, "App"); assert.equal(w.only().title, "App"); await w.settled();
});
test("in Google gelöscht, in der App geändert: Termin bleibt", async () => {
  const w = world(); w.put(arzt); await w.sync(); w.cal.clear(); w.edit("a", { time:"12:00", endTime:"" }); await w.sync();
  assert.equal(w.items.size, 1); w.only();
});
test("viele auf einmal verschwunden: erst fragen", async () => {
  const w = world(); for (const id of ["a","b","c"]) w.put({ ...arzt, id, title:id }); await w.sync(); w.cal.clear();
  assert.equal((await w.sync()).held.length, 3); assert.equal(w.items.size, 3); assert.equal(w.cal.size, 0);
  await w.sync("keep"); assert.equal(w.cal.size, 3); await w.settled();
  w.cal.clear(); await w.sync("remove"); assert.equal(w.items.size, 0);
});
test("Konto entfernt, Synchronisierung aus oder alter Termin: nichts wird gelöscht", async () => {
  const w = world(); w.put(arzt); await w.sync(); w.only().sync = "x1"; await w.sync(); const cal = w.calendars, e = w.only();
  w.cal.clear(); w.calendars = []; await w.sync(); assert.equal(w.items.size, 1);
  w.calendars = [{ ...cal[0], synced:false }]; await w.sync(); assert.equal(w.items.size, 1);
  // Konto neu eingerichtet: andere Zeilen- und Kalendernummer, dieselbe Google-Kennung
  w.calendars = [{ id:20, synced:true, writable:true }]; w.target = 20; w.shown = [20];
  await w.sync(); assert.equal(w.items.size, 1); assert.equal(w.cal.size, 0); // noch nicht geladen, kein Doppel anlegen
  w.cal.set("99", { ...e, id:"99", cal:20 }); await w.sync(); assert.equal(w.links.a.ev, "99"); assert.equal(w.links.a.cal, 20); w.only(); await w.settled();
  w.cal.clear(); w.now = +new Date(2026, 5, 1); await w.sync(); assert.equal(w.items.size, 1);
});
test("neu vergebene Zeilennummer wird nicht verwechselt", async () => {
  const w = world(); w.put(arzt); await w.sync(); const e = w.only(); e.sync = "x1"; await w.sync();
  Object.assign(e, { sync:"fremd", title:"Fremder Termin" }); w.edit("a", { title:"Meiner" }); await w.sync();
  assert.equal(e.title, "Fremder Termin"); assert.equal(w.cal.size, 2);
});
test("schon über den alten Knopf eingetragen: verknüpfen statt doppeln", async () => {
  const w = world(); w.google({ title:"Zahnarzt", date:"2026-03-20", time:"08:30", location:"Ordination 3" }); w.put({ ...arzt, location:"", endTime:"" });
  w.google({ title:"Kündigen bis 01.05.2026: Handy", date:"2026-04-17", time:"", dur:1440 });
  w.items.set("v", { id:"v", kind:"vertrag", ev:{ title:"Kündigen bis 01.05.2026: Handy", date:"2026-05-01", time:"", dur:1440, location:"", note:"n" } });
  const r = await w.sync(); assert.equal(w.cal.size, 2); assert.equal(w.items.get("a").location, "Ordination 3"); assert.equal(r.events.length, 0);
  assert.equal(K.fromEvent(w.cal.get("2")).date, "2026-05-01"); await w.settled();
});
test("Aufgabe: Datum aus Google übernehmen; in Google gelöscht löscht die Aufgabe nicht", async () => {
  const w = world(); w.items.set("n", { id:"n", kind:"notiz", type:"aufgabe", title:"Steuer", due:"2026-03-15" }); await w.sync();
  Object.assign(w.only(), K.toEvent({ date:"2026-03-18", time:"14:00", dur:60 }, ["date"])); await w.sync();
  const n = w.items.get("n"); assert.deepEqual([n.title,n.due,n.dueTime], ["Steuer","2026-03-18","14:00"]);
  w.cal.clear(); await w.sync(); await w.sync(); assert.equal(w.items.size, 1); assert.equal(w.cal.size, 0);
  w.edit("n", { due:"2026-03-25" }); await w.sync(); w.only();
});
test("nur in Google: wird angezeigt, eigene nicht doppelt, Serien und fremde Kalender nicht bearbeitbar", async () => {
  const w = world(); w.put(arzt); w.google({ title:"Kaffee", date:"2026-03-12", time:"15:00" }); w.google({ title:"Yoga", date:"2026-03-13", time:"18:00", recurring:true });
  w.google({ title:"Urlaub", date:"2026-03-08", time:"", dur:4*1440 }, FAM); w.google({ title:"vorbei", date:"2026-03-09", time:"", dur:1440 });
  const r = await w.sync(); assert.deepEqual(r.events.map(e=>[e.title,e.editable,e.last]).sort(), [["Kaffee",true,"2026-03-12"],["Urlaub",false,"2026-03-11"],["Yoga",false,"2026-03-13"]]);
  assert.equal(w.items.size, 1);
});
test("wird in Google zur Serie: Google führt", async () => {
  const w = world(); w.put(arzt); await w.sync(); w.only().recurring = true; const r = await w.sync(); assert.equal(w.items.size, 0); assert.equal(w.cal.size, 1); assert.equal(r.events.length, 1);
});
test("Zeitumstellung, Mitternacht und mehrere Tage bleiben über Hin- und Rückweg gleich", () => {
  for (const t of [{date:"2026-03-28",time:"22:00",endTime:"04:00"},{date:"2026-10-24",time:"23:00",endTime:"05:30"},{date:"2026-03-29",time:""},{date:"2026-03-28",time:"",dur:4320},{date:"2026-05-01",time:"10:00",dur:3000},{date:"2026-05-01",time:"10:00",dur:0}]) {
    const v = K.fromTermin({ title:"x", ...t }); assert.deepEqual(K.fromEvent({ ...v, ...K.toEvent(v) }), v);
    const back = K.fromTermin(K.applyTermin({ title:"x" }, v, ["date","time","dur"])); assert.deepEqual(back, v);
  }
});
test("Farben: Google-Farbe auf die nächste App-Farbe, Serie hat eine Kennung, Farbe übersteht den Abgleich", async () => {
  // die elf Terminfarben aus Google Kalender
  const google = { d50000:"rot", e67c73:"rot", f4511e:"orange", f6bf26:"gelb", "33b679":"gruen", "0b8043":"gruen", "039be5":"", "3f51b5":"", "7986cb":"", "8e24aa":"violett", 616161:"grau" };
  for (const [hex, name] of Object.entries(google)) assert.equal(K.colorName(parseInt(hex,16)), name, hex);
  assert.equal(K.colorName(undefined), "");
  const w = world(), id = w.google({ title:"Yoga", date:"2026-03-12", time:"18:00" });
  Object.assign(w.cal.get(id), { sync:"abc_20260312T170000Z", color:0x0b8043 });
  w.put({ ...arzt, color:"rot" }); const [e] = (await w.sync()).events;
  assert.deepEqual([e.series, e.color], ["abc", 0x0b8043]);
  const l = w.links.a; Object.assign(w.cal.get(l.ev), { title:"Zahnarzt neu" }); await w.sync();
  assert.deepEqual([w.items.get("a").title, w.items.get("a").color], ["Zahnarzt neu", "rot"]); await w.settled();
});

test("Serie: jeder Tag ist ein eigener Kalendereintrag, einzelne lassen sich in Google löschen und verschieben", async () => {
  const w = world(), days = ["2026-03-11","2026-03-18","2026-03-25"], skip = new Set(), own = [];
  const list = () => days.filter(d=>!skip.has(d)).map(d => ({ id:"s@"+d, of:"s", day:d, type:"termin", ev:K.fromTermin({ title:"Müll", date:d }) })).concat(own.map(x => ({ id:x.id, type:"termin", ev:K.fromTermin(x) })));
  const sync = () => K.run({ bridge:w.bridge, calendars:w.calendars, target:w.target, shown:w.shown, links:w.links, now:w.now, days:365, entries:list(), cb:{ save:async()=>{}, drop:e=>skip.add(e.day),
    apply:(e,v,c)=>{ if (!e.of) return; skip.add(e.day); own.push(K.applyTermin({ id:"neu", title:"Müll", date:e.day }, v, c)); w.links.neu = w.links[e.id]; delete w.links[e.id]; return "ersetzt"; } } });
  await sync(); assert.equal(w.cal.size, 3); let n = w.writes; await sync(); assert.equal(w.writes, n);
  const at = d => [...w.cal.values()].find(e => K.fromEvent(e).date===d);
  w.cal.delete(at("2026-03-11").id); await sync(); assert.deepEqual([...skip], ["2026-03-11"]); assert.equal(w.cal.size, 2);
  Object.assign(at("2026-03-18"), K.toEvent({ date:"2026-03-19", time:"", dur:1440 }, ["date"])); n = w.writes; const r = await sync();
  assert.equal(own[0].date, "2026-03-19"); assert.ok(skip.has("2026-03-18")); assert.equal(w.cal.size, 2); assert.equal(w.writes, n); assert.equal(r.events.length, 0);
  await sync(); assert.equal(w.writes, n); assert.equal(own.length, 1);
});
test("Serie: ein schon vorhandener Google-Termin mit eigener Notiz bleibt unberührt", async () => {
  const w = world(), id = w.google({ title:"Müll", date:"2026-03-11", time:"", dur:1440, note:"blaue Tonne" });
  await K.run({ bridge:w.bridge, calendars:w.calendars, target:w.target, shown:w.shown, links:w.links, now:w.now, days:365, entries:[{ id:"s@2026-03-11", of:"s", day:"2026-03-11", type:"termin", ev:K.fromTermin({ title:"Müll", date:"2026-03-11" }) }], cb:{ save:async()=>{}, drop:()=>{}, apply:()=>{} } });
  assert.equal(w.cal.get(id).note, "blaue Tonne"); assert.equal(w.cal.size, 2);
});
test("Serie auf zwei Geräten: ein in Google verschobener Tag wird vom anderen Gerät nicht gelöscht", async () => {
  const w = world(), id = w.google({ title:"Müll", date:"2026-03-12", time:"", dur:1440 }), sync = w.cal.get(id).sync;
  // Dieses Gerät kennt noch die alte Verknüpfung; das andere hat den Tag schon in den Termin „neu“ umgewandelt
  w.links["s@2026-03-11"] = { ev:id, sync, cal:G, base:K.fromTermin({ title:"Müll", date:"2026-03-11" }) };
  const claims = new Map([["neu", { gid:sync, by:"b", at:NOW }]]), api = { get:k=>claims.get(k), set:(k,gid)=>claims.set(k,{ gid, by:"a", at:NOW }), drop:k=>claims.delete(k), gids:()=>new Set([...claims.values()].map(c=>c.gid)) };
  await K.run({ bridge:w.bridge, calendars:w.calendars, target:w.target, shown:w.shown, links:w.links, now:w.now, days:365, claims:api, me:"a", entries:[{ id:"neu", type:"termin", ev:K.fromTermin({ title:"Müll", date:"2026-03-12" }) }], cb:{ save:async()=>{}, drop:()=>assert.fail(), apply:()=>assert.fail() } });
  assert.equal(w.cal.size, 1); assert.deepEqual(Object.keys(w.links), ["neu"]); assert.equal(w.links.neu.ev, id);
});
