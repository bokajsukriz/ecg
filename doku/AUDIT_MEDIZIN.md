# Medizinische Prüfung der App

Stand der Prüfung: Dezember 2026, App 2.5.0, Auswertung 3.6.0. Die Befunde unten beschreiben diesen Stand.

> **Umgesetzt bis App 2.9.0 (Auswertung 3.9.0)**
>
> | Punkt | Stand |
> |---|---|
> | K1, H1, H2, H3, H4, H5, H6 und alle mittleren Befunde außer M5 und M19 | umgesetzt; H3 und M4 sind nicht mit dem Polar H10 geprüft |
> | H7 | Erfassung umgesetzt (Belastung mit Uhrzeiten, Abendabfrage); Aussage erst ab 8 auswertbaren Ereignissen |
> | M5 | teilweise: Serien werden nur zum Teil erkannt ([RHYTHMUS.md](RHYTHMUS.md)) |
> | M19 | teilweise: Dauer nur bei „Fordernde Belastung“, nicht je Aktivität, damit das Tagebuch kurz bleibt |
> | neu gefunden: „7 Tage davor“ war das Mittel aller 14 Tage | behoben |
> | Niedrige Befunde | offen |
>
> **Abweichungen vom Vorschlag unten:** Statt Blöcken von 4 Wochen vergleicht die App Woche für Woche, mit einem Trend über
> 6 Wochen. „Besser“ gilt erst, wenn die Änderung größer ist als die eigene Schwankung. *Rechnung:* Ohne echte Änderung
> erscheint „besser“ je nach Abhängigkeit der Tage in etwa 0,4–5 % der Wochen, bei stark abhängigen Tagen in etwa 11 %. Statt
> FUNCAP gibt es einen eigenen kurzen Wochenfragebogen. Er ist **nicht geprüft** und taugt nur zum Vergleich mit sich selbst.
> Zu H4: Einzelne Messungen werden nicht mehr bewertet, nur mit der eigenen Schwankung verglichen. *Rechnung:* Bei gleichbleibendem
> Zustand melden 5–7 % der Tage „höher“ oder „niedriger“, vorher 64–73 % einen Pfeil.
> Zu M10: Ab App 2.14.0 steht der Stressindex auf Wunsch des Nutzers wieder oben, mit den festen Zonen nach Baevsky, ab 2.15.0 auch der PNS-Index.
> Der Vergleich nutzt ab 2.15.0 alle früheren Messungen derselben Art, ohne Trennung nach Tageszeit; Ruhe im Stehen zählt für sich (2.15.1).
> Zu H3: [RHYTHMUS.md](RHYTHMUS.md). Zu H5: Der feste Start sind die ersten 4 Wochen mit genug Einträgen. *Rechnung:* Ohne echte
> Änderung meldet der Vergleich je nach Abhängigkeit der Tage bei 1–10 % (Puls, RMSSD) und 1–12 % (Beschwerden) einen Unterschied.

**Geprüfter Anwendungsfall:** Selbstbeobachtung bei postviraler Erschöpfung (Erschöpfung, Muskelschmerzen,
Dekonditionierung, Denkprobleme). Eine Person ohne medizinische Ausbildung misst allein zu Hause und möchte über Wochen
und Monate erkennen, ob es bergauf geht. Ob nach Belastung eine verzögerte Verschlechterung auftritt, gilt als offen.

Dieses Dokument enthält keine Messdaten. Alle Zahlenbeispiele stammen aus künstlichen Daten. Es ersetzt keine
ärztliche Beratung. Die technische Prüfung steht in [AUDIT.md](AUDIT.md).

**So sind die Aussagen gekennzeichnet**

| Zeichen | Bedeutung |
|---|---|
| [1], [2] … | Quelle am Ende. **Kein Volltext war abrufbar**, alle Quellen sind nur über Suchauszüge geprüft (Abschnitt 8) |
| *Rechnung* | eigene Simulation oder Nachrechnung mit dem echten App-Code und künstlichen Daten |
| *Einschätzung* | eigenes Urteil ohne direkte Quelle |

„PEM“ steht für postexertionelle Malaise: eine Verschlechterung nach Belastung, die stärker ist als erwartet und länger
anhält als normale Müdigkeit.

---

## 1. Kurzfassung

**Kann die App zeigen, ob es bergauf geht? Derzeit nicht zuverlässig.** Sie misst Puls und Herzratenvariabilität (HRV)
ordentlich. Das sind aber Begleitwerte. Besserung heißt: mehr schaffen, bei weniger Beschwerden und ohne Rückschlag
danach. Genau das wertet die App nicht zusammen aus. Mit wenigen Ergänzungen wäre es möglich (Abschnitt 2).

**Kann sie akute von verzögerter Erschöpfung unterscheiden? Nein, nicht belastbar.** Das Tagebuch kennt keine Uhrzeiten.
Ein Vorschlag mit höchstens einer Minute Aufwand am Tag steht in Abschnitt 3.

Die wichtigsten Probleme:

1. **Stehtest ohne Sicherheitshinweise (kritisch).** Die App leitet zu 10 Minuten Stehen an, sagt aber nirgends, wann
   man abbrechen und sich hinlegen muss. Der Hinweis auf den Notruf 112 steht nur in der README.
2. **Stehtest kann falsch beruhigen (hoch).** Mit eingetragenem Blutdruck gilt ein nach 90 Sekunden abgebrochener Test
   als „unauffällig“. Dasselbe gilt für einen Pulssturz auf 42/min oder einen Blutdruck von 205/115.
3. **Unregelmäßiger Herzrhythmus kann wie gute Erholung aussehen (hoch).** Er treibt die HRV hoch, und die App färbt
   hohe HRV als günstig.
4. **Farbige Pfeile zeigen überwiegend Zufall (hoch).** Auch ohne jede echte Veränderung sind sie an fast zwei von drei
   Tagen gefärbt.
5. **Es gibt keinen festen Ausgangswert (hoch).** Der Vergleichsbereich wandert mit. Eine langsame Verschlechterung kann
   deshalb als „üblich“ gelten.
6. **„locker“ während der Aktivität ist nicht belegt (hoch).** Das Wort sagt nichts darüber, wie die Belastung an den
   Folgetagen vertragen wird.

**Führt die App eher zu Überlastung oder zu Schonung?** Beides ist möglich. Zur Überlastung verleiten „locker“, günstige
Farben und die Schrittskala bis 10.000. Zu unnötiger Schonung verleiten zufällige „ungünstige“ Pfeile, „gerissen“ beim
Stehtest und eine zu niedrige Pulsgrenze.

**Was gut ist:** Die Messtechnik ist für diesen Zweck brauchbar, einzelne Extraschläge werden sauber herausgerechnet,
viele Texte sind vorsichtig formuliert, und die App fordert nirgends ausdrücklich zum Steigern auf.

---

## 2. Empfohlenes Messprogramm

### Höchstens fünf Kernmaße

