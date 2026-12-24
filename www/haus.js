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
const Haus = { TYPES, MODES, range, title, summary, recurring };
if (typeof module !== "undefined" && module.exports) module.exports = Haus; else root.Haus = Haus;
})(typeof window !== "undefined" ? window : globalThis);
