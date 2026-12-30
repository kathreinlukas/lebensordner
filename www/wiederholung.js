/* Wiederholungen: „alle 2 Wochen“ für Termine, Aufgaben und Wartung. Reine Funktionen ohne Oberfläche; Tests: npm test
   Ein Abstand ist ein Text wie "2 wochen" (Einheiten: tage, wochen, monate, jahre), ein Tag ein iso-Datum.
   Serie: { date, every, until, skip }. Gezählt wird immer ab date, damit der 31. nach dem Februar wieder der 31. ist. */
(function(root){
"use strict";
const UNITS = { tage:["Tag","Tage"], wochen:["Woche","Wochen"], monate:["Monat","Monate"], jahre:["Jahr","Jahre"] };
const pad = n => String(n).padStart(2,"0"), show = t => { const d = new Date(t); return d.getUTCFullYear()+"-"+pad(d.getUTCMonth()+1)+"-"+pad(d.getUTCDate()); };
const cut = s => s.split("-").map(Number), num = s => { const [y,m,d] = cut(s); return Date.UTC(y,m-1,d); };
function read(every){
  const m = /^(\d{1,3}) (tage|wochen|monate|jahre)$/.exec(every||"");
  return m && +m[1] ? { n:+m[1], unit:m[2] } : null;
}
function label(every){
  const r = read(every); if (!r) return "";
  return r.n>1 ? "alle "+r.n+" "+UNITS[r.unit][1] : { tage:"jeden Tag", wochen:"jede Woche", monate:"jeden Monat", jahre:"jedes Jahr" }[r.unit];
}
// Tag nach k Abständen; ein Monat ohne diesen Tag nimmt seinen letzten
function add(date, every, k = 1){
  const r = read(every), [y,m,d] = cut(date); if (!r) return date;
  if (r.unit==="tage" || r.unit==="wochen") return show(Date.UTC(y, m-1, d + k*r.n*(r.unit==="wochen" ? 7 : 1)));
  const months = m-1 + k*r.n*(r.unit==="jahre" ? 12 : 1), last = new Date(Date.UTC(y, months+1, 0)).getUTCDate();
  return show(Date.UTC(y, months, Math.min(d, last)));
}
// kleinstes k, dessen Tag nicht vor day liegt
function reach(date, every, day){
  const r = read(every); if (day<=date) return 0;
  const days = { tage:1, wochen:7, monate:31, jahre:366 }[r.unit]*r.n;
  let k = Math.max(0, Math.floor((num(day)-num(date))/86400000/days)-1);
  while (add(date, every, k) < day) k++;
  return k;
}
// Tage einer Serie von from bis to, höchstens max; ohne Abstand nur der Tag selbst
function days(s, from, to, max = 1000){
  if (!s.date) return [];
  if (!read(s.every)) return s.date>=from && s.date<=to ? [s.date] : [];
  const out = [], skip = new Set(s.skip||[]);
  for (let k = reach(s.date, s.every, from); out.length<max; k++) {
    const d = add(s.date, s.every, k);
    if (d>to || (s.until && d>s.until)) break;
    if (!skip.has(d)) out.push(d);
  }
  return out;
}
const FAR = "9999-12-31";
// nächster Tag ab from (inklusive), null wenn die Serie vorbei ist
const next = (s, from) => days(s, from, s.until || FAR, 1)[0] || null;
// letzter Tag einer beendeten Serie, sonst ihr Beginn
const end = s => read(s.every) && s.until ? days(s, s.date, s.until).pop() || s.date : s.date;
/* Aufgabe abgehakt: nächster Tag nach heute. from hält den ursprünglichen Tag, damit der Rhythmus auch nach verspätetem Abhaken stimmt. */
function advance(n, today){
  const base = n.from || n.due, after = n.due>today ? n.due : today;
  return next({ date:base, every:n.every, until:n.until }, add(after, "1 tage"));
}
function rrule(s){
  const r = read(s.every); if (!r) return "";
  return "RRULE:FREQ="+{ tage:"DAILY", wochen:"WEEKLY", monate:"MONTHLY", jahre:"YEARLY" }[r.unit]+(r.n>1 ? ";INTERVAL="+r.n : "")+(s.until ? ";UNTIL="+s.until.replace(/-/g,"") : "");
}
const Wdh = { UNITS, read, label, add, days, next, end, advance, rrule };
if (typeof module !== "undefined" && module.exports) module.exports = Wdh; else root.Wdh = Wdh;
})(typeof window !== "undefined" ? window : globalThis);
