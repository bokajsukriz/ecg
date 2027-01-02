# EKG-/HRV-Logger

Progressive Web App für Android/Chrome: misst RR-Abstände und Roh-EKG eines Polar-H10-Brustgurts, speichert alles
dauerhaft und nur lokal auf dem Gerät und wertet jede Messung sofort aus (Puls, RMSSD, Atmung aus dem EKG,
Extraschläge, Stressindex, PNS-Index, Stehtest …).

**Kein Medizinprodukt, keine Diagnosen. Bei Druck oder Schmerz in der Brust, Ohnmacht oder starker Atemnot: 112.**

Adresse: **https://bokajsukriz.github.io/ecg/** (Einrichtung: `doku/DEPLOYMENT.md`)

Dieses Repository ist öffentlich und enthält **keine echten Daten**, nur Code, Dokumentation und synthetische
Testdaten (siehe „Datenschutz im Repository“).

## Bedienung

**Erster Start:** „Backup einspielen“ (ZIP im Format `hrv-backup` aus `IMPORT_FORMAT.md`, einzelne
Aufnahme-ZIPs oder `summaries.csv`; Mehrfachauswahl) oder „Leer starten“. Vor dem Import zeigt die App, was neu
ist und was schon vorhanden ist. Vorhandene Einträge werden Angabe für Angabe abgeglichen (jede Frage, Beschwerde, Aktivität, Notiz einzeln): Die Vorschau
zeigt „bisher → neu“, das Backup überschreibt Abweichendes oder ergänzt ohne Häkchen nur Leeres. Leere Felder im Backup löschen nichts. Endgültig Gelöschtes bleibt auch nach einem Import weg, außer man holt es mit dem Häkchen zurück.

**Messen:** Messmodus antippen, Ruhe startet sofort, Morgen, Aktivität, Atemübung und EKG nach einer Rückfrage. Beim
ersten Mal Polar H10 auswählen, danach verbindet die App den gemerkten Gurt direkt.
Vor jedem Start prüft sie, ob der Gurt Daten liefert, und verbindet sonst neu (z. B. nach Nutzung in einer anderen App).

| Modus | Ablauf |
|---|---|
| Morgen | liegend, Einschwingen (Standard 60 s) + 5 min; optional mit Stehtest zur Abklärung (nicht regelmäßig): vor dem Start Sicherheitsregeln und Beschwerden, danach Signal „Jetzt aufstehen“ (Vibration, Ton, Vollbild), 10 min stehen. „Ich muss mich hinlegen“ beendet sofort; ein Abbruch wegen Beschwerden gilt immer als auffällig |
| Ruhe | liegend, Einschwingen + 5 min |
| Aktivität · Spaziergang | Strecke „TT“, nach „Starten“ sofort losgehen, Dauer offen. Am Ende „Beenden“ (sofort auswerten) oder „2 min stehen“ (Erholung im Stehen, automatisches Ende 125 s nach dem Marker) |
| Aktivität · Offene Messung | läuft ohne Zeitlimit bis „Fertig“, ohne Erholungsphase. Live-Puls, α1, Pulsgrenze, Pause und Taschenmodus wie beim Spaziergang; ausgewertet werden Pulsverlauf, Mittel, Spitze (10-s-Mittel) und Zeit über der Grenze |
| EKG | 1 min, 5 min oder offen (höchstens 30 min), ohne Einschwingen. Laufendes EKG, vorläufige Markierungen, Taste „Ich spüre was“; danach Muster mit Ausschnitten, Zeitleiste, ganzes EKG und Ausdruck für den Arzt. Keine HRV-Werte, zählt nicht zu Ruhe-Trends (`doku/RHYTHMUS.md`) |
| Atemübung | erst 1 min Ausgangswert ohne Takt, dann 5, 10 (Standard), 15 oder 20 min im Liegen: langsam atmen mit 4 bis 7 Atemzügen pro Minute (Standard 6, Ein- zu Ausatmen 40:60) oder zyklisches Seufzen (2 s ein, 1 s weiter ein, 6 s aus). „Starten“ verbindet den Gurt. Mit Ton Klangschale, ohne Ton Vibration beim Ein-, Weiter-Ein- und Ausatmen. Live: RMSSD und Puls-Hub je Atemzug (Mittel der letzten 3) neben dem Ausgangswert |

- **Resonanztest** (Atemübung → „Langsam atmen“ → „Tempo testen“, mit Gurt): sechs Tempi von 4,5 bis 7 Atemzügen pro Minute, 2 Blöcke am Tag zu je 8 Minuten, Ergebnis nach 4 oder 6 Tagen:
  ein Tempo, ein Bereich oder „kein klarer Favorit“. Nach jedem Block zeigt ein Zwischenstand, welches Tempo mit welchen Werten vorn liegt. Das Tempo ist danach in der Atemübung wählbar. Es zeigt die stärkste Pulsschwankung im Atemtakt, keinen belegten Vorteil gegenüber 6 pro Minute.
  Rechnung in `docs/resonance.js`, Simulation der Entscheidungsregel mit `node tools/resonanz_simulation.mjs`.
- **Atemübung ohne Gurt:** Mit der Auswahl „Ohne Gurt“ startet nur der Taktgeber (gleiche Übung und Dauer,
  Klangschale oder Vibration je nach Ton-Schalter) nach der Uhr des Handys, ohne Bluetooth. Es wird nichts gemessen und nichts gespeichert;
  am Ende steht nur, wie lange geübt wurde (mit dem Handy auf dem Bauch zusätzlich die Karte „Dein Bauch“).
