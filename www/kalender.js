/* Abgleich mit dem Google Kalender auf dem Handy, ohne Oberfläche (Tests: npm test).
   Ein Termin wird für den Vergleich auf dieselben Felder gebracht, egal ob er aus der App oder dem Kalender kommt:
   { title, date:"2026-01-31", time:"08:30" oder "" (ganztägig), dur: Minuten, location, note } */
(function(root){
"use strict";
const DAY = 86400000;
const pad = n => String(n).padStart(2,"0");
const iso = d => d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const parts = s => s.split("-").map(Number);
const FIELDS = ["title","location","note"], WHEN = ["date","time","dur"];
const same = (a, b, keys) => keys.every(k => a[k] === b[k]);
const pick = (o, keys) => Object.fromEntries(keys.map(k => [k, o[k]]));

// Im Browser bearbeitete Google-Termine haben HTML in der Beschreibung
function plain(s){
  s = String(s||"").replace(/\r\n?/g,"\n");
  if (/<\/?[a-z][^>]*>/i.test(s)) s = s.replace(/<br\s*\/?>|<\/(p|div|li|ul|ol)>/gi,"\n").replace(/<[^>]+>/g,"")
    .replace(/&nbsp;/g," ").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,"&").replace(/\n{3,}/g,"\n\n");
  return s.trim();
}
function make({ title, date, time, dur, location, note }){
  return { title:plain(title), date, time:time||"", dur, location:plain(location), note:plain(note) };
}
function fromEvent(e){
  const b = new Date(e.begin), text = { title:e.title, location:e.location, note:e.note };
  if (e.allDay) return make({ ...text, date:b.toISOString().slice(0,10), time:"", dur:Math.max(1, Math.round((e.end-e.begin)/DAY))*1440 });
  // Dauer nach der Uhr gerechnet, damit die Zeitumstellung das Ende nicht verschiebt
  const x = new Date(e.end), wall = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes());
  return make({ ...text, date:iso(b), time:pad(b.getHours())+":"+pad(b.getMinutes()), dur:Math.max(0, Math.round((wall(x)-wall(b))/60000)) });
}
function span(v){
  const [y,m,d] = parts(v.date);
  if (!v.time) { const begin = Date.UTC(y,m-1,d); return { allDay:true, begin, end:begin+v.dur*60000 }; }
  const [hh,mm] = v.time.split(":").map(Number);
  return { allDay:false, begin:+new Date(y,m-1,d,hh,mm), end:+new Date(y,m-1,d,hh,mm+v.dur) };
}
function toEvent(v, keys){
  const out = {};
  FIELDS.forEach(k => { if (!keys || keys.includes(k)) out[k] = v[k]; });
  if (!keys || WHEN.some(k => keys.includes(k))) Object.assign(out, span(v));
  return out;
}

/* Google-Farbe (0xRRGGBB) auf die nächste Terminfarbe der App bringen; "" = Blau, die Grundfarbe */
const HUES = [[8,"rot"],[36,"orange"],[62,"gelb"],[163,"gruen"],[190,"tuerkis"],[250,""],[295,"violett"],[345,"pink"],[361,"rot"]]; // bis zu diesem Farbton
function colorName(rgb){
  if (typeof rgb !== "number") return "";
  const r = rgb>>16 & 255, g = rgb>>8 & 255, b = rgb & 255, max = Math.max(r,g,b), d = max - Math.min(r,g,b);
  if (d < 30) return "grau";
  const hue = ((max===r ? (g-b)/d : max===g ? (b-r)/d+2 : (r-g)/d+4) * 60 + 360) % 360;
  return HUES.find(x => hue < x[0])[1];
}
// Alle Termine einer Serie teilen sich eine Kennung, auch einzeln verschobene (Google hängt dort den Zeitpunkt an)
const seriesKey = e => e.sync ? e.sync.replace(/_\d{8}(T\d{6}Z)?$/, "") : "ev:"+e.id;

