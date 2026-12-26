const test = require("node:test"), assert = require("node:assert/strict");
const G = require("../www/gktg.js");
const net = x => G.calculate({ act:"abhandlung", vermoegen:100000, ...x }).netto;

// Erwartete Werte von Hand aus der Anlage zu BGBl. II Nr. 133/2023 summiert
test("§ 13 Abs. 1: Gebühr an allen Rahmengrenzen", () => {
  const soll = [[70,17.1],[110,25.7],[150,34.1],[1090,201.8],[2180,335.6],[4360,540.2],[5090,585.5],[5810,787.6],[7270,900.8],
    [36340,2028.8],[50870,2262.8],[72670,2589.2],[363360,4805.2],[3633640,30275.2]];
  for (const [w,g] of soll) assert.equal(G.gebuehr13(w), g, "bei "+w);
});
test("angefangene Stufen zählen voll", () => {
  assert.equal(G.gebuehr13(150.01), 47); assert.equal(G.gebuehr13(220), 47); assert.equal(G.gebuehr13(220.01), 59.9);
  assert.equal(G.gebuehr13(100000), 2810.8);
});
test("§ 12a: kleine Restbeträge am Rahmenende ergeben keine eigene Stufe", () => {
  assert.equal(G.gebuehr13(1060), G.gebuehr13(1090));     // Rest 30 von 70
  assert.equal(G.gebuehr13(50866), G.gebuehr13(50870));   // Rest 10 von 3 630
  assert.ok(G.gebuehr13(34570) < G.gebuehr13(34571));     // Rest 1 770 von 1 820 zählt
});
test("Höchstbeträge", () => {
  assert.equal(G.gebuehr13(9e6), 30275.2);
  assert.equal(G.gebuehr14(9e6), 4213.6);
});
test("§ 13 Abs. 2: Land- und Forstwirtschaft", () => {
  assert.equal(G.gebuehr13(4360,true), 394.3); assert.equal(G.gebuehr13(5000,true), 457.8);
  assert.equal(G.gebuehr13(1090090,true), G.calculate({act:"abhandlung",vermoegen:1090090}).netto - 159.7);
  assert.equal(G.gebuehr13(1090091,true), 10146.3);
});
test("§ 14: feste Beträge, Stufen und 75 %", () => {
  assert.equal(G.gebuehr14(360), 2.8); assert.equal(G.gebuehr14(14530), 54.4); assert.equal(G.gebuehr14(14531), 82.3);
  assert.equal(G.gebuehr14(100000), 389.2);
  assert.equal(G.gebuehr14(360,true), 2.1); assert.equal(G.gebuehr14(730,true), 3.4); // 3,375 aufgerundet
});
test("Hundertsätze der einzelnen Amtshandlungen", () => {
  const soll = { abhandlung:2810.8, todesfall:389.2, sperre:778.4, protokoll:116.8, sonstige:843.3, inventar:1124.4, unterbleiben:843.3, sicherung:843.3, andere:1124.4, pruefung:421.7 };
  for (const act in soll) assert.equal(net({act}), soll[act], act);
  assert.equal(net({act:"andere", land:true}), 1124.4); // § 13 Abs. 2 nur in Verlassenschaften
});
test("§ 3: Unternehmen netto, mindestens ein Viertel", () => {
  assert.equal(G.bemessung({vermoegen:1000, unternehmen:100000, schulden:40000}), 61000);
  assert.equal(G.bemessung({vermoegen:1000, unternehmen:100000, schulden:120000}), 26000);
});
test("§ 7: bis 40 € keine Gebühr", () => { assert.ok(G.calculate({act:"abhandlung",vermoegen:40}).frei); assert.equal(net({vermoegen:40.01}), 17.1); });
test("Kürzung, Erhöhungen und Umsatzsteuer", () => {
  assert.equal(net({fremdeTodesfall:true}), 2421.6);
  assert.equal(net({erhoehung:100}), 5621.6); assert.equal(net({erhoehung:300}), 5621.6);
  assert.equal(net({unzeit:"todesfall"}), 3005.4);
  assert.equal(net({act:"todesfall", unzeit:true}), 583.8);
  const r = G.calculate({act:"abhandlung", vermoegen:100000});
  assert.equal(r.ust, 562.16); assert.equal(r.brutto, 3372.96);
});
