/* Auswahl für das Widget am Startbildschirm, ohne Oberfläche; Tests: npm test
   Das Widget läuft ohne die App weiter: Es bekommt feste Tage und rechnet „Heute“ und „überfällig“ selbst aus (AgendaWidget.java). */
(function(root){
"use strict";
const DAYS = 60, MAX = 40, COVER = { termine:"Termin", vertraege:"Kündigungsfrist", notizen:"Aufgabe" };
// entries: aus planEntries(), schon nach Tag und Uhrzeit sortiert. end: Zeitpunkt, ab dem der Eintrag verschwindet; 0 = bleibt, bis er erledigt ist
function list(entries, { iso, today, hide }){
  const until = new Date(today); until.setDate(until.getDate()+DAYS);
  return entries.filter(e => e.area!=="finanzen" && !e.quiet && !(e.task && e.task.done) && e.d<=until).slice(0, MAX).map(e => {
    const open = !!(e.task || e.care), next = new Date(e.d); next.setDate(next.getDate()+1);
    return { id: e.google ? "" : e.src.id, tab:e.area, color:e.color||"", day: open ? e.src.due : iso(e.d), time: open && e.late ? "" : e.time||"", end: open ? 0 : e.end || +next,
      title: hide ? COVER[e.area] || (e.care ? "Wartung" : "Garantie endet") : e.title, meta: hide ? "" : open && e.late ? (e.care ? "Wartung" : "") : e.meta||"" };
  });
}
const Startseite = { list };
if (typeof module !== "undefined" && module.exports) module.exports = Startseite; else root.Startseite = Startseite;
})(typeof window !== "undefined" ? window : globalThis);