- **Handy auf dem Bauch** (Versuch, nur Android-App): Bei der Atemübung unter „Handy“ wählbar. Der Bildschirm ist dunkel, Ton oder Vibration führen;
  am Ende zeigt „Dein Bauch“ Ein- und Ausatemdauer aus der Bewegung des Handys.
- **Abdunkeln:** Knopf während der Atemübung. Auf schwarzem Bildschirm sind nur der Pulsverlauf in sanftem Rot (ohne Gurt die Atemkurve)
  und ein X zu sehen; der Punkt am Ende der Linie wird beim Einatmen größer und beim Ausatmen kleiner, Ton oder Vibration laufen wie eingestellt weiter.
  X oder „Zurück“ beenden nur das Abdunkeln, die Übung läuft weiter. Warnungen stehen gedämpft unter der Kurve; nach dem Ende bleibt es dunkel mit „Fertig“,
  bis man das X antippt. Die Android-App blendet dabei auch Status- und Navigationsleiste aus. Im Resonanztest fehlt der Knopf, weil der Puls das Atmen beeinflussen würde.
- **Beenden:** „Beenden“ fragt „Speichern und auswerten“, „Verwerfen“ (in den Papierkorb, 30 Tage, ohne Auswertung und Backup)
  oder „Weiter messen“; bei fester Dauer als „Messung vorzeitig beenden?“ mit bisheriger Dauer.
- **Vibration:** prüfbar unter „Mehr → Einstellungen → Persönliche Einstellungen → Vibration testen“. Im Lautlos- und Energiesparmodus unterdrückt Android sie.
- Der **Ton-Schalter** (Lautsprecher) oben auf „Messen“ gilt für Klangschale und alle Signaltöne. Vibrationen kommen unabhängig davon.
- Das Einschwingen lässt sich während der Messung mit „Einschwingen überspringen“ abkürzen (wird in der Aufnahme vermerkt).
- **Darstellung** („Mehr → Einstellungen“): automatisch wie das Handy, hell oder dunkel. Rückmeldungen erscheinen als Einblendung und verschwinden von selbst, Fehler bleiben bis zum Schließen.
- „EKG zeigen“: In jeder Messung mit Gurt und bei den Live-Werten auf „Messen“ lässt sich auf das laufende EKG umschalten und zurück, Aufnahme und Ablauf laufen unverändert weiter. In Bewegung wird nur bei sauberem EKG markiert (`doku/RHYTHMUS.md`), im Resonanztest fehlt die Pulszahl.
- Blindmodus (Standard): Puls und EKG sind bei Morgen, Ruhe mit fester Dauer und Atemübung ausgeblendet.
- **Live-RMSSD:** groß „Sitzung“ (alle Schläge seit dem Startpunkt), klein mit Verlauf „letzte 60 s“, alle 5 s ab 60 s. Startpunkt ist das Ende des Einschwingens, bei der
  Atemübung 0 und noch einmal der Taktstart, im Stehtest auch das Aufstehen, bei den Live-Werten auf „Messen“ das Verbinden. Werte erscheinen 30 s nach dem Startpunkt und ab 20 Schlägen.
  Grau heißt: mehr als 5 % der Schläge im Fenster ersetzt. Nach drei solchen Werten in Folge steht bei Ruhe ohne feste Dauer und Atemübung „Gurt prüfen (anfeuchten, Sitz)“;
  dort ist die Kachel ohne Tippen sichtbar (abschaltbar).
- **Zeitbasis ist die Gurtzeit:** Dauern und Markierungen richten sich nach den Daten des Gurts, nicht nach dem
  Timer der Seite, den Android im Hintergrund drosselt. Ausnahme: Der Takt der Atemübung (Gongs, Tempowechsel, Ende) läuft gleichmäßig nach der Uhr des Handys. Geschätzte Markierungen werden als unsicher vermerkt.
- Hinweise bei Kontaktverlust, Verbindungsabbruch, stummem Gurt (verbunden, aber keine Daten; die App startet ihn selbst neu) und wenn die App in den Hintergrund geht (wird in der Aufnahme vermerkt). Reißt die Verbindung während der Messung ab, versucht es die App ohne Ende weiter; „Neu verbinden“ versucht es sofort.
- **Start:** Ruhe beginnt mit einem Tipp. Morgen (nur liegen oder mit Stehtest), Aktivität (Spaziergang oder offene Messung) und Atemübung (5 oder 10 Minuten, mit oder ohne Gurt) fragen vorher einmal nach.
  Der Bluetooth-Knopf neben dem Lautsprecher zeigt, ob der Gurt verbunden ist, und verbindet oder trennt ihn.
- **Live auf „Messen“:** „Live“ verbindet den Gurt und zeigt Puls, RMSSD, α1 und Stressindex gleichzeitig, jeder mit kleiner Kurve auf gemeinsamer Zeitachse. Antippen macht eine Kurve groß, weiteres Antippen wechselt den Zeitraum (5 min, 15 min, alles) und macht sie wieder klein. Die Messungen starten darunter.
  Bei Bewegung (Beschleunigungssensor des Gurts) sind RMSSD und Stressindex abgeblasst, bis die Bewegung aus ihrem Zeitfenster gefallen ist (1 bzw. 5 min).
- **Kacheln in der laufenden Messung:** eine Kachel ist groß und zeigt ihre Kurve; kleine Kachel antippen macht sie groß, große antippen wechselt den Zeitraum (5 min, 15 min, alles).
  Jeder Messwert hat in allen Ansichten dieselbe Farbe (`metricCls` in `docs/kpi.js`).
