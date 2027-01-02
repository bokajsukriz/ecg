# Backup- und Importformat `hrv-backup`, Version 1

Ein Backup ist eine ZIP-Datei. Dasselbe Format dient für das Vollbackup der App, für die
Wiederherstellung und für den Erstimport eines vorhandenen Bestands.

```
<name>.zip
├── manifest.json            Pflicht
├── recordings/<study_id>.zip   eine Datei je Aufnahme mit Rohdaten (beliebig viele)
├── summaries.csv            optional: Messungen ohne Rohdaten
├── analyses.json            optional: gespeicherte Auswertungen der App
├── garmin.json              optional: Daten von Garmin (siehe unten)
├── bildschirm.json          optional: Bildschirmzeit (siehe unten)
├── computer.json            optional: Zeit am Computer (siehe unten)
├── settings.json            optional: persönliche Einstellungen (Format hrv-settings, siehe unten)
└── app_settings.json        optional: Oberflächen-Einstellungen der App (ab 2.2; vorher in settings.json)
```

Ein Container darf auch nur `settings.json` enthalten (reiner Einstellungs-Export); eine einzelne
`settings.json` lässt sich ebenso importieren.

## manifest.json

```json
{
  "format": "hrv-backup",
  "format_version": 1,
  "created": "2027-01-10T09:00:00+00:00",
  "created_by": "EKG-Logger 2.0.0",
  "note": "freier Text",
  "recordings": [
    {
      "study_id": "synth-01-ruhe-normal",
      "file": "recordings/synth-01-ruhe-normal.zip",
      "study_datetime": "2027-01-04T06:40:00Z",
      "source": "EKG-Logger",
      "sha256": "Prüfsumme der inneren ZIP-Datei"
    }
  ],
  "summaries": "summaries.csv",
  "settings": "settings.json",
  "app_settings": "app_settings.json"
}
```

`garmin` (ab 3.13, Datei `garmin.json`), `screen` (`bildschirm.json`), `computer` (ab 3.46, `computer.json`), `settings`, `app_settings` (ab 2.2) und `synthetic` (true bei Testdaten) sind optional. Backups älterer
Versionen ohne diese Schlüssel bleiben gültig. Optional ist auch `skipped` (ab 3.46): Liste der nicht lesbaren und deshalb nicht gesicherten Messungen mit `study_id`, `study_datetime` und `error`.

## garmin.json (`garmin-daten`, Version 1, optional)

Von Garmin geladene Daten: `days` (Werte je Tag, `date` als Datum), `raw` (Garmins Antworten ohne Konto- und Ortsangaben: `key` =
Abfrage und erster Tag, `from`, `to`, `at` = Abrufzeit in ms, `json`), `state` (je Abfrage lückenlos vorhanden von `a` bis `b`, Ziel `goal`)
und `info` (letzter Abruf; ab 3.37 `cap` = Abfragen bis zur Sperre durch Garmin mit Tag, `best` = meiste Abfragen an einem Tag ohne Sperre). Unbekanntes wird beim Einspielen verworfen. Der Garmin-Schlüssel ist nie enthalten.

## bildschirm.json (`bildschirmzeit`, Version 1, optional, ab 3.29)

Bildschirmzeit, im Manifest unter `screen`: `days` mit `date`, `at` (Stand in ms) und `seg` (Abschnitte mit entsperrtem Bildschirm: Beginn und Dauer in
Sekunden ab Mitternacht, Paketkennung der App), `apps` (Kennung → Name) und `skip` (Kennung → `true`, wenn die App nicht mitzählen soll, `false`, wenn doch;
fehlt sie, gilt die Vorgabe der App). Nur im Vollbackup, nicht im Backup einer einzelnen Messung, im Chat-Paket oder im EKG-Export.

## computer.json (`computerzeit`, Version 1, optional, ab 3.46)

Zeit am Computer aus ActivityWatch, im Manifest unter `computer`:

```json
{ "format": "computerzeit", "format_version": 1,
  "days": [ { "date": "2027-01-04", "at": 1799103600000, "part": false, "seg": [[32400, 1800]] } ] }
```

`date` ist der Tag, `at` der Zeitpunkt in ms, bis zu dem die Aufzeichnung reicht (höchstens Ende des Tages). `part` ist `true` beim ersten Tag der Aufzeichnung,
dessen Anfang fehlt. `seg` enthält die aktiven Abschnitte: Beginn in Sekunden ab Mitternacht und Dauer in Sekunden. Programme, Fenstertitel, Internetseiten und
der Name des Computers sind nie enthalten. Beim Einspielen werden gleiche Tage vereint, Überschneidungen zählen einmal. Nur im Vollbackup, nicht im Chat-Paket.

