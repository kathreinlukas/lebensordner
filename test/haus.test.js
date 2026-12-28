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