- **Atembild:** Monstera oder Panda im Atemtakt, mit Gurt auch die Pulskurve (Puls Schlag für Schlag über der Atemkurve); Antippen oder Wischen wechselt. Im Resonanztest und ohne Gurt fehlt die Pulskurve.
- Angaben zu Befinden, Symptomen und Notizen gehören ins Tagebuch. Früher an Messungen gespeicherte Angaben bleiben erhalten und stehen im Ergebnis.
- Ältere Aufnahmen der früheren Messarten „Stehtest“, „Frei“ und „Gehen“ bleiben erhalten und erscheinen unter
  Morgen, Ruhe bzw. Aktivität.

**Live-α1 bei Aktivität (Spaziergang, offene Messung, früher auch Arztbesuch, Haushalt, Sonstiges), groß angezeigt:** ab Minute 2 alle 20 s „über der Schwelle – keine Entwarnung“ oder „unter der Schwelle“ (DFA α1 über 2 min, trendbereinigt wie im Bericht,
Schwelle 0,75 einstellbar). Nach zwei gültigen Fenstern unter der Schwelle drei kurze Vibrationen, danach 120 s
Pause; abschaltbar. Jeder Hinweis wird als Marker gespeichert und in der Pulsgrafik des Geh-Berichts gezeigt.

**Pulsgrenze und Taschenmodus (Aktivität):** Live-Puls groß sichtbar. Optionale Pulsgrenze unter „Mehr → Einstellungen → Persönliche Einstellungen“
(Standard aus); als Hilfe zeigt die App die Faustregel Ruhepuls + 15 (Mittel der
letzten liegenden Ruhemessungen), außer der Puls liegt schon beim ruhigen Stehen darüber. Liegt das 10-s-Mittel über der Grenze, vibriert das
Handy zweimal lang, höchstens einmal pro Minute; einstellbar sind „Hinweis erst nach … s über der Grenze“ (Standard 0, Vorschlag 20 s)
und „frühestens alle … min wieder“ (1–5, Standard 1). **Pause / Weiter:** Knopf in der Geh-Anzeige (Marker `pause_start`,
`pause_end`); die Pause fällt aus dem Hauptabschnitt und aus α1. Ohne Knopf erkennt die Auswertung längere Pausen selbst
(ab Minute 2 mindestens 30 s mehr als 12/min unter dem Median). **Gurt prüfen:** Ersetzt der Live-Filter in 60 s mehr
als 5 % der Schläge (dreimal hintereinander), erscheint „Gurt prüfen (anfeuchten, Sitz)“. **Taschenmodus:** schwarzer
Vollbild-Overlay mit Touch-Sperre, der Bildschirm bleibt an und zeigt Puls (groß) und Pulsverlauf der ganzen Aufnahme; Entsperren, Pause und Beenden per 2-s-Druck. Keine Ziele, keine Belohnung für längeres oder schnelleres Gehen.

**Tagebuch:** ein Tag pro Seite, mit Wischen (oder ‹ ›) durch die Tage, um auch vergangene Tage nachzutragen.
**Kopf am Morgen** (klar, mittel, schlecht) tippt man zwischen 4 und 13 Uhr auf der Startseite an oder trägt es im Tagebuch nach.
**Abendabfrage** (am besten immer zur gleichen Zeit): Erschöpfung, Denkprobleme, Schwindel, Kopfschmerz, Muskelschmerz und
Muskelschwäche je 0–10, dazu Dip oder Einbruch, Infekt und Belastung; „Schlechter Tag“ fragt nur die Erschöpfung (und den Verlauf eines laufenden Einbruchs). Unbeantwortet bleibt leer
und zählt nie als 0. **Dip oder Einbruch:** Ein Dip ist eine kurze Erschöpfung nach zu viel, ein Einbruch ein Crash. Ab dem Tag nach einem Einbruch fragen Startseite und
Abendabfrage täglich nach dem Verlauf: „Einbruch Tag X“ mit „Weiter“, „W&T“ (tired & wired: Körper erschöpft, Kopf schon aktiviert) oder „Ende“ (zurück auf Baseline). Nach W&T heißt „Weiter“ „Einbruch“, für einen Rückfall. **Fordernde Belastung** mit Beginn, Dauer, Art und Stärke, ab wann es schlechter wurde und ab wann es wieder
war wie vorher; nur was ohnehin anstand. **Wochenfragebogen** (ab Sonntag): acht Zeilen von „Gespräch unter 5 min“ bis „voller
Arbeitstag“, selbst gebaut und nicht geprüft, nur zum Vergleich mit sich selbst.

Befinden 0–10, Aktivitäten und weitere Symptome als Chips mit Stufen (Tippen: leicht → mittel → stark → aus). Der Stift
öffnet die Liste zum Bearbeiten: Art je Aktivität, bei geistigen auch der Bereich (Denken, Kontakt, Aufregung), ausblenden, löschen, neue anlegen. Garmin-Nacht-HRV, Schritte und Garmin-Stress (Tageswerte von der Uhr, von Hand übertragen) und Notiz. Wird sofort gespeichert; darunter die Messungen des Tages. Auf
einem Tag ohne Aktivitäten übernimmt „Aktivitäten vom Vortag übernehmen“ nur diese; Befinden und Beschwerden werden nie kopiert.

