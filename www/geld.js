/* Geld: Beträge lesen und Preisänderungen bei Verträgen. Reine Funktionen ohne Oberfläche; Tests: npm test */
(function(root){
"use strict";
/* Eingetippter Betrag als Zahl, "" wenn unlesbar. Komma und Punkt gelten beide als Dezimalzeichen;
   ein Punkt vor genau drei Ziffern trennt Tausender (1.250 = 1250, 12.50 = 12,5). */
function parse(text, signed){
  const s = String(text==null ? "" : text).replace(/[\s€'\u2019]/g, "").replace(/^\u2212/, "-"), neg = s[0]==="-";
  let n = s.replace(/^[-+]/, "");
  if (!/^[\d.,]*\d[\d.,]*$/.test(n)) return "";
  const dot = n.lastIndexOf("."), comma = n.lastIndexOf(",");
  if (dot>=0 && comma>=0) n = comma>dot ? n.replace(/\./g, "").replace(/,/g, ".") : n.replace(/,/g, "");
  else if (comma>=0) n = n.indexOf(",")===comma ? n.replace(",", ".") : n.replace(/,/g, "");
  else if (dot>=0 && (n.indexOf(".")!==dot || /^[1-9]\d{0,2}\.\d{3}$/.test(n))) n = n.replace(/\./g, "");
  const v = Math.round(Number(n)*100)/100;
  return Number.isFinite(v) ? (neg && signed ? -v || 0 : v) : "";
}
// für Eingabefelder: 12.5 → "12,50"
const input = v => v===undefined || v===null || v==="" || !Number.isFinite(+v) ? "" : (Number.isInteger(+v) ? String(+v) : (+v).toFixed(2)).replace(".", ",");

/* Vertrag: cost und interval sind der neueste Preis. prices hält frühere: [{to, cost, interval}], gültig bis vor dem Tag to (iso). */
const old = c => (c.prices||[]).filter(p => p && p.to).sort((a,b) => a.to<b.to ? -1 : 1);
function periods(c){ // lückenlose Abschnitte [{from, to, cost, interval}], from inklusive, to exklusive; "" = offen
  let from = ""; const out = old(c).map(p => { const x = { from, to:p.to, cost:Number(p.cost)||0, interval:p.interval||c.interval }; from = p.to; return x; });
  return [...out, { from, to:"", cost:Number(c.cost)||0, interval:c.interval }];
}
const priceAt = (c, day) => periods(c).find(p => !p.to || day < p.to);
// neuer Preis ab dem Tag from: der bisherige bleibt für die Zeit davor stehen
function change(before, cost, interval, from){
  const list = old(before).filter(p => p.to < from), was = periods(before).find(p => !p.to || from <= p.to); // was: Preis am Tag davor
  return { ...before, cost, interval, prices:[...list, { to:from, cost:was.cost, interval:was.interval }] };
}
const Geld = { parse, input, periods, priceAt, change };
if (typeof module !== "undefined" && module.exports) module.exports = Geld; else root.Geld = Geld;
})(typeof window !== "undefined" ? window : globalThis);