## settings.json (`hrv-settings`, Version 1)

```json
{
  "format": "hrv-settings", "format_version": 1, "synthetic": false,
  "updated": "2027-01-10T09:00:00Z", "note": "",
  "person": { "age_years": null },
  "walk": { "hr_limit_bpm": null, "alpha1_alert": true, "alpha1_threshold": 0.75 },
  "breathing": { "inhale_s": 4, "exhale_s": 6, "duration_min": 5, "baseline_min": 1 },
  "rest_reference": { "posture": null, "hr_bpm": null, "hr_sd": null, "ln_rmssd_mean": null, "ln_rmssd_sd": null, "n": null, "source": null },
  "night_hrv_reference": { "typical_ms": null, "low_ms": null },
  "overview": { "load_threshold": null },
  "display": { "live_rmssd_free": true, "live_rmssd_exercise": true, "live_alpha1_walk": true }
}
```

`null` bedeutet Voreinstellung. Unbekannte Schlüssel bleiben beim Import und Speichern erhalten. Werte
außerhalb des erlaubten Bereichs gelten als nicht gesetzt.

## Aufnahme (`recordings/<study_id>.zip`)

Genau das Exportformat einer Einzelaufnahme, alle Dateien auf oberster Ebene:

| Datei | Pflicht | Inhalt |
|---|---|---|
| `study_meta.json` | ja | Metadaten, mindestens `study_id`, `study_datetime` (ISO 8601, UTC mit `Z`), `ecg_sampling_rate_hz` |
| `rr_raw.csv` | ja | Kommentarzeilen mit `#` erlaubt; Spalten mindestens `t_ms`, `rr_ms` |
| `ecg_raw.tsv` | nein | `time_s`, `ecg_uV` |
| `ecg_packets.csv`, `markers.csv` | nein | wie im Export des EKG-Loggers |
| `belly.csv` | nein | `t_s`, `x`, `y`, `z`: Handy auf dem Bauch; Sekunden ab Aufnahmebeginn nach der Uhr des Handys, Beschleunigung in m/s², Mittel je 100 ms |

Zusätzliche Metadaten, die App und Referenzskript auswerten (alle optional):
`posture` (liegend, sitzend, stehend, gehend), `context` (morgens, tagsueber, abends), `note`,
`protocol` (ruhe, stehtest, frei, gehen, uebung), `settle_seconds`, `stand_at_seconds`,
`wellbeing_0_10`, `garmin_night_hrv_ms`, `symptoms` (Liste), `meal_last_2h`, `caffeine`,
`ecg_sampling_rate_estimated_hz`, `source` (z. B. KardioAS, EKG-Logger), `synthetic` (true bei Testdaten).

Nur beim Protokoll `gehen`: `walk_end_seconds` (Sekunde ab Aufnahmebeginn, an der das Gehen
endete; danach folgt die Erholung), `hr_limit_bpm` (Pulsgrenze, falls eingestellt), `route`
(Name der Strecke), `recovery_posture` (stehend, sitzend), `planned_walk_seconds` (bei fester Dauer).
Fehlt `walk_end_seconds`, nimmt das Referenzskript die Aufnahmedauer minus 120 s an.

Ab App 2.1 (nur ergänzt, ältere Dateien bleiben gültig): `mode` (Messmodus der App: morgen, ruhe,
aktivitaet, atemuebung), `activity` (spaziergang, offen, arztbesuch, haushalt, sonstiges), `breathing_pattern`
(4-6, 4-8, seufzen), `settle_skipped` (true, wenn das Einschwingen übersprungen wurde). Neues Protokoll
`aktivitaet`: Aufnahme läuft bis „Fertig“, ohne Erholungsphase; `hr_limit_bpm` wie beim Gehen. Das
Referenzskript kennt dieses Protokoll nicht und wertet solche Aufnahmen wie eine Ruhemessung aus.

Ab App 2.2 (nur ergänzt): `wall_duration_seconds` (Dauer nach Wanduhr) und `time_base: "strap"`
(`actual_duration_seconds` ist Gurtzeit = EKG-Samples / geschätzte Abtastrate); bei der Atemübung
`pacer_inhale_s`, `pacer_exhale_s`, `pacer_start_seconds` (Taktstart in Sekunden auf der RR-Achse, davor
der Ausgangswert ohne Takt); beim Gehen mit Live-α1 `alpha1_threshold`, `alpha1_alert`. `markers.csv` hat
die zusätzliche Spalte `uncertain` (1 = Position geschätzt: App war im Hintergrund oder Lücke > 3 s);
`t_ms` liegt auf der RR-Achse (Summe der RR-Abstände), `ecg_sample` auf der EKG-Achse. Marker-Bezeichnungen
u. a. `Stehen bleiben`, `Aufstehen`, `Markierung`, `takt_start`, `alarm_alpha1`, `alarm_puls`, ab Auswertung 3.6 `pause_start`, `pause_end`.