**Ruhemessung nachtragen** (Verlauf → Ruhe, oder unter „Mehr → Einstellungen“): Puls und RMSSD ohne Aufnahme von Hand eintragen, später änderbar, z. B. aus Elite HRV.
Mit „Zählt mit“ gehen die Werte in üblichen Bereich, 7-Tage-Mittel und Tageshinweis ein, sonst nur hohler Punkt im Verlauf.

**Tagebuch aus Akte nachtragen** (unter „Mehr → Einstellungen“): kopiert einen Auftrag samt bisherigen Tagebuch-Einträgen für einen Chat, der frühere
Aufzeichnungen in Tageseinträge übersetzt. Die Antwort (JSON) wird eingefügt und nach einer Vorschau übernommen. Eigene Angaben bleiben unverändert,
Nachgetragenes ist in den Verläufen als geschätzt markiert und lässt sich auf derselben Seite oder im Tagebuch später einzeln oder ganz entfernen. Die App sendet dabei nichts, das Kopieren macht man selbst.

**Tageswerte eintragen** (unter „Mehr → Einstellungen“): Stress, Schritte oder Nacht-HRV für viele Tage auf einmal ins
Tagebuch übernehmen, z. B. aus der Garmin-App abgetippt. Eine Zeile je Tag mit Datum und Wert (`20.12. 19`, `2026-12-20;19`,
`20. Dezember 19`; ohne Jahr das jüngste passende Datum bis heute). „Prüfen“ zeigt je Tag neu, ergänzen, schon vorhanden oder
abweichend; abweichende vorhandene Werte bleiben, außer „ersetzen“ ist angehakt.

**Persönliche Einstellungen** (unter „Mehr → Einstellungen“): Alter, Pulsgrenze, α1-Hinweis und -Schwelle, Ausgangswert der Atemübung, Startwert für Ruhe (Lage, Puls, ln RMSSD mit SD, Quelle), Nacht-HRV,
Live-Anzeigen. Jedes Feld mit Hilfetext und „Voreinstellung“; die Voreinstellungen sind neutral (Alter leer,
Pulsgrenze aus, Bezugswerte leer). Die Seite zeigt, welcher Bezug gerade gilt. Export als `settings.json`,
Import mit Vergleich alt → neu. Persönliche Werte stehen nur im Browser-Speicher und in Backups.

**Ergebnis:** direkt nach der Messung oben Puls, RMSSD, Stressindex nach Baevsky und PNS-Index mit dem Durchschnitt aller früheren Messungen derselben Art (Morgen, Ruhe, Ruhe im Stehen, Gehen, übrige Aktivitäten, alle Atemübungen gemeinsam) und eigener Schwankung (Bereich, in dem etwa 19 von 20
Messungen liegen, wenn sich nichts geändert hat). Dazu der Abstand zum Durchschnitt als Plus oder Minus, ohne Pfeile und Wertungsfarben, weil eine
einzelne Messung nicht zeigt, ob es bergauf geht. Der Stressindex zeigt zusätzlich feste Zonen (grün 80–150, darüber orange, darunter grau). Atmung, DFA α1 und SNS-Index stehen eingeklappt unter „Weitere Werte“. Dazu Klartext, aufklappbarer Erklärung der Werte und
deinem **üblichen Bereich** (ln RMSSD Mittel ± 1 SD; etwa jede dritte Messung liegt außerhalb).
Bezug: ohne Tage mit Dip, Einbruch (und die 3 danach) und „tired & wired“, je Tag die erste Messung aus den letzten 60 Tagen (bei seltenen Messungen die letzten 30 Tage mit Messung),
in dieser Rangfolge: mindestens 5 Tage der eigenen Gruppe (Morgen gegen Morgen gleicher Lage, Ruhe gegen Ruhe gleicher
Lage und Tageszeit; „vorläufig“ bis 14 Tage), sonst mindestens 5 Tage gleicher Lage, sonst der „Startwert aus den
Einstellungen“ (wenn die Lage passt), sonst keiner. Demo-Messungen, unsichere Messungen und Messungen mit Mahlzeit in
den letzten 2 h oder Koffein am Messtag zählen nicht. Nach jeder Morgen- und Ruhemessung ein **Tageshinweis** im Ergebnis,
ab 10 Tagen Bezug, angelehnt an Plews et al. 2012/2013: außerhalb sind das 7-Tage-Mittel von ln RMSSD unter
Mittel − 0,5 SD, ein einzelner Tag unter Mittel − 2 SD oder zwei Tage in Folge unter Mittel − 1 SD, Puls über
Mittel + max(5, 2·SD) und Nacht-HRV unter der eingestellten Untergrenze. Liegt der Puls ebenso weit darunter, steht das ohne Wertung dabei. Ab einem Stehtest-Anstieg von 30/min steht
ein Hinweis zur ärztlichen Abklärung in Karte und Bericht. Messungen mit fester Dauer enden mit drei Tönen und
Vibration (abschaltbar). Darunter Details (Puls mit markierten
Extraschlägen, Spektrum mit Atemfrequenz, Poincaré-Diagramm, Medianschlag) und ein eigenständiger HTML-Bericht.
Atemübung: Puls, RMSSD, Atmung gegen Vorgabe, Puls-Hub im Takt und vorher (Median je Atemzyklus) und Kopplung Herz–Atmung; nicht mit Ruhewerten vergleichen, weil langsames Atmen die Schwankung ins LF-Band verschiebt und RMSSD erhöht.

