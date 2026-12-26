const test = require("node:test"), assert = require("node:assert/strict");
const N = require("../www/notartarif.js");
const fee = v => N.stepFor(v).fee;

test("§ 25 Abs 1: Grenzen gelten einschließlich", () => {
  for (const [v,f] of [[1,280],[360,280],[360.01,360],[730,360],[731,690],[3630,690],[3631,1050],[7260,1050],[7261,1410]]) assert.equal(fee(v), f, v+" €");
});
test("§ 17a: geringfügige letzte Stufe entfällt, die vorletzte reicht bis zum Ende des Rahmens", () => {
  assert.equal(fee(43561), 4650); assert.equal(fee(43600), 4650);   // 11 statt 12 Stufen
  assert.equal(fee(43601), 5010); assert.equal(fee(72670), 5370);   // 2 statt 3
  assert.equal(fee(72671), 6740); assert.equal(fee(726730), 17700); // 9 statt 10
});
test("Höchstbetrag ab 726.730 €", () => assert.equal(fee(5e6), 17700));
test("Stufen schließen lückenlos aneinander an", () => {
  assert.equal(N.STEPS.length, 25);
  N.STEPS.slice(1).forEach((s,i) => { assert.equal(s.from, N.STEPS[i].to); assert.ok(s.fee > N.STEPS[i].fee); });
});
test("weitere Personen zahlen die Hälfte, aufgerundet auf 10 Cent", () => {
  const r = N.calculate({ kind:"wert", value:1000, persons:3, sheets:1 });
  assert.deepEqual(r.items.map(i=>[i.key,i.count,i.each]), [["first",1,690],["more",2,350]]);
  assert.equal(r.net, 1390); assert.equal(r.vat, 278); assert.equal(r.stamp, 2100); assert.equal(r.total, 3768);
});
test("Bemessungsgrundlage: unbestimmt, GmbH und Einpersonen-GmbH", () => {
  assert.equal(N.calculate({ kind:"unbestimmt", persons:1 }).net, 360);
  assert.equal(N.calculate({ kind:"gmbh", value:10000, persons:1 }).base, 5000);
  assert.equal(N.calculate({ kind:"einperson", persons:1 }).net, 360);
});
test("Kopien: je Seite, fremdsprachig doppelt, ohne Zuschlag und Bundesgebühr", () => {
  assert.equal(N.calculate({ pages:5, late:true, sheets:1 }).total, 1440);
  assert.equal(N.calculate({ pages:5, double:true, copies:true }).net, 4800);
});
test("außerhalb der Kanzleizeit um die Hälfte mehr, Weg je angefangene halbe Stunde", () => {
  const r = N.calculate({ kind:"wert", value:1000, persons:1, late:true, minutes:31 });
  assert.deepEqual(r.items.map(i=>[i.key,i.count,i.each]), [["first",1,1040],["way",2,1940]]);
});
test("ohne Tätigkeit keine Gebühr", () => assert.equal(N.calculate({ minutes:60, sheets:2 }).total, 0));
