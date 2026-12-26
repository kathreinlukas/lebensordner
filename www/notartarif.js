/* Beglaubigungen nach dem Notariatstarifgesetz (NTG, BGBl. Nr. 576/1973),
   Beträge seit 1.5.2023 laut BGBl. II Nr. 132/2023. Alle Beträge in Cent, Bemessungsgrundlagen in Euro.
   Reine Rechenfunktionen ohne Oberfläche; Tests: npm test */
(function(root){
"use strict";
// § 25 Abs 1. fee: fester Betrag, step/add: je angefangene weitere `step` Euro um `add` mehr
const TIERS = [
  { to:360, fee:280 },
  { to:730, fee:360 },
  { to:3630, fee:690 },
  { to:43600, step:3630, add:360 },
  { to:72670, step:14530, add:360 },
  { to:726730, step:72670, add:1370 }   // darüber keine weitere Steigerung
];
const UNKNOWN = 730;       // § 25 Abs 1 Z 2: Wert nicht bestimmbar
const PAGE = 240;          // § 29 je Seite, bei Ziffernausweisen und fremdsprachigen Texten doppelt
const WRITING = 240;       // § 32 Schreibgebühr je Seite, ebenso
const HALF_HOUR = 1290;    // § 26 je angefangene halbe Stunde
const VAT = 0.2;
const STAMP = 2100;        // § 14 TP 13 GebG je Bogen, kein Notariatstarif und ohne Umsatzsteuer
/* Zum Vergleich: Beglaubigung beim Bezirksgericht, TP 11 lit. a GGG, ab 1.8.2026 (BGBl. II Nr. 227/2026).
   steps: [bis Euro, Gebühr je Unterschrift], darüber je angefangene weitere `step` Euro um `add` mehr;
   once: Zusatzgebühr je Urkunde (Anm. 7a). Ohne Umsatzsteuer, ohne Höchstbetrag */
const COURT = { steps:[[360,459],[730,910],[3630,1900],[7270,3800],[36340,5800],[72670,7900]], step:72670, add:3800, unknown:1900, once:2400 };

// § 11: auf volle 10 Cent aufrunden
const roundUp = c => Math.ceil(c/10 - 1e-7)*10;

/* Alle Einzelstufen { from, to, fee, tier }. § 17a: Macht die letzte Stufe eines Rahmens weniger
   als die Hälfte des Steigerungsbetrags aus, entfällt sie und die vorletzte reicht bis zum Ende. */
const STEPS = (() => {
  const out = []; let from = 0, fee = 0;
  TIERS.forEach((t, tier) => {
    if (t.fee) { fee = t.fee; out.push({ from, to:t.to, fee, tier }); }
    else {
      const n = Math.max(1, Math.round((t.to-from)/t.step));
      for (let i = 1; i <= n; i++) out.push({ from:from+(i-1)*t.step, to:i===n ? t.to : from+i*t.step, fee:fee += t.add, tier });
    }
    from = t.to;
  });
  return out;
})();
const stepFor = value => STEPS.find(s => value <= s.to) || STEPS[STEPS.length-1];

function courtFee(value, persons, court = COURT){
  const s = court.steps.find(([to]) => value <= to), last = court.steps[court.steps.length-1];
  const fee = s ? s[1] : last[1] + Math.ceil((value-last[0])/court.step)*court.add;
  return fee*persons + court.once;
}
// Notar samt Umsatzsteuer und Bundesgebühr für einen Bogen
const notaryGross = (value, persons) => calculate({ kind:"wert", value, persons, sheets:1 }).total;

/* Übersicht wie in der Tabelle der Notariatskammer: eine Zeile je Grenze, an der sich
   Notar- oder Gerichtsgebühr ändert, bis zur Höchstbemessungsgrundlage des Notars */
function overview(court = COURT, max = 5){
  const end = STEPS[STEPS.length-1].to, limits = new Set([...STEPS.map(s => s.to), ...court.steps.map(s => s[0])]);
  for (let to = court.steps[court.steps.length-1][0]+court.step; to < end; to += court.step) limits.add(to);
  return [...limits].sort((a,b) => a-b).map(to => ({ to, net:stepFor(to).fee,
    cols:Array.from({ length:max }, (_,i) => ({ notary:notaryGross(to, i+1), court:courtFee(to, i+1, court) })) }));
}

/* Bemessungsgrundlage: wert | unbestimmt | gmbh (§ 5 Abs 8: halbes Stammkapital) | einperson (§ 5 Abs 8a: 500 Euro) */
const basis = (kind, value) => kind === "unbestimmt" ? UNKNOWN : kind === "einperson" ? 500 : kind === "gmbh" ? value/2 : value;

/* persons: Unterschriften verschiedener Personen je Schriftstück, documents: gleichartige Schriftstücke,
   pages: beglaubigte Kopien, double: Ziffern oder fremdsprachig, copies: Notariat stellt die Kopien her,
   late: § 3 Abs 2, minutes: Weg außerhalb der Kanzlei (§ 6 Abs 4), sheets: Bogen für die Bundesgebühr */
function calculate({ kind, value, persons=0, documents=1, pages=0, double, copies, late, minutes=0, sheets=0 }){
  const items = [], extra = late ? 1.5 : 1;
  const add = (key, count, each) => { if (count > 0) items.push({ key, count, each, sum:count*each }); };
  let step = null, base = null;
  if (persons > 0 && documents > 0) {
    base = basis(kind, value); step = stepFor(base);
    add("first", documents, roundUp(step.fee*extra));
    add("more", documents*(persons-1), late ? roundUp(step.fee/2*extra) : step.fee/2); // § 25 Abs 2; die Hälfte rundet auch die Notariatskammer nicht
  }
  // Der Zuschlag nach § 3 Abs 2 betrifft nur Wert- und Zeitgebühren, nicht §§ 29 und 32
  add("pages", pages, PAGE*(double ? 2 : 1));
  if (copies) add("writing", pages, WRITING*(double ? 2 : 1));
  if (items.length) add("way", Math.ceil(minutes/30), roundUp(HALF_HOUR*extra));
  const net = items.reduce((s,i) => s+i.sum, 0), vat = Math.round(net*VAT);
  const stamp = step ? sheets*STAMP : 0;
  return { base, step, items, net, vat, stamp, total:net+vat+stamp };
}

const api = { TIERS, STEPS, UNKNOWN, PAGE, WRITING, HALF_HOUR, STAMP, COURT, courtFee, overview, roundUp, stepFor, basis, calculate };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NotarTarif = api;
})(this);
