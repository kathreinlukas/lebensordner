const test = require("node:test"), assert = require("node:assert/strict");
const H = require("../www/haus.js");
const d = (y,m,t) => new Date(y,m-1,t);

test("Zeiträume: Monat, Quartal und Jahr", () => {
  assert.deepEqual(H.range("monat", d(2028,2,1)), { from:d(2028,2,1), to:d(2028,2,29) });
  assert.deepEqual(H.range("quartal", d(2026,12,1)), { from:d(2026,10,1), to:d(2026,12,31) });
  assert.deepEqual(H.range("quartal", d(2026,5,31)), { from:d(2026,4,1), to:d(2026,6,30) });
  assert.deepEqual(H.range("jahr", d(2026,5,1)), { from:d(2026,1,1), to:d(2026,12,31) });
  assert.equal(H.title("quartal", d(2026,12,1)), "4. Quartal 2026");
});
test("Summen je Kostenart und Posten, heute gilt als bezahlt", () => {
  const kredit = {}, strom = {};
  const s = H.summary([{date:d(2026,10,3),amount:900,type:"Kredit",src:kredit},{date:d(2026,11,3),amount:900,type:"Kredit",src:kredit},
    {date:d(2026,12,24),amount:200,type:"Strom",src:strom},{date:d(2026,12,25),amount:50,type:"Strom",src:strom}], d(2026,12,24));
  assert.equal(s.total, 2050); assert.equal(s.open, 50);
  assert.deepEqual(s.types, [{type:"Kredit",amount:1800},{type:"Strom",amount:250}]);
  assert.deepEqual(s.items.map(i=>[i.count,i.amount]), [[2,1800],[2,250]]);
});
test("Regelmäßige Kosten nach Zahlweise, umgerechnet auf Monat, Quartal und Jahr", () => {
  const next = d(2027,1,1);
  const r = H.recurring([{amount:900,months:1,next},{amount:150,months:3,next},{amount:600,months:12,next},{amount:60,months:6,noStart:true},
    {amount:999,months:1,next:null},{amount:5000,months:0,next}]);
  assert.deepEqual(r.groups.map(g=>[g.label,g.total]), [["Monatlich",900],["Vierteljährlich",150],["Halbjährlich",60],["Jährlich",600]]);
  assert.deepEqual([r.month,r.quarter,r.year], [1010,3030,12120]);
});

test("Ersatzteile unter Mindestbestand, Garantie und Räume", () => {
  assert.equal(H.lacking({ stock:1, min:2 }), 1); assert.equal(H.lacking({ stock:3, min:2 }), 0); assert.equal(H.lacking({ stock:0 }), 0);
  assert.equal(H.warranty({ warranty:"2027-04-01" }, "2027-03-20"), 12); assert.equal(H.warranty({}, "2027-03-20"), null);
  const g = H.groupBy([{ name:"b" }, { name:"Pumpe", room:"Keller", price:100 }, { name:"Boiler", room:"Keller", price:"50" }], "room");
  assert.deepEqual(g.map(x=>[x.name,x.value,x.list.map(i=>i.name).join()]), [["Keller",150,"Boiler,Pumpe"],["Ohne Raum",0,"b"]]);
});
test("Ersatzteile nach Kategorie, ohne Kategorie zuletzt", () => {
  const g = H.groupBy([{ name:"b" },{ name:"a", category:"Filter" },{ name:"c", category:"Batterien " }], "category", "Ohne Kategorie");
  assert.deepEqual(g.map(x => x.name), ["Batterien","Filter","Ohne Kategorie"]);
});