| | Maß | Wie oft | Bedingungen | Warum |
|---|---|---|---|---|
| 1 | **Kurzabfrage**: Erschöpfung, Muskelschmerz, Denkprobleme (je 0–10), dazu „Rückschlag nach Belastung?“ | täglich, etwa 30 s | morgens und abends zur gleichen Zeit | misst die Beschwerden selbst |
| 2 | **Funktionsfragebogen**: FUNCAP27, sonst SF-36/RAND-36 „körperliche Funktion“ | alle 4 Wochen | gleiche Fassung | zeigt, was im Alltag geht; FUNCAP wurde für ME/CFS entwickelt [1] |
| 3 | **Belastung**: Schritte und aufrechte Zeit (0–2, 2–4, 4–8, über 8 Stunden) | täglich | gleiche Uhr | ohne sie ist „weniger Beschwerden“ nicht deutbar |
| 4 | **Ruhepuls am Morgen**, RMSSD als Nebenwert | 4–7 Tage pro Woche | nach dem Aufwachen, gleiche Lage, vor Kaffee und Essen | Begleitwert für Kondition und Kreislauf |
| 5 | **Reaktionszeit**, 30 s bis 3 min (optional) | einmal pro Woche | gleiche Uhrzeit, gleiches Handy, nicht an Belastungstagen | einziges objektives Maß fürs Denken; bisher nur Gruppenunterschiede belegt [2] |

- **Gehrunde:** nur zusätzlich, höchstens alle 2–4 Wochen, gemütlich, gleiche Strecke und Dauer. Weglassen, wenn die
  letzte Runde eine Verschlechterung an den Folgetagen ausgelöst hat.
- **Stehtest:** gehört zur Abklärung, nicht zum regelmäßigen Verlauf. *Einschätzung:* anfangs an zwei Morgen, danach
  frühestens alle 4–8 Wochen.
- **Nicht zu Hause:** Belastungstests bis zur Grenze, etwa ein 6-Minuten-Gehtest „so weit wie möglich“ oder
  wiederholtes Aufstehen vom Stuhl. Bei PEM können sie einen Rückschlag auslösen.

### Ab wann darf man von Besserung sprechen?

Verglichen werden die letzten 4 Wochen mit einem **festen** Ausgangsblock von 4 Wochen. Dazwischen liegen mindestens
8 Wochen, und in jedem Block sind mindestens 20 Tage ausgefüllt. Die Regel ist ein Entwurf (*Einschätzung*).

**„Hinweis auf Besserung“** nur, wenn alles zutrifft:

- Funktion besser: SF-36 „körperliche Funktion“ um mindestens 10 Punkte. Diese Schwelle ist nur bei Kindern und
  Jugendlichen mit ME/CFS untersucht [3]. Für FUNCAP fand sich keine.
- Beschwerden geringer: mittlere Erschöpfung mindestens 1,5 Punkte niedriger.
- Belastung nicht gesunken: Schritte und aufrechte Zeit höchstens 10 % niedriger.
- Rückschläge nicht häufiger.

**„Besserung“** erst, wenn sich das nach weiteren 4 Wochen bestätigt.

| Beobachtung | Was die App sagen darf |
|---|---|
| Beschwerden ↓, Belastung ↓ | „Weniger Beschwerden bei weniger Belastung. Ob du mehr verträgst, zeigt das nicht.“ |
| Belastung ↑, Beschwerden gleich, keine zusätzlichen Rückschläge | „Du schaffst mehr bei gleichen Beschwerden. Das kann ein gutes Zeichen sein.“ |
| Belastung ↑, mehr Rückschläge | „Mehr gemacht, aber schlechter vertragen.“ |
| nur HRV oder Puls verändert | kein Urteil |
| alles andere | „Kein klarer Trend.“ |

### Wie groß muss eine Änderung bei Puls und RMSSD sein?

Unterschiede unterhalb dieser Werte können reiner Zufall sein (95 %-Grenze). *Rechnung*, Annahmen: tägliche Messung,
Tagesschwankung RMSSD etwa 18 %, Puls 3/min. Der zweite Wert gilt, wenn Nachbartage einander ähneln.

| Vergleich | RMSSD | Ruhepuls |
|---|---|---|
| Woche gegen Woche | 21–31 % | 3,2–4,6/min |
| 2 gegen 2 Wochen | 14–24 % | 2,2–3,6/min |
| 4 gegen 4 Wochen | 10–17 % | 1,6–2,6/min |

**Faustregel:** erst ab etwa 20 % beim RMSSD oder 3/min beim Ruhepuls im 4-Wochen-Mittel von einer Veränderung sprechen.
Auch dann ist es eine Veränderung und noch keine Besserung.

---

## 3. Akut, verzögert oder beides?

### Was die Medizin dazu sagt

- PEM beginnt laut NICE **oft** um Stunden oder Tage verzögert, typisch nach 12–48 Stunden [4].
- Ein früher Beginn schließt PEM **nicht** aus. In einer Befragung begann sie nach Minuten bei 28 % (Long COVID) und
  35 % (ME/CFS) [5]. In einer anderen berichteten nur 11 % stets eine Verzögerung von mindestens 24 Stunden, aber 84 %
  eine **Dauer** von mindestens 24 Stunden [6].
- Bei Long COVID stiegen die Beschwerden im Gruppenmittel schon nach 30 Minuten; am Folgetag war nur ein kleiner Rest
  messbar (0,2 von 10) [7]. Einzelne können davon abweichen.
- Nach einem Kipptischtest bei ME/CFS waren Erschöpfung und Konzentration **direkt danach** am schlechtesten, Schmerzen
  erst **nach 24 Stunden**. Alle drei waren noch nach 7 Tagen erhöht [8]. Beschwerden also getrennt erfassen.

| Muster | Passt zu | Darf man daraus nicht schließen |
|---|---|---|
| akut, rasch erholt | Dekonditionierung; Ursachen in Kreislauf, Herz, Lunge oder Blut; auch milde PEM | „also kein PEM“ |
| akut, über 24 h anhaltend | PEM möglich | „nur untrainiert“ |
| verzögert | PEM möglich; auch Muskelkater, Schlafmangel, Infekt | „PEM bewiesen“ |
| gemischt | bei PEM häufig beschrieben | – |

**Dauer, Missverhältnis zur Belastung und Funktionsverlust sind wichtiger als der Beginn.** Die App sollte die
Erholungsdauer deshalb genauso erfassen.

### Was die App heute kann

- **Tagebuch:** ein Eintrag je Tag, ohne Uhrzeit und ohne Bezug zu einer Belastung. Erkennbar wäre höchstens „am
  Folgetag schlechter“.
- **Aufnahmen:** haben eine genaue Uhrzeit und einen Befindenswert, aber keine Nachfrage am Abend oder an Folgetagen.
- **Puls, Erholungspuls, HRV:** zeigen, wie stark der Körper belastet war. Dass sie im Einzelfall akut und verzögert
  trennen, ist nicht belegt. Nach Belastung blieb die HRV bei Long COVID länger erniedrigt [9].

### Kleinste sinnvolle Ergänzung

