process.env.TZ = "Europe/Vienna";
const test = require("node:test"), assert = require("node:assert/strict");
const K = require("../www/kalender.js"), G = require("../www/google-kalender.js"), Google = require("../laptop/test/google.js");
const NOW = +new Date(2026, 2, 10, 12), DAY = 86400000;
const arzt = { id:"a", kind:"termin", title:"Zahnarzt", date:"2026-03-20", time:"08:30", endTime:"09:15", location:"Wien", note:"Karte" };

// Handy-Kalender: eigener Speicher, der erst mit pull/push zu Google abgleicht
function android(g){
  const rows = new Map(); let n = 1;
  const row = (e, r) => Object.assign(r, { sync:e.id, title:e.summary||"", location:e.location||"", note:e.description||"", allDay:!!e.start.date, begin:Date.parse(e.start.date||e.start.dateTime), end:Date.parse(e.end.date||e.end.dateTime), recurring:!!e.recurrence, guests:false, cal:7 });
  const toG = r => ({ summary:r.title, location:r.location, description:r.note, start:{ dateTime:new Date(r.begin).toISOString() }, end:{ dateTime:new Date(r.end).toISOString() } });
  return { rows,
    sync(){
      for (const r of rows.values()) { if (r.dead) { if (r.sync) g.put(r.sync, { status:"cancelled" }); rows.delete(r.id); } else if (r.dirty) { if (!r.sync) r.sync = "h"+r.id; g.put(r.sync, toG(r)); r.dirty = false; } }
      for (const e of g.events.values()) { const r = [...rows.values()].find(x => x.sync===e.id); if (e.status==="cancelled") { if (r) rows.delete(r.id); } else if (r) row(e, r); else { const id = String(n++); rows.set(id, row(e, { id })); } }
    },
    calendars:[{ id:7, synced:true, writable:true }], target:7,
    bridge:{ getEvents:async({ids,syncIds}) => ({ events:[...rows.values()].filter(r => !r.dead && (ids.includes(r.id) || (r.sync && syncIds.includes(r.sync)))).map(r => ({...r})) }), listInstances:async() => ({ events:[...rows.values()].filter(r => !r.dead).map(r => ({...r})) }),
      createEvent:async({calendarId, ...e}) => { const id = String(n++); rows.set(id, { sync:"", title:"", location:"", note:"", recurring:false, guests:false, ...e, id, cal:7, dirty:true }); return { id }; },
      updateEvent:async({id, ...e}) => { Object.assign(rows.get(id), e, { dirty:true }); return { ok:true }; }, removeEvent:async({id}) => { rows.get(id).dead = true; return { ok:true }; } } };
}
function device(me, shared, side){
  const d = { me, links:{}, items:shared.items, writes:0 };
  const claims = { get:id => shared.claims.get(id), set:(id, gid) => { d.writes++; shared.claims.set(id, { gid:gid||"", by:me, at:shared.now }); }, drop:id => shared.claims.delete(id), gids:() => new Set([...shared.claims.values()].map(c => c.gid).filter(Boolean)) };
  d.sync = async () => { const s = side(); const calendars = s.calendars || (await s.bridge.listCalendars()).calendars;
    return K.run({ bridge:s.bridge, calendars, target:s.target || calendars[0].id, shown:calendars.map(c => c.id), links:d.links, claims, me, now:shared.now, days:365,
      entries:[...shared.items.values()].map(x => ({ id:x.id, type:x.kind, ev:x.kind==="termin" ? K.fromTermin(x) : K.fromNotiz(x) })),
      cb:{ save:async()=>{}, drop:e => shared.items.delete(e.id), apply:(e,v,c) => { const x = shared.items.get(e.id); shared.items.set(e.id, (x.kind==="termin" ? K.applyTermin : K.applyNotiz)(x, v, c)); } } }); };
  return d;
}
// Handy und Laptop teilen sich die Einträge (Drive-Abgleich) und schreiben in denselben Google Kalender
async function pair(t){
  const g = await Google.start(); t.after(() => g.stop()); g.access.add("t");
  const web = G.create(async o => { const r = await fetch(g.url+o.path, { method:o.method, headers:{ ...o.headers, authorization:"Bearer t" }, body:o.body }); return { status:r.status, body:await r.text() }; });
  const shared = { items:new Map(), claims:new Map(), now:NOW }, phone = android(g);
  return { g, web, shared, phone, H:device("handy", shared, () => phone), L:device("laptop", shared, () => ({ bridge:web })) };
}

