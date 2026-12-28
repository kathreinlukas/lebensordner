const test = require("node:test"), assert = require("node:assert/strict");
const G = require("../www/geld.js");

test("Beträge mit Komma und Punkt", () => {
  const ok = { "12.50":12.5, "12,50":12.5, "12.5":12.5, "1.250":1250, "1.250,50":1250.5, "1,250.50":1250.5, "1.250.000":1250000, "1250.00":1250, "0.125":0.13, "0,99":0.99, ".5":0.5, "12.":12, "12,":12, " 1 250,00 € ":1250, "-80,00":80, "0":0 };
  for (const k in ok) assert.equal(G.parse(k), ok[k], k);
  for (const k of ["", "abc", "-", ",", "12a"]) assert.equal(G.parse(k), "", k);
  assert.equal(G.parse("-80.50", true), -80.5); assert.equal(G.parse("−80", true), -80);
  for (const v of [12.5, 1250, 0.99, 1234.56, -80.5]) assert.equal(G.parse(G.input(v), true), v);
});
test("Preisänderung lässt die Zeit davor unverändert", () => {
  const c = { cost:100, interval:"monatlich" };
  assert.equal(G.priceAt(c, "2020-01-01").cost, 100);
  const a = G.change(c, 120, "monatlich", "2026-03-01");
  assert.deepEqual(["2026-02-28","2026-03-01"].map(d => G.priceAt(a, d).cost), [100,120]);
  const b = G.change(a, 1300, "jaehrlich", "2027-01-01");
  assert.deepEqual(["2026-02-01","2026-12-31","2027-01-01"].map(d => { const p = G.priceAt(b, d); return p.cost+p.interval; }), ["100monatlich","120monatlich","1300jaehrlich"]);
  // Datum vor einer späteren Änderung: diese entfällt, der Preis davor stimmt weiter
  const e = G.change(b, 110, "monatlich", "2026-06-01");
  assert.deepEqual(["2026-01-01","2026-04-01","2027-05-01"].map(d => G.priceAt(e, d).cost), [100,120,110]);
  // derselbe Tag noch einmal: nur der neue Preis ändert sich
  assert.deepEqual(["2026-02-28","2026-03-01"].map(d => G.priceAt(G.change(a, 130, "monatlich", "2026-03-01"), d).cost), [100,130]);
});
