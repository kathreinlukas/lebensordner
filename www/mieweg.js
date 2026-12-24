/* Berechnungsmodell des Mieten-Wertsicherungsgesetzes (MieWeG, BGBl. I Nr. 114/2025).
   Reine Rechenfunktionen ohne Oberfläche; Tests: npm test */
(function(root){
"use strict";
// Jahresdurchschnitte VPI 2020 (Statistik Austria). Spätere Jahre trägt die Nutzerin oder der Nutzer ein.
const VPI = { 2020:100, 2021:102.8, 2022:111.6, 2023:120.3, 2024:123.8, 2025:128.2 };
// § 1 Abs 3: Höchstsätze bei Mietzinsbeschränkung, nach VPI-Jahr
const CAP = { 2025:1, 2026:2 };
const EPS = 1e-7;

// § 1 Abs 2 Z 3: genau ein halber Cent wird abgerundet
const roundCent = x => Math.ceil(x*100 - 0.5 - EPS) / 100;

// Anrechenbare Veränderung eines VPI-Jahres in Prozent
function yearStep(y, vpi, restricted, months){
  const raw = (vpi[y]/vpi[y-1] - 1)*100;
  const damped = raw > 3 ? 3 + (raw-3)/2 : raw;                                   // Abs 2 Z 1
  const capped = restricted && CAP[y] != null ? Math.min(damped, CAP[y]) : damped; // Abs 3
  return { year:y, raw, damped, capped, months, rate: capped*months/12 };          // Abs 2 Z 2
}

/* Obergrenze nach § 1 Abs 2 und 3 zum 1. April `target`.
   year/month: Vertragsabschluss, bei Altverträgen mit früherer Anpassung der Monat des
   zuletzt maßgeblichen Indexwerts (§ 4 Abs 2). Angebrochene Monate zählen nicht, der
   Abschlussmonat daher nie. Mehrere Jahre werden multipliziert und erst das neue Entgelt wird
   gerundet (Erläuterungen RV 269 BlgNR XXVIII. GP; Beispiele im WKO-Webinar vom 24.02.2026). */
function ceiling({ base, year, month, target, restricted, vpi }){
  const first = Math.max(2026, year+1);
  if (target < first) return { error:"early", first };
  const missing = [];
  for (let y = year-1; y < target; y++) if (!(vpi[y] > 0)) missing.push(y);
  if (missing.length) return { error:"vpi", missing };
  const rows = []; let rent = base;
  for (let a = first; a <= target; a++){
    const steps = [];
    for (let y = a === first ? year : a-1; y < a; y++) steps.push(yearStep(y, vpi, restricted, y === year ? 12-month : 12));
    const from = rent;
    rent = roundCent(steps.reduce((r,s) => r*(1+s.rate/100), from));
    rows.push({ april:a, from, to:rent, steps });
  }
  return { rent, rows };
}

/* Vertraglich geschuldeter Betrag zum 1. April `target`; null = Klausel folgt dem MieWeG.
   Eine erst nach dem 1. April eintretende Erhöhung zählt noch nicht (§ 1 Abs 4). */
function contractual({ base, target, mode, oldIndex, newIndex, threshold, amount, due }){
  if (mode === "mieweg") return null;
  if (due > target+"-04-01") return { rent:base, reason:"later" };
  if (mode === "amount") return { rent:amount, reason:"amount" };
  const change = (newIndex/oldIndex - 1)*100;
  if (Math.abs(change) + EPS < (threshold||0)) return { rent:base, change, reason:"threshold" };
  return { rent:roundCent(base*newIndex/oldIndex), change, reason:"index" };
}

function calculate(input){
  const max = ceiling(input);
  if (max.error) return max;
  const con = contractual(input);
  const limited = !con || con.rent > max.rent;
  return { rent: limited ? max.rent : con.rent, max, contract:con, limited };
}

/* Monate als fortlaufende Zahl: Jahr*12 + Monat-1 */
const ym = (year, month) => year*12 + month-1;

/* Indexklausel über die gesamte Laufzeit, ohne Rücksicht auf die Deckelung (Parallelrechnung, § 1 Abs 4).
   year/month/startIndex: Bezugsmonat und Indexwert der letzten Anpassung bzw. des Abschlusses;
   values: { ym: Indexwert }; fixMonth: nur dieser Monat wird verglichen, sonst jeder Monat;
   strict: Schwelle muss überschritten statt erreicht sein; lag: Monate vom Indexmonat bis zur
   Wirksamkeit laut Vertrag; target: letzter 1. April, der noch gebraucht wird. */
function clauseSteps({ year, month, startIndex, values, threshold, strict, fixMonth, lag, target }){
  const steps = [], missing = [], end = ym(target, 4) - lag;
  let ref = startIndex, lastNeeded = null;
  for (let m = ym(year, month)+1; m <= end; m++){
    if (fixMonth && m%12 !== fixMonth-1) continue;
    lastNeeded = m;
    const index = values[m];
    if (!(index > 0)) { missing.push(m); continue; }
    const change = (index/ref - 1)*100, size = Math.abs(change);
    if (size < EPS || (strict ? size <= threshold + EPS : size < threshold - EPS)) continue;
    steps.push({ month:m, from:ref, index, change, due:m+lag });
    ref = index;
  }
  return { steps, missing, open: lastNeeded != null && missing.includes(lastNeeded) };
}

/* Vertrag und Obergrenze für jeden 1. April bis `target`; es gilt jeweils der niedrigere Betrag.
   mode: "mieweg" (nur Obergrenze), "amount" (amount, due) oder "clause" (siehe clauseSteps) */
function compare(input){
  const max = ceiling(input);
  if (max.error) return max;
  const { base, mode } = input;
  const clause = mode === "clause" ? clauseSteps(input) : null;
  if (clause) for (const s of clause.steps) s.rent = roundCent(base*s.index/input.startIndex);
  const rows = max.rows.map(x => {
    let contract = null;
    if (mode === "amount") contract = contractual({ ...input, target:x.april }).rent;
    if (clause) { const s = clause.steps.filter(s => s.due <= ym(x.april, 4)).pop(); contract = s ? s.rent : base; }
    const limited = contract === null || contract > x.to;
    return { april:x.april, contract, ceiling:x.to, limited, rent: limited ? x.to : contract };
  });
  return { rows, max, clause, rent: rows[rows.length-1].rent };
}

const api = { ym, clauseSteps, compare, VPI, CAP, roundCent, yearStep, ceiling, contractual, calculate };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MieWeG = api;
})(this);
