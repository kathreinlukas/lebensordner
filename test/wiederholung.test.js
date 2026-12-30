const test = require("node:test"), assert = require("node:assert/strict");
const W = require("../www/wiederholung.js");

test("Abstand lesen und benennen", () => {
  assert.deepEqual(W.read("2 wochen"), { n:2, unit:"wochen" });
  for (const x of ["", undefined, "0 tage", "wochen", "2 quartale"]) assert.equal(W.read(x), null);
  assert.deepEqual(["1 tage","1 wochen","4 wochen","1 monate","1 jahre"].map(W.label), ["jeden Tag","jede Woche","alle 4 Wochen","jeden Monat","jedes Jahr"]);
});
test("Tage einer Serie: Monatsende, Schaltjahr, Ende und Ausfall", () => {
  assert.deepEqual(W.days({ date:"2027-01-31", every:"1 monate" }, "2027-01-01", "2027-04-30"), ["2027-01-31","2027-02-28","2027-03-31","2027-04-30"]);
  assert.deepEqual(W.days({ date:"2028-02-29", every:"1 jahre" }, "2029-01-01", "2032-12-31"), ["2029-02-28","2030-02-28","2031-02-28","2032-02-29"]);
  assert.deepEqual(W.days({ date:"2026-12-29", every:"2 wochen", until:"2027-02-09", skip:["2027-01-12"] }, "2026-12-30", "2028-01-01"), ["2027-01-26","2027-02-09"]);
  assert.deepEqual(W.days({ date:"2026-12-29" }, "2026-12-01", "2027-01-01"), ["2026-12-29"]);
  assert.equal(W.days({ date:"2010-01-01", every:"1 tage" }, "2026-12-30", "2027-12-30", 12).length, 12);
});
test("nächster Tag stimmt für jeden Starttag und Abstand", () => {
  for (const every of ["1 tage","10 tage","1 wochen","3 wochen","1 monate","5 monate","1 jahre"]) for (const date of ["2024-02-29","2025-08-31","2026-12-30"]) for (const from of ["2026-12-30","2027-02-28","2027-03-01","2031-07-04"]) {
    let k = 0; while (W.add(date, every, k) < from) k++;
    assert.equal(W.next({ date, every }, from), W.add(date, every, k), [every,date,from].join());
  }
});
test("Aufgabe abhaken: verspätet, zu früh, Monatsende und letzte Wiederholung", () => {
  assert.equal(W.advance({ due:"2026-12-01", every:"1 wochen" }, "2026-12-30"), "2027-01-05");
  assert.equal(W.advance({ due:"2026-12-30", every:"1 wochen" }, "2026-12-30"), "2027-01-06");
  assert.equal(W.advance({ due:"2027-01-04", every:"1 wochen" }, "2026-12-30"), "2027-01-11");
  assert.equal(W.advance({ due:"2027-02-28", from:"2027-01-31", every:"1 monate" }, "2027-02-28"), "2027-03-31");
  assert.equal(W.advance({ due:"2026-12-30", every:"1 wochen", until:"2027-01-01" }, "2026-12-30"), null);
});
test("beendete Serie und Regel für Google", () => {
  assert.equal(W.next({ date:"2026-01-01", every:"1 monate", until:"2026-06-15" }, "2026-06-02"), null);
  assert.equal(W.end({ date:"2026-01-01", every:"1 monate", until:"2026-06-15" }), "2026-06-01");
  assert.equal(W.rrule({ every:"2 wochen", until:"2027-06-30" }), "RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20270630");
});
