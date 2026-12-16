# Backup- und Importformat `hrv-backup`, Version 1

Ein Backup ist eine ZIP-Datei. Dasselbe Format dient für das Vollbackup der App, für die
Wiederherstellung und für den Erstimport eines vorhandenen Bestands.

```
<name>.zip
├── manifest.json            Pflicht
├── recordings/<study_id>.zip   eine Datei je Aufnahme mit Rohdaten (beliebig viele)
├── summaries.csv            optional: Messungen ohne Rohdaten
├── analyses.json            optional: gespeicherte Auswertungen der App
└── settings.json            optional: Einstellungen der App
```

## manifest.json

```json
{
  "format": "hrv-backup",
  "format_version": 1,
  "created": "2026-12-16T12:37:33+00:00",
  "created_by": "EKG-Logger 2.0.0",
  "note": "freier Text",
  "recordings": [
    {
      "study_id": "7a8812d3-…",
      "file": "recordings/7a8812d3-….zip",
      "study_datetime": "2026-12-16T11:28:13.653Z",
      "source": "KardioAS",
      "sha256": "Prüfsumme der inneren ZIP-Datei"
    }
  ],
  "summaries": "summaries.csv"
}
```

## Aufnahme (`recordings/<study_id>.zip`)

Genau das Exportformat einer Einzelaufnahme, alle Dateien auf oberster Ebene:

| Datei | Pflicht | Inhalt |
|---|---|---|
| `study_meta.json` | ja | Metadaten, mindestens `study_id`, `study_datetime` (ISO 8601, UTC mit `Z`), `ecg_sampling_rate_hz` |
| `rr_raw.csv` | ja | Kommentarzeilen mit `#` erlaubt; Spalten mindestens `t_ms`, `rr_ms` |
| `ecg_raw.tsv` | nein | `time_s`, `ecg_uV` |
| `ecg_packets.csv`, `markers.csv` | nein | wie im Export des EKG-Loggers |

Zusätzliche Metadaten, die App und Referenzskript auswerten (alle optional):
`posture` (liegend, sitzend, stehend), `context` (morgens, tagsueber, abends), `note`,
`protocol` (ruhe, stehtest, frei, uebung), `settle_seconds`, `stand_at_seconds`,
`wellbeing_0_10`, `garmin_night_hrv_ms`, `symptoms` (Liste), `meal_last_2h`, `caffeine`,
`ecg_sampling_rate_estimated_hz`, `source` (z. B. KardioAS, EKG-Logger), `synthetic` (true bei Testdaten).

Exporte aus KardioAS haben dasselbe Format und lassen sich auch einzeln importieren.

## summaries.csv (Messungen ohne Rohdaten)

Für Werte aus anderen Apps, aus PDF-Berichten oder von Hand, z. B. der Garmin-Nachtwert.
UTF-8, Komma als Trennzeichen, Punkt als Dezimaltrennzeichen, leere Zelle = unbekannt.

| Spalte | Bedeutung |
|---|---|
| `entry_id` | eindeutige ID (Duplikaterkennung) |
| `datetime` | ISO 8601 mit Zeitzone |
| `source` | Herkunft, z. B. „KardioAS-PDF“, „Elite HRV“, „Garmin (manuell)“ |
| `quality` | z. B. „Herstellerwert, nicht nachgerechnet“, „Wert und Datum ungefähr“ |
| `protocol`, `posture`, `context` | wie oben |
| `hr_bpm`, `rmssd_ms`, `sdnn_ms`, `lf_ms2`, `hf_ms2`, `lf_hf`, `stressindex`, `extra_beats` | Kennzahlen, soweit bekannt |
| `stand_rise_bpm` | Pulsanstieg im Stehtest |
| `garmin_night_hrv_ms`, `wellbeing_0_10` | Tageswerte |
| `note` | freier Text |

## Regeln für den Import

1. Vorschau vor dem Import: Anzahl Aufnahmen und Einträge, Zeitraum, Duplikate.
2. Duplikate über `study_id` bzw. `entry_id` erkennen und überspringen; nie bestehende Daten überschreiben.
3. Prüfsumme (`sha256`) kontrollieren; fehlerhafte Einträge melden, den Rest importieren.
4. Aufnahmen nach dem Import im Web Worker auswerten, mit Fortschrittsanzeige.
5. Einträge ohne Rohdaten im Verlauf sichtbar, aber anders markiert (z. B. hohler Punkt mit Herkunft
   und Qualität im Tooltip) und standardmäßig nicht im persönlichen Normalbereich mitgerechnet.
6. Das Vollbackup der App erzeugt genau dieses Format; Export → Import muss verlustfrei sein.
