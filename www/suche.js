/* Suche über alle Bereiche: Vergleich und Reihenfolge ohne Oberfläche; Tests: npm test
   Ein Eintrag: { title, meta, notes:[lange Texte, aus denen ein Ausschnitt gezeigt wird], words:[alles Übrige], at:"JJJJ-MM-TT" } */
(function(root){
"use strict";
// Zwei Schreibweisen, damit „Muller“, „Mueller“ und „Müller“ dasselbe finden
const plain = s => String(s ?? "").toLowerCase().replace(/ß/g,"ss").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const long = s => plain(String(s ?? "").toLowerCase().normalize("NFC").replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue"));
const both = s => [plain(s), long(s)];
const has = (text, word) => text[0].includes(word[0]) || text[1].includes(word[1]);
const wordsOf = q => String(q ?? "").trim().split(/\s+/).filter(Boolean).map(both);
const starts = (text, word) => [0,1].some(i => text[i].split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(word[i])));

// Beträge und Tage so, wie man sie eintippt: 1.150,00 und 1150,00; 03.01.2027, 3.1.2027 und Jänner 2027
const MONTHS = ["Januar Jänner","Februar Feber","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"];
function money(n){ n = Number(n); if (!n) return ""; const s = n.toFixed(2), [a,b] = s.split("."); return [a.replace(/\B(?=(\d{3})+$)/g,".")+","+b, a+","+b, s].join(" "); }
function day(s){ const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s||""); return m ? [m[3]+"."+m[2]+"."+m[1], +m[3]+"."+ +m[2]+"."+m[1], MONTHS[m[2]-1]].join(" ") : ""; }

function snippet(text, word){
  const t = String(text).replace(/\s+/g," ").trim(), low = both(t);
  let i = low[0].indexOf(word[0]); if (i<0) i = low[1].indexOf(word[1]);
  const from = Math.max(0, i-24); return (from ? "…" : "")+t.slice(from, from+90).trim()+(from+90<t.length ? "…" : "");
}
// Alle Wörter müssen vorkommen. Zuerst Treffer im Titel, darin das Nächstliegende: Kommendes vor Vergangenem.
function find(entries, query, today){
  const words = wordsOf(query); if (!words.length) return [];
  const hits = [];
  entries.forEach(e => {
    const title = both(e.title), meta = both(e.meta), notes = (e.notes||[]).filter(Boolean), rest = both([...notes, ...(e.words||[])].filter(Boolean).join("\n"));
    if (!words.every(w => has(title, w) || has(meta, w) || has(rest, w))) return;
    const inTitle = words.every(w => has(title, w)), missing = words.find(w => !has(title, w) && !has(meta, w)), note = missing && notes.find(n => has(both(n), missing));
    hits.push({ entry:e, rank: !inTitle ? 2 : words.every(w => starts(title, w)) ? 0 : 1, far: !e.at ? 1e7 : Math.abs(Date.parse(e.at)-Date.parse(today))/864e5+(e.at<today ? 1e6 : 0), note: note ? snippet(note, missing) : "" });
  });
  return hits.sort((a,b) => a.rank-b.rank || a.far-b.far || String(a.entry.title).localeCompare(String(b.entry.title),"de"));
}
const Suche = { find, money, day, snippet };
if (typeof module !== "undefined" && module.exports) module.exports = Suche; else root.Suche = Suche;
})(typeof window !== "undefined" ? window : globalThis);