/* ---------- Einträge der App ---------- */
const mins = s => { const [a,b] = s.split(":").map(Number); return a*60+b; };
function fromTermin(t){
  let dur = t.dur;
  if (!t.time) { if (!dur || dur % 1440) dur = 1440; }
  else if (t.endTime) dur = ((mins(t.endTime)-mins(t.time)+1440) % 1440) || 60;
  else if (dur == null) dur = 60;
  return make({ title:t.title||"Termin", date:t.date, time:t.time, dur, location:t.location, note:t.note });
}
// Nur die geänderten Felder übernehmen; dur steht am Termin nur, wenn „Ende“ es nicht ausdrücken kann
function applyTermin(t, v, changed){
  const o = Object.assign({}, t);
  FIELDS.forEach(k => { if (changed.includes(k)) o[k] = v[k]; });
  if (WHEN.some(k => changed.includes(k))) {
    delete o.dur; o.date = v.date; o.time = v.time; o.endTime = "";
    if (!v.time) { if (v.dur !== 1440) o.dur = v.dur; }
    else if (v.dur > 0 && v.dur < 1440) { const e = (mins(v.time)+v.dur) % 1440; if (v.dur !== 60 || t.endTime) o.endTime = pad(Math.floor(e/60))+":"+pad(e%60); }
    else o.dur = v.dur;
  }
  return o;
}
const NOTE_PREFIX = { aufgabe:"Aufgabe: ", erinnerung:"Erinnerung: ", wartung:"Wartung: " };
function fromNotiz(n){
  return make({ title:NOTE_PREFIX[n.type]+(n.title||"(ohne Titel)"), date:n.due, time:n.dueTime, dur:n.dueTime ? (n.dur==null ? 60 : n.dur) : 1440, location:"", note:n.body });
}
function applyNotiz(n, v, changed){
  const o = Object.assign({}, n);
  if (changed.includes("title")) o.title = v.title.replace(/^(Aufgabe|Erinnerung):\s*/, "");
  if (changed.includes("note")) o.body = v.note;
  if (WHEN.some(k => changed.includes(k))) { o.due = v.date; o.dueTime = v.time; delete o.dur; if (v.time && v.dur !== 60) o.dur = v.dur; }
  return o;
}

/* Drei-Wege-Vergleich gegen den letzten gemeinsamen Stand. Auf beiden Seiten geändert: Die App gewinnt. */
function merge(base, app, google){
  const value = {};
  FIELDS.concat([WHEN]).forEach(f => { const keys = [].concat(f); Object.assign(value, pick(same(app, base, keys) ? google : app, keys)); });
  const diff = x => FIELDS.concat(WHEN).filter(k => value[k] !== x[k]);
  return { value, toApp:diff(app), toGoogle:diff(google) };
}

/* Ein Durchlauf des Abgleichs.
   entries: [{ id, type:"termin"|"notiz"|"vertrag", ev }] alles, was im Kalender stehen soll
            Ein wiederkehrender Termin kommt als mehrere Einträge mit of = Kennung der Serie, einer je Tag.
   links:   { [id]: { ev, sync, cal, base, off?, lost? } } wird direkt geändert
   cb:      apply(entry, value, changed) übernimmt eine Änderung aus Google, drop(entry, why) entfernt den Termin aus der App,
            save() sichert links. Liefert apply "ersetzt", gibt es den Eintrag nicht mehr
   claims:  für mehrere Geräte. get(id) → { gid, by, at } sagt, welches Gerät den Eintrag in Google angelegt hat und unter welcher Google-Kennung;
            set(id, gid) meldet das für dieses Gerät, drop(id) nimmt es zurück, gids() liefert alle Kennungen. me = Kennung dieses Geräts.
            Hat ihn ein anderes Gerät angelegt, wird er hier nur verknüpft und nie ein zweites Mal eingetragen. */