Beim **Spaziergang** eine eigene Karte (Gehdauer, Puls im Hauptabschnitt, Spitze, Zeit über der Grenze, DFA-α1-Median,
nach „2 min stehen“ auch Erholung 1 min), Pulsverlauf mit Grenzlinie und markierter Erholung, darunter α1 je 2-min-Fenster mit Linie bei
0,75, und ein eigener Geh-Bericht. α1 = 0,75 ≈ erste ventilatorische Schwelle ist an Gesunden gezeigt (Rogers et
al. 2021), gilt nur ohne Ermüdung und ist nach Virusinfekten nicht geprüft; Erholungswerte nur mit eigenen Werten
vergleichen.

**Unregelmäßige Herzschlagfolge:** Ist die Folge auffällig unregelmäßig, erklärt die App RMSSD und die übrigen HRV-Werte für nicht deutbar
und lässt die Messung aus allen Vergleichen. Außerdem nennt sie Pausen ab 2 s, wenn im EKG kein Schlag zu sehen ist, plötzliche Serien schneller
Schläge und einen auffälligen Ruhepuls (über 100 oder unter 45/min). Keine Rhythmusdiagnose; geprüft an frei zugänglichen Aufnahmen, siehe [doku/RHYTHMUS.md](doku/RHYTHMUS.md).

**Vergleich mit dem Start:** Zusätzlich zum mitlaufenden Bezug (60 Tage) gibt es einen festen Ausgangswert: für Puls und RMSSD die ersten 4
Wochen mit mindestens 10 Messtagen, für die Beschwerden die ersten 4 ausgefüllten Wochen. Verglichen werden die letzten 4 Wochen. Nach einem
neuen Medikament o. Ä. lässt sich unter „Mehr → Einstellungen“ ein neuer Start setzen.

**Tag (Startseite):** ein Tag, mit ‹ › zu früheren Tagen. In der Android-App stehen oben Tachos mit den Werten der letzten Nacht, der HRV aus der eigenen Morgenmessung mit dem Gurt und der Bildschirmzeit (wenn eingeschaltet; heute verglichen mit normalen Tagen bis zur selben Uhrzeit, frühere Tage mit ganzen Tagen; ausgegraut ohne Werte). Einbruchstage sind neben dem Datum markiert. Die Pulskurve von heute reicht bis eine Stunde nach jetzt und wächst mit, je kürzer der Ausschnitt, desto feiner die Linie (Mittel je 2, 5 oder 10 Minuten). Frühere Tage stehen ganz da.
Der Punkt zeigt, ob ein Wert im üblichen Bereich liegt (grün) oder außerhalb (rot, mit rotem Rahmen). Mehr Schlaf und weniger Bildschirmzeit als üblich gelten immer als normal. Antippen öffnet eine Unterseite mit Verlauf und Vergleich mit Einbrüchen.
Darunter der Puls der Garmin-Uhr über den Tag mit dem Band „sonst um diese Zeit“. „Was hat Kraft gekostet?“ öffnet das Eintragen: Aktivität (Körper, Kopf und Gefühle), Beginn, Dauer und leicht, mittel oder schwer. Einträge stehen als Zeichen unter der Kurve und als Liste;
ein „?“ markiert Abschnitte mit deutlich höherem Puls als sonst, die noch keinen Namen haben. Auch Tippen auf die Kurve trägt ein. Die höchste Stufe je Aktivität kommt ins Tagebuch.
Unter „Mehr → Bildschirmzeit“ lässt sich in der Android-App eine Warnung einschalten, die nach 10 Minuten am Stück (wählbar 5 bis 30) empfiehlt, das Handy wegzulegen.
Unter „Mehr → Telefonate“ lässt sich in der Android-App einschalten, dass Gespräche ab 5 Minuten von selbst eingetragen werden (nur Beginn und Dauer). Sie zählen erst als Belastung, wenn man ihre Stufe angetippt hat.
Messenger- und Videoanrufe kommen ab dem Einschalten dazu, nicht rückwirkend. Erkannt werden sie am Tonmodus, ohne zusätzliche Erlaubnis, ohne App und Namen. Ab Android 12 geht das auch ohne Handyzeit-Warnung, dann mit einem stillen Hinweis.
Unter „Mehr → Computerzeit“ lässt sich eine Datei aus ActivityWatch einlesen (`docs/computertime.js`, Anzeige `docs/computerview.js`). Übernommen werden nur Beginn und Dauer. Die Zeit je Tag steht im Reiter „Bildschirm“ der Android-App.
Mit dem Gurt gemessene Spaziergänge, offene Messungen und auf der Garmin-Uhr gestartete Aktivitäten ab 5 Minuten stehen von selbst dort, auch frühere, und zählen ebenso erst nach dem Antippen. Ist nicht klar, was es war, fragt die App danach. Kommt dieselbe Aktivität mehrfach vor, steht sie nur einmal da: von Hand Eingetragenes vor der Messung, die Messung vor der Uhr.
Ein Graph zeigt die letzten 4 Wochen: Gesamtbefinden (Mittel aus Befinden und 10 minus Erschöpfung) und Belastung
(0 bis 100 wie „Gesamtbelastung“; ohne genug Uhrpuls Punkte aus den Einträgen), Einbrüche beerenrot markiert, „tired & wired“ blass, Dips grau. Antippen zeigt die Werte des Tages.
Wischen nach links oder rechts zeigt stattdessen RMSSD am Morgen und bei der Atemübung (gestrichelt).

