/* Nachbildung von Google für die Tests: Anmeldung mit PKCE und der Teil der Drive-Schnittstelle, den die App benutzt. */
const http = require("node:http"), crypto = require("node:crypto");
const KEY = { installed:{ client_id:"test.apps.googleusercontent.com", client_secret:"geheim" } };
async function start(){
  const g = { files:new Map(), codes:new Map(), access:new Set(), refresh:new Set(), n:1, down:false, log:[] };
  const pub = f => ({ id:f.id, name:f.name, mimeType:f.mimeType, createdTime:f.createdTime, parents:f.parents, ...(f.body ? { md5Checksum:crypto.createHash("md5").update(f.body).digest("hex") } : {}) });
  const uploads = new Map();
  const server = http.createServer(async (q, a) => {
    const u = new URL(q.url, "http://x"), chunks = []; for await (const c of q) chunks.push(c); const body = Buffer.concat(chunks);
    const send = (n, v, h={}) => { a.writeHead(n, { "Content-Type":"application/json", ...h }); a.end(Buffer.isBuffer(v) ? v : JSON.stringify(v)); };
    if (g.down) return q.socket.destroy();
    if (u.pathname==="/auth") { const code = crypto.randomUUID(); g.codes.set(code, u.searchParams); a.writeHead(302, { Location:u.searchParams.get("redirect_uri")+"/?"+new URLSearchParams({ code, state:u.searchParams.get("state") }) }); return a.end(); }
    if (u.pathname==="/token") {
      const p = new URLSearchParams(String(body)), ok = extra => { const t = "a"+g.n++; g.access.add(t); send(200, { access_token:t, expires_in:3600, ...extra }); };
      if (p.get("client_secret")!=="geheim") return send(401, { error:"invalid_client" });
      if (p.get("grant_type")==="refresh_token") return g.refresh.has(p.get("refresh_token")) ? ok({}) : send(400, { error:"invalid_grant" });
      const c = g.codes.get(p.get("code")); g.codes.delete(p.get("code"));
      if (!c || c.get("redirect_uri")!==p.get("redirect_uri") || crypto.createHash("sha256").update(p.get("code_verifier")).digest("base64url")!==c.get("code_challenge")) return send(400, { error:"invalid_request" });
      const r = "r"+g.n++; g.refresh.add(r); return ok({ refresh_token:r });
    }
    if (u.pathname==="/revoke") { g.refresh.delete(new URLSearchParams(String(body)).get("token")); return send(200, {}); }
    if (!g.access.has((q.headers.authorization||"").replace("Bearer ", ""))) return send(401, { error:{ code:401 } });
    g.log.push(q.method+" "+u.pathname);
    const id = u.pathname.split("/").pop(), create = meta => { const f = { ...meta, id:"f"+g.n++, createdTime:new Date().toISOString() }; g.files.set(f.id, f); return f; };
    if (u.pathname.startsWith("/upload/")) {
      if (q.method==="PUT") { const up = uploads.get(u.searchParams.get("upload_id")), f = up.id ? g.files.get(up.id) : create(up.meta); f.body = body; return send(200, pub(f)); }
      const key = "u"+g.n++; uploads.set(key, { id: q.method==="PATCH" ? id : null, meta:JSON.parse(String(body)) });
      return send(200, {}, { Location:(g.publicApi||g.url)+"/upload/drive/v3/files?uploadType=resumable&upload_id="+key });
    }
    if (q.method==="POST") return send(200, pub(create(JSON.parse(String(body)))));
    if (q.method==="PATCH") { if (JSON.parse(String(body)).trashed) g.files.delete(id); return send(200, { id }); }
    if (u.searchParams.get("alt")==="media") return send(200, g.files.get(id).body);
    send(200, { files:[...g.files.values()].map(pub) });
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  g.url = "http://127.0.0.1:"+server.address().port; g.server = server;
  g.ends = { auth:g.url+"/auth", token:g.url+"/token", api:g.url, revoke:g.url+"/revoke" };
  g.stop = () => { server.closeAllConnections(); server.close(); };
  g.names = () => [...g.files.values()].map(f => f.name).sort();
  return g;
}
module.exports = { start, KEY };