const HOLD = 3; // ab so vielen auf einmal verschwundenen Terminen wird erst gefragt
async function run({ bridge, calendars, target, shown, entries, links, cb, now, days, decision, claims, me }){
  const t0 = new Date(now); t0.setHours(0,0,0,0);
  const today = iso(t0), old = iso(new Date(t0.getFullYear(), t0.getMonth(), t0.getDate()-30));
  const usable = new Set(calendars.filter(c => c.synced).map(c => c.id));
  const byId = new Map(entries.map(e => [e.id, e]));
  const result = { held:[], dropped:[], events:[], waiting:0 };

  // 1. Verknüpfte Kalendereinträge holen. Zeilennummern können nach einem Neuaufbau neu vergeben sein, deshalb zählt die Google-Kennung.
  const claim = id => (claims && claims.get(id)) || null, fresh = new Set(); // fresh: hier neu anzulegen, auch wenn es schon eine Kennung gab
  const linkList = Object.values(links).filter(l => !l.off);
  const known = entries.map(e => { const c = claim(e.id), l = links[e.id]; return c && c.gid && !(l && l.sync===c.gid) ? c.gid : null; }).filter(Boolean);
  const moved = (id, l) => { const c = claim(id); return !!(c && c.gid && l.sync && c.gid!==l.sync && c.by!==me); }; // ein anderes Gerät hat ihn neu angelegt
  const got = linkList.length || known.length ? (await bridge.getEvents({ ids:linkList.map(l=>l.ev), syncIds:linkList.map(l=>l.sync).filter(Boolean).concat(known) })).events : [];
  const evById = new Map(got.map(e => [e.id, e])), evBySync = new Map(got.filter(e=>e.sync).map(e => [e.sync, e]));
  const find = l => {
    const e = evById.get(l.ev);
    if (e && e.cal === l.cal) {
      if (l.sync ? e.sync === l.sync : !e.sync) return e;
      if (!l.sync) { const g = fromEvent(e); if (FIELDS.concat("date").some(f => g[f] && g[f] === l.base[f])) return e; }
    }
    return (l.sync && evBySync.get(l.sync)) || null;
  };

  // 2. Bestand abgleichen
  const missing = [], create = [];
  for (const id of Object.keys(links)) {
    const l = links[id], entry = byId.get(id);
    if (l.off) { // in Google gelöschte Aufgabe oder Frist: bleibt weg, bis sie in der App geändert wird
      if (!entry || moved(id, l)) delete links[id];
      else if (!same(entry.ev, l.base, FIELDS.concat(WHEN))) { delete links[id]; fresh.add(id); }
      continue;
    }
    const e = find(l);
    if (!entry) {
      if (e && claims && l.sync && !claim(id) && claims.gids().has(l.sync)) { delete links[id]; continue; } // gehört jetzt zu einem anderen Eintrag
      if (e) { await bridge.removeEvent({ id:e.id }); delete links[id]; }
      else if (usable.has(l.cal)) delete links[id];
      if (!links[id] && claims) claims.drop(id);
      continue;
    }
    if (!e) {
      const changed = !same(entry.ev, l.base, FIELDS.concat(WHEN));
      if (!usable.has(l.cal)) { // Konto entfernt, Synchronisierung aus oder neues Handy: niemals als Löschung werten
        l.lost = l.lost || now;
        if (now - l.lost > 3*DAY && usable.has(target) && l.cal !== target) { fresh.add(id); delete links[id]; create.push(entry); } else { create.push(Object.assign({ matchOnly:true }, entry)); }
      }
      else if (moved(id, l)) delete links[id];
      else if (entry.type === "termin" && l.base.date < old) continue; // Google hält alte Termine nicht dauerhaft auf dem Handy vor
      else if (changed) { fresh.add(id); delete links[id]; create.push(entry); }
      else if (entry.type === "termin") missing.push(entry);
      else l.off = true;
      continue;
    }
    l.ev = e.id; l.cal = e.cal; if (e.sync) l.sync = e.sync; delete l.lost;
    if (claims && l.sync) { const c = claim(id); if (!c || (c.by===me && c.gid!==l.sync)) claims.set(id, l.sync); }
    if (e.recurring) { // wurde in Google zur Serie: ab jetzt führt Google ihn
      if (entry.type === "termin") { delete links[id]; result.dropped.push(entry); cb.drop(entry, "serie"); }
      continue;
    }
    const g = fromEvent(e);
    if (entry.type === "vertrag") { // Frist wird aus dem Vertrag berechnet, deshalb nur App → Google
      if (!same(entry.ev, l.base, FIELDS.concat(WHEN))) { await bridge.updateEvent({ id:e.id, ...toEvent(entry.ev) }); l.base = entry.ev; }
      continue;
    }
    const m = merge(l.base, entry.ev, g);
    if (m.toGoogle.length) await bridge.updateEvent({ id:e.id, ...toEvent(m.value, m.toGoogle) });
    l.base = m.value;
    // Ein einzelner Tag einer Serie wird dabei zu einem eigenen Termin, den die App selbst verknüpft
    if (m.toApp.length && cb.apply(entry, m.value, m.toApp) === "ersetzt") result.dropped.push(entry);
  }
  if (missing.length >= HOLD && !decision) result.held = missing;
  else missing.forEach(entry => {
    delete links[entry.id];
    if (decision === "keep") { fresh.add(entry.id); create.push(entry); } else { result.dropped.push(entry); cb.drop(entry, "geloescht"); }
  });
  await cb.save();

  // 3. Neue Einträge anlegen; steht derselbe schon im Kalender, wird er nur verknüpft
  entries.forEach(e => { if (!links[e.id] && !create.some(c => c.id===e.id) && !result.dropped.includes(e) && e.ev.date >= today) create.push(e); });
  const from = +t0, to = +new Date(t0.getFullYear(), t0.getMonth(), t0.getDate()+days);
  const ids = [...new Set([...shown, target])].filter(id => usable.has(id));
  let seen = ids.length ? (await bridge.listInstances({ from:from-DAY, to:to+DAY, calendarIds:ids.map(String) })).events : [];
  const linked = () => new Set(Object.values(links).filter(l=>!l.off).map(l=>l.ev));
  const taken = linked();
  for (const entry of create) {
    if (!usable.has(target)) { result.waiting++; continue; }
    const c = fresh.has(entry.id) ? null : claim(entry.id), own = c && c.gid && evBySync.get(c.gid), byId = own && !own.recurring && !taken.has(own.id) ? own : null;
    const match = byId || seen.find(e => e.cal===target && !e.recurring && !taken.has(e.id) && (g => g.title===entry.ev.title && (entry.type==="vertrag" || (g.date===entry.ev.date && g.time===entry.ev.time && (!entry.of || ["location","note"].every(k => entry.ev[k] || !g[k])))))(fromEvent(e)));
    if (!match && entry.matchOnly) { result.waiting++; continue; }
    // Ein anderes Gerät legt ihn an oder hat es getan: warten, bis Google ihn auch hier zeigt
    if (!match && c && c.by!==me && (c.gid || now-c.at < 3*DAY)) continue;
    let id, value = entry.ev, sync = match ? match.sync : "";
    if (match) {
      id = match.id;
      const g = fromEvent(match), fill = byId || entry.type==="vertrag" ? [] : ["location","note"].filter(k => !value[k] && g[k]);
      value = Object.assign({}, value, pick(g, fill)); // Ort und Notiz aus Google nicht mit leeren Feldern überschreiben
      const diff = FIELDS.concat(WHEN).filter(k => value[k] !== g[k]);
      if (diff.length) await bridge.updateEvent({ id, ...toEvent(value, diff) });
      if (fill.length) cb.apply(entry, value, fill);
      if (claims && !c) claims.set(entry.id, sync);
    } else {
      const made = await bridge.createEvent({ calendarId:target, ...toEvent(entry.ev) }); id = made.id; sync = made.sync||"";
      if (claims) claims.set(entry.id, sync);
    }
    links[entry.id] = { ev:id, sync, cal:match ? match.cal : target, base:value };
    taken.add(id);
    await cb.save();
  }

  // 4. Was nur in Google steht, zeigt die App direkt aus dem Kalender an
  const show = new Set(shown), mine = linked();
  const claimed = claims ? claims.gids() : new Set(); // Einträge der App, die ein anderes Gerät eingetragen hat
  const writable = new Set(calendars.filter(c => c.writable).map(c => c.id));
  result.events = seen.filter(e => show.has(e.cal) && !mine.has(e.id) && !claimed.has(e.sync)).map(e => {
    const v = fromEvent(e);
    return Object.assign({ key:e.id+"@"+e.begin, ev:e.id, begin:e.begin, end:e.end, cal:e.cal, color:e.color, series:seriesKey(e), recurring:e.recurring, editable:writable.has(e.cal) && !e.recurring && !e.guests, last:lastDay(v) }, v, { title:v.title||"(ohne Titel)" });
  }).filter(v => v.last >= today);
  return result;
}
// letzter Tag, an dem ein Termin noch läuft
function lastDay(v){
  const [y,m,d] = parts(v.date);
  return iso(new Date(y, m-1, d, 0, (v.time ? mins(v.time) : 0) + Math.max(0, v.dur-1)));
}

const api = { fromEvent, toEvent, fromTermin, applyTermin, fromNotiz, applyNotiz, merge, run, lastDay, span, plain, colorName };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Kalender = api;
})(this);
