/* Google Kalender für die Laptop-App: dieselbe Schnittstelle wie der Kalenderspeicher auf dem Handy (CalendarStore.java),
   aber direkt über die Google Calendar API. Ohne Oberfläche; Tests: npm test
   request({ method, path, headers, body }) → { status, body }, die Anmeldung erledigt der Aufrufer. */
(function(root){
"use strict";
const BASE = "/calendar/v3/";
const COLORS = { 1:0x7986cb, 2:0x33b679, 3:0x8e24aa, 4:0xe67c73, 5:0xf6bf26, 6:0xf4511e, 7:0x039be5, 8:0x616161, 9:0x3f51b5, 10:0x0b8043, 11:0xd50000 };
const FIELDS = "id,status,summary,location,description,start,end,recurrence,recurringEventId,colorId,eventType,htmlLink,attendees(self,responseStatus),attendeesOmitted";
const enc = encodeURIComponent, day = ms => new Date(ms).toISOString().slice(0,10);
const at = t => t.date ? Date.parse(t.date+"T00:00:00Z") : Date.parse(t.dateTime); // Ganztägiges wie auf dem Handy in UTC
const split = id => { const i = id.lastIndexOf("|"); return [id.slice(0,i), id.slice(i+1)]; };
function fail(status, body){
  let e = {}; try { e = JSON.parse(body).error || {}; } catch(x){ /* keine Beschreibung */ }
  const why = JSON.stringify([e.errors, e.details, e.message]);
  if (status===403 && /accessNotConfigured|SERVICE_DISABLED/.test(why)) return Object.assign(new Error("Die Google Calendar API ist in deinem Google-Projekt noch nicht eingeschaltet."), { code:"API" });
  if (status===401 || (status===403 && /insufficient|SCOPE/i.test(why))) return Object.assign(new Error("Der App fehlt der Zugriff auf den Kalender. Melde dich neu an."), { denied:true });
  return new Error(status>=500 || status===429 || /[rR]ateLimit/.test(why) ? "Google Kalender ist gerade nicht erreichbar." : "Google Kalender antwortet mit Fehler "+status+".");
}

function create(request){
  const caches = new Map(); // je Kalender alle Termine, danach nur noch Änderungen (syncToken)
  let list = [], windows = new Map(), links = new Map();
  async function api(method, path, body, okay = []){
    const r = await request({ method, path:BASE+path, headers: body ? { "Content-Type":"application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
    if (r.status>=300 && !okay.includes(r.status)) throw fail(r.status, r.body);
    return { status:r.status, data: r.status<300 && r.body ? JSON.parse(r.body) : null };
  }
  function event(e, cal){
    const c = list.find(x => x.id===cal), begin = at(e.start), id = cal+"|"+e.id;
    if (e.htmlLink) links.set(id, e.htmlLink);
    return { id, sync:e.id, cal, title:e.summary||"", location:e.location||"", note:e.description||"", allDay:!!e.start.date, begin, end: e.end ? at(e.end) : begin,
      recurring: !!(e.recurrence || e.recurringEventId), color: COLORS[e.colorId] ?? (c && c.color),
      guests: (e.attendees||[]).length>1 || !!e.attendeesOmitted || !!(e.eventType && e.eventType!=="default") }; // besondere Termine wie Gmail oder Geburtstage ändert man bei Google
  }
  async function pages(cal, params, each){
    let page = "", last;
    do {
      const r = await api("GET", "calendars/"+enc(cal)+"/events?"+new URLSearchParams({ maxResults:"2500", fields:"nextPageToken,nextSyncToken,items("+FIELDS+")", ...params, ...(page ? { pageToken:page } : {}) }), null, [410]);
      if (r.status===410) return null;
      last = r.data; (last.items||[]).forEach(each); page = last.nextPageToken;
    } while (page);
    return last.nextSyncToken || "";
  }
  async function refresh(cal){
    let c = caches.get(cal);
    if (c && c.token) {
      const got = [], token = await pages(cal, { syncToken:c.token }, e => got.push(e));
      if (token !== null) { got.forEach(e => { if (e.status==="cancelled") c.events.delete(e.id); else c.events.set(e.id, e); }); c.token = token; if (got.length) windows.delete(cal); return c; }
    }
    c = { events:new Map(), token:"" }; c.token = await pages(cal, {}, e => { if (e.status!=="cancelled") c.events.set(e.id, e); }) || "";
    caches.set(cal, c); windows.delete(cal); return c;
  }
  function body(e){
    const out = {};
    if ("title" in e) out.summary = e.title; if ("location" in e) out.location = e.location; if ("note" in e) out.description = e.note;
    if ("begin" in e) {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone, t = ms => e.allDay ? { date:day(ms), dateTime:null, timeZone:null } : { date:null, dateTime:new Date(ms).toISOString(), timeZone };
      out.start = t(e.begin); out.end = t(e.end);
    }
    return out;
  }
  const changed = cal => { windows.delete(cal); };
  return {
    async listCalendars(){
      const out = []; let page = "";
      do { const { data } = await api("GET", "users/me/calendarList?"+new URLSearchParams({ maxResults:"250", ...(page ? { pageToken:page } : {}) })); out.push(...(data.items||[])); page = data.nextPageToken; } while (page);
      const me = (out.find(c => c.primary)||{}).id || "";
      list = out.filter(c => !c.deleted).map(c => ({ id:c.id, name:c.summaryOverride||c.summary||c.id, account:me, accountType:"com.google", owner:c.id, writable:c.accessRole==="owner" || c.accessRole==="writer", synced:true, visible:!!c.selected, color: /^#[0-9a-f]{6}$/i.test(c.backgroundColor||"") ? parseInt(c.backgroundColor.slice(1),16) : undefined }));
      return { calendars:list.map(c => ({ ...c })) };
    },
    async getEvents({ ids, syncIds }){
      const out = new Map(), want = new Set(ids), sync = new Set(syncIds);
      for (const c of list.filter(c => c.writable)) for (const e of (await refresh(c.id)).events.values()) if (want.has(c.id+"|"+e.id) || sync.has(e.id)) { const x = event(e, c.id); out.set(x.id, x); }
      return { events:[...out.values()] };
    },
    async listInstances({ from, to, calendarIds }){
      const out = [];
      for (const cal of calendarIds) {
        await refresh(cal);
        let w = windows.get(cal);
        if (!w || w.from!==from || w.to!==to) { // Serien löst Google selbst in einzelne Termine auf
          w = { from, to, events:[] };
          await pages(cal, { singleEvents:"true", timeMin:new Date(from).toISOString(), timeMax:new Date(to).toISOString() }, e => { if (e.status!=="cancelled" && e.eventType!=="workingLocation" && !(e.attendees||[]).some(a => a.self && a.responseStatus==="declined")) w.events.push(event(e, cal)); });
          windows.set(cal, w);
        }
        out.push(...w.events.map(e => ({ ...e })));
      }
      return { events:out.sort((a,b) => a.begin-b.begin) };
    },
    async createEvent({ calendarId, ...e }){
      // wie auf dem Handy ohne Erinnerung von Google: daran erinnert die App
      const { data } = await api("POST", "calendars/"+enc(calendarId)+"/events", { ...body(e), reminders:{ useDefault:false, overrides:[] } });
      changed(calendarId); if (data.htmlLink) links.set(calendarId+"|"+data.id, data.htmlLink);
      return { id:calendarId+"|"+data.id, sync:data.id };
    },
    async updateEvent({ id, ...e }){
      const [cal, ev] = split(id), r = await api("PATCH", "calendars/"+enc(cal)+"/events/"+enc(ev)+"?sendUpdates=none", body(e), [404,410]);
      changed(cal); return { ok:r.status<300 };
    },
    async removeEvent({ id }){
      const [cal, ev] = split(id), r = await api("DELETE", "calendars/"+enc(cal)+"/events/"+enc(ev)+"?sendUpdates=none", null, [404,410]);
      changed(cal); return { ok:r.status<300 };
    },
    linkOf: id => links.get(id) || null,
    reset(){ caches.clear(); windows = new Map(); links = new Map(); list = []; }
  };
}
if (typeof module !== "undefined" && module.exports) module.exports = { create }; else root.GoogleKalender = { create };
})(typeof window !== "undefined" ? window : globalThis);