**Verlauf → Überblick** (erster Reiter): alles zusammen auf einer Zeitachse (Befinden, Einbruch und Beschwerden, Belastung, HRV nachts
und morgens, Puls nachts und morgens), dazu die letzten Werte als Kacheln, die Tage rund um jeden Einbruch und eine Tabelle aller Tage. Ein Tipp auf einen Tag zeigt die Einzelheiten. Beerenrot steht
nur für Einbrüche; einzelne Werte werden nicht bewertet, unbekannte Tage sind schraffiert. Einen gemeinsamen Verlauf rund um Einbrüche gibt es ab 5 Einbrüchen, den
üblichen Bereich ab 14 Tagen, vorläufig und etwas breiter schon ab 7 (nachts und morgens ohne Dips, Einbruchs- und Infekttage, die 3 Tage danach und „tired & wired“). Belastung ist ab 7 Tagen mit Uhrpuls für alle Tage die Zahl „Gesamtbelastung“ (belastend ab 60), sonst die Summe der Stufen aller Einträge (belastend ab 7 Punkten, änderbar in den Einstellungen). Beides wird nie gemischt.
**Denken, Kontakt, Aufregung** (`docs/areas.js`) zeigt die geistige Anstrengung getrennt, die letzten 7 Tage gegen die 4 Wochen davor.
**Die zwei Tage davor** (`docs/precrash.js`, Anzeige `docs/precrashview.js`) vergleicht die zwei Tage vor jedem Einbruch mit bis zu 4 normalen Tagen im Abstand von höchstens 4 Wochen. Unter 10 Einbrüchen steht jeder einzeln, bis 19 vorläufig, ab 20 mit Aussage. Es ist ein Zusammenhang, keine Ursache.
**Normale Tage und Einbrüche** zeigt für Nacht-HRV, HRV und Puls am Morgen, Stress, Nachtpuls, Ruhepuls, Body Battery und Atmung die Baseline mit Korridor aus den normalen Tagen der letzten 90 Tage, den Schnitt der letzten 7 Tage gegen einen halb so breiten Bereich und die Mittel an normalen Tagen, bei Dip, Einbruch und „tired & wired“.

**Startseite „Tag“** (nur Android-App mit Garmin): Puls der Uhr über den Tag (Mittel je 10 Minuten) mit dem Band „sonst um diese Zeit“ aus anderen Tagen (nur Wachzeit, ab 7 Tagen ohne Einbruch oder Infekt; bis dahin vorläufig verglichen mit der übrigen Wachzeit desselben Tages). Bei bis zu drei Abschnitten mit deutlich höherem Puls in der Wachzeit fragt die App, was war und wie anstrengend (oder „Weiß ich nicht mehr“). Kopfarbeit und Gespräche, die man am Puls oft nicht sieht, lassen sich über „Eintragen“ oder durch Tippen auf die Kurve ergänzen. Die höchste Stufe je Aktivität kommt ins Tagebuch, dort selbst Gewähltes bleibt.

**Gesamtbelastung** (Startseite, nur Android-App mit Garmin): Zahl von 0 bis 100, 50 = eigener üblicher Tag, aus Puls und geistiger Anstrengung. Puls: Alle 10 Minuten zählen 0 bis 3 Punkte, je 10 Schläge über dem ruhigen Wachpuls einer. Kopf und Gefühle: je 10 Minuten eines Eintrags leicht 1, mittel 2, schwer 3, ohne Bewertung wie leicht; Gleichzeitiges zählt einmal. Körperliche Einträge zählen nicht extra, sie stecken schon im Puls. Fehlende Einträge sind unbekannt und nicht null: An jedem Tag, auch an den Vergleichstagen, zählt für Kopf und Gefühle mindestens der eigene übliche Wert (Mittleres der Tage mit bewerteten Einträgen im Umkreis von 45 Tagen, heute anteilig bis jetzt). Ein Tag ohne Einträge wirkt so nicht leichter, und ein Eintrag senkt die Zahl nie. Unter 5 solchen Tagen zählt nur der Puls. Verglichen wird mit bis zu 28 Tagen ohne Einbruch oder Infekt und ohne die 3 Tage danach, heute bis zur selben Uhrzeit. Eigene Rechnung, nicht geprüft; eine niedrige Zahl heißt nicht, dass mehr geht.

**Verlauf → Extraschläge:** alle erkannten Extraschläge im gewählten Zeitraum: Zahl, pro 10 min Messzeit, Anteil an allen Schlägen, Form, Zeitverlauf, Werte je Messart,
die letzten 3 EKG-Ausschnitte und die Messungen zum Antippen. Mittelwerte erst ab 10 min Messzeit. Unklare Abstände, Demo-Messungen und Messungen mit unregelmäßiger Herzschlagfolge zählen nicht mit.

