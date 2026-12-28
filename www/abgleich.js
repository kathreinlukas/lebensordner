/* Abgleich zwischen Handy und Laptop über Google Drive, ohne Oberfläche; Tests: npm test
   Jedes Gerät schreibt nur seine eigene Datei „lebensordner-daten-<gerät>.json“ mit allen Einträgen und liest die der anderen.
   Je Eintrag gilt der neuere Stand (updated), Gelöschtes steht mit Zeitpunkt in gone. Haben beide Geräte denselben Eintrag
   geändert, ohne voneinander zu wissen, bleibt der unterlegene Stand als Eintrag der Art „konflikt“ erhalten. */
(function(root){
"use strict";
const DATA = /^lebensordner-daten-(.+)\.json$/, SNAP = /^sicherung-(\d{4}-\d\d-\d\d)\.json$/, DOC = /^([a-z0-9]{10,})_/;
const FOLDER = "Lebensordner", FOLDER_MIME = "application/vnd.google-apps.folder", KEEP = 30;

const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v==="object" ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k]!==undefined).map(k => [k, sorted(v[k])])) : v;
const canon = v => JSON.stringify(sorted(v));
const same = (a,b) => canon({ ...a, updated:0, created:0 }) === canon({ ...b, updated:0, created:0 });
function hash(s){ // cyrb53
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i=0;i<s.length;i++){ const c = s.charCodeAt(i); a = Math.imul(a^c, 2654435761); b = Math.imul(b^c, 1597334677); }
  a = Math.imul(a^(a>>>16), 2246822507) ^ Math.imul(b^(b>>>13), 3266489909); b = Math.imul(b^(b>>>16), 2246822507) ^ Math.imul(a^(a>>>13), 3266489909);
  return (4294967296*(2097151&b)+(a>>>0)).toString(36);
}

/* st: Zustand dieses Geräts
   me = Kennung, rev = Nummer der zuletzt geschriebenen Fassung, gone = {id: Zeitpunkt}, dirty = {id: erste Fassung mit der hiesigen Änderung},
   heads = {Datei: gelesener Stand}, base = {Datei: {id: updated}}, sent = Prüfsumme der eigenen Datei, hash = deren Inhalt,
   loose = {Unterlage in Drive: seit wann kein Eintrag mehr auf sie verweist} */
const fresh = me => ({ me, on:false, rev:0, gone:{}, dirty:{}, heads:{}, base:{}, seen:{}, sent:null, hash:null, last:0 });
// Zeitstempel für eine Änderung: immer neuer als der bisherige Stand, auch wenn die Uhren der Geräte abweichen
function stamp(st, id, prev, now){
  const t = Math.max(now, ((prev && prev.updated)||0)+1, (st.gone[id]||0)+1);
  delete st.gone[id]; touch(st, id); return t;
}
function touch(st, id){ if (st.on && !st.dirty[id]) st.dirty[id] = st.rev+1; }
function drop(st, id, prev, now){ st.gone[id] = Math.max(now, ((prev && prev.updated)||0)+1); touch(st, id); }

function merge(st, items, file, r){
  const own = r.device===st.me, base = own ? null : st.base[file], known = (!own && r.seen && r.seen[st.me]) || 0;
  let changed = false;
  const unseen = id => !own && st.dirty[id] && st.dirty[id] > known;   // das andere Gerät kannte unsere Änderung nicht
  const isNew = x => !!base && base[x.id] !== (x.updated||0);          // und wir seine nicht
  const lost = x => { if (x.kind==="konflikt" || x.kind==="gcal") return; const id = "konflikt-"+x.id+"-"+(x.updated||0);
    if (!items.has(id) && !st.gone[id]) { items.set(id, { id, kind:"konflikt", of:x.id, item:x, created:x.updated||0, updated:x.updated||0 }); changed = true; } };
  const seen = {};
  for (const x of r.items || []) {
    if (!x || !x.id) continue;
    seen[x.id] = x.updated||0;
    const cur = items.get(x.id), g = st.gone[x.id];
    if (g !== undefined && !cur) {
      if (g >= (x.updated||0)) { if (unseen(x.id) && isNew(x)) lost(x); continue; }
      delete st.gone[x.id]; items.set(x.id, x); changed = true; continue;
    }
    if (!cur) { items.set(x.id, x); changed = true; continue; }
    const a = cur.updated||0, b = x.updated||0, cs = canon(cur), xs = canon(x);
    if (cs === xs) continue;
    const clash = unseen(x.id) && isNew(x) && !same(cur, x);
    if (b > a || (b === a && xs > cs)) { if (clash) lost(cur); items.set(x.id, x); delete st.dirty[x.id]; changed = true; }
    else if (clash) lost(x);
  }
  for (const id in r.gone || {}) {
    const t = r.gone[id], cur = items.get(id);
    if (cur && (cur.updated||0) > t) continue;
    if (cur) { if (unseen(id)) lost(cur); items.delete(id); delete st.dirty[id]; changed = true; }
    if (!(st.gone[id] >= t)) st.gone[id] = t;
  }
  if (own) st.rev = Math.max(st.rev, r.rev||0);
  else {
    st.base[file] = seen; st.seen[r.device] = Math.max(st.seen[r.device]||0, r.rev||0);
    for (const id in st.dirty) if (st.dirty[id] <= known) delete st.dirty[id];
  }
  return changed;
}

