const test = require("node:test"), assert = require("node:assert/strict");
const M = require("../www/mieweg.js");
const near = (a,b,e=1e-3) => assert.ok(Math.abs(a-b) < e, a+" statt "+b);
const old = { base:1000, year:2024, month:9, target:2026, restricted:false, vpi:M.VPI, mode:"mieweg" };

test("Rundung: genau ein halber Cent wird abgerundet", () => {
  assert.equal(M.roundCent(10.005), 10); assert.equal(M.roundCent(1.115), 1.11);
  assert.equal(M.roundCent(10.0051), 10.01); assert.equal(M.roundCent(10), 10);
});
test("über 3 % zählt nur die Hälfte, 5 % ergibt 4 %", () => {
  near(M.yearStep(2030, {2029:100,2030:105}, false, 12).rate, 4);
  near(M.yearStep(2030, {2029:100,2030:103}, false, 12).rate, 3);
  near(M.yearStep(2025, M.VPI, false, 12).rate, 3.2771);
});
test("sinkender Index vermindert die Miete, auch mit Höchstsatz", () => near(M.yearStep(2026, {2025:100,2026:99}, true, 12).rate, -1));
test("Altvertrag, Indexmonat 9/2024: 3/12 von 2024 und ganzes Jahr 2025", () => {
  const r = M.calculate(old);
  assert.deepEqual(r.max.rows[0].steps.map(s=>s.months), [3,12]);
  assert.equal(r.rent, 1040.28);
});
test("gleicher Fall mit Mietzinsbeschränkung (ÖVI-Beispiel: 1.017,35 €)", () => assert.equal(M.calculate({...old, restricted:true}).rent, 1017.35));
test("Neuvertrag Juni: 6/12 bei der ersten Anpassung, danach volles Jahr", () => {
  const vpi = {...M.VPI, 2026:M.VPI[2025]*1.02, 2027:M.VPI[2025]*1.02*1.02};
  const n = {...old, year:2026, month:6, vpi};
  assert.equal(M.calculate({...n, target:2027}).rent, 1010);
  assert.equal(M.calculate({...n, target:2028}).rent, 1030.2);
  assert.deepEqual(M.calculate({...n, target:2026}), { error:"early", first:2027 });
});
test("Abschluss im Dezember: im ersten Jahr keine Anpassung", () => assert.equal(M.calculate({...old, year:2025, month:12}).rent, 1000));
test("fehlende VPI-Werte werden gemeldet", () => assert.deepEqual(M.calculate({...old, target:2027}).missing, [2026]));
test("der niedrigere Betrag aus Vertrag und Obergrenze gilt", () => {
  const i = {...old, mode:"index", oldIndex:124, newIndex:130.2, threshold:5, due:"2026-01-01"};
  let r = M.calculate(i); assert.equal(r.contract.rent, 1050); assert.equal(r.rent, 1040.28); assert.ok(r.limited);
  r = M.calculate({...i, newIndex:127}); assert.equal(r.contract.reason, "threshold"); assert.equal(r.rent, 1000);
  r = M.calculate({...i, due:"2026-07-01"}); assert.equal(r.contract.reason, "later"); assert.equal(r.rent, 1000);
  r = M.calculate({...i, mode:"amount", amount:1020}); assert.equal(r.rent, 1020); assert.ok(!r.limited);
});

/* WKO-ImmoWebinar 24.02.2026, „Rechenworkshop Wertsicherung MieWeG-Modell“ */
// Ü6 und Ü7 rechnen dort mit der ungerundeten Ausgangsmiete weiter (angezeigt: 1.008,16)
const U6 = 1000*123.6/122.6;
const webinar = [
  ["Einführungsbeispiel", 1000, 2025, 5, false, 1019.12], ["Ü1", 800, 2025, 2, false, 821.85],
  ["Ü2", 800, 2023, 2, false, 888.50], ["Ü3", 800, 2023, 2, true, 868.91],
  ["RWMZ 1", 500.25, 2025, 9, true, 501.50], ["RWMZ 2", 500.25, 2023, 9, true, 526.97],
  ["Ü4", 800, 2024, 3, false, 844.24], ["Ü5", 800, 2024, 3, true, 825.63],
  ["Ü6", U6, 2024, 9, false, 1048.77], ["Ü7", U6, 2024, 9, true, 1025.64],
];
for (const [name, base, year, month, restricted, soll] of webinar)
  test("Webinar "+name+": Berechnungsmodell", () => assert.equal(M.calculate({...old, base, year, month, restricted}).rent, soll));
test("Webinar Ü4 und Ü5: Parallelrechnung", () => {
  const i = {...old, base:800, month:3, mode:"index", oldIndex:133.8, newIndex:140.6, threshold:5, due:"2026-02-01"};
  let r = M.calculate(i); assert.equal(r.contract.rent, 840.66); assert.equal(r.rent, 840.66); assert.ok(!r.limited);
  r = M.calculate({...i, restricted:true}); assert.equal(r.rent, 825.63); assert.ok(r.limited);
});
test("Webinar Ü6: Vertrag 1.048,12 ab Vertragsabschluss gerechnet", () => {
  assert.equal(M.contractual({base:1000, target:2026, mode:"index", oldIndex:122.6, newIndex:128.5, threshold:0, due:"2026-02-01"}).rent, 1048.12);
});
