# Stempeluhr

Persönliche Arbeitszeiterfassung als Android-App, optimiert für Google Pixel: Angular 22 (zoneless, Signals) in einer
**Capacitor**-Hülle mit eigenem nativen Plugin für Gerätekalender, Geofencing und Erinnerungen.

Alle Daten bleiben lokal auf dem Gerät (localStorage der App) – Backups als JSON exportieren.
Neue Versionen entstehen per GitHub Actions als APK unter **Releases** und werden von Hand installiert.

## Funktionen

- **Heute**: Einstempeln / Pause / Weiter / Ausstempeln, Live-Ring mit Soll, Rest und voraussichtlichem Feierabend
- **Pausen-Button**: trägt mit einem Tipp die Pause 11:30–12:00 ein (Zeiten in den Einstellungen änderbar)
- **Arbeitsort automatisch**: beim Einstempeln per GPS – im Radius eines Büro-Standorts → Büro, sonst Homeoffice (manuell umschaltbar)
- **Automatisch stempeln**: Betreten eines Büro-Standorts stempelt ein, Verlassen stempelt aus – auch bei geschlossener App,
  ohne Rückfrage, mit Benachrichtigung und „Rückgängig“ (siehe unten)
- **Erinnerungen**: Sollzeit erreicht, Pause nach 6 h/9 h, Ausstempeln vergessen – einzeln abschaltbar
- **Übersicht**: Woche / Monat / Jahr mit Ist, Soll, Differenz, Büro- und Homeoffice-Tagen; nach links/rechts wischen blättert zum nächsten/vorherigen Zeitraum
- **Überstunden**: Saldo ab Beginn des ersten Arbeitsplans, plus manuelle Korrekturen
- **Arbeitsplan**: Sollstunden je Wochentag, mehrere Pläne mit „gültig ab“
- **Abwesenheiten**: Urlaub, Krankheit, Sonderurlaub, Feiertag, Überstundenabbau, halbe Tage; Urlaubskonto mit Übertrag;
  gesetzliche Feiertage werden pro Bundesland automatisch berechnet
- **Kalender**: Abwesenheiten landen automatisch als ganztägige Termine in einem Gerätekalender (Standard: „Arbeit“) –
  anlegen, ändern, löschen; Google Kalender synchronisiert sie mit dem Konto, ohne OAuth-Einrichtung
- **Uni**: eigene Lernzeit-Erfassung mit Fächern, komplett getrennt – keine Überstunden, kein Urlaub, zählt nie zur Arbeitszeit
- **Backup**: Export über das Android-Teilen-Menü, Import eigener Backups und des JSON-Backups der bisherigen Stempeluhr-App
- **Updates**: *Mehr → Nach Updates suchen* prüft GitHub Releases und lädt die neue APK herunter

## Aufbau

| Teil | Ort |
| --- | --- |
| Angular-App | `src/app` |
| Brücke zur Hülle (Warteschlange, Snapshot, Zurück-Taste) | `src/app/core/native-bridge.ts` |
| Kalender-Sync | `src/app/core/calendar.ts` |
| Erinnerungen berechnen | `src/app/core/reminders.ts` |
| TypeScript-Seite des Plugins | `src/app/native/stempel.ts` |
| Android-Projekt | `android/` |
| natives Plugin `Stempel` | `android/app/src/main/java/io/github/andreaskosl/stempeluhr/` |

Angular bleibt die Quelle der Wahrheit. Die native Seite bekommt nach jeder Änderung einen Snapshot (Büros,
Einstellungen, Soll je Tag, laufende Arbeitszeit, geplante Erinnerungen). Löst ein Geofence bei geschlossener App aus,
legt sie das Stempel-Ereignis in eine Warteschlange, zeigt die Bestätigung und plant vorläufige Erinnerungen;
beim nächsten Öffnen übernimmt Angular die Ereignisse mit ihren ursprünglichen Zeitpunkten.

## Entwicklung

```powershell
npm install
npm start          # Dev-Server auf http://localhost:4200 (Browser – ohne native Funktionen)
npm run build      # Produktions-Build nach dist/stempeluhr/browser
npm run android    # Build + in das Android-Projekt kopieren (cap sync)
```

Für lokale APK-Builds werden Android Studio bzw. das Android SDK gebraucht (`npx cap open android`).
Ohne SDK baut der Workflow bei jedem Push auf `main` eine Debug-APK als Artefakt.

Technik: Datum und Uhrzeit laufen komplett über die native **Temporal-API** (kein Polyfill, siehe `src/app/core/date-utils.ts`),
Icons kommen aus dem offiziellen Paket **@lucide/angular** – die Lizenzen aller gebündelten Pakete landen beim Build in
`3rdpartylicenses.txt` und sind in der App unter *Mehr → Open-Source-Lizenzen* verlinkt. Launcher-Icons (inkl.
Monochrom-Ebene für Designfarben) erzeugt `node tools/make-icons.mjs`.