const docsOf = items => { const m = new Map(); for (const x of items.values()) for (const d of ((x.kind==="konflikt" ? x.item : x) || {}).docs || []) if (d && d.id && d.path) m.set(d.id, d); return m; };
const content = (items, gone) => ({ items:[...items.values()].sort((a,b) => a.id<b.id ? -1 : 1), gone });

/* Ein Durchlauf. drive: siehe client(). items() liefert die aktuelle Map der App; hold() = true, solange nichts verändert werden darf;
   persist() speichert Einträge und danach st. docs: {list(), read(doc), write(doc, bytes), remove(path)} */
async function run({ drive, st, items, docs, hold, persist, name, now = Date.now, today }){
  const list = (await drive.list()).sort((a,b) => String(a.createdTime).localeCompare(String(b.createdTime)));
  const data = list.filter(f => DATA.test(f.name)), mineName = "lebensordner-daten-"+st.me+".json";
  const own = data.find(f => f.name===mineName), reads = [];
  for (const f of data) {
    if (f===own ? f.md5Checksum===st.sent : f.md5Checksum===st.heads[f.id]) continue;
    let r = null; try { r = JSON.parse(await drive.read(f.id, "text")); } catch(e){ if (!(e instanceof SyntaxError)) throw e; }
    if (r && r.app==="Lebensordner" && r.version > 3) throw Object.assign(new Error("Das andere Gerät hat eine neuere Version der App. Installiere hier das Update."), { code:"VERSION" });
    if (r && r.app==="Lebensordner" && Array.isArray(r.items)) reads.push([f, r]);
  }
  if (hold()) return { held:true };
  // ab hier bis persist() ohne Unterbrechung, damit keine Eingabe dazwischenkommt
  const map = items(), before = docsOf(map); let changed = false;
  for (const [f, r] of reads) { if (merge(st, map, f.id, r)) changed = true; if (f!==own) st.heads[f.id] = f.md5Checksum; }
  if (reads.length) await persist(changed);

  let folder = list.find(f => f.mimeType===FOLDER_MIME && f.name===FOLDER);
  if (!folder) folder = await drive.create({ name:FOLDER, mimeType:FOLDER_MIME });
  const c = content(items(), st.gone), h = hash(canon(c));
  if (!own || h!==st.hash || reads.some(x => x[0]===own)) {
    st.rev++;
    const body = JSON.stringify({ app:"Lebensordner", version:3, device:st.me, name, rev:st.rev, seen:st.seen, savedAt:new Date(now()).toISOString(), ...c });
    await persist(false); // Fassungsnummer steht fest, bevor sie in Drive landet
    const f = own ? await drive.update(own.id, body, "application/json") : await drive.create({ name:mineName, mimeType:"application/json", parents:[folder.id] }, body);
    st.sent = f.md5Checksum; st.hash = h; await persist(false);
  }

  // Unterlagen: fehlende hochladen und holen. Verweise stehen immer schon in der Datendatei, bevor die Datei selbst kommt.
  const refs = docsOf(items()), there = new Map(); let open = 0, files = 0;
  for (const f of list) { const m = DOC.exec(f.name); if (m && !there.has(m[1])) there.set(m[1], f); }
  for (const [id, d] of refs) {
    const local = await docs.exists(d), f = there.get(id);
    if (local === !!f) { if (!local) open++; continue; }
    try {
      if (local) await drive.create({ name:id+"_"+d.name, mimeType:d.type||"application/pdf", parents:[folder.id] }, await docs.read(d));
      else await docs.write(d, await drive.read(f.id, "bytes"));
      files++;
    } catch(e){ if (e && (e.code==="AUTH" || e.code==="OFFLINE" || e.code==="FULL")) throw e; open++; console.error(e); }
  }
  for (const [id, d] of before) if (!docsOf(items()).has(id)) await docs.remove(d);

  // eine Sicherungskopie am Tag, die letzten 30 bleiben
  const snaps = list.filter(f => SNAP.test(f.name)).sort((a,b) => b.name.localeCompare(a.name)), snap = "sicherung-"+today+".json";
  if (items().size && !snaps.some(f => f.name===snap)) await drive.create({ name:snap, mimeType:"application/json", parents:[folder.id] }, JSON.stringify({ app:"Lebensordner", version:3, exportedAt:new Date(now()).toISOString(), items:content(items(), {}).items }));
  for (const f of snaps.slice(KEEP)) await drive.trash(f.id);
  // Dateien ohne Eintrag bleiben, solange eine der Sicherungskopien sie noch brauchen könnte
  const used = docsOf(items()), loose = {}, oldest = snaps.length >= KEEP ? Date.parse(SNAP.exec(snaps[KEEP-1].name)[1]) : 0;
  for (const [id, f] of there) if (!used.has(id)) { const since = (st.loose||{})[id] || now(); if (since < oldest) await drive.trash(f.id); else loose[id] = since; }
  st.loose = loose;

  st.last = now(); await persist(false);
  return { changed, files, open, devices: data.length + (own ? 0 : 1) };
}

