# Lebensordner

Persönliche Android-App für Termine, Verträge mit Kündigungsfristen, Ideen, Gedanken, Aufgaben und Erinnerungen. Alles bleibt lokal auf dem Handy, außer man verbindet den Google Kalender.

- **Speicher:** Android SharedPreferences (über Capacitor Preferences). Wird von der automatischen Android-Sicherung in Google Drive mitgesichert.
- **Sicherungsdatei:** JSON-Export über das Teilen-Menü (z. B. nach Drive), Import per Dateiauswahl.
- **Erinnerungen:** lokale Benachrichtigungen (Termine mit Vorlauf, fällige Aufgaben, 14 und 3 Tage vor Kündigungsfristen).
- **Google Kalender:** Abgleich in beide Richtungen über den Kalenderspeicher von Android (`CalendarContract`), den das Google-Konto auf dem Handy abgleicht. Kein eigener Zugang zur Google-Schnittstelle nötig. Läuft beim Öffnen, bei Änderungen und solange die App offen ist, nicht im Hintergrund.
- **Updates:** Die App fragt `api.github.com/repos/<repo>/releases/latest` ab und bietet die neue APK zum Download an. Dafür muss das Repository öffentlich sein (es enthält keine persönlichen Daten).

## Aufbau

- `www/index.html` – Oberfläche und App-Logik (HTML/CSS/JS, ohne Build-Schritt)
  - Zwei Designs („Ruhig“, „Farbig“) über `data-design` am `<html>`-Element, gespeichert unter `lebensordner.design`. Farben je Bereich stehen als `--t-*`, `--v-*`, `--n-*`, `--f-*` am Anfang des Stylesheets.
- `www/mieweg.js` – Rechenlogik des Mietzins-Rechners nach dem MieWeG samt VPI-Jahreswerten (Tests: `npm test`). Jeden Jänner den neuen VPI-2020-Jahresdurchschnitt in `VPI` ergänzen.
- `www/notartarif.js` – Notartarif-Rechner für Beglaubigungen nach dem NTG (Tests: `npm test`). Bei einer neuen Zuschlagsverordnung zum NTG die Beträge am Dateianfang anpassen, die Gerichtsgebühren (`COURT`) bei einer Neufestsetzung von TP 11 GGG, die Bundesgebühr (`STAMP`) bei einer Änderung von § 14 TP 13 GebG.
- `www/kalender.js` – Logik des Kalenderabgleichs ohne Oberfläche (Tests: `npm test`). Verknüpfungen und Einstellungen liegen unter `lebensordner.gcal.v1`, getrennt von den Einträgen.
- `android/` – Capacitor-Android-Projekt
  - `CalendarPlugin.java`, `CalendarStore.java` – Zugriff auf den Kalender. `.github/workflows/kalender-test.yml` prüft ihn in einem Android-Emulator.
- `.github/workflows/release.yml` – baut bei jedem Tag `vX.Y.Z` eine signierte APK und hängt sie an ein GitHub-Release

## Neue Version veröffentlichen

1. Änderungen in `www/index.html` machen.
2. Text für die Update-Meldung in `CHANGELOG-latest.md` schreiben.
3. Auf GitHub unter Actions › „APK bauen und veröffentlichen“ › „Run workflow“ die neue Versionsnummer eintragen (z. B. `1.0.1`). Alternativ einen Tag `v1.0.1` pushen.

Die App zeigt das Update beim nächsten Start an.

## Benötigte Repository-Secrets

Nur `KEYSTORE_PASSWORD`. Der Keystore liegt verschlüsselt (AES-256, PBKDF2) als `android/release.jks.enc` im Repository und wird im Build mit diesem Passwort entschlüsselt.
Der Keystore darf nie verloren gehen: Ohne ihn lassen sich Updates nicht über die installierte App installieren.