| Wann | Was | Aufwand |
|---|---|---|
| morgens | Erschöpfung 0–10; schlecht geschlafen?; Infekt? | 10 s |
| abends | Erschöpfung, Muskelschmerz, Denkprobleme je 0–10; heute ungewöhnlich belastet? | 20 s |
| nur nach einer Belastung | Uhrzeit, Dauer, Art (körperlich, geistig, emotional), Stärke; Erschöpfung davor und innerhalb von 30 min danach | 20 s |
| wenn wieder wie vorher | ein Tipp „wieder wie vorher“ (ergibt die Erholungsdauer) | 2 s |

Die Folgetage 1 bis 3 ergeben sich aus den normalen Abfragen. Dabei soll die App die Belastung **nicht** erwähnen, damit
keine Erwartung entsteht. „Nicht gefragt“ muss sich von „0“ unterscheiden. Mehr als 24 Stunden später nachgetragene Werte
zählen nicht für das Muster.

### Ehrliche Auswertung

**Die größte Falle:** Man belastet sich eher an guten Tagen, und danach folgt ohnehin oft ein schlechterer. Ein
einfacher Vorher-nachher-Vergleich täuscht dann eine Verzögerung vor, und zwar umso sicherer, je mehr Daten vorliegen.

*Rechnung* (Skala 0–10, Tagesschwankung 1,5, doppelt so viele Kontrolltage wie Belastungen):

| Belastungen | akuter Effekt (2 Punkte) erkannt | verzögerter Effekt (2 Punkte) erkannt | Fehlalarm „verzögert“ beim einfachen Vergleich |
|---|---|---|---|
| 5 | 48 % | 36 % | 29 % |
| 10 | 81 % | 65 % | 60 % |
| 15 | 93 % | 84 % | 84 % |

Mit Kontrolltagen und Berücksichtigung des Morgenwerts sinkt der Fehlalarm auf etwa 2 %.

**Regeln**

- Mit ähnlichen Tagen **ohne** besondere Belastung vergleichen.
- Ereignisse ausschließen, wenn innerhalb von 3 Tagen eine weitere Belastung, ein Infekt oder ein neues Medikament
  dazukommt. Schlechten Schlaf mitführen.
- Unter 8 auswertbaren Belastungen oder 8 Kontrolltagen: **„noch nicht beurteilbar“**. Bei 8–14: „vorläufig“.
- Ab je 15: Muster nennen, wenn der Unterschied mindestens 1 Punkt beträgt und der Unsicherheitsbereich 0 ausschließt.
- Eine Verschiebung des Musters nur zwischen zwei getrennten Blöcken mit je mindestens 15 Belastungen beurteilen.
- **Nie zu Belastungen auffordern**, auch nicht mit „noch 3 bis zum Ergebnis“.

Bis zu einer Aussage vergehen grob 3–5 Monate. Bei häufigen, sich überlappenden Belastungen bleibt die Frage womöglich
offen. Auch das muss die App sagen dürfen.

**Anzeige:** „In deinen Einträgen steigt die Erschöpfung nach Belastung meist sofort (12 von 15 Fällen) und hält im
Mittel 6 Stunden an. Ein verzögerter Anteil ist damit nicht ausgeschlossen. Keine Diagnose.“

### Was ärztlich ausgeschlossen werden sollte

Bei Erschöpfung, die schon während der Belastung einsetzt, geht es vor allem um andere behandelbare Ursachen
(*Einschätzung*, angelehnt an die Leitlinien [10, 11], deren Wortlaut nicht prüfbar war):

- **Blut:** Blutbild, Ferritin, Schilddrüse (TSH), Blutzucker, Entzündungs-, Nieren- und Leberwerte; Muskelenzym CK bei
  Muskelschmerzen.
- **Herz und Lunge:** EKG, je nach Beschwerden Herzultraschall, Lungenfunktion mit Diffusionsmessung.
- **Kreislauf im Stehen**, Schlafapnoe, Medikamente, Depression und Angst.

**Sofort abklären:** Brustschmerz, Ohnmacht (besonders bei Belastung), Atemnot in Ruhe, Lähmung, einseitige Beinschwellung,
dunkler Urin bei starken Muskelschmerzen.

### Steigern oder schonen?

- **Bei PEM:** NICE betont Energieeinteilung innerhalb der eigenen Grenzen [4]. Laut Praxisblatt zur deutschen
  S3-Leitlinie soll das übliche Aktivierungskonzept bei PEM oder ME/CFS-Verdacht nicht angewendet werden [10].
- **Gegenseite:** Mehrere Fachgesellschaften haben dazu ein Sondervotum abgegeben [10]. Eine Übersicht im BMJ findet mit
  mittlerer Sicherheit, dass Rehabilitation und Verhaltenstherapie Long-COVID-Beschwerden wahrscheinlich bessern [12].
- **Folge:** Solange offen ist, ob PEM vorliegt, soll die App weder zum Steigern noch zu dauernder Schonung raten.

---

## 4. Übersicht aller Werte

„Verlaufsmaß“ bedeutet: Kann der Wert bei **einer** Person Besserung anzeigen? Unterschiede zwischen kranken und gesunden
**Gruppen** beweisen das nicht. Beispiel: Der Ruhepuls liegt bei ME/CFS im Mittel nur etwa 4/min höher [13]. Diese
Überlappung ist zu groß für Aussagen im Einzelfall.