Ab App 3.8 (nur ergänzt): `breathing_pattern` auch `p4.5` bis `p7` (gleichmäßiges Tempo in Atemzügen pro Minute, 40:60) und
`resonanz` (Resonanztest). Dann steht in `resonance` der Block: `test` (Kennung des Tests), `block` (0 bis 11, zwei je Tag) und
`steps` mit `per_min`, `start_s`, `end_s` (RR-Achse) (bis App 3.11.0 auch `comfort`, 1 bis 3 oder null, seitdem ohne Bedeutung);
`pacer_*` fehlt, weil das Tempo wechselt. Marker `resonanz_<Tempo>` und `resonanz_normal`.

Ab App 3.42 (nur ergänzt): `protocol` auch `handyvergleich` (im Sitzen, ein Teil mit und ein Teil ohne Handy). Dann steht in `phone_compare` die Liste
`steps` mit `key` (`handy` oder `ohne`), `start_s`, `end_s` (RR-Achse). Marker `vergleich_handy` und `vergleich_ohne`.

Handy auf dem Bauch (Versuch, nur ergänzt): Bei der Atemübung steht dann in `belly` Beginn und Ende des Takts als `start_s`, `end_s`
(Sekunden auf der Uhr von `belly.csv`, nicht auf der RR-Achse).

Ab Auswertung 3.3 (nur ergänzt, ältere Dateien bleiben gültig, fehlende Angaben werden wie bisher behandelt):
`ecg_raw.tsv`/`time_s` legt das EKG auf das Abtastraster von `ecg_sampling_rate_hz`; springt `time_s` um mehr als
1,5 Abtastintervalle, gilt das als Lücke (ohne `time_s` oder bei nicht steigender Zeit: fortlaufend ohne Lücken).
`rr_raw.csv` darf die Spalten `contact_supported`, `contact_detected` (0/1; Schläge ohne Hautkontakt werden wie
Messfehler ersetzt) und `arrival_ms` (Ankunftszeit der Meldung, ms ab Aufnahmebeginn; dauerhafte Sprünge von
`arrival_ms` − `t_ms` zählen als RR-Lücke, außer an einer Warnung „Neu verbunden ab RR-Index N“ in `warnings`;
bei Rückstau oder rückwärts laufender Differenz bleibt `rr_luecken` leer)
enthalten. Der Marker `Aufstehen` in `markers.csv` (`t_ms` auf der RR-Achse) hat beim Stehtest Vorrang vor
`stand_at_seconds`.

Ab Auswertung 3.6 (nur ergänzt): Ein roher Abstand in `rr_raw.csv` über 2500 ms gilt als Signallücke und zählt in
`rr_luecken` (auch ohne `arrival_ms`). Beim Gehen und bei Aktivitäten markieren `pause_start` und `pause_end` in
`markers.csv` eine Pause unterwegs (eine offene Pause dauert bis zum Ende des Gehens); gesetzte Pausen haben Vorrang
vor der automatischen Erkennung. Neue Ergebnisspalte `puls_stehen_letzte3` (Stehtest, Mittel der letzten 3 min).

Exporte aus KardioAS haben dasselbe Format und lassen sich auch einzeln importieren.

## summaries.csv (Messungen ohne Rohdaten)

Für Werte aus anderen Apps, aus PDF-Berichten oder von Hand, z. B. der Garmin-Nachtwert.
UTF-8, Komma als Trennzeichen, Punkt als Dezimaltrennzeichen, leere Zelle = unbekannt.
Fehlende Spalten gelten ebenfalls als unbekannt (ältere Dateien haben z. B. die Geh- oder Tagebuch-Spalten noch nicht).

