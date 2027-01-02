const test = require("node:test"), assert = require("node:assert/strict");
const W = require("../www/widget.js");
const pad = n => String(n).padStart(2,"0"), iso = d => d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate()), day = n => new Date(2027,0,2+n), o = { iso, today:day(0) };

test("Beträge, Erledigtes, Ruhendes und Fernes bleiben draußen", () => {
  const e = (title, x) => ({ area:"termine", src:{ id:title }, d:day(1), title, ...x });
  const l = W.list([e("a"), e("Miete",{ area:"finanzen" }), e("fertig",{ area:"notizen", task:{ done:true } }), e("bleibt",{ area:"vertraege", quiet:true }), e("fern",{ d:day(61) })], o);
  assert.deepEqual(l.map(x=>x.title), ["a"]);
  assert.equal(l[0].end, +day(2)); // ganztägig: bis Mitternacht
});
test("Überfälliges behält seinen Tag und bleibt stehen", () => {
  const n = { id:"n", due:"2026-12-30" }, [x] = W.list([{ area:"notizen", src:n, task:n, late:true, d:day(0), time:"", title:"Steuer", meta:"überfällig seit 30.12.2026" }], o);
  assert.deepEqual([x.day, x.end, x.meta], ["2026-12-30", 0, ""]);
});
test("Verborgene Titel verraten nichts", () => {
  const l = W.list([{ area:"termine", src:{ id:"a" }, d:day(0), time:"08:30", end:5, title:"Dr. Berger", meta:"Praxis" }, { area:"haus", src:{ id:"g" }, d:day(3), title:"Kaffeemaschine", meta:"Garantie endet" }], { ...o, hide:true });
  assert.deepEqual(l.map(x=>[x.title,x.meta,x.time,x.end]), [["Termin","","08:30",5],["Garantie endet","","",+day(4)]]);
});
