/* Hauskosten: Zeiträume, Summen je Kostenart und regelmäßige Kosten nach Zahlweise.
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
const lacking = t => Math.max(0, (Number(t.min)||0) - (Number(t.stock)||0));
// Tage bis Garantieende (iso-Datum), null ohne Angabe, negativ wenn abgelaufen
function warranty(item, todayIso){ if (!item.warranty) return null; const u = s => { const [y,m,d] = s.split("-").map(Number); return Date.UTC(y,m-1,d); }; return Math.round((u(item.warranty)-u(todayIso))/86400000); }
function groupBy(items, key, none = "Ohne Raum"){ const m = new Map(); items.forEach(i => { const k = (i[key]||"").trim() || none; if (!m.has(k)) m.set(k, []); m.get(k).push(i); }); return [...m].sort((a,b) => (a[0]===none)-(b[0]===none) || a[0].localeCompare(b[0],"de")).map(([name,list]) => ({ name, list:list.sort((a,b)=>(a.name||"").localeCompare(b.name||"","de")), value:sum(list.map(i=>Number(i.price)||0)) })); }
const Haus = { ROOMS, KINDS, PARTS, lacking, warranty, groupBy, TYPES, MODES, range, title, summary, recurring };
if (typeof module !== "undefined" && module.exports) module.exports = Haus; else root.Haus = Haus;
})(typeof window !== "undefined" ? window : globalThis);