| Wert | Beleg | Fehleranfällig | Verlaufsmaß | Urteil |
|---|---|---|---|---|
| **Ruhe** | | | | |
| Ruhepuls | gut (Kondition), begrenzt (Symptome) | gering | bedingt, nur Mittelwerte | behalten |
| RMSSD | begrenzt | mittel, starke Tagesschwankung | bedingt, nur Mittelwerte | behalten |
| Baevsky-Stressindex, PNS-Index | umstritten / nicht belegt | mittel | nein, wiederholen RMSSD und Puls | nur unter Details |
| SNS-Index | umstritten, vermutlich falsch normiert | hoch | nein | entfernen |
| SDNN, SD1/SD2, pNN50, HF | begrenzt | mittel | nein | nur unter Details |
| LF, LF/HF, VLF | umstritten | hoch | nein | nur unter Details |
| DFA α1 in Ruhe, Bremsfähigkeit (DC) | begrenzt / nicht belegt | hoch | nein | nur unter Details |
| Tageshinweis | begrenzt (aus dem Leistungssport) | mittel | nein | umformulieren |
| Vergleich mit Gesunden | Gruppenwert ohne Alter | mittel | nein | einschränken |
| Nacht-HRV (Uhr) | begrenzt | mittel | bedingt, eigene Reihe | behalten |
| Stresswert (Uhr) | schwach | hoch | nein | nur unter Details |
| **Aktivität** | | | | |
| Puls im Hauptabschnitt | Messwert gut, Deutung begrenzt | hoch ohne Tempo | bedingt | umformulieren |
| Pulsspitze | Messwert gut | mittel | nein | nur unter Details |
| Erholung 1 und 2 min | begrenzt bei leichter Belastung | hoch | bedingt, gleiche Haltung | einschränken |
| α1 live, „locker“ | nicht belegt | hoch | nein | Wort entfernen |
| α1 nachträglich | begrenzt (Gesunde) | hoch | nein | nur unter Details |
| Geschätzter Puls bei α1 = 0,75 | umstritten | hoch | nein | entfernen |
| Pulsgrenze nach Faustregel | begrenzt; 55-%-Regel unzuverlässig [14] | hoch | – | einschränken |
| Schritte | begrenzt | mittel | bedingt, als Belastungsmaß | behalten, Text ändern |
| **Stehtest** | | | | |
| Pulsanstieg, letzte 3 min | gut als Kriterium | mittel | bedingt | behalten |
| Blutdruckabfall | gut als Kriterium | hoch bei Einzelwert | nein | behalten, wiederholen |
| Gesamturteil | nicht belegt | hoch | nein | umformulieren |
| 30:15-Quotient, Höchstanstieg, Pulsdruck, RMSSD stehend | umstritten bis begrenzt | hoch | nein | 30:15 entfernen, sonst Details |
| **Tagebuch** | | | | |
| Befinden 0–10 | begrenzt | hoch | bedingt, 4-Wochen-Mittel | behalten |
| Symptome in 3 Stufen | begrenzt | hoch | bedingt | einschränken |
| Crash/PEM | als Feld nicht definiert | hoch | nein | neu fassen |
| „Anstrengung pro Tag“ | nicht belegt | hoch, ohne Dauer | nein | umformulieren |
| **EKG und Atmung** | | | | |
| Extraschläge | begrenzt | einzelne gut, Serien schlecht | bedingt | einschränken |
| P-Welle, QRS-Dauer | begrenzt / nicht belegt | hoch | nein | nur unter Details |
| Atemfrequenz | begrenzt | gering bis mittel | bedingt | behalten |
| Puls-Hub, Kopplung | begrenzt | hoch, hängt am Atemtempo | nein | nur unter Details |
| Atemübungen | begrenzt (Stimmung) | – | nein | behalten |

---

## 5. Befunde

Alle kritischen und hohen Befunde hat ein zweiter Prüfer gezielt zu widerlegen versucht. Keiner wurde ganz widerlegt,
mehrere wurden herabgestuft. Pfade ohne Ordner liegen in `docs/`.

### Kritisch

#### K1 Stehtest ohne Abbruchregeln und ohne Notfallhinweis

- **Fundstelle:** `app.js:1183` (Anleitung), `app.js:366` (Anzeige beim Stehen). „112“ steht nur in der README.
- **Warum:** Der Test kann Ohnmacht und Stürze auslösen, und die Person ist allein. Das Bateman Horne Center weist an,
  bei drohender Ohnmacht abzubrechen, und hält zwei Beobachter für am sichersten [15].
- **Zweites Risiko:** Stehen kann selbst eine tagelange Verschlechterung auslösen; belegt ist das für den längeren
  Kipptischtest [8].
- **Mildernd:** Der Test ist ab Werk ausgeschaltet, und „Beenden“ ist jederzeit möglich.
- **Neu, vor dem Start und während des Stehens:**
  > Sofort abbrechen und hinlegen bei Schwindel, Schwarzwerden, Übelkeit, Schweißausbruch oder Sehstörung. Nicht
  > durchhalten: Auch ein Abbruch ist ein gültiges Ergebnis. Stell dich direkt neben Bett oder Sofa, möglichst mit einer
  > zweiten Person im Raum. Nicht durchführen bei früheren Ohnmachten im Stehen, Infekt oder Fieber. Bei Herzkrankheit
  > vorher ärztlich fragen. Bei Brustschmerz, Ohnmacht oder starker Atemnot: 112.
- **Dazu:** ein großer Knopf „Ich muss mich hinlegen“, der den Test beendet und den Grund speichert. Die Einstellung „mit
  Stehtest“ nach jedem Test zurücksetzen.

### Hoch

#### H1 Abbruch und Pulssturz gelten als „unauffällig“

- **Fundstelle:** `analysis/stehtest.js:70` (Rückgriff auf frühere Minuten), `:75`, `:117`.
- **Nachgestellt, jeweils mit eingetragenem Blutdruck:**

| Verlauf | Anzeige |
|---|---|
| nach 90 s oder 3 min abgebrochen, Puls +15 | grün „unauffällig“ |
| Puls fällt ab Minute 8 auf 42/min | grün „unauffällig“, Puls −3/min |
| dasselbe, Abbruch nach 8:40 | grün „unauffällig“, Puls **+16/min** |

- **Warum:** Ein plötzlicher Pulsabfall im Stehen kann einer Ohnmacht vorausgehen. Wer wegen Beschwerden abbricht, hat
  gerade kein unauffälliges Ergebnis.
- **Schon vorhanden:** Der Hinweis „kürzer als 10 Minuten“ ist sichtbar. Ohne Blutdruck lautet das Urteil korrekt „offen“.
- **Vorschlag:** Unter 9 Minuten nie grün, sondern „offen, abgebrochen nach x min“. Einen raschen Pulsabfall eigens melden.
- **Alt:** „Unauffällig: kein Blutdruckabfall über der Schwelle, Puls +15/min (Schwelle 30). Der Test ist nicht ‚gerissen‘.“
- **Neu:** „Puls und Blutdruck blieben unter den üblichen Schwellen (Puls +15/min). Das schließt eine Kreislaufstörung im
  Stehen nicht aus. Hattest du Beschwerden, zählen sie auch bei diesem Ergebnis.“ Bei ME/CFS war die Hirndurchblutung im
  Kipptischtest auch ohne auffälligen Puls oder Blutdruck vermindert [16].
- **Dazu:** Beschwerden vor, während und nach dem Stehen abfragen.

#### H2 Gefährliche Blutdruckwerte ohne Hinweis

- **Fundstelle:** `analysis/stehtest.js:78`, `analysis/orthostase.js:41`.
- **Beispiel:** 205/115 liegend und 80/45 im Stehen bleiben ohne Warnung, solange der **Abfall** klein ist. Ein einziger
  Wert nach 10 Minuten genügt für „kein Blutdruckabfall“.
- **Vorschlag:** „Unauffällig“ nur mit einem Liegewert, einem Wert bis 3 min und einem späteren Wert.
- **Neu ab 180 systolisch oder 110 diastolisch:** „Sehr hoher Wert. Nach einigen Minuten Ruhe wiederholen. Bleibt er so hoch, heute ärztlich
  melden. Mit Brustschmerz, Atemnot, Lähmung, Seh- oder Sprachstörung: 112.“ (Grenze: *Einschätzung*, angelehnt an
  Patienteninformationen.)
- **Neu unter 90 systolisch im Stehen:** „Niedriger Wert. Bei Beschwerden hinlegen und ärztlich abklären.“

#### H3 Unregelmäßiger Rhythmus sieht wie gute Erholung aus