| Spalte | Bedeutung |
|---|---|
| `entry_id` | eindeutige ID (Duplikaterkennung) |
| `datetime` | ISO 8601 mit Zeitzone |
| `source` | Herkunft, z. B. „KardioAS-PDF“, „Elite HRV“, „Garmin (manuell)“ |
| `quality` | z. B. „Herstellerwert, nicht nachgerechnet“, „Wert und Datum ungefähr“ |
| `protocol`, `posture`, `context` | wie oben |
| `hr_bpm`, `rmssd_ms`, `sdnn_ms`, `lf_ms2`, `hf_ms2`, `lf_hf`, `stressindex`, `extra_beats` | Kennzahlen, soweit bekannt |
| `stand_rise_bpm` | Pulsanstieg im Stehtest |
| `walk_hr_steady_bpm`, `walk_hrr60_bpm`, `route` | beim Gehen: Puls im gleichmäßigen Abschnitt, Abfall in 1 min, Strecke |
| `garmin_night_hrv_ms`, `wellbeing_0_10` | Tageswerte |
| `steps` | Tagebuch: Schritte des Tages (ganze Zahl, z. B. von der Garmin-Uhr); neu, hinten angehängt |
| `garmin_stress` | Tagebuch: Garmin-Stress, Tagesdurchschnitt 0–100; neu, hinten angehängt |
| `note` | freier Text |
| `mode`, `counts` | nachgetragene Messung: Art (`ruhe`, `morgen`); `counts` = 1: zählt wie eine eigene Messung für Bezug und Mittel; neu, hinten angehängt |
| `est` | Tagebuch: aus der Akte nachgetragene, geschätzte Felder, Namen mit `; ` getrennt; `quality` ist dann „nachgetragen, geschätzt“ oder „teils nachgetragen, geschätzt“; neu, hinten angehängt |
| `symptoms`, `activities` | Tagebuch: `Name:Stufe` mit `; ` getrennt, Stufe 1 = leicht, 2 = mittel, 3 = stark (z. B. `Schwindel:2; Haushalt:1`) |
| `garmin_auto` | Tagebuch: von Garmin übernommene Werte als JSON, z. B. `{"steps":3000}`; neu, hinten angehängt |
| `head_morning` | Tagebuch: Kopf am Morgen, 1 = klar, 2 = mittel, 3 = schlecht; ab 3.46, hinten angehängt |

Im Chat-Paket steht derselbe Wert in `verlauf.csv` in der Spalte `kopf_morgen`. Die Einstellung `actArea` in `app_settings.json` (ab 3.46) ordnet
geistigen Aktivitäten einen Bereich zu, als `{ "Name": "denken" | "menschen" | "aufregung" }`. Beim Einspielen werden fehlende Zuordnungen ergänzt, eigene bleiben.

Benannte Abschnitte der Tageskurve (ab 3.34) sind Zeilen mit `entry_kind` = `act`: `datetime` (Beginn), `act_name`, `act_min` (Dauer in Minuten) und `act_strength` (1 = leicht, 2 = mittel, 3 = schwer); ohne Name und Stufe heißt „weiß ich nicht mehr“. Automatisch eingetragene Telefonate (ab 3.40) haben eine `entry_id`, die mit `act-anruf-` beginnt, und bis zur Bewertung kein `act_strength`. Messenger- und Videoanrufe (ab 3.46) haben die Kennung `act-messenger-<Beginn>` (Beginn in ms) und verhalten sich ebenso. Dasselbe gilt für selbst gemessene Aktivitäten (ab 3.41) mit `act-messung-` und der Kennung der Messung und für Aktivitäten der Garmin-Uhr mit `act-uhr-`; „Offene Messung“ oder „Aktivität laut Uhr“ als `act_name` heißt: noch nicht benannt.

Vorgemerktes (ab 3.46) sind Zeilen mit `entry_kind` = `plan`: `datetime` (Zeitpunkt), `act_name` und `plan_time` (Uhrzeit `HH:MM`, leer ohne Uhrzeit; `datetime` steht dann auf 12 Uhr). Sie sind Pläne und zählen nirgends als Belastung. `plan_time` ist neu und hinten angehängt.

## Regeln für den Import

1. Vorschau vor dem Import: Anzahl Aufnahmen und Einträge, Zeitraum, Duplikate.
2. Duplikate über `study_id` bzw. `entry_id` erkennen (Tageseinträge auch über den Kalendertag). Rohdaten nie ersetzen; Angaben einzeln abgleichen, nach Vorschau überschreiben oder nur ergänzen. Leere Felder löschen nichts.
3. Prüfsumme (`sha256`) kontrollieren; fehlerhafte Einträge melden, den Rest importieren.
4. Aufnahmen nach dem Import im Web Worker auswerten, mit Fortschrittsanzeige.
5. Einträge ohne Rohdaten im Verlauf sichtbar, aber anders markiert (z. B. hohler Punkt mit Herkunft
   und Qualität im Tooltip) und standardmäßig nicht im persönlichen Normalbereich mitgerechnet.
