/* Haus: Kosten nach Zeitraum, Kostenart und Zahlweise, Inventar, Ersatzteile, Wartung, Zählerstände und Vorhaben.
   Reine Rechenfunktionen ohne Oberfläche; Tests: npm test */
(function(root){
"use strict";
const TYPES = ["Kredit oder Miete","Strom","Heizung & Warmwasser","Wasser & Kanal","Müll & Gemeindeabgaben","Grundsteuer","Versicherung","Internet & Fernsehen","Reparatur & Wartung","Umbau & Ausstattung","Garten","Sonstiges"];
const MODES = { monat:["Monat",1], quartal:["Quartal",3], jahr:["Jahr",12] };
const RHYTHM = [[1,"Monatlich"],[3,"Vierteljährlich"],[6,"Halbjährlich"],[12,"Jährlich"]];
const sum = a => a.reduce((x,y)=>x+y,0);

// Monat, Quartal oder Jahr, in dem der Tag d liegt
function range(mode, d){
  const n = MODES[mode][1], y = d.getFullYear(), m = Math.floor(d.getMonth()/n)*n;
  return { from:new Date(y, m, 1), to:new Date(y, m+n, 0) };
}
function title(mode, d){
  return mode==="jahr" ? String(d.getFullYear()) : mode==="quartal" ? (Math.floor(d.getMonth()/3)+1)+". Quartal "+d.getFullYear() : d.toLocaleDateString("de-DE",{month:"long", year:"numeric"});
}
// payments: [{date, amount, type, src}] mit positiven Beträgen
function summary(payments, today){
  const types = new Map(), items = new Map();
  payments.forEach(p => {
    types.set(p.type, (types.get(p.type)||0) + p.amount);
    const i = items.get(p.src) || { src:p.src, type:p.type, count:0, amount:0 };
    i.count++; i.amount += p.amount; items.set(p.src, i);
  });
  const desc = (a,b) => b.amount-a.amount;
  return { total: sum(payments.map(p=>p.amount)), open: sum(payments.filter(p=>p.date>today).map(p=>p.amount)),
    types: [...types].map(([type,amount])=>({type,amount})).sort(desc), items: [...items.values()].sort(desc) };
}
// costs: [{amount, months, next, noStart, …}]; next = nächste Zahlung, null = es kommt keine mehr
function recurring(costs){
  const live = costs.filter(c => c.months && (c.next || c.noStart));
  const perMonth = sum(live.map(c=>c.amount/c.months));
  const groups = RHYTHM.map(([months,label]) => {
    const items = live.filter(c=>c.months===months).sort((a,b)=>b.amount-a.amount);
    return { months, label, items, total: sum(items.map(c=>c.amount)) };
  }).filter(g=>g.items.length);
  return { groups, month:perMonth, quarter:perMonth*3, year:perMonth*12 };
}
const ROOMS = ["Küche","Wohnzimmer","Schlafzimmer","Bad","Keller","Heizraum","Dachboden","Garage","Garten","Büro"];
const KINDS = ["Haustechnik","Haushaltsgerät","Elektronik","Möbel","Werkzeug","Gartengerät","Sport & Freizeit","Sonstiges"];
const PARTS = ["Filter","Leuchtmittel","Batterien","Dichtungen","Verschleißteile","Reinigung & Pflege","Schrauben & Kleinteile","Sicherungen & Elektrik"];
// Ersatzteil gehört auf die Einkaufsliste, wenn weniger da ist, als immer da sein soll
// oder als die nächste Wartung braucht (need)
const lacking = (t, need) => Math.max(0, Math.max(Number(t.min)||0, need||0) - (Number(t.stock)||0));

/* ---------- Wartung: { due, every, last, fix, parts:[{id,count}], log:[{date, was, parts}] } ---------- */
const Wdh = typeof module !== "undefined" && module.exports ? require("./wiederholung.js") : root.Wdh;
const LOG = 60; // so viele Einträge bleiben im Verlauf
// Teile, die in den nächsten 30 Tagen fällige Wartungen brauchen: Kennung → Stück
function needed(care, todayIso){
  const to = Wdh.add(todayIso, "30 tage"), out = new Map();
  care.filter(w => w.due && w.due<=to && !w.paused).forEach(w => (w.parts||[]).forEach(p => out.set(p.id, (out.get(p.id)||0) + (Number(p.count)||0))));
  return out;
}
/* Erledigt am Tag day. Der nächste Termin zählt ab diesem Tag, bei festem Rhythmus (fix) ab der bisherigen Fälligkeit.
   use: tatsächlich entnommene Teile. Wer eine ältere Wartung nachträgt, verschiebt den Termin nicht nach vorn. */
function careDone(w, day, use){
  const log = [{ date:day, was:w.due||"", parts:use||[] }, ...(w.log||[])].sort((a,b) => a.date<b.date ? 1 : a.date>b.date ? -1 : 0).slice(0, LOG);
  const last = log[0].date, x = { ...w, log, last };
  if (w.last && day<w.last) return x;
  if (!Wdh.read(w.every)) x.due = "";
  else if (w.fix && w.due) { const base = w.from||w.due; x.from = base; x.due = Wdh.next({ date:base, every:w.every }, Wdh.add(day>w.due ? day : w.due, "1 tage")); }
  else { x.due = Wdh.add(day, w.every); delete x.from; }
  return x;
}

/* ---------- Zählerstände: [{ date, value, swap }]; swap = Anfangsstand des neuen Zählers, wenn an diesem Tag getauscht wurde ---------- */
const METERS = { strom:["Strom","kWh"], wasser:["Wasser","m³"], gas:["Gas","m³"], waerme:["Heizung","kWh"], pv:["Photovoltaik","kWh"], sonst:["Sonstiges",""] };
// eingetippter Stand mit bis zu drei Nachkommastellen, "" wenn unlesbar; Punkt vor je drei Ziffern trennt Tausender
function reading(text){
  let s = String(text??"").replace(/[\s']/g,"");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g,"");
  s = s.replace(",",".");
  return /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s)*1000)/1000 : "";
}
const dayNo = s => { const [y,m,d] = s.split("-").map(Number); return Date.UTC(y,m-1,d)/86400000; };
const inOrder = list => list.filter(r => r.date && Number.isFinite(+r.value)).sort((a,b) => a.date<b.date ? -1 : a.date>b.date ? 1 : 0);
const start = r => r.swap===undefined || r.swap==="" ? +r.value : +r.swap;
// Abschnitte zwischen zwei Ablesungen
const steps = list => { const l = inOrder(list); return l.slice(1).map((b,i) => ({ from:l[i].date, to:b.date, days:dayNo(b.date)-dayNo(l[i].date), used:+b.value-start(l[i]) })).filter(s => s.days>0); };
/* Verbrauch vom Tag from bis zum Tag to, zwischen den Ablesungen gleichmäßig verteilt; null, wenn die Ablesungen den Zeitraum nicht abdecken */
function used(list, from, to){
  const s = steps(list), a = dayNo(from), b = dayNo(to);
  if (!s.length || b<=a || dayNo(s[0].from)>a || dayNo(s[s.length-1].to)<b) return null;
  return sum(s.map(x => { const l = Math.max(a, dayNo(x.from)), r = Math.min(b, dayNo(x.to)); return r>l ? x.used*(r-l)/x.days : 0; }));
}
/* Die letzten zwölf Monate bis zur jüngsten Ablesung gegen denselben Zeitraum ein Jahr davor;
   reichen die Ablesungen noch keine zwei Jahre zurück, der längste Zeitraum, den es in beiden Jahren gibt. */
function compare(list){
  const l = inOrder(list); if (l.length<2) return null;
  const to = l[l.length-1].date, back = s => Wdh.add(s, "1 jahre", -1), least = Wdh.add(l[0].date, "1 jahre");
  const from = back(to)<least ? least : back(to); if (from>=to) return null;
  const now = used(l, from, to), before = used(l, back(from), back(to));
  return now===null || before===null ? null : { from, to, now, before, change: before ? (now-before)/before : null };
}
// Verbrauch je Kalenderjahr; full = das Jahr ist ganz abgelesen
function years(list){
  const l = inOrder(list); if (l.length<2) return [];
  const a = l[0].date, b = l[l.length-1].date, out = [];
  for (let y = +a.slice(0,4); y<=+b.slice(0,4); y++) {
    const from = a>y+"-01-01" ? a : y+"-01-01", to = b<(y+1)+"-01-01" ? b : (y+1)+"-01-01";
    if (from<to) out.push({ year:y, used:used(l, from, to), full: from===y+"-01-01" && to===(y+1)+"-01-01" });
  }
  return out;
}
// Passt ein Stand zwischen seine Nachbarn? Liefert den Eintrag, dem er widerspricht
function clash(list, r){
  const l = inOrder(list.filter(x => x.id!==r.id)), before = l.filter(x => x.date<=r.date).pop(), after = l.find(x => x.date>r.date);
  if (before && +r.value<start(before)) return before;
  return after && +after.value<start(r) ? after : null;
}

/* ---------- Vorhaben: Budget gegen beauftragte Angebote und bezahlte Rechnungen ---------- */
const STATUS = { idee:"Idee", geplant:"Geplant", laeuft:"Läuft", fertig:"Fertig" };
function budget(v, offers, paid){
  const total = Number(v.budget)||0, ordered = sum(offers.filter(o => o.chosen).map(o => Number(o.amount)||0));
  return { total, ordered, paid, left: total ? total-paid : null, over: !!total && Math.max(paid, ordered)>total };
}
const TRADES = ["Installateur","Elektriker","Heizung & Lüftung","Rauchfangkehrer","Maler","Tischler","Dachdecker","Fliesenleger","Schlosser","Gärtner","Baumeister","Hausgeräte-Service","Sonstiges"];
// Nummer für einen tel:-Verweis, "" wenn keine Nummer drinsteht
const dial = s => { const t = String(s||"").replace(/\(0\)/g,"").replace(/[^\d+]/g,"").replace(/(?!^)\+/g,""); return /\d{3}/.test(t) ? t : ""; };
// Tage bis Garantieende (iso-Datum), null ohne Angabe, negativ wenn abgelaufen
function warranty(item, todayIso){ if (!item.warranty) return null; const u = s => { const [y,m,d] = s.split("-").map(Number); return Date.UTC(y,m-1,d); }; return Math.round((u(item.warranty)-u(todayIso))/86400000); }
function groupBy(items, key, none = "Ohne Raum"){ const m = new Map(); items.forEach(i => { const k = (i[key]||"").trim() || none; if (!m.has(k)) m.set(k, []); m.get(k).push(i); }); return [...m].sort((a,b) => (a[0]===none)-(b[0]===none) || a[0].localeCompare(b[0],"de")).map(([name,list]) => ({ name, list:list.sort((a,b)=>(a.name||"").localeCompare(b.name||"","de")), value:sum(list.map(i=>Number(i.price)||0)) })); }
const Haus = { needed, careDone, METERS, reading, inOrder, steps, used, compare, years, clash, STATUS, budget, TRADES, dial, ROOMS, KINDS, PARTS, lacking, warranty, groupBy, TYPES, MODES, range, title, summary, recurring };
if (typeof module !== "undefined" && module.exports) module.exports = Haus; else root.Haus = Haus;
})(typeof window !== "undefined" ? window : globalThis);
