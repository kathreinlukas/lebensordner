const test = require("node:test"), assert = require("node:assert/strict");
const N = require("../www/notartarif.js");
const fee = (key, value) => N.tariff(key, value).fee/100;
const calc = o => N.calculate({ kind:"18", basis:"wert", vat:false, ...o });
const amounts = r => Object.fromEntries(r.items.map(x=>[x.id, x.amount]));

test("§ 18 Abs 1: Stufengrenzen, von Hand gerechnet", () => {
  assert.equal(fee("18",70), 12); assert.equal(fee("18",70.01), 23.7); assert.equal(fee("18",150), 23.7);
  assert.equal(fee("18",150.01), 30.6); assert.equal(fee("18",220), 30.6); assert.equal(fee("18",220.01), 37.5);
  // 23,70 + 13×6,90 + 6×20,30 + 6×29,90 + 4×50,20 + 8×63 + 14×75,60 + 40×151,10
  assert.equal(fee("18",363360), 8221.8);
  assert.equal(fee("18",726730), 9732.8);
});
test("§ 17a: Rest unter der Hälfte bringt keine weitere Steigerung, ab der Hälfte schon", () => {
  assert.equal(fee("18",1060), fee("18",1090));   // 13 × 70 = 910, Rest 30 < 35
  assert.equal(fee("18",1060), 113.4);
  assert.equal(fee("18",7270), 615.4);            // 3 × 730 = 2190, Rest 720 >= 365: vierte Steigerung
  assert.ok(fee("18",6550) < fee("18",6551));
});
test("Höchstbemessungsgrundlagen", () => {
  assert.equal(fee("18",3633640), 15776.8); assert.equal(fee("18",9e6), 15776.8);
  assert.equal(fee("20",9e6), fee("20",726730)); assert.equal(fee("24",9e6), fee("24",72670));
  assert.equal(fee("23",9e6), fee("23",36340)); assert.equal(fee("25",9e6), fee("25",726730));
  assert.equal(fee("feil",9e7), 12878.2);
});
test("Gebühren sinken nie bei steigendem Wert", () => {
  for (const key of Object.keys(N.TARIF).filter(k=>k!=="feila"))
    for (let v = 10, last = 0; v < 4e6; v = v*1.013+3) { const f = fee(key,v); assert.ok(f >= last, key+" bei "+v); last = f; }
});
test("§ 20a Abs 2: über 4.360 Euro Abs 1 mit Abzug", () => {
  assert.equal(fee("feila",4360), 198.1); // 10,80 + 13×4,30 + 6×8,60 + 6×13,30
  assert.equal(fee("feila",5000), Math.round((fee("feil",5000)-63.9)*100)/100);
  assert.equal(fee("feila",6000), Math.round((fee("feil",6000)-79.9)*100)/100);
  assert.equal(fee("feila",1090091), Math.round((fee("feil",1090091)-159.6)*100)/100);
});
test("§ 22 und § 25 bei unbestimmbarem Wert, andere Tarife brauchen einen Wert", () => {
  assert.equal(calc({kind:"22", basis:"unbestimmt"}).net, 3.2);
  assert.equal(calc({kind:"ohne", basis:"unbestimmt", signatures:1}).net, 3.6);
  assert.deepEqual(calc({basis:"unbestimmt"}), { error:"unknown" });
  assert.deepEqual(calc({}), { error:"value" });
});
test("§ 25 Abs 2: ab der zweiten Unterschrift die Hälfte, je auf 10 Cent aufgerundet", () => {
  // 1000 Euro: 6,90, die Hälfte 3,45 wird 3,50
  assert.equal(calc({kind:"ohne", value:1000, signatures:3}).net, 13.9);
});
test("§ 4 halbiert, § 3 rechnet von der ermäßigten Gebühr", () => {
  const a = amounts(calc({value:1000, half:true, raise:50, night:true})); // 113,40
  assert.deepEqual(a, { wert:113.4, half:-56.7, raise:28.4, night:28.4 });
  assert.equal(amounts(calc({value:1000, raise:300})).raise, 113.4);
});
test("Bemessungsgrundlage nach § 5", () => {
  assert.equal(N.basis({basis:"laufend", monthly:1000}), 36000);
  assert.equal(N.basis({basis:"laufend", monthly:1000, duration:60}), 60000);
  assert.equal(N.basis({basis:"gmbh", value:10000}), 5000);
  assert.equal(N.basis({basis:"gmbh500"}), 500);
});
test("Zeitgebühr: angefangene halbe Stunden, Vielfaches nach § 28, Nachtzuschlag", () => {
  const z = { kind:"zeit" };
  assert.equal(calc({...z, minutes:30}).net, 12.9); assert.equal(calc({...z, minutes:31}).net, 25.8);
  assert.equal(calc({...z, minutes:60, factor:"3"}).net, 77.4);
  assert.equal(calc({...z, minutes:30, night:true}).net, 19.4);
  assert.equal(calc({...z, minutes:30, travel:60}).net, 12.9); // Wege stecken schon in der Zeit (§ 6 Abs 2)
});
test("§ 24 Abs 2: je weiterer angefangener Monat ein Zwölftel", () => {
  const r = amounts(calc({kind:"24", value:1000, months:13.5})); // 3,90 + 13×1,90 = 28,60; ein Zwölftel aufgerundet 2,40
  assert.equal(r.wert, 28.6); assert.equal(r.months, 4.8);
  assert.equal(amounts(calc({kind:"24", value:1000, months:12})).months, undefined);
});
test("Seiten, Umsatzsteuer und Barauslagen", () => {
  const r = calc({value:300000, signatures:2, copies:5, pages:10, double:true, vat:true, expenses:100.5});
  assert.deepEqual(amounts(r), { wert:7013, sign:162.8, copies:24, pages:48 });
  assert.equal(r.net, 7247.8); assert.equal(r.vat, 1449.56); assert.equal(r.total, 8797.86);
});
