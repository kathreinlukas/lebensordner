# Lebensordner

Persönliche App für Android und Windows für Termine, Verträge mit Kündigungsfristen, Ideen, Gedanken, Aufgaben und Erinnerungen. Alles bleibt lokal auf dem Gerät, außer man verbindet den Google Kalender oder den Abgleich über Google Drive.

- **Speicher:** Android SharedPreferences (über Capacitor Preferences). Wird von der automatischen Android-Sicherung in Google Drive mitgesichert, PDFs und Fotos nicht (Grenze 25 MB, `res/xml/data_extraction_rules.xml`).
- **Sicherungsdatei:** JSON-Export über das Teilen-Menü (z. B. nach Drive), Import per Dateiauswahl.
- **Erinnerungen:** lokale Benachrichtigungen (Termine mit Vorlauf, fällige Aufgaben, 14 und 3 Tage vor Kündigungsfristen).
- **Google Kalender:** Abgleich in beide Richtungen über den Kalenderspeicher von Android (`CalendarContract`), den das Google-Konto auf dem Handy abgleicht. Kein eigener Zugang zur Google-Schnittstelle nötig. Läuft beim Öffnen, bei Änderungen und solange die App offen ist, nicht im Hintergrund.
- **Abgleich Handy und Laptop:** Jedes Gerät schreibt eine eigene Datei in den Ordner „Lebensordner“ in Google Drive und führt die der anderen Geräte Eintrag für Eintrag zusammen (Regeln am Anfang von `www/abgleich.js`). Zugriff nur auf eigene Dateien (`drive.file`), Google-Projekt im Modus „Personal“. Läuft, solange die App offen ist.
- **Google Kalender am Laptop:** `www/google-kalender.js` spricht direkt mit der Google Calendar API (im Google-Projekt einschalten) und bietet dieselbe Schnittstelle wie der Kalenderspeicher auf dem Handy. Damit Handy und Laptop nichts doppelt eintragen, merkt sich ein Eintrag der Art `gcal`, welches Gerät einen Termin in Google angelegt hat.
- **Updates:** Die App fragt `api.github.com/repos/<repo>/releases/latest` ab und bietet die neue APK zum Download an. Die Laptop-App lädt die Installationsdatei selbst, prüft sie gegen die SHA-256-Summe von GitHub und startet sie (`laptop/aktualisieren.js`). Dafür muss das Repository öffentlich sein (es enthält keine persönlichen Daten).

## Aufbau

- `www/index.html` – Oberfläche und App-Logik (HTML/CSS/JS, ohne Build-Schritt)
  - Zwei Designs („Ruhig“, „Farbig“) über `data-design` am `<html>`-Element, gespeichert unter `lebensordner.design`. Farben je Bereich stehen als `--t-*`, `--v-*`, `--n-*`, `--f-*` am Anfang des Stylesheets.
- `www/mieweg.js` – Rechenlogik des Mietzins-Rechners nach dem MieWeG samt VPI-Jahreswerten (Tests: `npm test`). Jeden Jänner den neuen VPI-2020-Jahresdurchschnitt in `VPI` ergänzen.
- `www/geld.js` – Beträge lesen und Preisänderungen bei Verträgen (`prices` = frühere Preise mit Enddatum, `cost` = neuester). Umbuchungen sind Buchungen mit `type: "umbuchung"`, von `account` an `to`.
- `www/wiederholung.js` – Wiederholungen (`every: "2 wochen"`, `until`, `skip`) für Termine, Aufgaben und Wartung. Eine Serie steht in Google als einzelne Termine, die nächsten zwölf im Voraus.
- `www/haus.js` – Rechenlogik für Hauskosten, Ersatzteile, Wartung, Zählerstände und Vorhaben. Eintragsarten: `gegenstand`, `teil`, `wartung`, `firma`, `vorhaben` mit `angebot`, `zaehler` mit `stand`.
- `www/kalender.js` – Logik des Kalenderabgleichs ohne Oberfläche (Tests: `npm test`). Verknüpfungen und Einstellungen liegen unter `lebensordner.gcal.v1`, getrennt von den Einträgen.
- `www/abgleich.js` – Logik des Abgleichs und Zugriff auf Drive ohne Oberfläche (Tests: `npm test`). Zustand unter `lebensordner.sync.v1`. Einträge nur über `Store.put` und `Store.remove` ändern, sonst fehlen Zeitstempel und Löschvermerk.
- `www/suche.js` – Vergleich und Reihenfolge der Suche über alle Bereiche (Tests: `npm test`). Welche Angaben durchsucht werden, steht in `searchEntries()` in `index.html`.
- `www/widget.js` – wählt aus, was im Widget am Startbildschirm steht (Tests: `npm test`).
- `laptop/` – Windows-App (Electron) um dieselbe Oberfläche. `preload.js` stellt die Schnittstellen bereit, die auf dem Handy von Capacitor kommen, `drive-zugang.js` meldet bei Google an. Start: `cd laptop && npm install && npm start`, Tests: `npm test`. Die Zugangsdatei von Google (`client_secret….json`) gehört nie ins Repository, man wählt sie in der App aus.
- `android/` – Capacitor-Android-Projekt
  - `DriveAuthPlugin.java` – Anmeldung bei Google für den Abgleich. Google erkennt die App an Paketname und Signatur.
  - `CalendarPlugin.java`, `CalendarStore.java` – Zugriff auf den Kalender. `.github/workflows/kalender-test.yml` prüft ihn in einem Android-Emulator, ebenso App-Sperre und Widget.
  - `AppLock.java`, `AppLockPlugin.java` – App-Sperre. Verdeckt die Oberfläche mit einem eigenen Bild, bis Android die Entsperrung bestätigt.
  - `AgendaWidget.java`, `AgendaService.java`, `WidgetPlugin.java` – Widget. Die Oberfläche legt die Einträge ab, das Widget zeigt sie ohne die App an und wirft Vergangenes selbst hinaus.
- `.github/workflows/release.yml` – baut bei jedem Tag `vX.Y.Z` eine signierte APK und die Installationsdatei für Windows (nicht signiert) und hängt beide an ein GitHub-Release

## Neue Version veröffentlichen

1. Änderungen in `www/index.html` machen.
2. Text für die Update-Meldung in `CHANGELOG-latest.md` schreiben.
3. Auf GitHub unter Actions › „Apps bauen und veröffentlichen“ › „Run workflow“ die neue Versionsnummer eintragen (z. B. `1.0.1`). Mit „Nur bauen“ entsteht ein Testbuild ohne Release. Alternativ einen Tag `v1.0.1` pushen.

Die App zeigt das Update beim nächsten Start an.

## Benötigte Repository-Secrets

Nur `KEYSTORE_PASSWORD`. Der Keystore liegt verschlüsselt (AES-256, PBKDF2) als `android/release.jks.enc` im Repository und wird im Build mit diesem Passwort entschlüsselt.
Der Keystore darf nie verloren gehen: Ohne ihn lassen sich Updates nicht über die installierte App installieren.
