/* Gebühren der Notare als Gerichtskommissäre (GKTG, BGBl. Nr. 108/1971).
   Beträge laut Anlage zu BGBl. II Nr. 133/2023, für Amtshandlungen, die nach dem 30.4.2023 enden.
   Reine Rechenfunktionen ohne Oberfläche; Beträge intern in Cent. Tests: npm test */
(function(root){
"use strict";
// fest: [bis €, Gebühr]; stufen: [über €, bis €, je angefangene €, mehr, einmaliger Sockel]
const T13 = { // § 13 Abs 1
  fest:[[70,17.10],[110,25.70],[150,34.10]],
  stufen:[[150,1090,70,12.90],[1090,2180,180,22.30],[2180,4360,360,34.10],[4360,5090,730,45.30],[5090,5810,720,56.60,145.50],
    [5810,7270,730,56.60],[7270,36340,1820,70.50],[36340,50870,3630,58.50],[50870,72670,3630,54.40],[72670,363360,7270,55.40],[363360,3633640,7270,56.60]] };
const T13B = { // § 13 Abs 2, Land- und Forstwirtschaft, bis 4 360 €
  fest:[[70,10.80],[110,16.20],[150,21.50]],
  stufen:[[150,1090,70,8.60],[1090,2180,180,17.10],[2180,4360,360,26.40]] };
const ABZUG13B = [[5090,127.70],[1090090,159.70],[Infinity,318.90]]; // darüber: Abs 1 abzüglich
const T14 = { // § 14 Abs 1
  fest:[[360,2.80],[730,4.50],[1450,8.60],[3630,12.90],[5090,16.30],[7270,20.30],[10900,33.20],[14530,54.40]],
  stufen:[[14530,363360,7270,27.90],[363360,1816820,7270,14.10]] };
const UST = 20;

// Art der Amtshandlung: Tarif (13 oder 14) und Hundertsatz davon
const ACTS = {
  abhandlung:{ tarif:13, satz:100, par:"§ 13" },
  todesfall:{ tarif:14, satz:100, par:"§ 14" },
  sperre:{ tarif:14, satz:200, par:"§ 15" },
  protokoll:{ tarif:14, satz:30, par:"§ 16" },
  sonstige:{ tarif:13, satz:30, par:"§ 17" },
  inventar:{ tarif:13, satz:40, par:"§ 17" },
  unterbleiben:{ tarif:13, satz:30, par:"§ 18" },
  sicherung:{ tarif:13, satz:30, par:"§ 22 Abs. 2" },
  andere:{ tarif:13, satz:40, par:"§ 22 Abs. 1 Z 1", ausserhalb:true },
  pruefung:{ tarif:13, satz:15, par:"§ 22 Abs. 1 Z 3", ausserhalb:true }
};

const cent = e => Math.round(e*100);
const auf10 = c => Math.ceil(c/10 - 1e-6)*10; // § 11: auf volle 10 Cent aufrunden

function tarif(t, wert){
  for (const [bis, g] of t.fest) if (wert <= bis) return cent(g);
  let sum = cent(t.fest[t.fest.length-1][1]);
  for (const [von, bis, je, mehr, sockel] of t.stufen){
    if (wert <= von) break;
    // § 12a: eine letzte Stufe des Rahmens unter 50 % der Stufenbreite zählt nicht mehr
    const max = Math.floor((bis-von)/je + 0.5);
    sum += cent(sockel||0) + Math.min(Math.ceil((wert-von)/je), max)*cent(mehr);
  }
  return sum;
}
function gebuehr13(wert, land){
  if (!land) return tarif(T13, wert);
  if (wert <= 4360) return tarif(T13B, wert);
  return tarif(T13, wert) - cent(ABZUG13B.find(a => wert <= a[0])[1]);
}
const gebuehr14 = (wert, land) => land ? auf10(tarif(T14, wert)*0.75) : tarif(T14, wert);
function einzeln(act, wert, land){
  const a = ACTS[act], voll = a.tarif === 13 ? gebuehr13(wert, land) : gebuehr14(wert, land);
  return { voll, betrag:auf10(voll*a.satz/100) };
}

// § 3 Abs 1: Vermögen ohne Schuldenabzug; Unternehmen netto, mindestens ein Viertel des Bruttowerts
function bemessung({ vermoegen, unternehmen, schulden }){
  const u = unternehmen||0;
  return Math.round(((vermoegen||0) + Math.max(u - (schulden||0), u/4))*100)/100;
}

/* act, vermoegen, unternehmen, schulden, land (§ 13 Abs 2, § 14 Abs 2), fremdeTodesfall (§ 14 Abs 3),
   erhoehung in % 0–100 (§ 5 Abs 1), unzeit: bei "abhandlung" die betroffene Amtshandlung (§ 21), sonst true (§ 5 Abs 2).
   Liefert Euro-Beträge mit Rechenweg. */
function calculate(i){
  const a = ACTS[i.act], wert = bemessung(i), land = !!i.land && !a.ausserhalb;
  if (wert <= 40) return { wert, frei:true, netto:0, ust:0, brutto:0, rows:[] }; // § 7
  const { voll, betrag } = einzeln(i.act, wert, land), rows = [];
  const add = (key, c, x) => rows.push(Object.assign({ key, betrag:c/100 }, x));
  add("grund", betrag, { par:a.par, tarif:a.tarif, satz:a.satz, voll:voll/100 });
  let tarifm = betrag;
  if (i.act === "abhandlung" && i.fremdeTodesfall){
    const k = Math.min(betrag, gebuehr14(wert, land));
    tarifm -= k; add("kuerzung", -k);
  }
  const plus = Math.min(100, Math.max(0, i.erhoehung||0));
  if (plus) add("erhoehung", auf10(tarifm*plus/100), { satz:plus });
  if (i.unzeit){
    if (i.act === "abhandlung") add("unzeit21", auf10(einzeln(i.unzeit, wert, land).betrag/2), { act:i.unzeit });
    else add("unzeit5", auf10(tarifm/2));
  }
  const netto = rows.reduce((s,r) => s + cent(r.betrag), 0), ust = Math.round(netto*UST/100);
  return { wert, netto:netto/100, ust:ust/100, brutto:(netto+ust)/100, rows };
}

const api = { ACTS, UST, bemessung, gebuehr13:(w,l)=>gebuehr13(w,l)/100, gebuehr14:(w,l)=>gebuehr14(w,l)/100, calculate };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.GKTG = api;
})(this);