- **Fundstelle:** Es gibt keine Prüfung auf Unregelmäßigkeit. Betroffen: `kpi.js:124` ff., `history.js:207` ff.
- **Nachgestellt:** 150 künstliche Aufnahmen mit völlig ungeordneten Abständen, wie sie bei Vorhofflimmern vorkommen. Nur
  43 galten als unsicher. Der RMSSD lag im Mittel bei etwa 150 ms, die Kacheln waren im geprüften Beispiel „günstig“
  gefärbt.
- **Schon vorhanden:** Fast immer (148 von 150) meldet die App Extraschläge und rät bei Häufung zur Abklärung.
- **Einordnung:** Für den Einzelnen ist das selten. Der Fehler wiegt trotzdem schwer, weil er in die falsche Richtung
  beruhigt. Wie der H10 echte Rhythmusstörungen ausgibt, wurde nicht geprüft.
- **Vorschlag:** Vor jeder HRV-Aussage die Regelmäßigkeit prüfen. Bei Verdacht keine Farben, keinen Vergleich und nicht in
  den üblichen Bereich übernehmen. Die Regel vorher an ärztlich beurteilten Aufnahmen testen.
- **Neu:** „Die Herzschlagfolge war auffällig unregelmäßig. Die HRV ist dann nicht deutbar, ein hoher Wert ist kein Zeichen
  guter Erholung. Ursache kann eine Störung des Signals oder ein unregelmäßiger Rhythmus sein. Bitte in Ruhe wiederholen.
  Bleibt es so, das EKG ärztlich ansehen lassen. Keine Diagnose.“

#### H4 Farbige Pfeile zeigen überwiegend Zufall

- **Fundstelle:** `kpi.js:27` (Schwelle), `:124–135` (Richtung), `style.css:326`.
- **Warum:** Die Schwelle von einer halben Standardabweichung stammt aus Verfahren mit **7-Tage-Mitteln** [17]. Die App
  wendet sie auf **eine einzelne Messung** an.
- *Rechnung*, Anteil der Tage mit farbigem Pfeil beim RMSSD:

| Wirklicher Verlauf | „günstig“ | „ungünstig“ |
|---|---|---|
| stabil | 32 % | 31 % |
| Besserung (+30 % in 4 Monaten) | 36 % | 29 % |
| Verschlechterung (−23 % in 4 Monaten) | 30 % | 34 % |

- **Folge:** Die Farbe unterscheidet Besserung und Verschlechterung kaum. Mit nur 1–2 Vorwerten färbt sie an 82–90 % der
  Tage.
- **Auch die Richtung stimmt nicht immer:** Bei überlasteten Ausdauersportlern **stieg** die HRV im Wochenmittel [18];
  spätere Arbeiten bestätigen das nicht durchgehend. Betablocker senken den Puls ohne Erholung.
- **Beim Stehtest** wird ein sinkender Anstieg als günstig gefärbt, sogar ein Pulssturz um 20/min (`kpi.js:134`).
- **Vorschlag:** Einzelmessungen nie färben. Farbe nur für Mittelwerte gegen einen festen Ausgangswert, sonst „innerhalb
  der üblichen Schwankung“.

#### H5 Kein fester Ausgangswert, und „üblicher Bereich“ stimmt oft nicht

- **Fundstelle:** `history.js:109` (60 Tage, mitlaufend), `:196`, `:207` ff.
- **Der Bezug wandert mit.** *Rechnung* für den letzten Monat einer langsamen Verschlechterung: An 59 % (über 4 Monate)
  bis 73 % (über 10 Monate) der Tage heißt es „in deinem üblichen Bereich“. Bei stabilem Zustand sind es etwa 71–86 %.
- **Der Satz ist auch wörtlich falsch:** An 22–24 % aller Tage erscheint er, obwohl der RMSSD **außerhalb** des
  angezeigten Bereichs liegt (*Rechnung*). Auch ein Puls von 42 statt 65 gilt als „üblich“, weil nur niedriger RMSSD und hoher Puls geprüft werden.
- **Schon vorhanden:** Die Verlaufsgrafik zeigt den Trend; Hinweise werden bei Verschlechterung häufiger. Der zweite Prüfer
  stuft den Befund als mittel ein. Er bleibt hier hoch, weil langsame Veränderung der Hauptzweck der App ist.
- **Vorschlag:** Die ersten 4 Wochen als festen Startwert speichern und zusätzlich zeigen. Beide Richtungen prüfen.
- **Alt:** „Deine Werte liegen in deinem üblichen Bereich.“
- **Neu:** „Puls und RMSSD zeigen heute nichts Auffälliges im Vergleich zu den letzten 60 Tagen. Das heißt nicht, dass der
  Tag belastbar ist. Dein Befinden zählt mehr.“
- **Neu bei ungewöhnlich hohem RMSSD oder niedrigem Puls:** „Ungewöhnlicher Wert. Das ist nicht automatisch gut. Bitte
  wiederholen; bei Schwindel, Ohnmacht oder unregelmäßigem Puls ärztlich abklären.“

#### H6 „locker“ ist eine unbelegte Entwarnung

- **Fundstelle:** `app.js:893`, ab Werk eingeschaltet, auch bei Haushalt und Arztbesuch (`prefs.js:31`). Ähnlich
  `analysis/walk.js:287` (mittel, weil dort „vermutlich“ und ein Vorbehalt stehen).
- **Warum:**
  - α1 = 0,75 als Schwelle ist vor allem an gesunden Sporttreibenden geprüft [19].
  - Ob die Belastung an den Folgetagen vertragen wird, sagt der Wert nicht. Bei Long COVID blieb die HRV laut Vorabfassung
    einer Studie auch nach Belastung **unter** der ersten Schwelle 24 Stunden erniedrigt [9].
  - Geistige Belastung und Stehen erfasst er nicht.
- **Alt (live):** „locker“. **Neu:** „über 0,75 – keine Entwarnung“.
- **Alt (Bericht):** „DFA α1 blieb über 0,75 (…): Die Belastung lag vermutlich unter VT1, also im lockeren Bereich.“
- **Neu:** „DFA α1 blieb über 0,75 (…). Das zeigt nicht, dass du die Belastung verträgst. Entscheidend ist, wie es dir in
  den nächsten 3 Tagen geht.“

#### H7 Zeitmuster der Erschöpfung nicht erfassbar

- **Fundstelle:** `app.js:1333` ff. (ein Eintrag je Tag, ohne Uhrzeit).
- **Einordnung:** Kein Rechenfehler, aber die größte Lücke für diesen Zweck. Die App behauptet auch nichts Falsches dazu.
- **Vorschlag:** Abschnitt 3.

### Mittel