**Verlauf, übrige Reiter:** oben Tabs je Modus und Zeitraum (4 Wochen, 3 Monate, 1 Jahr, Alles). Morgen und Ruhe: RMSSD
(logarithmische Achse), Puls und Stehtest-Anstieg als Punkte mit 7-Tage-Mittel (ein Wert je Tag, RMSSD auf ln
gerechnet, nur innerhalb einer Lage) und üblichem Bereich als Fläche; Ausreißer am Rand mit Zahl; Antippen zeigt
Datum und Wert; eine dünne Linie verbindet die Einzelwerte (nicht über Lücken von mehr als 14 Tagen); Stehtests verschiedener Dauer je Zeitpunkt in eigenen Diagrammen; Stressindex und PNS-Index eingeklappt; Tabelle mit fixierter Datumsspalte (Ruhe mit Lage-Filter).
Aktivität: je Strecke (Puls im Hauptabschnitt, Gehdauer, Erholung 1 min bei gleicher Haltung, α1-Median) und je Art. Atemübung: eigener Verlauf je Übung (RMSSD, Puls-Hub,
Puls) mit 7-Tage-Mittel über alle Übungen, ohne Demo und unsichere. Tagebuch: **Woche für Woche** (Mittel Montag bis Sonntag mit Zahl der Tage, gültig ab 5 Tagen). „Besser“ oder „schlechter“
erscheint nur, wenn Erschöpfung oder Denkprobleme sich stärker ändern als die eigene Schwankung (anfangs 2 Punkte, nach 4 gültigen
Wochen eigene Grenze, nie unter 1 Punkt); dazu ein Trend über 6 Wochen, die Änderungen im Wochenfragebogen (erst nach zwei Wochen
hintereinander) und die Belastungen (Aussage erst ab 8 auswertbaren). Außerdem Befinden, Nacht-HRV, Schritte und Garmin-Stress im Zeitverlauf, Symptome und Aktivitäten der letzten 4 Wochen als
Stufen-Raster, die Heatmap „Empfundene Anstrengung (grob)“ (kognitiv, körperlich und als eigene Zeile Schritte, von 0 bis zum eigenen höchsten Tag); nicht ausgefüllte Tage sind schraffiert und eine Liste aller Tage. Aktivitäten und Atemübungen zählen nie zu Ruhe-Trends, üblichem Bereich oder Ruhe-Mitteln.

## Daten sichern

- **Automatisches Vollbackup:** Unter „Mehr → Sichern“ einmal einen **Backup-Ordner** wählen (z. B. einen
  synchronisierten Ordner). Danach schreibt die App alle 3 Tage, sofern es Neues gibt, still ein vollständiges
  Backup in immer dieselbe Datei `hrv-backup.zip` – sie wächst mit. Sie muss dafür geöffnet sein. Liegen die Daten noch nicht im geschützten Speicher
  (siehe unten), sichert sie nach jeder Messung und nach Änderungen (auch Import, Löschen, Wiederherstellen und Einstellungen) höchstens alle 10 Minuten. Fragt der Browser nach einem
  Neustart wieder nach der Erlaubnis, genügt ein Tipp auf „Jetzt sichern“. Eine unlesbare Messung wird übersprungen und genannt; das letzte vollständige Backup
  bleibt dann als `hrv-backup_alt_<Datum>.zip` liegen. Überschreibt eine andere Installation (Web-App, zweites Handy) `hrv-backup.zip` im selben Ordner,
  bekommt das eigene Backup künftig den Namen `hrv-backup_xxxx.zip`.
- **Vollbackup teilen** unter „Mehr → Sichern“ schickt die Datei z. B. an Google Drive (Teilen braucht immer einen Tipp).
- **Geschützter Speicher:** In Chrome ab 122 liegen die Daten in einem dauerhaften Storage Bucket (`ekg-daten`), den Chrome bei vollem Handy
  stehen lässt. Der Umzug läuft beim Start von selbst, sobald Chrome dauerhaften Speicher zusagt (App installieren hilft) und kein anderes Fenster
  der App offen ist; Stand unter „Mehr → Speicher“. Der Cache mit den Programmdateien ist nicht geschützt: Nach einer Räumung einmal mit Internet öffnen.
- **Neu aufsetzen:** „Mehr → Sichern → Backup einspielen“ → „Alles löschen und neu aufsetzen“ ersetzt alles durch den Stand des Backups.
  „Mehr → Speicher → Alle Daten löschen“ leert die App. Liegt im Backup-Ordner schon ein fremdes oder älteres `hrv-backup.zip`, wird es vor dem
  ersten Sichern als `hrv-backup_alt_<Datum>.zip` aufgehoben.
- Gelöschte Messungen liegen 30 Tage im Papierkorb.
- **Achtung:** „Website-Daten löschen“ im Browser oder Deinstallieren mit Daten entfernt alle Messungen.

## Für Rückfragen im Chat

- **Chat-Paket** (ZIP, < 5 MB): `verlauf.csv` (Spalten wie im Referenzskript, neue hinten), `zusammenfassung.md`
  (Zeitraum, 7-Tage-Mittel mit Zahl der Tage, Woche für Woche, Wochenfragebogen, Belastungen, Auffälligkeiten, Notizen, Methoden), `belastungsereignisse.csv`, `wochenfragebogen.csv`, `aktivitaeten.csv` (benannte Abschnitte der Tageskurve, ohne den Pulsverlauf) und die Rohdaten der letzten N Messungen (Standard 3).
- **EKGs ohne persönliche Angaben:** alle EKGs in einer Datei (`ekg-anonym.zip`), ohne Datum, Gerätename, Notizen und Tagebuch. Die EKG-Form selbst
  kann trotzdem einer Person zugeordnet werden.
- **Für eine KI-Auswertung:** eine Textdatei (`paispace-ki-auswertung.txt`) mit Auftrag, Erklärung, Kennzahlen und Tabellen für bis zu 12 Monate. Notizen, eigene Namen,
  App-Namen und Datum nur auf Wunsch.
- **Testdaten zur Tageskurve** (nur Android-App): Puls der letzten 30 Tage in `tageskurve-testdaten.json`, ohne Datum, Name, Notizen und Namen eigener Aktivitäten.
- **Kurzfassung kopieren:** Markdown-Tabelle der letzten 14 Tage in die Zwischenablage; Spaziergänge in einer eigenen kleinen Tabelle.

## Auswertung

