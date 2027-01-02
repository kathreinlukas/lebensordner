const test = require("node:test"), assert = require("node:assert/strict");
const S = require("../www/suche.js");
const T = "2027-01-02", names = (l, q) => S.find(l, q, T).map(h => h.entry.title);

test("Umlaute und Umschreibungen finden dasselbe", () => {
  const l = [{ title:"Installateur Müller" }, { title:"Groß reinigen" }, { title:"Mueller GmbH" }];
  assert.deepEqual(names(l, "müller"), ["Installateur Müller","Mueller GmbH"]);
  assert.deepEqual(names(l, "MUELLER"), ["Installateur Müller","Mueller GmbH"]);
  assert.deepEqual(names(l, "muller"), ["Installateur Müller"]);
  assert.deepEqual(names(l, "gross"), ["Groß reinigen"]);
});
test("Alle Wörter müssen vorkommen, auch verteilt auf verschiedene Angaben", () => {
  const l = [{ title:"Filterwechsel", words:["Lüftungsanlage"] }, { title:"Filter kaufen" }];
  assert.deepEqual(names(l, "filter lüftung"), ["Filterwechsel"]);
  assert.deepEqual(names(l, "  "), []);
});
test("Titel vor Notiz, Kommendes vor Vergangenem", () => {
  const l = [{ title:"Anruf", notes:["wegen Bad"], at:"2027-01-03" }, { title:"Bad streichen", at:"2026-12-30" }, { title:"Bad planen", at:"2027-02-01" }, { title:"Strandbad", at:"2027-01-02" }];
  assert.deepEqual(names(l, "bad"), ["Bad planen","Bad streichen","Strandbad","Anruf"]);
});
test("Beträge und Tage in üblicher Schreibweise", () => {
  const l = [{ title:"Miete", words:[S.money(1150), S.day("2027-01-03")] }];
  for (const q of ["1150", "1.150,00", "1150,00", "3.1.2027", "03.01.2027", "jänner 2027", "januar"]) assert.deepEqual(names(l, q), ["Miete"], q);
  assert.equal(S.money(0), ""); assert.equal(S.day(""), "");
  assert.ok(S.money(1234567.5).startsWith("1.234.567,50 "));
});
test("Ausschnitt zeigt die Stelle in der Notiz", () => {
  const note = "Erste Zeile mit viel Text davor und dann steht die\nKundennummer 4711 und danach noch sehr viel mehr Text, der nicht mehr in den Ausschnitt passt.";
  const [h] = S.find([{ title:"Huber", notes:[note] }], "kundennummer", T);
  assert.match(h.note, /^….*Kundennummer 4711.*…$/);
  assert.equal(S.find([{ title:"Kundennummer", notes:[note] }], "kundennummer", T)[0].note, "");
});