| Nr. | Befund und Fundstelle | Beispiel oder Beleg | Vorschlag |
|---|---|---|---|
| M1 | **Aktivität ohne Warnzeichen** (`index.html:138` ff.); Extraschlag-Hinweis ohne 112 (`views.js:53`) | Brustschmerz beim Gehen: kein Hinweis | „Aufhören und hinsetzen bei Brustschmerz, starker Atemnot, Ohnmachtsgefühl oder anhaltendem Herzrasen. Bei Brustschmerz oder Ohnmacht: 112. Die App erkennt keine Notfälle.“ |
| M2 | **„Vom Vortag übernehmen“ kopiert Befinden und Crash/PEM** und speichert sofort (`app.js:1389`) | Ein Rückschlag wird durch einen Tipp zu zwei Tagen; das verfälscht genau die Frage akut oder verzögert | Nur Aktivitäten kopieren. Neu: „Nur Aktivitäten von gestern. Befinden und Symptome bitte neu angeben.“ |
| M3 | **Kein Eintrag sieht aus wie „keine Beschwerden“** (`views.js:376`); Tage nur mit Schritten zählen als Anstrengung 0 (`views.js:387`) | 5 Tage mit Stufe 4 und 5 Tage nur mit Schritten ergeben Ø 2,0 statt 4,0 | Knopf „heute keine Beschwerden“; Fehlendes schraffieren und nicht mitteln |
| M4 | **Pausen gelten als Erkennungsfehler** (`analysis/auswertung.js:140`) | 3 Pausen von 2,4 s bei lückenlosem EKG: „Keine Extraschläge.“, Zahl nur eingeklappt | Pause mit Zeitpunkt nennen; bei Schwindel oder Ohnmacht abklären. Einzelne Pausen können harmlos sein |
| M5 | **Serien und Bigeminus nicht erkannt** (`analysis/hrv.js:12` ff.) | Salve mit 8 Schlägen ohne jeden Hinweis. Bei Bigeminus steht „Keine Extraschläge.“ neben „Messqualität eingeschränkt“ | Alt: „Keine Extraschläge.“ Neu: „Kein typisches Extraschlag-Muster gefunden.“ |
| M6 | **α1 wird live anders berechnet als im Bericht**: ohne Trendbereinigung (`live.js:149`, `livedash.js:93`, dagegen `analysis/walk.js:135`) | Live-Wert in 74 von 75 Fenstern höher (im Mittel 0,14–0,17); in einem Beispiel Warnung nach 340 statt 140 s | Gleiche Rechnung verwenden, Häufigkeit der Warnung danach neu prüfen |
| M7 | **Verlauf der Spaziergänge nicht vergleichbar**: ohne Tempo, Erholungshaltungen gemischt (`charts.js:336`), Text in `report.js:182` | Langsameres Gehen oder Sitzen statt Stehen sieht wie Besserung aus | Rundenzeit erfassen, nach Haltung trennen. Neuer Text unten |
| M8 | **Schrittskala bis 10.000**, „damit ein Anstieg … sichtbar wird“ (`views.js:404`, `history.js:369`) | Legt „mehr ist besser“ nahe; alles unter 2.000 sieht gleich aus | Neu: „Schritte zeigen, wie viel du gegangen bist, nicht ob es dir besser geht. 10.000 ist kein Ziel.“ Skala ab 0 |
| M9 | **Pulsgrenze per Faustregel** (`app.js:1615`) | Die 55-%-Regel sagte die gemessene Schwelle bei ME/CFS nicht verlässlich voraus [14]. Ruhepuls 62 + 15 = 77 wird manchmal schon im Stehen überschritten | 55-%-Regel entfernen. Neu: „Nicht geeignet bei Betablockern. Liegt dein Puls schon beim ruhigen Stehen darüber, ist die Grenze unbrauchbar.“ |
| M10 | **Ein Signal erscheint dreifach**: RMSSD, Baevsky und PNS (`kpi.js:124–129`) | Drei „ungünstige“ Kacheln sind meist eine Beobachtung | Oben nur Puls und RMSSD |
| M11 | **Medikamente, Infekte, Zyklus nicht erfasst** | Ein neuer Betablocker sieht wie Erholung aus | Datierte Marke „neues Medikament, Dosis, Infekt“, danach neuer Startwert |
| M12 | **Stehtest: Einzelwert reicht für „auffällig“** (`analysis/orthostase.js:41`) | Ein einmaliger diastolischer Abfall um 10. *Rechnung:* 15–27 % Fehlalarm allein durch Messstreuung | „Möglicher Abfall, bitte an einem anderen Tag wiederholen.“ |
| M13 | **Stehtest: Blutdruckmanschette stört den Liegewert** (`app.js:1183`) | Liegepuls steigt durch Hantieren von 65 auf 77: aus +32 wird +20 | Manschette vorher anlegen |
| M14 | **Stehtest: Wortwahl „gerissen“, „noch nicht … aber knapp“** | Macht Angst; kurze Spitze bei normalem Mittelwert gilt als „knapp“ | „über“, „nahe“ oder „unter der Schwelle“; „anfangs hoch, danach abgefallen“ |
| M15 | **Stehtest: Schwelle 30 gilt für jedes Alter** (`analysis/orthostase.js:7`) | Für 12–19 Jahre gilt 40; das steht nur im Kommentar | Alter berücksichtigen |
| M16 | **Kein Hinweis bei auffälligem Ruhepuls** | Dauerhaft 120/min oder 38/min wird „üblich“ | Liegend über 100 oder unter 45: wiederholen, bei Beschwerden abklären (*Einschätzung*) |
| M17 | **„gefiltert wie ein diagnostisches EKG (0,05–35 Hz)“** (`report.js:118`) | Falsch: Empfohlen sind mindestens 150 Hz [20] | „geglättet (0,05–35 Hz), nicht mit einem ärztlichen EKG gleichzusetzen“ |
| M18 | **QRS-Dauer „±10 ms; normal unter 120 ms“** (`report.js:121`, `views.js:100`) | *Rechnung:* künstliches QRS von 160 ms mit flachem Ende wird als 100 ms gemessen | „grobe Schätzung, kann eine Verbreiterung übersehen“ |
| M19 | **„Anstrengung pro Tag“ ohne Dauer** (`views.js:400` ff.) | 10 Minuten zählen wie 5 Stunden. Wer fitter wird, empfindet dasselbe als leichter, und die Summe sinkt | „Empfundene Anstrengung (grob)“, Dauerklassen ergänzen |
| M20 | **Symptomlisten uneinheitlich** (`views.js:11`, `:433`) | Bei Messungen fehlen Muskelschmerz und PEM; „Konzentration“ ist mehrdeutig; PEM ist nicht erklärt | Listen angleichen, „Denkprobleme“, PEM kurz definieren |
| M21 | **Atemübung färbt den HRV-Anstieg live als günstig** (`livedash.js`, `kpi.js`) | Langsames Atmen hebt die HRV direkt; das ist keine Erholung | Ohne Farbe, kurzer Hinweis |

**Neuer Text zu M7**

- **Alt:** „Sinkt der Puls im Hauptabschnitt auf derselben Strecke und bei ähnlichem Tempo über mehrere Wochen, spricht das
  für eine bessere Belastungsverträglichkeit; …“
- **Neu:** „Ein niedrigerer Puls kann auf bessere Kondition hinweisen, wenn Strecke, Tempo, Dauer, Wetter und Medikamente
  gleich sind. Langsameres Gehen senkt den Puls ebenfalls. Vertragen hast du die Runde nur, wenn es dir in den 3 Tagen
  danach nicht schlechter geht.“