Es gibt bewusst keine Unit-Tests. Getestet wird per Playwright mit Pixel-Emulation (nutzt das installierte Chrome);
`BASE=http://localhost:4310` zeigt auf einen anderen Dev-Server:

```powershell
node tools/test-import.mjs   # Backup importieren, alle Seiten als Screenshot (tools/shots)
node tools/test-flow.mjs     # Stempel-Ablauf mit simulierter Uhr
node tools/test-more.mjs     # Homeoffice-Erkennung, Backup-Roundtrip
node tools/test-swipe.mjs    # Wischen in der Übersicht
node tools/test-native.mjs   # Geofence-Warteschlange, Erinnerungen, Kalender-Sync mit gefälschtem Plugin
```

## Release

Ein Tag `v…` baut eine signierte APK und legt ein GitHub-Release an (`.github/workflows/release.yml`):

```powershell
git tag v1.0.0
```

```powershell
git push origin v1.0.0
```

Die Versionsnummer in der App ist der Tag; `versionCode` ist die Laufnummer des Workflows.

### Signaturschlüssel (einmalig)

Android installiert Updates nur, wenn sie mit demselben Schlüssel signiert sind. **Schlüssel sicher aufbewahren** –
geht er verloren, muss die App deinstalliert werden, und dabei werden ihre Daten gelöscht (vorher Backup!).

```powershell
keytool -genkeypair -v -keystore stempeluhr-release.jks -alias stempeluhr -keyalg RSA -keysize 4096 -validity 36500
```

Danach im Repository unter *Settings → Secrets and variables → Actions* (oder per `gh secret set`) hinterlegen:

| Secret | Inhalt |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | `[Convert]::ToBase64String([IO.File]::ReadAllBytes("stempeluhr-release.jks"))` |
| `ANDROID_KEYSTORE_PASSWORD` | Passwort des Keystores |
| `ANDROID_KEY_ALIAS` | `stempeluhr` |
| `ANDROID_KEY_PASSWORD` | Passwort des Schlüssels |

`*.jks` steht in `android/.gitignore` – den Keystore nie committen.

## Auf das Handy bringen

1. Unter *Releases* die neueste `stempeluhr-v….apk` auf dem Pixel herunterladen und öffnen
   (beim ersten Mal „Installation aus dieser Quelle zulassen“ bestätigen)
2. In der App unter *Mehr → Backup importieren* das letzte Backup auswählen
3. *Mehr → Kalender*: Kalenderzugriff erlauben – „Arbeit“ wird automatisch gewählt
4. *Mehr → Arbeitsorte*: Büro-Standort anlegen, dann *Automatisch stempeln* einschalten und
   Standort **„Immer zulassen“** sowie Benachrichtigungen erlauben

Updates: neue APK über *Mehr → Nach Updates suchen* laden und drüber installieren – die Daten bleiben erhalten.

### Umzug von der PWA

Die bisherige PWA speichert ihre Daten im Browser, die App getrennt davon. Darum vorher in der PWA
*Mehr → Backup exportieren* und das Backup in der App importieren. Bereits per Link oder Google-API eingetragene
Abwesenheiten werden beim ersten Sync im gewählten Kalender wiedererkannt (gleicher Titel und Zeitraum), statt doppelt
angelegt zu werden. Danach können GitHub Pages (Repository-Einstellungen), die Google-OAuth-Client-ID und ein
MacroDroid-Geofence-Makro abgeschaltet werden.

### Automatisch stempeln

- **Betreten** eines Büro-Standorts stempelt ein – Zeitpunkt + „Weg zum Büro“ (Standard 5 min), nur an den gewählten
  Wochentagen und im Uhrzeitfenster (Standard Mo–Fr, 05:00–13:00). Läuft schon eine Arbeitszeit, passiert nichts.
- **Verlassen** stempelt aus – Zeitpunkt − „Weg zum Auto“ (Standard 5 min), zu jeder Uhrzeit, aber nur, wenn die laufende
  Arbeitszeit als Büro erfasst ist (eine Fahrt am Büro vorbei beendet keinen Homeoffice-Tag).
- War man kürzer im Büro als beide Wege zusammen, wird das Einstempeln automatisch zurückgenommen.
- Jede Aktion meldet sich per Benachrichtigung mit **„Rückgängig“**.
- Geofences brauchen mindestens 100 m Radius; kleinere Radien werden dafür auf 100 m vergrößert.
  Nach Neustart oder Update werden Geofences und Erinnerungen automatisch neu gesetzt.
