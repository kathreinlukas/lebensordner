/* Anmeldung bei Google für die Laptop-App: OAuth 2.0 für Desktop-Apps mit PKCE und Rückkehr über 127.0.0.1.
   Zugangsdatei und Anmeldung bleiben im Hauptprozess, die Oberfläche bekommt sie nie zu sehen. */
const http = require("node:http"), crypto = require("node:crypto");
const DRIVE = "https://www.googleapis.com/auth/drive.file", CALENDAR = ["https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.calendarlist.readonly"];
const err = (code, message) => Object.assign(new Error(message), { code });

function parseKey(text){
  let k; try { k = JSON.parse(text); } catch(e){ k = null; }
  if (k && k.web) throw err("KEY", "Diese Zugangsdatei ist für eine Webseite. Wähle in der Anleitung den Typ „Desktop app“.");
  const i = k && k.installed;
  if (!i || !/\.apps\.googleusercontent\.com$/.test(i.client_id||"")) throw err("KEY", "Das ist keine Zugangsdatei von Google.");
  return { client_id:i.client_id, client_secret:i.client_secret||"" };
}
const page = (title, text) => `<!doctype html><html lang="de"><meta charset="utf-8"><title>Lebensordner</title><body style="font:18px system-ui;margin:15vh auto;max-width:26em;padding:0 1em"><h1 style="font-size:1.4em">${title}</h1><p>${text}</p>`;