### Niedrig

- **SNS- und PNS-Index vermutlich falsch normiert** (`analysis/hrv.js:305`). Die Bezugswerte 32 und 68 passen zum
  **Anteil** von SD1 und SD2 an ihrer Summe. Aus RMSSD 42 und SDNN 50 [21] folgen genau 31,6 % und 68,4 %. Die App teilt
  stattdessen durch den mittleren Herzschlagabstand. Der SNS weicht dadurch bis etwa 0,8 ab, teils mit falschem Vorzeichen.
  Kubios nennt „SD1 (%)“ und „SD2 (%)“ [22], die genaue Formel war nicht auffindbar. Einfachste Lösung: Indizes entfernen.
- **Atmung ohne Obergrenze** (`analysis/auswertung.js:154`): 28/min gilt als „im normalen Bereich“. Der Satz ist in Ansicht
  und Bericht ausgeblendet. Besser über 20: „schneller als in Ruhe üblich; bitte selbst nachzählen“.
- **Vergleich mit Gesunden** (`report.js:71`): ohne Alter kaum aussagekräftig. Ergänzen: „sagt nichts über Besserung“.
- **Abendmessung gegen Morgenwerte** (`history.js:172`): kann einen Hinweis allein durch die Tageszeit auslösen.
- **Methodentext** (`backup.js:271`, `report.js:163`): „Langsame Driften vorher entfernt“ gilt nur für Spektrum, α1 und DC.
- **30:15-Quotient** (`analysis/stehtest.js`): altersabhängig und auf den genauen Aufstehzeitpunkt angewiesen. Entfernen.
- **Wochenvergleich** (`backup.js:214` ff.): ohne Streuung werden 1–2/min als Trend gelesen.
- **„Bei Schwindel normal weiteratmen“** (`index.html:156`): ergänzen um „eher flach atmen; bei Kribbeln, Schwindel oder
  Luftnot aufhören; nie im Auto oder Wasser“.

---

## 6. Was in Ordnung ist und bleiben sollte

- **Messtechnik:** Herzschlagabstände vom H10 sind in Ruhe gut mit einem EKG vergleichbar [23].
- **Einzelne Extraschläge** werden gut herausgerechnet (*Rechnung:* RMSSD 158 roh, 20,6 korrigiert, 20,3 wahr). Starke
  Atemschwankungen lösen keinen Fehlalarm aus.
- **Vergleich nur unter gleichen Bedingungen:** eine Messung je Tag, getrennt nach Lage, ohne Kaffee und Mahlzeit.
- **Vorsichtige Texte:** „Etwa jede dritte Messung liegt außerhalb“, „Ein einzelner Morgen sagt wenig“, „keine gesicherte
  Grundlage für Menschen nach Virusinfekten“.
- **Klug weggelassen:** QT-Zeit, ST-Strecke, Rhythmusdiagnose, LF/HF bei langsamer Atmung, Normwerte für die Erholung nach
  dem Gehen.
- **Stehtest:** Mittel der letzten 3 Minuten statt Spitze, 20/10-Schwelle, ohne Blutdruck kein „unauffällig“.
- **Atemübungen:** getrennter Verlauf, kein Vergleich mit Ruhewerten.
- **Tagebuch:** geistig und körperlich getrennt, eigene Symptome, Graustufen ohne Wertung.
- **Aktivität:** keine Aufforderung zum Steigern, keine vorgewählte Pulsgrenze.

---

## 7. Was fehlt, was ist überflüssig

**Es fehlt, nach Nutzen geordnet**

1. Abbruchregeln und Notfallhinweis in der App
2. Kurzabfrage mit Uhrzeit und Belastungsereignisse (Abschnitt 3)
3. fester Ausgangswert und 4-Wochen-Vergleich mit Unsicherheit
4. gemeinsame Sicht auf Beschwerden, Belastung und Rückschläge
5. Funktionsfragebogen alle 4 Wochen; Lizenz vorher klären
6. Prüfung auf unregelmäßigen Rhythmus
7. Marke für Medikamente und Infekte
8. Reaktionszeit

**Überflüssig auf der Hauptansicht:** Baevsky, PNS, SNS, DFA α1 in Ruhe, 30:15-Quotient, geschätzter Puls bei α1 = 0,75.
Für Fachleute genügen die meisten unter Details.

### Reihenfolge der Umsetzung

| Schritt | Inhalt | Umfang |
|---|---|---|
| **1. Sicherheit** | K1, H1, H2, M1 | klein, überwiegend Texte und Regeln |
| **2. Falsche Beruhigung und Beunruhigung** | H4, H6, Texte aus H5, M8, M10, M14, M17, M18 | klein, meist Entfernen und Umformulieren |
| **3. Tagebuch ehrlich machen** | M2, M3, M20 | klein; vor Schritt 4 nötig |
| **4. Zeitmuster erfassen** | H7: Kurzabfrage und Belastungen; Auswertung später | mittel; früh beginnen, weil Daten Monate brauchen |
| **5. Verlauf** | fester Startwert (H5), 4-Wochen-Vergleich, M7, M11, Fragebogen | mittel |
| **6. Rhythmus und Rechnung** | H3, M4, M5, M6, SNS/PNS | mittel; H3 braucht geprüfte Testaufnahmen |

---

## 8. Grenzen, Fragen und Quellen

### Grenzen dieser Prüfung

- **Kein Volltext gelesen.** Fachseiten waren aus der Prüfumgebung nicht abrufbar. Vor wörtlicher Übernahme in App-Texte
  die Quellen im Original prüfen.
- **Nur künstliche Daten.** Echte Rhythmusstörungen, Ohnmachten und Messungen von Erkrankten wurden nicht untersucht.
- **Simulationen hängen von Annahmen ab**, vor allem von der Tagesschwankung. Nach 4–6 Wochen mit eigenen Daten neu rechnen.
- **Nicht geprüft:** Bedienung auf dem Gerät, Browsertests, Genauigkeit der Uhr.
- **Nicht gefunden:** ein Beleg, dass steigender RMSSD über Monate Genesung anzeigt. Die größte Studie dazu (4.244 Nutzende
  einer App) fand einen Zusammenhang von Morgenpuls und HRV mit Beschwerden am selben Tag. Laut einer kritischen Besprechung
  verbesserte das die Vorhersage von Einbrüchen aber nur wenig (Trefferkennzahl AUC 0,78 auf 0,81) [24].

### Fragen für den Arzttermin

1. Spricht das Beschwerdebild für PEM? Wie sicher lässt sich das derzeit sagen?
2. Welche Ursachen einer Belastungserschöpfung sind schon ausgeschlossen, welche noch nicht?
3. Ist ein Stehtest zu Hause vertretbar, oder besser in der Praxis?
4. Ist eine Pulsgrenze sinnvoll, und wenn ja, welche?
5. Darf Aktivität gesteigert werden? Woran erkenne ich, dass es zu viel war?
6. Beeinflussen Medikamente Puls oder Blutdruck?
7. Ab welchen Werten oder Beschwerden soll ich mich melden?