6. Das Vollbackup der App erzeugt genau dieses Format; Export → Import muss verlustfrei sein.
7. App-Einstellungen: Beim ersten Start werden alle übernommen, später fehlende ergänzt und eigene Listen vereint. Persönliche Einstellungen werden weiter getrennt von Aufnahmen bestätigt; die Vorschau zeigt jede Änderung alt → neu.
8. Endgültig Gelöschtes auslassen, außer es ist ausdrücklich gewünscht.

## Testdaten zur Tageskurve (`tageskurve-test`, Version 1)

`tageskurve-testdaten.json` (`docs/curveexport.js`) ist kein Backup, die App spielt es nicht ein. `tage` enthält bis zu 30 Tage: `tag` (0 = Tag des Exports, −1 = Vortag),
`puls` (720 Werte im Abstand von `schritt_min` = 2 Minuten ab Mitternacht, `null` = kein Wert), `aufgewacht_min` und `eingeschlafen_min` (Minuten ab Mitternacht), `einbruch`, `infekt`,
`uhr` (Aktivitäten der Uhr) und `benannt` (Beginn, Dauer, Name, Stufe). Eigene Aktivitäten heißen nur „eigene“ mit der Art der Anstrengung.

## EKG-Export ohne persönliche Angaben (`ekg-anonym`, Version 1)

`ekg-anonym.zip` (`docs/anonexport.js`) ist kein Backup, die App spielt es nicht ein. `manifest.json` nennt `format`, `format_version` und die
Aufnahmen; je Aufnahme gibt es `ekg-001.zip` usw. mit den Dateien einer Aufnahme (siehe oben), lesbar mit `parseRecordingZip()`. Abweichungen:

- `study_meta.json` enthält nur Felder einer festen Liste (Zahlen und feste Wörter). `study_id` ist die laufende Nummer, `study_datetime` fehlt.
  Die geschätzte Abtastrate ist auf 0,1 Hz gerundet. Reihenfolge: Messart EKG zuerst, dann nach Länge, nicht nach Datum.
- `ecg_raw.tsv` hat die Spalte `time_s` nur bei Aufnahmen mit Lücken; sonst sind die Werte fortlaufend abgetastet.
- `markers.csv` enthält nur die festen Marker `gespürt` und `Markierung`. `ecg_packets.csv` (Uhrzeit des Gurts) fehlt.
- Zeitstempel im ZIP sind fest auf den 1.1.1980 gesetzt.

## Datei für die KI-Auswertung (`paispace-ki-auswertung.txt`)

`paispace-ki-auswertung.txt` (`docs/kiexport.js`) ist kein Backup, die App spielt sie nicht ein. Reiner Text (Markdown, Tabellen als CSV-Blöcke, Dezimalpunkt, leeres Feld = nicht bekannt). Aufbau:

1. Falls ausgefüllt **Worum geht es?** (eigener Text und Krankheitsbeginn), dann **Auftrag** an die KI und **Erklärung** der Daten und ihrer Schwächen.
2. **Kennzahlen:** K1 Überblick je Wert, K2 Mittel nach Art des Tages, K3 rund um den Beginn eines Einbruchs, K4 Zusammenhänge zwischen Tageswerten, K5 Mittel je Woche, K6 Mittel je Wochentag, K7 wie oft nach möglichen Auslösern ein Einbruch begann, K8 vor und seit Krankheitsbeginn, dazu der Puls am Handy.
3. **Tabellen:** T1 Tage, T2 Puls je Stunde, T3 Aktivitäten mit Uhrzeit, T4 Messungen mit dem Brustgurt (ohne EKG), T5 Belastungen und ihre Folgen, T6 Wochenfragebogen, T7 Handyzeit je App, T8 Notizen.

Abschnitte ohne Werte fehlen. Statt des Datums steht eine Tagesnummer (0 = Tag des Exports) mit Wochentag, selbst vergebene Namen sind durch Nummern ersetzt.
Ab 3.46 hat T1 zusätzlich die Spalten `kopf_denken`, `kopf_kontakt`, `kopf_aufregung` (Punkte, Teile von `aktiv_kopf`), `computer_min` (Minuten am Computer, nur vollständige Tage)
und `kopf_morgen` (1 = klar, 2 = mittel, 3 = schlecht). In T3 kann `quelle` auch `Messenger` sein.
Nur auf Wunsch dabei: Notizen (T8), selbst vergebene Namen von Aktivitäten, Symptomen und Strecken, App-Namen (T7) und echtes Datum. Gerätenamen, Kennungen und Zugangsdaten sind nie enthalten.