test("Laptop schreibt direkt in Google: anlegen, ändern, ganztägig, löschen", async t => {
  const { g, shared, L } = await pair(t); shared.items.set("a", arzt); await L.sync();
  const [e] = g.events.values(); assert.equal(e.summary, "Zahnarzt"); assert.equal(Date.parse(e.start.dateTime), +new Date(2026,2,20,8,30)); assert.deepEqual(e.reminders, { useDefault:false, overrides:[] });
  const rev = g.rev; await L.sync(); await L.sync(); assert.equal(g.rev, rev);
  shared.items.set("a", { ...arzt, time:"", endTime:"" }); await L.sync(); assert.deepEqual([g.events.get(e.id).start, g.events.get(e.id).end], [{ date:"2026-03-20" }, { date:"2026-03-21" }]);
  g.put(e.id, { summary:"Zahnarzt Graz", start:{ dateTime:"2026-03-21T10:00:00+01:00" }, end:{ dateTime:"2026-03-21T11:30:00+01:00" } }); await L.sync();
  const x = shared.items.get("a"); assert.deepEqual([x.title,x.date,x.time,x.endTime], ["Zahnarzt Graz","2026-03-21","10:00","11:30"]);
  shared.items.delete("a"); await L.sync(); assert.deepEqual(g.titles(), []); assert.equal(shared.claims.size, 0);
});
test("Termine aus Google erscheinen am Laptop, Serien und besondere nicht bearbeitbar", async t => {
  const { g, L } = await pair(t), z = (s, x) => ({ summary:s, start:{ dateTime:"2026-03-12T18:00:00+01:00" }, end:{ dateTime:"2026-03-12T19:00:00+01:00" }, ...x });
  g.put("k", z("Kaffee", { colorId:"10" })); g.put("y", z("Yoga", { recurrence:["RRULE:FREQ=WEEKLY"] })); g.put("m", z("Flug", { eventType:"fromGmail" })); g.put("w", z("Büro", { eventType:"workingLocation" })); g.put("n", z("Absage", { attendees:[{ self:true, responseStatus:"declined" }] }));
  const r = await L.sync(); assert.deepEqual(r.events.map(e => [e.title,e.editable,e.series,e.color]).sort(), [["Flug",false,"m",0x039be5],["Kaffee",true,"k",0x0b8043],["Yoga",false,"y",0x039be5]]);
  g.put("k", { status:"cancelled" }); assert.deepEqual((await L.sync()).events.map(e => e.title).sort(), ["Flug","Yoga"]);
});
test("Zwei Geräte, ein Kalender: vom Laptop angelegt, am Handy nie doppelt", async t => {
  const { g, shared, phone, H, L } = await pair(t); shared.items.set("a", arzt); await L.sync();
  let r = await H.sync(); phone.sync(); assert.deepEqual(g.titles(), ["Zahnarzt"]); // Handy kennt den Google-Termin noch nicht und wartet
  await H.sync(); assert.ok(H.links.a); phone.sync(); assert.deepEqual(g.titles(), ["Zahnarzt"]);
  shared.items.set("a", { ...arzt, title:"Zahnarzt neu" }); await H.sync(); phone.sync(); await L.sync(); assert.deepEqual(g.titles(), ["Zahnarzt neu"]);
  shared.items.delete("a"); await H.sync(); await L.sync(); phone.sync(); assert.deepEqual(g.titles(), []); assert.deepEqual([H.links, L.links], [{}, {}]);
});
test("Zwei Geräte: vom Handy angelegt, am Laptop schon umbenannt, bevor Google ihn kennt", async t => {
  const { g, shared, phone, H, L } = await pair(t); shared.items.set("a", arzt); await H.sync();
  shared.items.set("a", { ...arzt, title:"Zahnarzt Dr. A" }); await L.sync(); assert.deepEqual(g.titles(), []);
  phone.sync(); const r = await H.sync(); phone.sync(); await L.sync(); assert.deepEqual(g.titles(), ["Zahnarzt Dr. A"]); assert.ok(L.links.a); assert.equal(r.events.length, 0);
  const rev = g.rev, w = H.writes+L.writes; for (const d of [H, L, H, L]) await d.sync(); phone.sync(); assert.equal(g.rev, rev); assert.equal(H.writes+L.writes, w);
});
test("Zwei Geräte: Bestand vom Handy wird am Laptop verknüpft; meldet sich das Handy nie, trägt der Laptop nach drei Tagen ein", async t => {
  const { g, shared, phone, H, L } = await pair(t); shared.items.set("a", arzt); await H.sync(); shared.claims.clear(); phone.sync(); await L.sync(); assert.deepEqual(g.titles(), ["Zahnarzt"]); assert.ok(L.links.a);
  shared.items.set("b", { ...arzt, id:"b", title:"Friseur" }); shared.claims.set("b", { gid:"", by:"handy", at:NOW }); await L.sync(); assert.deepEqual(g.titles(), ["Zahnarzt"]);
  shared.now += 4*DAY; await L.sync(); assert.deepEqual(g.titles(), ["Friseur","Zahnarzt"]);
});
test("Zwei Geräte: Aufgabe in Google gelöscht bleibt weg, nach Änderung genau einmal neu", async t => {
  const { g, shared, phone, H, L } = await pair(t); shared.items.set("n", { id:"n", kind:"notiz", type:"aufgabe", title:"Filter", due:"2026-03-15", dueTime:"10:00" });
  const all = async () => { for (let i = 0; i < 3; i++) { await L.sync(); await H.sync(); phone.sync(); } };
  await all(); assert.deepEqual(g.titles(), ["Aufgabe: Filter"]);
  g.put([...g.events.keys()][0], { status:"cancelled" }); phone.sync(); await all(); assert.deepEqual(g.titles(), []); assert.equal(shared.items.size, 1);
  shared.items.set("n", { ...shared.items.get("n"), due:"2026-03-25" }); await all(); assert.deepEqual(g.titles(), ["Aufgabe: Filter"]);
});
test("Fehler von Google: verständlich, abgelaufener Stand wird neu geladen", async t => {
  const err = (status, body) => G.create(async () => ({ status, body:JSON.stringify(body) })).listCalendars();
  await assert.rejects(err(403, { error:{ errors:[{ reason:"accessNotConfigured" }] } }), /noch nicht eingeschaltet/);
  await assert.rejects(err(403, { error:{ message:"Request had insufficient authentication scopes." } }), e => e.denied);
  await assert.rejects(err(503, {}), /nicht erreichbar/);
  const { g, shared, L } = await pair(t); shared.items.set("a", arzt); await L.sync(); const rev = g.rev; g.rev = "alt"; await L.sync(); g.rev = rev; await L.sync(); assert.equal(shared.items.size, 1); assert.deepEqual(g.titles(), ["Zahnarzt"]);
});