/* Google Drive. request({method, path, headers, body, as}) → {status, body, location}; as: "text" | "bytes" */
const FIELDS = "id,name,mimeType,md5Checksum,createdTime,parents";
function client(request){
  async function call(o){
    let r; try { r = await request(o); } catch(e){ if (e && e.code) throw e; throw Object.assign(new Error("Keine Verbindung zu Google Drive."), { code:"OFFLINE" }); }
    if (r.status >= 200 && r.status < 300) return r;
    const text = typeof r.body==="string" ? r.body : new TextDecoder().decode(r.body||new Uint8Array());
    if (r.status===401) throw Object.assign(new Error("Die Anmeldung bei Google ist abgelaufen."), { code:"AUTH" });
    if (/storageQuotaExceeded/.test(text)) throw Object.assign(new Error("Dein Google-Speicher ist voll."), { code:"FULL" });
    if (/accessNotConfigured|SERVICE_DISABLED/.test(text)) throw Object.assign(new Error("Google Drive ist im Google-Projekt noch nicht eingeschaltet (Schritt 3 der Anleitung)."), { code:"API" });
    throw Object.assign(new Error("Google Drive antwortet mit Fehler "+r.status+"."), { code:"HTTP", status:r.status });
  }
  const json = async o => JSON.parse((await call({ ...o, as:"text" })).body);
  const J = { "Content-Type":"application/json; charset=UTF-8" }, enc = s => typeof s==="string" ? new TextEncoder().encode(s) : s;
  async function send(id, meta, body, type){
    const start = await call({ method: id ? "PATCH" : "POST", path:"/upload/drive/v3/files"+(id ? "/"+id : "")+"?uploadType=resumable&fields="+FIELDS, headers:{ ...J, "X-Upload-Content-Type":type }, body:JSON.stringify(meta), as:"text" });
    if (!start.location) throw Object.assign(new Error("Google Drive hat das Hochladen nicht angenommen."), { code:"HTTP" });
    return json({ method:"PUT", path:start.location.replace(/^https:\/\/www\.googleapis\.com/, ""), headers:{ "Content-Type":type }, body:enc(body) });
  }
  return {
    async list(){
      const out = []; let page = "";
      do {
        const r = await json({ method:"GET", path:"/drive/v3/files?q="+encodeURIComponent("trashed=false")+"&spaces=drive&pageSize=1000&fields=nextPageToken,files("+FIELDS+")"+(page ? "&pageToken="+encodeURIComponent(page) : "") });
        out.push(...r.files); page = r.nextPageToken;
      } while (page);
      return out;
    },
    async read(id, as){ return (await call({ method:"GET", path:"/drive/v3/files/"+id+"?alt=media", as })).body; },
    create(meta, body){ return body===undefined ? json({ method:"POST", path:"/drive/v3/files?fields="+FIELDS, headers:J, body:JSON.stringify(meta) }) : send(null, meta, body, meta.mimeType); },
    update(id, body, type){ return send(id, {}, body, type); },
    async trash(id){ await call({ method:"PATCH", path:"/drive/v3/files/"+id+"?fields=id", headers:J, body:'{"trashed":true}', as:"text" }); }
  };
}
const Abgleich = { fresh, stamp, touch, drop, merge, run, client, canon, same, hash };
if (typeof module !== "undefined" && module.exports) module.exports = Abgleich; else root.Abgleich = Abgleich;
})(typeof window !== "undefined" ? window : globalThis);