### „Kein Medizinprodukt“ (keine Rechtsberatung)

Maßgeblich ist nach der EU-Medizinprodukteverordnung (MDR, Art. 2) vor allem der vom Hersteller bestimmte Zweck. Der BGH
hat zum früheren Recht entschieden, dass der Hersteller einen medizinischen Zweck ausschließen kann, wenn er das deutlich
und nicht willkürlich tut (BGH, Urteil vom 18.04.2013, I ZR 53/09 – Messgerät II; zuvor EuGH, C-219/11 – Brain Products).

Der EuGH verlangt nach Berichten über sein Urteil vom 02.07.2026 (C-427/24) beides: einen medizinischen Zweck **und** die
objektive Eignung dafür. Software, die Daten nur speichert, fällt danach nicht darunter. Software, die Patientendaten
auswertet und daraus Hinweise für die Behandlung ableitet, kann Medizinprodukt sein (so auch EuGH, C-329/16 – Snitem).

Formulierungen wie „Pulskriterium, das bei POTS verwendet wird“ oder „Der Test ist auffällig“ stehen in Spannung zum
Hinweis „kein Medizinprodukt“. Messwert und Schwelle zu nennen genügt meist. Ob eine private, kostenlose Veröffentlichung
überhaupt erfasst ist, bleibt offen. Die Urteile wurden nur über Fundstellen geprüft.

### Quellen

„A“: Kernaussage in eigener Nachsuche bestätigt. „B“: nur vom jeweiligen Teilprüfer gefunden oder nur teilweise bestätigt.
Beides beruht auf Suchauszügen, nicht auf Volltexten.

| Nr. | Quelle | Stand |
|---|---|---|
| 1 | Sommerfelt 2024, J Clin Med, [10.3390/jcm13123486](https://doi.org/10.3390/jcm13123486) (FUNCAP). Eine deutsche Fassung gibt es; Lizenz ungeklärt | B |
| 2 | Zhao 2024, eClinicalMedicine, [PMC10839583](https://pmc.ncbi.nlm.nih.gov/articles/PMC10839583/) (Reaktionszeit bei Long COVID) | B |
| 3 | SF-36-Schwelle bei Kindern und Jugendlichen, 2018, [10.1186/s12955-018-1028-2](https://doi.org/10.1186/s12955-018-1028-2) | A |
| 4 | NICE 2021, [NG206](https://www.nice.org.uk/guidance/ng206/chapter/Recommendations) | A |
| 5 | Vernon 2023, Work 74:1179, [10.3233/WOR-220581](https://doi.org/10.3233/WOR-220581). Text und Tabelle widersprechen sich bei anderen Zeitangaben, nicht bei den hier genannten | A |
| 6 | Chu 2018, PLoS One, [10.1371/journal.pone.0197811](https://doi.org/10.1371/journal.pone.0197811) | A |
| 7 | Greenwood 2024, Lancet Reg Health Eur 46:101082, [Repositorium](https://eprints.whiterose.ac.uk/id/eprint/217105/) | A |
| 8 | van Campen 2021, Front Med, [10.3389/fmed.2020.602894](https://doi.org/10.3389/fmed.2020.602894) (eine Arbeitsgruppe) | A |
| 9 | Ruijgt 2026, Sports Med 56:3141, [10.1007/s40279-026-02487-4](https://doi.org/10.1007/s40279-026-02487-4). Die Aussage zu 24 h stammt aus der Vorabfassung | A |
| 10 | S3-Leitlinie Müdigkeit, [AWMF 053-002](https://register.awmf.org/de/leitlinien/detail/053-002), 2023 | A (Aktivierung, Sondervotum), B (Diagnostik) |
| 11 | S1-Leitlinie Long/Post-COVID, [AWMF 020-027](https://register.awmf.org/de/leitlinien/detail/020-027). Die gefundene Fassung von 2024 ist abgelaufen | B |
| 12 | Zeraatkar 2024, BMJ 387:e081318, [10.1136/bmj-2024-081318](https://doi.org/10.1136/bmj-2024-081318) | A |
| 13 | Nelson 2019, Medicine 98(43), [PMC6824690](https://pmc.ncbi.nlm.nih.gov/articles/PMC6824690/) | A |
| 14 | van Campen, Rowe, Visser 2020 (Pulsformeln bei ME/CFS), [Fundstelle](https://www.scirp.org/journal/paperinformation.aspx?paperid=100333) | A |
| 15 | Bateman Horne Center, [NASA Lean Test](https://batemanhornecenter.org/assess-orthostatic-intolerance/) (Klinikanleitung, keine Leitlinie) | A |
| 16 | van Campen 2020, Clin Neurophysiol Pract, [PMC7044650](https://pmc.ncbi.nlm.nih.gov/articles/PMC7044650/) (eine Arbeitsgruppe) | A |
| 17 | Plews 2012, [10.1007/s00421-012-2354-4](https://doi.org/10.1007/s00421-012-2354-4); Plews 2013, [10.1007/s40279-013-0071-8](https://doi.org/10.1007/s40279-013-0071-8). Vorteil des 7-Tage-Mittels bestätigt, der Faktor 0,5 nicht im Original | A/B |
| 18 | Le Meur 2013, Med Sci Sports Exerc 45:2061, [PubMed 24136138](https://pubmed.ncbi.nlm.nih.gov/24136138/) | A |
| 19 | Rogers 2021, Front Physiol, [PMC7845545](https://pmc.ncbi.nlm.nih.gov/articles/PMC7845545/) | A |
| 20 | Kligfield 2007, AHA/ACC/HRS Teil I, Circulation 115:1306 | A |
| 21 | Nunan 2010, PACE 33:1407, [10.1111/j.1540-8159.2010.02841.x](https://doi.org/10.1111/j.1540-8159.2010.02841.x) | A |
| 22 | Kubios HRV, [Handbuch 3.2](https://www.kubios.com/downloads/Kubios_HRV_Users_Guide_3_2_0.pdf) | A (Namen der Größen), Formel nicht gefunden |
| 23 | Gilgen-Ammann 2019, [10.1007/s00421-019-04142-5](https://doi.org/10.1007/s00421-019-04142-5); Schaffarczyk 2022, [10.3390/s22176536](https://doi.org/10.3390/s22176536) | B |
| 24 | npj Digit Med 2026, 9:257, [10.1038/s41746-026-02543-3](https://doi.org/10.1038/s41746-026-02543-3); Kritik: [Science-Based Medicine](https://sciencebasedmedicine.org/using-phone-apps-to-track-symptoms/) | A |

Die Schwellen im Stehtest (20/10 mmHg, 30/min, 40/min bei 12–19 Jahren) entsprechen den Angaben aus Freeman 2011,
[10.1007/s10286-011-0119-5](https://doi.org/10.1007/s10286-011-0119-5). Sie wurden nur über Sekundärquellen bestätigt (B).