test("Wartung erledigt: nächster Termin ab heute, bei festem Rhythmus ab der Fälligkeit", () => {
  const w = { due:"2026-12-01", every:"6 monate" };
  const a = H.careDone(w, "2026-12-30", [{ id:"f", count:1 }]);
  assert.equal(a.due, "2027-06-30"); assert.equal(a.last, "2026-12-30"); assert.deepEqual(a.log, [{ date:"2026-12-30", was:"2026-12-01", parts:[{ id:"f", count:1 }] }]);
  assert.equal(w.log, undefined);
  assert.equal(H.careDone({ ...w, fix:true }, "2026-12-30").due, "2027-06-01");
  assert.equal(H.careDone({ due:"2027-02-28", from:"2027-01-31", every:"1 monate", fix:true }, "2027-02-27").due, "2027-03-31");
  assert.equal(H.careDone({ due:"2026-12-01" }, "2026-12-30").due, "");
  const late = H.careDone(a, "2026-06-01"); // älteres nachgetragen
  assert.equal(late.due, "2027-06-30"); assert.equal(late.last, "2026-12-30"); assert.deepEqual(late.log.map(l=>l.date), ["2026-12-30","2026-06-01"]);
});
test("Einkaufsliste kennt den Bedarf der nächsten Wartungen", () => {
  const n = H.needed([{ due:"2027-01-10", parts:[{ id:"f", count:2 }] },{ due:"2027-01-29", parts:[{ id:"f", count:1 }] },{ due:"2027-03-01", parts:[{ id:"f", count:9 }] },{ due:"2027-01-02", paused:true, parts:[{ id:"f", count:9 }] }], "2026-12-30");
  assert.equal(n.get("f"), 3);
  assert.equal(H.lacking({ stock:1, min:1 }, 3), 2); assert.equal(H.lacking({ stock:4, min:1 }, 3), 0); assert.equal(H.lacking({ stock:0, min:2 }), 2);
});
test("Zählerstände lesen", () => {
  assert.deepEqual(["12345","12.345","12.345,6","123,456","12.5","1 234"].map(H.reading), [12345,12345,12345.6,123.456,12.5,1234]);
  for (const x of ["","abc","1,2,3","-5",null]) assert.equal(H.reading(x), "");
});
test("Verbrauch zwischen Ablesungen, auch über einen Zählertausch", () => {
  const l = [{ date:"2026-01-01", value:100 },{ date:"2026-01-11", value:200 },{ date:"2026-01-21", value:260, swap:0 },{ date:"2026-01-31", value:50 }];
  assert.equal(H.used(l, "2026-01-01", "2026-01-31"), 210); assert.equal(H.used(l, "2026-01-06", "2026-01-16"), 80);
  assert.equal(H.used(l, "2025-12-31", "2026-01-31"), null); assert.equal(H.used(l, "2026-01-01", "2026-02-01"), null);
  assert.deepEqual(H.steps(l).map(s=>s.used), [100,60,50]);
});
test("Vergleich mit dem Vorjahr", () => {
  const two = [{ date:"2024-12-31", value:0 },{ date:"2025-12-31", value:4000 },{ date:"2026-12-31", value:7600 }], c = H.compare(two);
  assert.deepEqual([c.from,c.to,c.now,c.before,Math.round(c.change*100)], ["2025-12-31","2026-12-31",3600,4000,-10]);
  const short = H.compare([{ date:"2025-07-01", value:0 },{ date:"2025-12-31", value:1830 },{ date:"2026-12-31", value:5000 }]);
  assert.equal(short.from, "2026-07-01"); assert.equal(Math.round(short.before), 1830);
  assert.equal(H.compare([{ date:"2026-07-01", value:0 },{ date:"2026-12-31", value:9 }]), null); assert.equal(H.compare([]), null);
  assert.deepEqual(H.years(two).map(y=>[y.year,y.full]), [[2024,false],[2025,true],[2026,false]]);
});
test("widersprüchlicher Zählerstand", () => {
  const l = [{ id:"a", date:"2026-01-01", value:100 },{ id:"b", date:"2026-03-01", value:300 }];
  assert.equal(H.clash(l, { id:"c", date:"2026-02-01", value:90 }).id, "a"); assert.equal(H.clash(l, { id:"c", date:"2026-02-01", value:310 }).id, "b");
  assert.equal(H.clash(l, { id:"c", date:"2026-02-01", value:200 }), null); assert.equal(H.clash(l, { id:"b", date:"2026-03-01", value:150 }), null);
  assert.equal(H.clash([{ id:"a", date:"2026-01-01", value:900, swap:0 }], { id:"c", date:"2026-02-01", value:20 }), null);
});
test("Vorhaben: Budget, beauftragt und bezahlt", () => {
  const offers = [{ amount:8200, chosen:true },{ amount:9900 },{ amount:1300, chosen:true }];
  assert.deepEqual(H.budget({ budget:10000 }, offers, 4000), { total:10000, ordered:9500, paid:4000, left:6000, over:false });
  assert.equal(H.budget({ budget:9000 }, offers, 0).over, true); assert.equal(H.budget({}, offers, 50).left, null);
});
test("Telefonnummer zum Wählen", () => {
  assert.equal(H.dial("+43 (0)512 / 345-67"), "+4351234567"); assert.equal(H.dial("0512 34567"), "051234567"); assert.equal(H.dial("keine"), "");
});
