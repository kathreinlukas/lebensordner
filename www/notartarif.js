/* Gebühren nach dem Notariatstarifgesetz (NTG, BGBl. Nr. 576/1973).
   Beträge laut Anlage zu BGBl. II Nr. 132/2023, anzuwenden auf Tätigkeiten ab 1. Mai 2023.
   Setzt eine neue Verordnung nach § 35 NTG andere Beträge fest, sind TARIF und FIX anzupassen.
   Reine Rechenfunktionen ohne Oberfläche, intern in Cent; Tests: npm test */
(function(root){
"use strict";
const STAND = "1. Mai 2023";
/* Stufen [bis, Betrag, je]: ohne `je` ist der Betrag die ganze Gebühr, sonst kommt er für je
   angefangene weitere `je` Euro dazu. je = "stufe": einmaliger Zuschlag für die ganze Stufe. */
const TARIF = {
  "18":  [[70,12],[150,23.7],[1090,6.9,70],[2180,20.3,180],[4360,29.9,360],[7270,50.2,730],[21800,63,1820],[72670,75.6,3630],[363360,151.1,7270],[726730,151.1,36340],[3633640,151.1,72670]],
  "18a": [[70,7.6],[150,15.1],[1090,5.5,70],[2180,12.9,180],[4360,19.4,360],[7270,25.7,730],[21800,63,1820],[72670,75.6,3630],[363360,151.1,7270],[726730,151.1,36340],[3633640,151.1,72670]],
  "19":  [[70,6.7],[150,12.9],[1090,5,70],[2180,14.1,180],[4360,19.4,360],[7270,29.9,730],[21800,38.5,1820],[72670,38.5,3630],[726730,75.6,7270],[3633640,75.6,72670]],
  "19a": [[70,5.5],[150,10.8],[1090,4.5,70],[2180,9.9,180],[4360,12.9,360],[7270,15.1,730],[21800,38.5,1820],[72670,38.5,3630],[726730,75.6,7270],[3633640,75.6,72670]],
  "20":  [[70,4.5],[150,8.6],[1090,3.6,70],[2180,7.8,180],[4360,10.2,360],[7270,12.1,730],[21800,15.5,1820],[72670,30.7,3630],[363360,30.7,18170],[726730,30.7,36340]],
  "20a": [[70,3.6],[150,6.9],[1090,2.8,70],[2180,6.2,180],[4360,7.8,360],[7270,8.6,730],[21800,10.2,1820],[72670,20.6,3630],[363360,20.6,18170],[726730,20.6,36340]],
  "feil":  [[70,8.6],[110,12.9],[150,17.1],[1090,6.5,70],[2180,11.2,180],[4360,17.1,360],[5090,22.7,"stufe"],[5810,101.1,"stufe"],[7270,28.4,730],[36340,35.3,1820],[50870,29.3,3630],[72670,27.2,3630],[363360,27.7,7270],[Infinity,28.4,7270]],
  "feila": [[70,5.5],[110,8.1],[150,10.8],[1090,4.3,70],[2180,8.6,180],[4360,13.3,360]], // darüber: "feil" mit Abzug
  "22":  [[360,2.4],[730,3.2],[2180,3.6],[3630,5.2],[7270,7.5],[Infinity,10.2]],
  "23":  [[150,6.7],[3440,3.4,70],[3630,3.4,"stufe"],[7060,2,70],[7270,2,"stufe"],[36340,1.3,70]],
  "24":  [[70,2.4],[150,3.9],[1090,1.9,70],[2180,3.6,180],[4360,7.6,360],[7270,9.9,730],[21800,25.7,1820],[72670,51.1,3630]],
  "25":  [[360,2.8],[730,3.6],[3630,6.9],[43600,3.6,3630],[72670,3.6,14530],[726730,13.7,72670]]
};
const FIX = { zeit:12.9, abschrift:2.4, schreib:2.4, feilMax:12878.2, feilAbzug:[[5090,63.9],[1090090,79.9],[Infinity,159.6]] };

/* paragraph für die Anzeige; agrar = eigener Tarif für Land- und Forstwirtschaft;
   half = Ermäßigung nach § 4 möglich; unknown = Gebühr auch bei unbestimmbarem Wert */
const KINDS = {
  "18":   { ref:"§ 18", agrar:"18a", half:true },
  "19":   { ref:"§ 19", agrar:"19a", half:true },
  "20":   { ref:"§ 20", agrar:"20a", half:true },
  "22":   { ref:"§ 22", half:true, unknown:true },
  "feil": { ref:"§ 20a", agrar:"feila" },
  "23":   { ref:"§ 23" },
  "24":   { ref:"§ 24" }
};
const UNBESTIMMT = 730; // §§ 22 und 25: gleiche Gebühr wie in der Stufe über 360 bis 730 Euro

const cent = e => Math.round(e*100);
const up10 = c => Math.ceil(c/10 - 1e-6)*10; // § 11: auf volle 10 Cent aufrunden

/* Zahl der Steigerungen in einer Stufe. § 17a: Bleibt am Ende der Stufe ein Rest von weniger als
   der Hälfte des Steigerungsbetrags, zählt er nicht mehr. Die oberste Stufe mit der Höchst-
   bemessungsgrundlage wird ebenso behandelt, sonst brächten die letzten 110 Euro von § 18 eine
   41. Steigerung. */
function steps(value, from, to, je){
  const n = Math.ceil((value-from)/je);
  if (to === Infinity) return n;
  const full = Math.floor((to-from)/je), rest = (to-from) - full*je;
  return Math.min(n, rest*2 >= je ? full+1 : full);
}

// Wertgebühr in Cent samt Rechenweg
function tariff(key, euro){
  const value = cent(euro);
  if (key === "feila" && value > cent(4360)) {
    const t = tariff("feil", euro), minus = cent(FIX.feilAbzug.find(a => value <= cent(a[0]))[1]);
    return { fee:t.fee-minus, rows:t.rows.concat({ minus:minus/100 }) };
  }
  let fee = 0, from = 0, rows = [];
  for (const [bis, betrag, je] of TARIF[key]) {
    const to = cent(bis), v = Math.min(value, to);
    if (je === undefined) { fee = cent(betrag); rows = [{ to:bis, sum:betrag }]; }
    else {
      const n = je === "stufe" ? 1 : steps(v, from, to, cent(je));
      fee += n*cent(betrag);
      rows.push({ from:from/100, to:bis, n, je, add:betrag, sum:n*cent(betrag)/100 });
    }
    if (value <= to) break;
    from = to;
  }
  if (key === "feil" && fee > cent(FIX.feilMax)) { fee = cent(FIX.feilMax); rows.push({ max:FIX.feilMax }); }
  return { fee, rows };
}

/* Bemessungsgrundlage nach § 5; null = nicht bestimmbar, undefined = Eingabe fehlt */
function basis(i){
  if (i.basis === "unbestimmt") return null;
  if (i.basis === "gmbh500") return 500;                                                   // Abs 8a
  if (i.basis === "laufend") return i.monthly > 0 ? i.monthly*(i.duration > 0 ? i.duration : 36) : undefined; // Abs 5
  if (!(i.value > 0)) return undefined;
  return i.basis === "gmbh" ? i.value/2 : i.value;                                         // Abs 8
}

const halfHours = min => min > 0 ? Math.ceil(min/30) : 0; // § 26: angefangene halbe Stunde zählt voll

/* Eingaben: kind (Schlüssel aus KINDS, "zeit" oder "ohne"), basis/value/monthly/duration, agrar,
   half (§ 4), raise (§ 3 Abs 1, 0–100 %), night (§ 3 Abs 2), months (§ 24), minutes und factor (§ 28),
   signatures, copies, pages, double (§§ 29 und 32), travel (Minuten), expenses, vat.
   Zuschläge nach § 3 rechnen beide von der tarifmäßigen Gebühr weg, nicht voneinander. */
function calculate(i){
  const kind = KINDS[i.kind], items = [], base = basis(i);
  const add = (id, ref, cents, extra) => { if (cents) items.push(Object.assign({ id, ref, amount:cents/100 }, extra)); };
  const signatures = Math.floor(i.signatures) || 0;
  let night = 0, rows = [];
  const surcharge = c => { if (i.night) night += up10(c/2); };

  if (kind || signatures > 0) {
    if (base === undefined) return { error:"value" };
    if (base === null && kind && !kind.unknown) return { error:"unknown" };
  }
  if (kind) {
    const agrar = !!(i.agrar && kind.agrar);
    const t = tariff(agrar ? kind.agrar : i.kind, base === null ? UNBESTIMMT : base);
    let fee = t.fee; rows = t.rows;
    add("wert", kind.ref + (kind.agrar ? (agrar ? " Abs. 2" : " Abs. 1") : ""), fee);
    if (i.half && kind.half) { const h = up10(fee/2); add("half", "§ 4", h-fee); fee = h; }
    if (i.raise > 0) add("raise", "§ 3 Abs. 1", up10(fee*Math.min(100, i.raise)/100));
    surcharge(fee);
    if (i.kind === "24" && i.months > 12) { const n = Math.ceil(i.months-12); add("months", "§ 24 Abs. 2", n*up10(fee/12), { n }); }
  }
  if (i.kind === "zeit") {
    if (!(i.minutes > 0)) return { error:"minutes" };
    const n = halfHours(i.minutes), f = Number(i.factor) || 1, c = n*f*cent(FIX.zeit);
    add("zeit", f > 1 ? "§§ 26, 28" : "§ 26", c, { n, f }); surcharge(c);
  }
  if (signatures > 0) {
    const one = tariff("25", base === null ? UNBESTIMMT : base).fee, c = one + (signatures-1)*up10(one/2); // Abs 2
    add("sign", "§ 25", c, { n:signatures }); surcharge(c);
  }
  if (i.kind !== "zeit" && i.travel > 0) { const n = halfHours(i.travel), c = n*cent(FIX.zeit); add("travel", "§ 6 Abs. 4, § 26", c, { n }); surcharge(c); }
  add("night", "§ 3 Abs. 2", night);
  const pages = (id, ref, count, fee) => { const n = Math.ceil(count) || 0; if (n > 0) add(id, ref, n*cent(fee)*(i.double ? 2 : 1), { n }); };
  pages("copies", "§ 29", i.copies, FIX.abschrift);
  pages("pages", "§ 32", i.pages, FIX.schreib);

  const net = items.reduce((s,x) => s+cent(x.amount), 0), vat = i.vat === false ? 0 : Math.round(net*0.2);
  const expenses = i.expenses > 0 ? cent(i.expenses) : 0;
  return { base, items, rows, net:net/100, vat:vat/100, expenses:expenses/100, total:(net+vat+expenses)/100 };
}

const api = { STAND, TARIF, FIX, KINDS, tariff, basis, calculate };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NotarTarif = api;
})(this);