JavaScript-Portierung von `reference/kardio_report.py` im Web Worker, ohne Bibliotheken. Parität mit dem
Python-Referenzskript ist durch Tests gesichert (`doku/PARITAET.md`). Jede Auswertung wird mit
`analysis_version` gespeichert und bei neuer Version automatisch neu berechnet; Rohdaten bleiben unverändert.
Ab Auswertung 3.3 wird die RR-Reihe für das Spektrum mit kubischem Spline interpoliert (HF höher, LF/HF niedriger als
mit 3.2) und vor allen HRV-Werten wie bei Kubios trendbereinigt (Smoothness Priors, λ = 500; RR-Mittel und Puls
ungefiltert); Frequenzwerte erst ab Mindestdauer, Messqualität (`korrigiert_anteil_pct`, `qualitaet_unsicher`) wird gespeichert.
Ein Spike mit Pyodide (Python im Browser) wurde als Ersatz der Auswertung verworfen (`doku/SPIKE_PYODIDE.md`).

### Referenz-Nachrechnung (optional)

Unter „Mehr → Referenz-Nachrechnung“ (`docs/referenz.html`) lassen sich alle Aufnahmen **einmalig** mit dem unveränderten
Python-Referenzskript nachrechnen und mit der JS-Auswertung der App vergleichen. Python läuft über Pyodide (WebAssembly) in einem Web Worker
auf dem Handy; geladen werden einmalig ca. 50 MB Programmcode von `cdn.jsdelivr.net` (Pyodide 314.0.8 mit numpy, scipy, pandas, …)
und das neurokit2-Wheel von `files.pythonhosted.org` (mit Prüfsumme). Messdaten werden nie gesendet. Die Seite hat eine eigene, nur
dort gelockerte CSP (`'wasm-unsafe-eval'`, CDN); die der App bleibt unverändert. Ergebnisse je Aufnahme werden laufend gespeichert,
ein abgebrochener Lauf macht bei der nächsten offenen Aufnahme weiter. Am Ende gibt es eine Übersicht, die Abweichungen (mit Toleranz)
und einen teilbaren Bericht ohne Rohdaten. Der Vergleich nutzt dieselbe Logik und Toleranzen wie die Paritätstests (`docs/analysis/paritaet.js`).
Pyodide bringt andere Paketversionen mit als `tools/requirements-reference.txt`; kleine Unterschiede sind möglich und stehen im Bericht.

Nicht ausgewertet: QT-Zeit, ST-Strecke, „Emotionen“ und ähnliche Profile.

## Gestaltung

Farben stehen als Variablen oben in `docs/style.css` (hell und dunkel). Icons kommen aus dem Sprite `docs/icons.svg`, die Zuordnung steht in
`docs/icons.js`. Lizenzen von Icons und Schrift: `docs/LICENSES-ICONS.md`.

## Formate

- Einzelexport wie bisher (KardioAS-kompatibel, lesbar für `kardio_report.py`); neue Felder in
  `study_meta.json` nur ergänzt: `source`, `protocol`, `settle_seconds`, `stand_at_seconds`,
  `ecg_sampling_rate_estimated_hz`, `background_events`, `posture`, `context`, `wellbeing_0_10`, `symptoms`,
  `meal_last_2h`, `caffeine`, `garmin_night_hrv_ms`; ab 2.2 `wall_duration_seconds`, `time_base`,
  `pacer_*`, `alpha1_*` und in `markers.csv` die Spalte `uncertain`; ab 3.25 `protocol: ekg`, `motion_seconds` ([von, bis) in s)
  und die Markierung `gespürt`; `belly` mit der Datei `belly.csv` (Handy auf dem Bauch).
- Persönliche Einstellungen: `settings.json` im Format `hrv-settings` (siehe `IMPORT_FORMAT.md`).
- Backup: Format aus `IMPORT_FORMAT.md`.

## Entwicklung

```bash
npm install            # Testwerkzeuge; aktiviert den Pre-Commit-Hook gegen echte Daten
npm test               # Unit- und Paritätstests
npm run test:e2e       # Browsertests mit dem Demo-Gurt
npm run serve          # App lokal unter http://localhost:8000
tools/pyodide_local.sh # optional: Pyodide lokal laden, damit der E2E-Test der Referenz-Nachrechnung läuft (sonst übersprungen)
```

Kein Build-Schritt: statische ES-Module in `docs/`. Bei jeder Änderung an ausgelieferten Dateien
`VERSION` in `docs/sw.js` erhöhen.

Demo ohne Gurt (nur für Entwicklung und Tests): `?demo` in der Adresse. Weitere URL-Parameter: `&speed=40` (Zeitraffer),
`?demo=pac,pvc,slow,contact,drop` (Vorhof-/Kammer-Extraschläge, langsame Atmung, Kontaktverlust, Paketverluste),
`?demoDrop=15`, `&moveAt=400` (20 s Bewegung ab Sekunde 400).

## Datenschutz im Repository

- Echte Aufnahmen gehören nach `private/` (ignoriert) oder ganz außerhalb des Repos.
- Der Pre-Commit-Hook (`.githooks/pre-commit`) und CI lehnen jede ZIP-Datei mit einer `study_meta.json` ohne
  `"synthetic": true` ab, auch verschachtelt in Backups, ebenso jede `settings.json`/`app_settings.json` und
  jeden Backup-Container (`manifest.json`) ohne `"synthetic": true`. Persönliche Werte (Alter, Pulsgrenze,
  Bezugswerte, Nacht-HRV) gehören nie in Code, Tests oder Commits; Tests nutzen nur erfundene Werte.
- Echte Aufnahmen lokal gegen das Referenzskript prüfen: `doku/PARITAET.md` (`HRV_PRIVATE_DIR`).