/* secrets: {get(), set(v)} verschlüsselte Ablage; open(url) öffnet den Browser; ends: Adressen (im Test ersetzt) */
function create({ secrets, open, fetch, ends = {}, timeout = 300000 }){
  const AUTH = ends.auth || "https://accounts.google.com/o/oauth2/v2/auth", TOKEN = ends.token || "https://oauth2.googleapis.com/token", API = ends.api || "https://www.googleapis.com", REVOKE = ends.revoke || "https://oauth2.googleapis.com/revoke";
  let access = null, until = 0, running = null, cancel = null;
  async function exchange(params){
    const s = secrets.get(); let r;
    try { r = await fetch(TOKEN, { method:"POST", headers:{ "Content-Type":"application/x-www-form-urlencoded" }, body:new URLSearchParams({ client_id:s.key.client_id, client_secret:s.key.client_secret, ...params }).toString() }); }
    catch(e){ throw err("OFFLINE", "Keine Verbindung zu Google."); }
    const t = await r.json().catch(() => ({}));
    if (!r.ok) { if (t.error==="invalid_grant") { secrets.set({ key:s.key, wants:s.wants }); access = null; throw err("AUTH", "Die Anmeldung bei Google ist abgelaufen."); } throw err(r.status>=500 ? "OFFLINE" : "AUTH", t.error_description || t.error || "Google antwortet mit Fehler "+r.status+"."); }
    access = t.access_token; until = Date.now() + (t.expires_in||3600)*1000 - 60000;
    if (t.refresh_token) secrets.set({ key:s.key, wants:s.wants, refresh:t.refresh_token, scope:t.scope||"" });
    return access;
  }
  function token(){
    if (access && Date.now() < until) return Promise.resolve(access);
    const s = secrets.get(); if (!s.key || !s.refresh) return Promise.reject(err("AUTH", "Noch nicht bei Google angemeldet."));
    return running || (running = exchange({ grant_type:"refresh_token", refresh_token:s.refresh }).finally(() => { running = null; }));
  }
  const calendar = () => CALENDAR.every(x => (secrets.get().scope||"").split(" ").includes(x));
  // Der Kalender kommt erst dazu, wenn er gebraucht wird, und bleibt dann auch bei späteren Anmeldungen dabei
  async function signIn(o){
    if (!secrets.get().key) throw err("KEY", "Wähle zuerst die Zugangsdatei aus.");
    if (o && o.calendar) secrets.set({ ...secrets.get(), wants:true });
    const scope = [DRIVE].concat(secrets.get().wants ? CALENDAR : []).join(" ");
    if (cancel) cancel(); // neuer Versuch ersetzt einen offenen
    const verifier = crypto.randomBytes(48).toString("base64url"), state = crypto.randomBytes(24).toString("base64url");
    const server = http.createServer(); let timer;
    try {
      await new Promise((ok, no) => server.once("error", no).listen(0, "127.0.0.1", ok));
      const redirect = "http://127.0.0.1:"+server.address().port;
      const code = new Promise((ok, no) => {
        cancel = () => no(err("CANCELED", "Anmeldung abgebrochen.")); timer = setTimeout(cancel, timeout);
        server.on("request", (q, a) => {
          const u = new URL(q.url, redirect), send = (n, t, x) => { a.writeHead(n, { "Content-Type":"text/html; charset=utf-8", Connection:"close" }); a.end(page(t, x)); };
          if (u.pathname!=="/" || u.searchParams.get("state")!==state) return send(404, "Nicht gefunden", "");
          if (u.searchParams.get("code")) { send(200, "Angemeldet", "Du kannst dieses Fenster schließen und zum Lebensordner zurückkehren."); ok(u.searchParams.get("code")); }
          else { send(200, "Nicht angemeldet", "Die Anmeldung wurde abgebrochen. Du kannst es im Lebensordner noch einmal versuchen."); no(err(u.searchParams.get("error")==="access_denied" ? "CANCELED" : "AUTH", u.searchParams.get("error")||"Anmeldung fehlgeschlagen")); }
        });
      });
      code.catch(() => {});
      await open(AUTH+"?"+new URLSearchParams({ client_id:secrets.get().key.client_id, redirect_uri:redirect, response_type:"code", scope, access_type:"offline", prompt:"consent", state, code_challenge:crypto.createHash("sha256").update(verifier).digest("base64url"), code_challenge_method:"S256" }));
      await exchange({ grant_type:"authorization_code", code:await code, code_verifier:verifier, redirect_uri:redirect });
    } finally { clearTimeout(timer); cancel = null; server.close(); }
  }
  async function request(o, again){
    // nur Drive-Dateien und Kalendertermine, sonst nichts
    const drive = /^\/(upload\/)?drive\/v3\/files([/?]|$)/.test(o.path) && ["GET","POST","PATCH","PUT"].includes(o.method);
    const cal = (/^\/calendar\/v3\/users\/me\/calendarList\?/.test(o.path) && o.method==="GET") || (/^\/calendar\/v3\/calendars\/[^/?]+\/events([/?]|$)/.test(o.path) && ["GET","POST","PATCH","DELETE"].includes(o.method));
    if (!drive && !cal) throw err("HTTP", "Unzulässige Anfrage");
    const t = await token(); let r, body;
    try {
      r = await fetch(API+o.path, { method:o.method, headers:{ ...o.headers, Authorization:"Bearer "+t }, body:o.body ?? undefined });
      body = o.as==="bytes" ? new Uint8Array(await r.arrayBuffer()) : await r.text();
    } catch(e){ throw err("OFFLINE", "Keine Verbindung zu Google."); }
    if (r.status===401 && !again) { access = null; return request(o, true); }
    const loc = r.headers.get("location");
    return { status:r.status, body, location: loc && loc.startsWith(API) ? loc.slice(API.length) : null };
  }
  async function signOut(){
    const s = secrets.get(); secrets.set(s.key ? { key:s.key } : {}); access = null;
    if (s.refresh) await fetch(REVOKE, { method:"POST", headers:{ "Content-Type":"application/x-www-form-urlencoded" }, body:new URLSearchParams({ token:s.refresh }).toString() }).catch(() => {});
  }
  return { token, signIn, signOut, request, calendar, setKey(text){ secrets.set({ key:parseKey(text) }); access = null; }, ready:() => !!secrets.get().key };
}
module.exports = { create, parseKey };
