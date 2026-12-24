# Lebensordner

Persönliche Android-App für Termine, Verträge mit Kündigungsfristen, Ideen, Gedanken, Aufgaben und Erinnerungen. Alles bleibt lokal auf dem Handy.

- **Speicher:** Android SharedPreferences (über Capacitor Preferences). Wird von der automatischen Android-Sicherung in Google Drive mitgesichert.
- **Sicherungsdatei:** JSON-Export über das Teilen-Menü (z. B. nach Drive), Import per Dateiauswahl.
- **Erinnerungen:** lokale Benachrichtigungen (Termine mit Vorlauf, fällige Aufgaben, 14 und 3 Tage vor Kündigungsfristen).
- **Updates:** Die App fragt `api.github.com/repos/<repo>/releases/latest` ab und bietet die neue APK zum Download an. Dafür muss das Repository öffentlich sein (es enthält keine persönlichen Daten).

## Aufbau

- `www/index.html` – Oberfläche und App-Logik (HTML/CSS/JS, ohne Build-Schritt)
- `www/mieweg.js` – Rechenlogik des Mietzins-Rechners nach dem MieWeG samt VPI-Jahreswerten (Tests: `npm test`). Jeden Jänner den neuen VPI-2020-Jahresdurchschnitt in `VPI` ergänzen.
- `web/mietzins-rechner.html` – der Rechner als eigene Browserseite, zusätzlich mit Klauselberechnung aus Monatswerten, Fall-Liste, Vorschau und PDF; wird zusammen mit `www/mieweg.js` (gleicher Ordner) veröffentlicht
- `android/` – Capacitor-Android-Projekt
- `.github/workflows/release.yml` – baut bei jedem Tag `vX.Y.Z` eine signierte APK und hängt sie an ein GitHub-Release

## Neue Version veröffentlichen

1. Änderungen in `www/index.html` machen.
2. Text für die Update-Meldung in `CHANGELOG-latest.md` schreiben.
3. Auf GitHub unter Actions › „APK bauen und veröffentlichen“ › „Run workflow“ die neue Versionsnummer eintragen (z. B. `1.0.1`). Alternativ einen Tag `v1.0.1` pushen.

Die App zeigt das Update beim nächsten Start an.

## Benötigte Repository-Secrets

Nur `KEYSTORE_PASSWORD`. Der Keystore liegt verschlüsselt (AES-256, PBKDF2) als `android/release.jks.enc` im Repository und wird im Build mit diesem Passwort entschlüsselt.
Der Keystore darf nie verloren gehen: Ohne ihn lassen sich Updates nicht über die installierte App installieren.
