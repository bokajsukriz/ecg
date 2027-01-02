# Changelog

## Unveröffentlicht

### Atemübung: Ergebnisseite mit einer Aussage und einem Tipp
- **Im Takt:** Oben steht, bei wie vielen Atemzügen dein Puls dem Takt folgte, mit einem Punkt je Atemzug und einem Tipp fürs nächste Mal. Bei zu kurzer Übung, unterbrochener Verbindung, vielen Extraschlägen oder gestörtem Signal steht dort „nicht auswertbar“. Schwingt der Puls kaum mit, gibt es kein Urteil.
- **Puls vorher und während**, darunter der Puls-Hub mit der gemessenen Welle eines Atemzugs und dem üblichen Bereich ab 5 früheren Übungen.
- RMSSD, Kopplung, Atemtempo und Extraschläge sind eingeklappt und kurz erklärt. Pausen im Herzschlag bleiben sichtbar. DFA α1, SNS-Index und Bremsfähigkeit stehen auf dieser Seite nicht mehr, im Bericht wie bisher.
- Ob tief oder flach geatmet wurde, erkennt der Gurt nicht. Die Schwellen sind mit erfundenen Pulsfolgen geprüft, nicht an echten Übungen. Der Resonanztest behält seine Seite. Auswertung 3.13.0, gespeicherte Übungen werden neu berechnet.

### Morgen-HRV als Tacho, Pulskurve wächst mit (App 3.47.0)
- **Morgen-HRV:** Die eigene Messung mit dem Gurt am Morgen steht als Tacho neben der Nacht-HRV, verglichen mit deinen normalen Tagen. Ein Tipp öffnet Verlauf und Vergleich wie bei den anderen Werten. Ohne Messung an dem Tag ist er ausgegraut. Unsichere Messungen und solche nach Essen oder Koffein zählen wie im Überblick nicht.
- **Pulskurve:** Heute reicht sie nur noch bis eine Stunde nach jetzt (mindestens 3 Stunden breit) und wächst über den Tag mit. Solange Platz ist, zeigt die Linie Mittel je 2 oder 5 statt 10 Minuten. Frühere Tage stehen wie bisher ganz da. Fragen zu Abschnitten und die Belastung rechnen unverändert mit 10 Minuten.

### Puls-Abruf im Hintergrund repariert (App 3.47.0)
- Android 14 und neuer lehnte den Abruf ab, und beim Start erschien „ACCESS_NETWORK_STATE required …“. Es fehlte die Erlaubnis „Netzwerkstatus ansehen“, die Android bei der Installation ohne Nachfrage erteilt.

### Eine Gesamtbelastung (App 3.47.0)
- **Startseite:** Puls und Kopfarbeit ergeben wieder eine gemeinsame Zahl. Der Balken zeigt beide Teile. Körperliches zählt nur über den Puls.
- **Tage ohne Einträge:** Für Kopf und Gefühle zählt mindestens dein üblicher Wert, sobald es 5 Tage mit bewerteten Einträgen gibt. So wirkt ein Tag ohne Einträge nicht leichter.
- Überblick, Trendkurve und die Datei für die KI-Auswertung nutzen dieselbe Zahl.

### Pulskurve aktualisiert sich von selbst (App 3.46.0)
- **Im Hintergrund:** Die Android-App holt den Puls des Tages tagsüber etwa alle 30 Minuten, von 23 bis 9 Uhr alle 2 bis 3 Stunden, auch wenn sie geschlossen ist. Es gibt keinen Dauerhinweis. Bei niedrigem Akku oder ohne Internet fällt der Abruf aus, und liegt das Handy lange unbenutzt, verschiebt Android ihn.
- **Bei offener App:** Beim Öffnen und danach alle 15 Minuten kommt der Puls frisch von Garmin, nie während einer Messung oder Übung.
- Alle Abfragen zählen zum Tageslimit. Selbsttätige Pulsabrufe hören bei 85 % davon auf. Ausschalten geht unter „Mehr → Garmin“.

### Arzttermin, Vormerken, Tachos und kürzere Hinweise (App 3.46.0)
- **Für den Arzttermin:** Neu unter „Mehr“: eine Seite A4 mit den letzten 4 Wochen. Beginn und Beschwerden, was im Alltag geht, Einbrüche und was an den 3 Tagen davor eingetragen war, letzte Stehtests, Mittelwerte der Uhr und eigene Fragen. Fehlende Tage stehen dabei. Medikamente und Untersuchungen trägt man von Hand ein.
- **Vormerken:** Auf der Startseite lässt sich Anstrengendes für heute oder später vormerken. Es zählt nie als Belastung. Danach fragt die App bis zu 3 Tage, ob es eingetragen werden soll.
- **Hinweis danach:** Nach einem Tag mit „schwer“ steht bis zu 3 Tage „Folgen können noch kommen“, zum Ausblenden. Keine Vorhersage.
- **Tachos:** Schlafdauer und Body Battery sind von der Startseite weg, unter „Verlauf → Garmin“ bleiben sie. Nachtpuls und Ruhepuls stehen immer da. Nennt Garmin einen davon nicht in der Übersicht, kommt er aus dem Tages- oder Nachtverlauf.
- **Warnhinweise:** Allgemeine Gesundheits- und 112-Hinweise sind kürzer und seltener, gesammelt unter „Mehr → Über → Gesundheitshinweise“. Auffällige Messwerte, sehr hoher Blutdruck, Pulsgrenze und Handyzeit-Warnung melden sich weiter.

### Weitere Datenquellen für geistige Anstrengung (App 3.46.0)
- **Messenger- und Videoanrufe:** Anrufe ab 5 Minuten werden eingetragen, wenn „Telefonate“ eingeschaltet ist. Das gilt ab dem Einschalten und nicht rückwirkend. Die Android-App erkennt sie am Tonmodus und merkt sich nur Beginn und Ende, keine App und keinen Namen. Eine zusätzliche Erlaubnis braucht es nicht. Ab Android 12 läuft das auch ohne Handyzeit-Warnung, dann mit einem stillen Hinweis. Was schon aus der Anrufliste kommt, wird nicht doppelt eingetragen.
- **Kopf am Morgen:** Zwischen 4 und 13 Uhr genügt ein Tipp auf der Startseite (klar, mittel, schlecht). Nachtragen geht im Tagebuch.
- **Computerzeit aus ActivityWatch:** Die Datei wird unter „Mehr → Computerzeit“ eingelesen. Übernommen werden nur Beginn und Dauer. Programme, Fenstertitel und Internetseiten werden verworfen. Im Reiter „Bildschirm“ gibt es dafür eine Karte.
- **Denken, Kontakt, Aufregung:** Eine neue Karte im Überblick zeigt die geistige Anstrengung getrennt. Die Zuordnung je Aktivität änderst du im Tagebuch über den Stift.
- **Die zwei Tage davor:** Eine neue Karte im Überblick vergleicht die zwei Tage vor jedem Einbruch mit bis zu 4 normalen Tagen im Abstand von höchstens 28 Tagen, gleicher Wochentag zuerst. Einbrüche mit Infekt sind ausgenommen. Unter 10 Einbrüchen steht jeder einzeln, bei 10 bis 19 ist der Vergleich vorläufig, ab 20 macht die Karte eine Aussage. Sie zeigt einen Zusammenhang, keine Ursache.
- Alles Neue steht im Vollbackup und kommt beim Einspielen zurück. Die Datei für die KI-Auswertung enthält es ebenfalls.

### Atemübungen: ein gemeinsamer Durchschnitt (App 3.46.0)
- Der Durchschnitt (Ø) auf der Ergebnisseite, im Bericht und während der Übung zählt jetzt alle früheren Atemübungen zusammen, gleich in welchem Tempo. Vorher gab es einen je Tempo. Der Resonanztest bleibt für sich, der Verlauf zeigt die Übungen weiter einzeln.

### Berechnungen fachlich geprüft (App 3.46.0, Auswertung 3.12.0)
- **Startseite:** Die Zahl heißt jetzt „Puls im Vergleich zu sonst“ und kommt nur noch vom Puls. Körperliche Einträge zählen nicht mehr doppelt, Kopfarbeit und Gefühle stehen darunter als eigene Zeit mit ihren Stufen. Einträge über Mitternacht werden auf beide Tage verteilt.
- **Überblick:** Belastung ist dieselbe Zahl. Die Sätze über die Belastung in den Tagen vor einem Einbruch entfallen, weil sie auf der Zahl der Einträge beruhten.
- **Üblicher Bereich:** Infekttage und die 3 Tage danach zählen nicht mehr als normale Tage. Dasselbe gilt jetzt auch für die Vergleichstage des Pulses, ebenso für die 3 Tage nach einem Einbruch.
- **Erholung nach einem Einbruch:** Erst drei gute Nächte in Folge zählen, dazu der Hinweis, dass man deshalb nicht mehr verträgt.
- **Schnitt der letzten 7 Tage:** eigener, halb so breiter Bereich, weil ein Wochenschnitt weniger schwankt als ein Tag.
- **RMSSD:** Folgt auf jeden normalen Schlag ein Extraschlag oder kommen zwei direkt hintereinander, war der Wert stark zu hoch (im Beispiel 195 statt 10 ms). Ebenso, wenn der Gurt 3 bis 5 Schläge als einen meldet. Beides wird jetzt erkannt und herausgerechnet, auch im Referenzskript. Alle Messungen werden einmal neu ausgewertet.
- **Puls am Handy:** kein Urteil mehr, dafür der Weg zum Vergleich im Sitzen.
- **Stehtest:** Ein hoher Pulsanstieg ohne Beschwerden heißt erst „auffällig“, wenn er sich an einem anderen Tag wiederholt. Morgens steht dabei, dass ihn auch etwa jeder dritte Gesunde erreicht.
- **Datei für eine KI:** realistische Zahl der Zufallstreffer, Zusammenhänge nur als Vermutung, und der Hinweis, dass `aktiv_punkte` mit der Zahl der Einträge steigt.

### Große Fehlerdurchsicht (App 3.46.0)
- **Handyzeit-Warnung:** „Verstanden“ zählt nach einer halben Sekunde (vorher 1,5) und der erste Tipp genügt. Bis dahin ist der Knopf sichtbar blass. Die Warnung übersteht einen Neustart des Dienstes.
- **Backup:** Die alte Datei geht erst weg, wenn die neue vollständig geschrieben ist. Eine unlesbare Messung verhindert das Backup nicht mehr, sondern wird genannt; das letzte vollständige Backup bleibt dann als `hrv-backup_alt_…` liegen. Klappt ein Backup nicht oder fehlt etwas, steht das auf der Startseite.
- Schreibt noch jemand in denselben Ordner (Web-App, zweites Handy), bekommt das eigene Backup einen eigenen Namen (`hrv-backup_xxxx.zip`), statt das andere zu ersetzen.
- Auch Import, Löschen, Wiederherstellen und jede Einstellung lösen ein Backup aus. Welche Tagebuchwerte von Garmin stammen, steht jetzt mit darin.
- **Wiederherstellen:** Beim ersten Start kommen auch Pulsgrenze, Alter und die übrigen persönlichen Einstellungen mit. Später werden fehlende Einstellungen und eigene Listen ergänzt, Eingestelltes bleibt. Endgültig Gelöschtes bleibt nach einem Import weg, außer man holt es mit dem Häkchen zurück.
- **Messung:** Reißt die Verbindung ab, versucht es die App während der Messung ohne Ende weiter, dazu gibt es „Neu verbinden“. Nicht gespeicherte Daten bleiben erhalten, „Erneut speichern“ holt es nach. Eine unterbrochene Messung wird beim nächsten Öffnen gemeldet. Wer beim Verbinden die Seite verlässt, startet nichts mehr. Warum es nicht losging, bleibt stehen.
- **Tagebuch:** Ein schneller Wechsel verliert nichts mehr, und über Mitternacht landet alles am richtigen Tag. „Vom Vortag übernehmen“ ergänzt statt zu ersetzen. Angefangene Belastungen und Wochenfragebögen bleiben erhalten.
- **Garmin:** Die Übersichten der letzten 14 Tage kommen bei jedem Abruf neu, lückenhafte Tagesverläufe der letzten Woche einmal am Tag. So fehlt nichts, wenn die Uhr erst später überträgt.
- **Bedienung:** Ein zweiter schneller Tipp speichert nichts doppelt. Fehlermeldungen schieben die Seite nach unten, statt Knöpfe zu verdecken, kurze Meldungen stehen unten. Die geöffnete Messung bleibt offen. Abendabfrage und gefundene Updates werden ohne Umweg angezeigt. Die Startseite rechnet schneller.

### Belastung aller Tage auf gleicher Grundlage (App 3.46.0)
- „Belastung“ in der Kurve auf der Startseite und im Überblick ist jetzt die Zahl über der Pulskurve (0 bis 100, 50 = üblicher Tag), auch für frühere Tage. Vorher waren es die addierten Stufen der Einträge: Wer mehr eintrug, hatte scheinbar mehr Belastung.
- Das gilt ab 7 Tagen mit Uhrpuls. Davor und ohne Garmin bleiben die Punkte. Tage ohne Puls oder mit großen Lücken sind unbekannt. Heute steht als „bisher“ da.
- Als belastend gilt ein Tag im Überblick ab 60 von 100, statt der Summe über 3 Tage gilt deren Mittel.
- Service-Worker-Cache v157.

### Datei für eine KI-Auswertung (App 3.45.0)
- Neu unter „Mehr → Für eine KI-Auswertung“: eine Textdatei (`paispace-ki-auswertung.txt`), in der eine KI ohne Vorwissen nach Mustern suchen kann. Auftrag, Erklärung, fertige Kennzahlen und Tabellen stehen darin.
- Zeitraum 30 Tage, 3, 6 (Voreinstellung) oder 12 Monate, speichern oder teilen. Ist die Datei für einen Chat vielleicht zu lang, steht das dabei.
- Zwei freiwillige Felder: „Worum geht es?“ kommt oben in die Datei, „Krank seit“ als Tagesnummer, dazu ein Vergleich der Werte vorher und seitdem. Gespeichert nur auf dem Gerät und im Vollbackup.
- Notizen, selbst vergebene Namen, App-Namen (nur Android-App) und echtes Datum kommen nur auf Wunsch mit. Die Häkchen sind nach jedem Start der App wieder aus.
- Gerätenamen, Kennungen und Garmin-Schlüssel sind nie enthalten. Es bleiben Gesundheitsdaten. Service-Worker-Cache v156.

### Atemübung abdunkeln (App 3.44.0)
- Während der Atemübung gibt es den Knopf „Abdunkeln“: schwarzer Bildschirm, darauf nur der Pulsverlauf in sanftem Rot und ein X. Ohne Gurt steht dort die Atemkurve.
- Der Punkt am Ende der Linie wird beim Einatmen größer und beim Ausatmen kleiner. Ton oder Vibration laufen wie eingestellt weiter.
- X oder „Zurück“ beenden nur das Abdunkeln, die Übung läuft weiter. Warnungen stehen gedämpft unter der Kurve. Nach dem Ende bleibt es dunkel mit „Fertig“, bis man das X antippt.
- In der Android-App verschwinden dabei auch Status- und Navigationsleiste.
- Im Resonanztest gibt es den Knopf nicht, weil der Puls das Atmen beeinflussen würde. Service-Worker-Cache v155.

### Tagesverlauf: nur Handyzeit, die mitzählt (App 3.44.0)
- Der Streifen unter der Pulskurve zeigt nur noch Handyzeit, die mitzählt. Ausgenommene Apps (etwa Headspace) und ihr Eintrag in der Legende entfallen. An der Rechnung ändert sich nichts.

### „Mehr“ übersichtlicher (App 3.44.0)
- Alle Abschnitte sind zugeklappt und öffnen sich per Antippen. Oben bleiben nur der Knopf „Nach Updates suchen“ und die Versionsnummer.
- Ist in einem Abschnitt etwas zu tun, steht das rechts auf der zugeklappten Zeile: etwa „Freigabe fehlt“, „Neuer Schlüssel nötig“ oder „Nicht gesichert“.
- Stand, Auswertungsversion und der Hinweis zur Update-Suche stehen jetzt unter „Über“. Service-Worker-Cache v155.

### Handyzeit-Warnung über den ganzen Bildschirm (App 3.43.0)
- Die Warnung überlagert jetzt den ganzen Bildschirm und bleibt, bis man „Verstanden“ antippt. „Zurück“ und „Start“ schließen sie nicht. Der Knopf reagiert erst nach 1,5 Sekunden, damit man sie nicht aus Versehen wegtippt.
- Dafür braucht es einmal die Freigabe „Über anderen Apps einblenden“, erklärt unter „Mehr → Bildschirmzeit“. Ohne sie kommt weiter der kleine Hinweis.
- Bei Anrufen, in Telefon-, Karten- und ausgenommenen Apps und auf dem Sperrbildschirm ist sie nicht zu sehen, ebenso während „Vergleich im Sitzen“. Nach 5 Minuten Pause verschwindet sie von selbst.

### Handyzeit und Puls (App 3.43.0)
- Nur Android-App: Unter der Pulskurve auf der Startseite liegt die Handyzeit als Streifen. Apps, die nicht mitzählen (etwa Headspace), sind nur umrandet.
- „Verlauf → Bildschirm“ zeigt „Puls am Handy“: der Garmin-Puls in Handyphasen ab 10 Minuten neben wachen Zeiten ohne Handy bis 90 Minuten davor oder danach, auch rückwirkend. Ab 7 Tagen, mit dem wahrscheinlichen Bereich.
- Auf beiden Seiten draußen bleiben körperliche Aktivitäten, Telefonate und Aufgezeichnetes bis 30 Minuten danach sowie Apps, die nicht mitzählen, bis 15 Minuten danach.
- Neu darunter „Vergleich im Sitzen“ mit Brustgurt: 10 Minuten mit und 10 Minuten ohne Handy in einer Messung, Reihenfolge abwechselnd. Android meldet den Wechsel mit Ton oder Vibration. Zusammenfassung mit Puls und RMSSD ab 6 Vergleichen.
- Ein Vergleich zählt nicht, wenn er abgebrochen wurde, das Signal gestört war oder die Bildschirmzeit nicht dazu passt. Er zählt nie zu Ruhe-Trends oder üblichem Bereich. Service-Worker-Cache v154.

### Anstrengung des Tages von 0 bis 100 (App 3.43.0)
- Über der Pulskurve steht eine Zahl, wie anstrengend der Tag war, heute als Zwischenstand. 50 ist ein für dich üblicher Tag.
- Alle 10 Minuten der Wachzeit zählen 0 bis 3 Punkte: nach dem Puls über deinem ruhigen Wachpuls oder nach deiner Bewertung (leicht, mittel, schwer). Es zählt das Höhere, also nichts doppelt.
- Ab 7 Tagen mit Puls ohne Einbruch oder Infekt steht dabei, ob es mehr oder weniger ist als sonst, heute bis zur selben Uhrzeit. Ab 3 Tagen ist die Zahl vorläufig da.
- Der Testdaten-Export nennt jetzt auch Aufregung sowie Lärm und Reize beim Namen. Service-Worker-Cache v154.

### Gemessene Spaziergänge und Garmin-Aktivitäten im Tagesverlauf (App 3.41.0)
- Spaziergänge und offene Messungen ab 5 Minuten stehen von selbst unter der Pulskurve und in „Kraft gekostet“, auch frühere. Die 2 Minuten Stehen danach zählen nicht zur Dauer.
- Die Stufe bleibt offen, bis man sie über „Bewerten“ antippt. Erst dann zählt die Aktivität im Tagebuch als Belastung. Bei einer offenen Messung heißt der Knopf „Benennen“ und fragt auch, was es war.
- Auf der Garmin-Uhr gestartete Aktivitäten ab 5 Minuten stehen genauso da. „Puls aktualisieren“ holt auch sie. Atemübungen und Meditation laut Uhr bleiben draußen.
- Jede Aktivität steht nur einmal da: Von Hand Eingetragenes geht vor, dann die Messung mit dem Gurt, dann die Uhr. Gelöschte Einträge kommen nicht wieder. Werden die Messung oder die Garmin-Daten gelöscht, verschwinden auch die unbewerteten Einträge dazu. Service-Worker-Cache v152.

### Spaziergang: beenden oder 2 min stehen (App 3.40.0)
- Am Ende des Spaziergangs gibt es zwei Knöpfe, auch im Taschenmodus: „Beenden“ wertet sofort aus, „2 min stehen“ misst wie bisher noch die Erholung im Stehen. Mit dem Stehtest am Morgen hat das nichts zu tun.
- Ohne das Stehen entfallen Kachel, Text und Markierung zur Erholung. Frühere Werte und ihr Verlauf bleiben.
- Der kleine Knopf zum vorzeitigen Speichern oder Verwerfen heißt beim Gehen jetzt „Abbrechen“.

### Warnung bei langer Handyzeit (App 3.40.0)
- Neu unter „Mehr → Bildschirmzeit“ (nur Android-App): Nach 10 Minuten am Stück blendet sich ein Hinweis ein, das Handy wegzulegen, auch wenn PAISPace zu ist. Wählbar sind 5 bis 30 Minuten.
- Macht man weiter, kommt er nach derselben Zeit wieder. Nach 5 Minuten Pause zählt es neu. Er vibriert kurz und hat keinen Ton.
- Nicht mitgezählt werden Telefonate (auch über WhatsApp und Ähnliches), Karten und Navigation, PAISPace, Headspace, 7Mind und alle unter „Zeit pro App“ ausgenommenen Apps.
- Behoben: Nach einem Neustart des Handys fehlte die Bildschirmzeit, bis der Bildschirm einmal aus war.
- Läuft nach einem Neustart und nach Updates von selbst weiter. Android zeigt dafür den Dauerhinweis „Handyzeit wird gezählt“.

### Telefonate automatisch eintragen (App 3.40.0)
- Neu unter „Mehr → Telefonate“ (nur Android-App): einschalten, Android fragt einmal nach der Erlaubnis für die Anrufliste.
- Gespräche ab 5 Minuten, auch frühere aus der Anrufliste, stehen mit einem Hörer-Zeichen unter der Pulskurve und in „Kraft gekostet“.
- Die Stufe bleibt offen, bis man sie über „Bewerten“ antippt. Erst dann zählt das Telefonat im Tagebuch als Belastung.
- Gelesen werden nur Beginn und Dauer, keine Namen oder Nummern.
- Gelöschte Telefonate kommen nicht wieder, von Hand eingetragene zur selben Zeit werden nicht verdoppelt. Service-Worker-Cache v151.

### Tachos: normal oder rot (App 3.39.0)
- Tachos, Unterseiten und Verlauf kennen nur noch zwei Zustände: Grün ist im üblichen Bereich, Rot mit rotem Rahmen ist außerhalb. Orange entfällt.
- Schlaf ist nach oben offen: Mehr als üblich gilt immer als normal, auch in „Tage im Bereich“ und unter „Was auffällt“. Rot wird er nur, wenn er zu kurz ist.
- Über den Tachos und der Pulskurve steht keine Überschrift mehr. Bildschirmzeit gibt es jetzt an allen Tagen, frühere Tage im Vergleich mit ganzen normalen Tagen und ausgegraut, wenn nichts aufgezeichnet ist.
- Einbruchstage tragen auf der Startseite oben das Zeichen „Einbruchstag“.
- Service-Worker-Cache v150.

### Startseite „Tag“, Messen und Live auf einer Seite (App 3.38.0)
- Die App beginnt jetzt mit „Tag“: Tachos mit den Werten der letzten Nacht und der Bildschirmzeit, darunter der Puls über den Tag. Mit ‹ › geht es zu früheren Tagen. Der Reiter „Tag“ im Verlauf entfällt.
- „Was hat Kraft gekostet?“ öffnet das Eintragen von unten, getrennt nach „Körper“ und „Kopf und Gefühle“. Neu zur Auswahl: Aufregung, Lärm und Reize. Einträge stehen als Zeichen unter der Kurve, ein „?“ markiert hohen Puls ohne Namen.
- Die Tachos ersetzen die großen Kacheln: Grün ist üblich, Orange etwas, Rot deutlich anders. Zahlen zum Bereich und der Verlauf stehen auf der Unterseite.
- „Messen“ und „Live“ sind eine Seite: oben „Live“ (verbindet den Gurt) mit vier kleinen Kurven, darunter alle Messungen und die letzten Ergebnisse. Antippen macht eine Kurve groß. Service-Worker-Cache v149.

### Mehr Garmin-Abfragen am Tag, gemerktes Limit (App 3.37.0)
- Die App fragt Garmin jetzt bis zu 150-mal am Tag statt 40-mal, mit mindestens 1 Sekunde Abstand. Ältere Tage sind dadurch schneller da.
- Sperrt Garmin, hört die App für den Tag auf, merkt sich die Zahl der Abfragen und bleibt künftig 2 % darunter. Das Limit steht unter „Mehr → Garmin“ und lässt sich dort vergessen.
- Kommt die Sperre viel früher als an einem Tag, der schon gutging, liegt es wohl nicht am Tageslimit. Das zählt erst, wenn es binnen 14 Tagen an einem anderen Tag wieder passiert.
- 6 Abfragen am Tag bleiben für „Puls aktualisieren“ frei, meist braucht es dafür nur noch eine.
- Die Meldung sagt jetzt, ob das Tageslimit der App erreicht ist (weiter ab Mitternacht) oder Garmin selbst gesperrt hat. Service-Worker-Cache v148.

### Tageskurve ab dem ersten Tag (App 3.36.0)
- Solange weniger als 7 Vergleichstage ohne Einbruch oder Infekt da sind, vergleicht die Tageskurve vorläufig mit der übrigen Wachzeit desselben Tages und fragt schon nach auffälligen Abschnitten.
- Bei anderen Tagen zählt nur die Wachzeit. Vorher fiel ein Abend schon auf, wenn man länger wach war als sonst.
- Ältere Pulsverläufe lädt die App vor den übrigen älteren Garmin-Werten nach. Service-Worker-Cache v147.

### Testdaten zur Tageskurve speichern (App 3.35.0)
- Unter „Mehr“ gibt es „Testdaten zur Tageskurve“ (nur Android-App): Puls der letzten 30 Tage in einer Datei, um die Schwellen an echten Tagen zu prüfen.
- Tage sind rückwärts gezählt. Datum, Name, Notizen und die Namen eigener Aktivitäten fehlen. Service-Worker-Cache v146.
- Behoben: Kam beim Beenden einer EKG-Aufnahme noch ein Datenpaket, während gespeichert wurde, brach dessen Verarbeitung mit einem Fehler ab.

### Puls über den Tag: antippen, was anstrengend war (App 3.34.0)
- Neuer Reiter „Tag“ im Verlauf (nur Android-App mit Garmin): Puls der Uhr über den Tag (Mittel je 10 Minuten) mit dem Band „sonst um diese Zeit“, den mittleren 60 % der Werte ± 30 min aus bis zu 28 anderen Tagen, ab 7 Tagen, ohne Einbruchs- und Infekttage.
- Bis zu drei Abschnitte mit deutlich höherem Puls als sonst (in der Wachzeit, mindestens 20 min und im Mittel 10/min über dem mittleren Tag) werden nummeriert und gefragt: Aktivität und leicht, mittel oder schwer antippen, oder „Weiß ich nicht mehr“. Die Aktivität laut Uhr steht dabei.
- Anstrengendes ohne hohen Puls wie Kopfarbeit oder Gespräche über „Eintragen“ oder Tippen auf die Kurve. Einträge antippen zum Ändern oder Löschen.
- Die höchste Stufe je Aktivität kommt ins Tagebuch; was dort selbst gewählt wurde, bleibt.
- „Puls aktualisieren“ holt nur den Puls. Im Tagebuch führt der Knopf „Puls über den Tag“ zum Reiter.
- Einträge stehen in der Sicherung und im Chat-Paket (`aktivitaeten.csv`), der Pulsverlauf nicht im Chat-Paket. Service-Worker-Cache v145.

### Üblicher Bereich, Bildschirmzeit und Unterseiten auf der Startseite (App 3.33.0)
- Schlaf, Nacht-HRV, Nachtpuls, Ruhepuls, Body Battery und Schlafwert zeigen auf der Startseite einen Balken und in Worten, ob sie im üblichen Bereich liegen, etwas oder deutlich (über 2 SD) darüber oder darunter.
- Üblich: Mittel ± 1 SD deiner normalen Tage der letzten 90 Tage, ohne Einbruch, die 3 Tage danach, Dip und „tired & wired“, ab 7 Tagen. Im Reiter „Garmin“ haben Schlaf und Schlafwert jetzt ebenfalls Baseline und Korridor.
- Statt der Atmung steht dort die Bildschirmzeit von heute, gesamt und längste Zeit am Stück, verglichen mit normalen Tagen bis zur selben Uhrzeit (nur wenn Bildschirmzeit eingeschaltet ist). Weniger als üblich gilt nicht als auffällig. Die Atmung bleibt im Reiter „Garmin“. Service-Worker-Cache v144.
- Kachel antippen öffnet eine Unterseite: Verlauf über 7 Tage, Monat oder alles mit Farbe je Tag, Mittel, Tage im Bereich, höchster und niedrigster Wert und Vergleich mit dem Zeitraum davor.
- Dazu „Was auffällt“, normale Tage gegen Einbrüche und bei den Uhrwerten die Tage rund um die letzten drei Einbrüche.
- Bei der Bildschirmzeit: Kurve über den Tag gegen normale Tage, die Apps von heute und die Phasen am Stück.

### Sehr frühe Extraschläge wiederfinden (App 3.32.0)
- Ein Extraschlag kurz nach dem vorigen Herzschlag fiel seit 3.27 manchmal als „doppelte Zacke“ weg. Jetzt bleibt er, wenn danach ein pünktlicher Schlag fehlt und der Takt davor ruhig war.
- Alte EKG-Aufnahmen werden einmal neu ausgewertet. Service-Worker-Cache v143.

### Nachtpuls mit Einbrüchen vergleichen (App 3.31.0)
- Nachtpuls (mittlerer Puls im Schlaf, von der Garmin-Uhr) mit Kurve, Baseline und Korridor wie die Nacht-HRV: im Reiter „Garmin“, auf der Startseite unter „Letzte Nacht“, im Überblick (Zeitachse, „Normale Tage und Einbrüche“) und im Chat-Paket. Garmin lieferte ihn schon mit, er gilt deshalb auch rückwirkend für alle geladenen Nächte.
- Rund um Einbrüche stehen jetzt auch Nachtpuls und Ruhepuls. Ein Satz nennt für beide, ob sie an Einbruchstagen über oder unter dem Wert an normalen Tagen lagen.
- Tageshinweis: Ein niedriger Morgenpuls fällt jetzt ab derselben Abweichung auf wie ein hoher (5/min oder 2 SD, vorher 8/min oder 2,5 SD). Service-Worker-Cache v142.

### Weniger falsche breitere Extraschläge durch Bewegung (App 3.30.0)
- Ein einzelner anders geformter Schlag zählt nur noch als breiterer Extraschlag, wenn er zu früh kommt und eine Pause folgt, wenn ein zweiter ihm ähnlich sieht oder wenn er zu einer Serie gehört. Sonst heißt er „nicht einzuordnen“.
- European ST-T: 94 % gefunden, 73 % der Meldungen richtig (vorher 95 % und 70 %). Einzelne echte ohne Pause danach können dadurch fehlen. Zahlen: `doku/RHYTHMUS.md`.
- Alte EKG-Aufnahmen werden einmal neu ausgewertet. Service-Worker-Cache v141.

### Bildschirmzeit (App 3.29.0, nur Android-App)
- Neu unter „Mehr → Bildschirmzeit“, von Haus aus ausgeschaltet: Bildschirmzeit pro Tag, am späten Abend (21 bis 4 Uhr) und längste Phase ohne Pause ab 5 Minuten. Im Verlauf der Reiter „Bildschirm“ mit Einbrüchen, Dips und Nacht-HRV auf derselben Zeitachse.
- Vergleiche: Nacht-HRV nach Abenden mit viel und wenig Bildschirm (ab 14 Nächten) und Mittel an normalen Tagen, an den 3 Tagen vor einem Einbruch, bei Einbruch, Dip und „tired & wired“.
- Braucht den „Nutzungsdatenzugriff“ von Android; der Weg samt „Eingeschränkte Einstellungen zulassen“ steht in der App. Alles bleibt auf dem Handy.
- „Zeit pro App“ mit Haken je App: Ohne Haken zählt sie weder am Tag noch am Abend noch in den Phasen mit, auch rückwirkend. PAISPace, Headspace und 7Mind zählen von Anfang an nicht mit, ihre Zeit bleibt sichtbar.
- Android hebt die Ereignisse rund 10 Tage auf, so weit reicht der erste Abruf zurück. Zeiten und App-Namen kommen ins Vollbackup (`bildschirm.json`), nicht ins Chat-Paket und nicht in den EKG-Export. Service-Worker-Cache v140.

### EKGs ohne persönliche Angaben exportieren (App 3.28.0)
- „Mehr → EKGs ohne persönliche Angaben“ speichert oder teilt alle EKGs in einer Datei (`ekg-anonym.zip`), zum Prüfen der Erkennung.
- Hinein kommen nur EKG, Herzschlag-Abstände, technische Angaben, Messart, Lage, Bewegung und Markierungen, alles ab Aufnahmebeginn gezählt. Datum, Gerätename, Kennungen, Notizen, Symptome, Tagebuch und Garmin-Daten bleiben draußen. Aufbau: `IMPORT_FORMAT.md`. Service-Worker-Cache v139.

### Extraschläge zuverlässiger erkennen (App 3.27.0)
- Messart „EKG“ und laufendes EKG finden deutlich mehr Extraschläge. Geprüft an 174 Aufnahmen, die beim Einstellen nicht benutzt wurden: breitere 95 % und 81 % gefunden (vorher 79 % und 68 %), normal geformte 65 % und 67 % (vorher 49 % und 18 %).
- Falsche breitere Extraschläge sind dort auf 8 und 14 je Stunde gesunken (vorher 83 und 57), meist waren es doppelt gezählte T-Wellen. Normal geformte: 2 und 31 je Stunde (vorher 6 und 20).
- Viele frühe Schläge auf ruhigem Grundtakt heißen nicht mehr „unregelmäßig“. Langsame Folgen breiterer Schläge werden als Serie gemeldet.
- Zu den Regeln kommt eine kleine gelernte Einordnung (`docs/analysis/ectomodel.js`), die nur auf dem Gerät rechnet. Lernskript: `tools/ecg_model_train.py`. Zahlen und Grenzen: `doku/RHYTHMUS.md`.
- Alte EKG-Aufnahmen werden einmal neu ausgewertet. Andere Messarten ändern sich nicht. Service-Worker-Cache v138.

### EKG-Ansicht in allen Messungen (App 3.26.0)
- Neuer Knopf „EKG zeigen“ in Morgen, Ruhe, Aktivität und Atemübung, in „Live“ als Symbol oben: Das laufende EKG steht dann an der Stelle der Wertekacheln, die letzten Sekunden sind sofort da. Restzeit, Atembild, Blutdruck und „Stehen bleiben“ bleiben sichtbar. Aufnahme, Ablauf und Auswertung ändern sich nicht.
- In Bewegung entscheidet die Signalqualität: Breitere frühe Schläge und Pausen werden markiert, wenn das EKG in den 2 s davor und danach fast ungestört ist, und heißen dann „in Bewegung“. Frühe Schläge mit normaler Form markiert die App dort nicht. Prüfung an Geh- und Lauf-EKGs: `doku/RHYTHMUS.md`, `tools/ecg_motion_eval.mjs`.
- Der Puls kommt in dieser Ansicht vom Gurt. „Ich spüre was“ gibt es weiter nur bei „EKG“, weil nur dessen Ergebnis die Momente auswertet.
- Im Resonanztest ist die Ansicht möglich, aber ohne Pulszahl. Gerechnet und gezeichnet wird nur, solange das EKG zu sehen ist, nicht im Taschenmodus. Service-Worker-Cache v137.

### EKG aufzeichnen mit Rhythmusanalyse (App 3.25.0)
- Neue Messart „EKG“ auf der Startseite: 1 min, 5 min oder offen (endet nach 30 min). Das EKG läuft live auf Millimeterraster, frühe Schläge, Serien und Pausen werden vorläufig markiert und lassen sich antippen. Die Taste „Ich spüre was“ merkt sich den Moment.
- Ergebnis: Puls, auffällige Stellen mit EKG-Ausschnitt (einzelne Extraschläge, Paare, Serien, jeder zweite oder dritte Schlag, Pausen, ausgelassene Schläge, unregelmäßige Folge, schneller oder langsamer Puls), Zeitleiste, gespürte Momente und das ganze EKG. Störungen und Datenlücken sind als solche gekennzeichnet und zählen nicht als Rhythmus.
- „EKG für den Arzt“: Seiten in A4 quer mit 25 mm/s und 10 mm/mV.
- Die Schläge sucht die App dafür direkt im EKG (`docs/analysis/ecgrhythm.js`), unabhängig von den Abständen des Gurts. Trefferquoten und Grenzen: `doku/RHYTHMUS.md`. Bisherige Messungen und ihre Auswertung bleiben unverändert.
- EKG-Aufnahmen zählen nicht zu Ruhe-Trends und üblichem Bereich, aber zur Seite „Extraschläge“. Neues Feld `motion_seconds` in `study_meta.json`. Service-Worker-Cache v136.

### Garmin-Reiter: Einbrüche hinterlegt, Werte aus dem Tagebuch (App 3.24.0)
- Alle Kurven im Reiter „Garmin“ zeigen jetzt Einbruch (Streifen und Balken), „tired & wired“ und Dip (Balken am unteren Rand), Nachgetragenes gestreift als geschätzt. Antippen nennt den Zustand des Tages.
- Nacht-HRV, Stress und Schritte, die nicht in den abgerufenen Garmin-Daten, aber im Tagebuch stehen, erscheinen nun auch dort. Baseline und Korridor rechneten schon mit den Tagebuchwerten. Service-Worker-Cache v135.

### Vorläufiger Korridor schon ab 7 normalen Tagen (App 3.23.0)
- Üblicher Bereich im Überblick, in den Kurven mit Baseline und im Chat-Paket: von 7 bis 13 normalen Tagen als „vorläufig“ gekennzeichnet (blasse Fläche mit Rand), ab 14 wie bisher. Gilt für alle Werte der Karte „Normale Tage und Einbrüche“.
- Vorläufig ist er 8 bis 16 % breiter als Mittel ± 1 SD, weil sich die Streuung aus wenigen Tagen nur grob schätzen lässt. Service-Worker-Cache v134.

### Nachgetragenes markiert und entfernbar, Update-Knopf oben (App 3.22.0)
- Aus der Akte Nachgetragenes ist jetzt je Angabe gekennzeichnet (Feld `est`, im Backup enthalten) und in Verlauf, Überblick und auf der Startseite als geschätzt zu sehen: helle Streifen über der Farbe, blasse gestrichelte Linien, hohle Punkte. In Mitteln, Baseline und Wochenvergleich zählt es weiter mit; betroffene Wochen tragen ein Sternchen.
- Entfernen unter „Tagebuch aus Akte nachtragen“ für einzelne oder alle Tage, oder am Tag selbst im Tagebuch. Eigene Angaben und Uhrwerte bleiben. Wer eine nachgetragene Angabe ändert, macht sie zur eigenen.
- Gilt auch für mit 3.21.0 Nachgetragenes. Nur bei Tagen, die dort schon teils eigene Angaben hatten, lässt sich beides nicht mehr trennen; sie werden markiert, aber nicht zum Entfernen angeboten.
- „Mehr“ beginnt jetzt mit der App-Version und dem Knopf zum Suchen nach Updates, vorher standen sie unter den Einstellungen. Service-Worker-Cache v133.

### Tagebuch aus der Patientenakte nachtragen (App 3.21.0)
- Neu unter „Mehr → Einstellungen → Tagebuch aus Akte nachtragen“: Ein Knopf kopiert einen fertigen Auftrag für einen Chat, zusammen mit den bisherigen Tagebuch-Einträgen als Maßstab. Die Antwort des Chats wird eingefügt, geprüft und nach einer Vorschau je Tag übernommen, direkt danach auch wieder zurückgenommen.
- Übertragen werden Befinden, Abendabfrage mit Dip, Einbruch und „tired & wired“, Infekt, Belastung, Symptome, Aktivitäten und Notiz. Nicht dabei: Wochenfragebogen, fordernde Belastungen mit Uhrzeit und Uhrwerte.
- Eigene Angaben werden nie ersetzt. Nachgetragene Tage tragen im Tagebuch einen Hinweis und in `quality` (Backup, `verlauf.csv`) „nachgetragen, geschätzt“; in Auswertungen zählen sie mit. Service-Worker-Cache v132.

### Verlaufskurven übersichtlicher (App 3.20.0)
- Alle Verlaufsgrafiken: Eine dünne, blasse Linie verbindet die Einzelwerte, die Punkte sind etwas kleiner. Bei mehr als 14 Tagen Abstand bleibt eine Lücke. Gestrichelt sind weiterhin nur Bezugslinien.
- Atemübungen: 7-Tage-Mittel als kräftige Linie in allen vier Grafiken, dazu eine Legende. Jede Übung zählt, auch mehrere am Tag; Demo-Aufnahmen und unsichere Messungen erscheinen als hohle Punkte und zählen nicht mit. Service-Worker-Cache v131.

### Normale Tage und Einbrüche getrennt, Korridor ohne schlechte Tage (App 3.19.0)
- Überblick: neue Karte mit Mitteln an normalen Tagen, bei Dip, Einbruch und „tired & wired“ (ab 3 Tagen, letzte 12 Monate) für Nacht-HRV, HRV und Puls am Morgen und Stress, mit Garmin-Daten auch Ruhepuls, Body Battery und Atmung.
- Baseline und Korridor für dieselben Werte aus den normalen Tagen der letzten 90 Tage (Baseline ab 7, Korridor ab 14), verglichen mit dem Schnitt der letzten 7 Tage. Nachts zählten im Korridor bisher alle Nächte der letzten 30 Tage.
- Der übliche Bereich lässt überall dieselben Tage aus: Dip, Einbruch, die 3 Tage danach und „tired & wired“. Das gilt auch für die Ergebniskarte nach einer Messung und den Tageshinweis; dort zählen Tage ohne Angabe weiter mit.
- Die Baseline steht auch auf der Startseite unter „Letzte Nacht“, mit Korridor in den Kurven (Tagebuch, Garmin) und im Chat-Paket. Service-Worker-Cache v130.

### Atemübung: Pulskurve als drittes Atembild (App 3.18.0)
- Neben Monstera und Panda gibt es mit Gurt die Pulskurve: oben der Puls Schlag für Schlag, darunter die Atemkurve auf derselben Zeitachse, das Einatmen hell hinterlegt. So ist zu sehen, ob der Puls mit dem Atem steigt und fällt.
- Antippen oder Wischen wechselt das Bild, Punkte darunter zeigen, welches gerade zu sehen ist. Die Wahl bleibt gemerkt.
- Fehlerhafte Herzschläge werden wie bei den anderen Live-Werten ersetzt, Funkaussetzer unterbrechen die Kurve. Nur Anzeige: Aufnahme und Auswertung sind unverändert.
- Ohne Gurt und im Resonanztest gibt es die Kurve nicht; im Test würde sie das Atmen beeinflussen. Service-Worker-Cache v129.

### Dip und Verlauf nach einem Einbruch (App 3.17.0)
- Die Abendabfrage unterscheidet jetzt „nein“, „Dip“ (kurze Erschöpfung nach zu viel, erholt sich schnell) und „Einbruch“ (Crash). Ein Dip zählt nirgends als Einbruch.
- Ab dem Tag nach einem Einbruch fragt die Startseite täglich „Einbruch Tag X“ mit „Weiter“, „W&T“ (tired & wired) oder „Ende“ (zurück auf Baseline). Die Abendabfrage fragt dann dasselbe, auch bei „Schlechter Tag“.
  Die Fragen enden mit „Ende“ oder nach 14 Tagen ohne Antwort. Die Antwort am Morgen ersetzt die Erinnerung an die Abendabfrage nicht.
- Überblick und Startseite zeigen „tired & wired“ blass beerenrot und Dips als halbhohen grauen Balken; „Woche für Woche“ zählt beides eigens.
- Wird es aus „tired & wired“ wieder schlechter, gilt das als derselbe Einbruch. Tage mit „tired & wired“ fließen nicht in den üblichen Bereich am Morgen ein.
- Neue Felder `q_dip` und `q_wired`, in `verlauf.csv` hinten `dip` und `tired_wired`. Frühere Einträge bleiben unverändert; nach einem Dip wurde dort nicht gefragt, das bleibt unbekannt. Service-Worker-Cache v128.

### PAISPace aktualisiert sich selbst (App 3.15.0)
- Nur in der Android-App: Beim Öffnen fragt sie höchstens einmal am Tag bei GitHub nach einer neuen Version. Auf der Startseite steht dann, was neu ist; „Installieren“ lädt und installiert sie. Von Hand unter „Mehr → App-Version“. Die Datei liegt neben der Web-App in `docs/apk`.
- Angenommen wird nur eine neuere Version mit derselben Signatur. Die App sendet dabei weder Messwerte noch eine Kennung. Service-Worker-Cache v126.

### Garmin-Daten im Vollbackup (App 3.13.0)
- Das Vollbackup enthält jetzt alle von Garmin geladenen Daten (`garmin.json`), auch die Puls- und HRV-Verläufe. Beim Einspielen werden sie ergänzt; bei verschiedenen Werten gilt der jüngere Abruf. Der Abruf macht dort weiter, wo das Backup aufhört.
- Die Web-App bewahrt die Daten nach dem Einspielen auf und gibt sie in ihren Backups weiter.
- Nicht im Backup: der Garmin-Schlüssel. Nicht enthalten sind die Garmin-Daten im Chat-Paket und im Backup einer einzelnen Messung. Service-Worker-Cache v124.

### PAISPace: Android-App mit Garmin-Anbindung (App 3.12.0)
- Neu: `android/app` baut die App als APK. Sie enthält dieselbe Web-App; `docs/native.js` ersetzt dort, was sonst Chrome liefert (Gurt, Backup-Ordner, Teilen, Bildschirm anlassen). Der Web-Teil der APK hat kein Internet. Beschreibung: `doku/ANDROID.md`.
- Nur in der Android-App: Schlaf, Nacht-HRV, Ruhepuls, Body Battery, Stress, Schritte, Aktivitäten und mehr direkt von Garmin Connect. Karte „Letzte Nacht“ auf der Startseite, Reiter „Garmin“ im Verlauf, Einrichtung unter „Mehr → Garmin“.
- Schritte, Stress und Nacht-HRV kommen von selbst ins Tagebuch. Von Hand Eingetragenes bleibt unverändert.
- Der Weg über einen eigenen Server (Cloudflare) und die Testseite `garmin-test.html` entfallen.
- Akkustand des Gurts: Der Wert 255 (unbekannt) wird nicht mehr angezeigt. Service-Worker-Cache v123.

### Resonanztest: Top 3 pro Tag, keine Bewertung mehr (App 3.11.1)
- Unter dem Zwischenstand und unter dem Ergebnis stehen für jeden fertigen Tag die drei Tempi mit dem größten Puls-Hub, mit Wert in /min. Schon gemessene Tage erscheinen mit.
  Verglichen wird jeder Wert mit dem Mittel seines Blocks, damit Unterschiede zwischen morgens und abends nicht entscheiden.
- Die Frage „Wie war das letzte Tempo?“ und die Spalte „Gefühl“ sind entfernt. Früher gespeicherte Bewertungen bleiben in den Aufnahmen, werden aber nicht mehr angezeigt.
- Messung und Urteil sind unverändert. Service-Worker-Cache v122.

### Atemübung: langsam atmen oder seufzen (App 3.11.0)
- Neue Auswahlseite: „Langsam atmen“ oder „Zyklisch seufzen“, für beide 5, 10, 15 oder 20 Minuten. Voreinstellung ist jetzt langsames Atmen mit 6 pro Minute; gespeicherte Wahlen bleiben.
- Beim langsamen Atmen ist das Tempo einstellbar: 4 bis 7 Atemzüge pro Minute in halben Schritten, Ein- und Ausatmen 40:60. Eine Atemkurve zeigt es, ein Punkt läuft im echten Tempo mit.
  Das Tempo bleibt gemerkt, auch wenn zwischendurch das Seufzen gewählt ist.
- Der Knopf „Gurt verbinden“ fehlt auf dieser Seite: „Starten“ verbindet von selbst. Der Ton steht neben der Gurt-Auswahl, der Resonanztest hinter „Tempo testen“.
- Neue Icons aus Phosphor (MIT). Service-Worker-Cache v119.

### Live-RMSSD: Kurve passt zur großen Zahl (App 3.10.2)
- Die Kurve zeigte nur „letzte 60 s“, die große Zahl darüber aber „Sitzung“. Jetzt ist die kräftige Linie die Sitzung und endet bei der großen Zahl, die letzten 60 s laufen dünn mit.
- Bewegung vor dem Startpunkt (Einschwingen) macht die ersten Werte nicht mehr grau; das Zeitfenster dafür reicht jetzt wie die Rechnung nicht über den Startpunkt zurück.
- Der Zeitraum rechts oben heißt „Kurve: 5 min“ statt „letzte 5 min“, denn er gilt für die Kurve und nicht für die Zahl. Die Rechnung selbst ist unverändert. Service-Worker-Cache v118.

### Atemübung: Gongs ohne Verrutscher (App 3.10.1)
- Mit Gurt lief der Takt nach den Datenpaketen. Kamen sie verspätet oder ungünstig versetzt an, verschob sich ein Gong um 0,2 bis über 0,5 s. Ab dem Taktstart gilt jetzt die Uhr des Handys, auch im
  Resonanztest. Funkaussetzer halten den Takt nicht mehr an. Markierungen und Auswertung bleiben auf der Zeitachse des Gurts.
- Tempowechsel und Ende liegen immer am Ende eines Atemzugs. Im Resonanztest dauert ein Tempo dadurch 2:24 bis 2:36 min statt genau 2:30, die Atemübung bis zu einem Atemzug länger als gewählt
  (Seufzen: 5:06 und 10:03 min). Service-Worker-Cache v117.

### Offene Messung bei Aktivität (App 3.10.0)
- Vor dem Start der Aktivität ist wählbar: „Spaziergang“ (wie bisher, mit 2 min Erholung) oder „Offene Messung“. Die letzte Wahl bleibt gespeichert.
- Die offene Messung läuft ohne Zeitlimit bis „Fertig“ und endet dann sofort, ohne Erholungsphase und ohne Strecke. Live-Puls, α1, Pulsgrenze, Pause und Taschenmodus wie beim Spaziergang.
- Ausgewertet werden Dauer, Pulsverlauf, Mittel, Spitze und Zeit über der Grenze, im Verlauf als eigene Gruppe „Offene Messung“. Sie zählt nicht zu den Spaziergängen und nicht zu den Ruhe-Trends.
- Aktivität startet damit nicht mehr mit einem Tipp. Neu in `study_meta.json`: `activity: "offen"`. Service-Worker-Cache v116.

### Übersicht über alle Extraschläge (App 3.9.0)
- Neuer Reiter „Verlauf → Extraschläge“: Zahl über alle Messungen im gewählten Zeitraum, pro 10 min Messzeit, Anteil an allen Schlägen und Form (eher Kammer, eher Vorhof).
- Dazu der Zeitverlauf (je Tag, bei langen Zeiträumen je Woche oder je 4 Wochen), die Werte je Messart, die letzten 3 EKG-Ausschnitte und alle Messungen mit Extraschlägen zum Antippen.
- Die Raten beziehen sich auf die Messzeit mit Pulssignal. Unklare Abstände, Demo-Messungen und Messungen mit unregelmäßiger Herzschlagfolge zählen nicht mit.
- Erkennung und Auswertung sind unverändert, es wird nichts neu berechnet. Service-Worker-Cache v115.

### Resonanztest: laufende Übersicht (App 3.8.1)
- Nach jedem Block zeigt die Seite „Resonanztest“ den Zwischenstand: welches Tempo gerade vorn liegt, Balken je Tempo und eine Tabelle mit Pulsschwankung (/min), Gefühl und Zahl der Messungen.
  Bisher war er bis zum Ergebnis verborgen. Während eines Blocks bleiben die Werte ausgeblendet. Messung und Urteil sind unverändert.
- Auch das Ergebnis zeigt jetzt die Tabelle. Service-Worker-Cache v114.

### Resonanztest: das eigene Atemtempo finden (App 3.8.0)
- „Atemübung → Mein bestes Atemtempo finden“: sechs Tempi von 4,5 bis 7 Atemzügen pro Minute, verteilt auf 2 Blöcke am Tag zu je 8 Minuten (15 s normal, 3 × 2:30 min, 15 s normal), mit Gurt, im Liegen.
  Ein- und Ausatmen immer 40:60. Jeder Block enthält ein langsames, ein mittleres und ein schnelles Tempo; die Reihenfolge wechselt, jeder zweite Tag ist die Umkehrung des vorigen.
- Messwert ist die Pulsschwankung im Atemtakt (Sinus bei der Taktfrequenz), die ersten 30 s je Tempo zählen nicht. Nach jedem Tempo fragt die App, wie angenehm es war.
- Ergebnis nach 4 Tagen, wenn es nicht eindeutig ist nach 6: ein Tempo, ein Bereich oder „kein klarer Favorit“. Zwischenstände bleiben verborgen.
- Vorzeitig beendete oder gestörte Blöcke zählen nicht und werden wiederholt. Der Stand steckt in den Aufnahmen und übersteht Backup und Wiederherstellen.
- Das gefundene Tempo ist danach in der Atemübung wählbar, mit und ohne Gurt. Ohne Ergebnis bleibt es beim zyklischen Seufzen.
- Die Schwellen sind Annahmen, nur an einer Simulation geprüft (`tools/resonanz_simulation.mjs`). Ein Vorteil gegenüber pauschal 6 pro Minute ist nicht belegt.
- Neu in `study_meta.json`: `resonance`. Service-Worker-Cache v113.

### Live-RMSSD: Sitzung und letzte 60 s (App 3.7.1)
- Während der Messung stehen jetzt zwei Werte: groß „Sitzung“ (alle Schläge seit dem Startpunkt), klein mit Verlauf „letzte 60 s“, beide alle 5 s ab 60 s.
- Startpunkt ist das Ende des Einschwingens. Die Atemübung hat zwei getrennte Abschnitte (Ausgangswert und ab dem Takt), der Stehtest beginnt beim Aufstehen neu. Kein Fenster reicht über den Startpunkt zurück.
  Bisher zählten Einschwingen und Ausgangswert bis zu einer Minute lang mit, bei Ruhe und Morgen sogar Schläge von vor dem Messstart.
- Ein Wert erscheint erst 30 s nach dem Startpunkt und mit 20 Schlägen, vorher steht dort „sammelt … noch X s“.
- Ein Wert wird grau, wenn mehr als 5 % der Schläge in seinem Fenster ersetzt wurden (bisher 3 %).
- Die ersten 5 Schläge prüft die App nachträglich gegen den Median der Abstände 6 bis 16; bisher gingen sie ungeprüft ein. Der übrige Live-Filter ist unverändert.
- Im Reiter „Live“ zählt die Sitzung ab dem Verbinden, nach einer Verbindungslücke neu.
- Rohdaten, Bericht, Live-α1, Stressindex und Puls-Hub sind unverändert.
- Neu: Referenzskript `reference/live_metrics.py` mit Sollwerten `tests/fixtures/synthetic/expected_live.json`.
- Service-Worker-Cache v112.

### Atemübung: 5 oder 10 Minuten (App 3.7.0)
- Vor dem Start der Atemübung ist die Dauer wählbar: 10 Minuten (neuer Standard) oder 5 Minuten, mit und ohne Gurt. Die letzte Wahl bleibt gespeichert.
- Mit Gurt kommt wie bisher vorher 1 Minute Ausgangswert ohne Takt dazu.
- Service-Worker-Cache v111.

### Extraschläge im EKG nachsehen (App 3.6.0, Auswertung 3.11.0)
- Fehlerbehebung: Der Gurt überspringt manche Extraschläge und meldet nur einen etwa doppelt langen Abstand. Die App zählte das als Erkennungsfehler, bei vielen solchen Stellen
  meldete sie „schlechter Gurtkontakt“ und 0 Extraschläge. Jetzt sieht sie bei jedem auffälligen Abstand im rohen EKG nach (`docs/analysis/beatcheck.js`), bei Gehen, Aktivität und Ruhe.
- Ein früher Schlag im EKG zählt als Extraschlag, ein verpasster normaler oder erfundener Schlag als Erkennungsfehler. Zeigt auch das EKG in einem langen Abstand keinen Schlag, ist es keines von beidem.
- Die Form steht getrennt dabei: eher Kammer, eher Vorhof oder unklar. Sie beschreibt nur einen einzelnen Brustgurt-Kanal und ist keine Diagnose.
- Fehlt das EKG oder ist es an der Stelle gestört, steht dort „X unklare Abstände, EKG ansehen“ statt „Erkennungsfehler korrigiert“.
- „Schlechter Gurtkontakt“ erscheint nur noch, wenn an den gestörten Stellen auch das EKG gestört ist oder der Hautkontakt fehlte. Bestätigte Extraschläge bleiben immer gezählt.
- Ergebnis und Bericht zeigen jeden Extraschlag mit Zeitpunkt und EKG-Ausschnitt, dazu die unklaren Stellen.
- Neue Spalten in `verlauf.csv`: `extraschlaege_kammer`, `extraschlaege_vorhof`, `unklare_abstaende`.
- Alle Aufnahmen werden nach dem Update einmal neu ausgewertet; die Zahl der Extraschläge und Fehler kann sich dabei ändern. Die Korrektur der Abstände ist unverändert, RMSSD, α1 und alle
  übrigen Werte bleiben gleich. Das Referenzskript zählt gleich.
- Die Schwellen (`BEAT`) sind Annahmen, an wenigen Aufnahmen geprüft und nicht ärztlich bestätigt.
- Service-Worker-Cache v110.

### Taschenmodus zeigt Puls und Pulsverlauf, Vibration zuverlässiger (App 3.5.0)
- Der Taschenmodus zeigt den Puls groß und darunter den Verlauf der ganzen Aufnahme, mit Pulsgrenze als Linie. Über der Grenze wird die Zahl rot; liefert der Gurt nichts, steht dort
  „Kein Puls vom Gurt“ statt eines alten Werts. Die Touch-Sperre bleibt: Entsperren, Pause und Stehen bleiben weiter per 2-s-Druck.
- Vibration: Android ab 13 verwirft kurze Vibrationen von Webseiten, wenn die Tast-Rückmeldung am Handy aus ist. Die App umgeht das jetzt (`docs/buzz.js`). An echten Handys noch nicht geprüft.
- Die Hinweise unterwegs sind kräftiger: Pulsgrenze zweimal lang (bisher einmal 0,25 s), α1 dreimal 0,2 s (bisher 0,09 s).
- Neu unter „Persönliche Einstellungen“: „Vibration testen“. Im Lautlos- und Energiesparmodus unterdrückt Android die Vibration, das kann die App nicht umgehen.
- Service-Worker-Cache v109.

### Live erkennt Bewegung (App 3.4.0)
- „Live“ wertet den Beschleunigungssensor des Gurts aus (bisher nur im Stehtest genutzt). RMSSD und Stressindex werden bei Bewegung wie bei schlechtem Signal abgeblasst,
  mit dem Hinweis „unsicher (Bewegung)“, und bleiben es, bis die Bewegung aus ihrem Zeitfenster gefallen ist (RMSSD 1 min, Stressindex 5 min). Betroffene Abschnitte der Kurven sind grau.
- Puls und α1 bleiben: Der Puls des Gurts ist auch beim Gehen zuverlässig, α1 ist für Belastung gedacht. Beide werden weiter ausgeblasst, wenn das Signal selbst gestört ist.
- Unter den Kurven steht „ruhig“, „in Bewegung“ oder „ohne Bewegungssensor“. Dasselbe gilt für die Live-Werte in einer laufenden Messung. Gespeicherte Ergebnisse ändern sich nicht.
- Schweigt nur der Bewegungssensor, startet die App nur ihn neu; Puls und EKG laufen unberührt weiter.
- Die Schwellen (`ACTIVITY` in `docs/motion.js`, `moveS` in `docs/livedash.js`) sind Annahmen und noch nicht an echten Gurtdaten geprüft.
- Service-Worker-Cache v108.

### Live: vier Kurven gleichzeitig, ohne EKG (App 3.3.3)
- Der Reiter „Live“ zeigt Puls, RMSSD, α1 und Stressindex untereinander, jeden mit eigener Kurve und gemeinsamer Zeitachse. Antippen wechselt den Zeitraum für alle (5 min, 15 min, alles).
- Die EKG-Anzeige ist entfernt. Aufgezeichnet wird das EKG weiterhin, auch bei „Aufnahme“ und „Sichern“.
- Service-Worker-Cache v107.

### Gurt verstummt trotz Verbindung (App 3.3.2)
- Beendete eine andere App (z. B. Elite HRV) ihre Messung, konnte der Pulsstrom des Gurts stehen bleiben, ohne dass ein Abbruch gemeldet wurde: „Live“ zeigte weiter „Verbunden“
  mit eingefrorenen Werten (nur das EKG lief), und in einer laufenden Messung fehlten ab da unbemerkt die Herzschläge.
- Jetzt überwacht die App Puls und EKG getrennt, merkt das nach etwa 5 Sekunden, zeigt z. B. „Kein Puls vom Gurt“ und holt die Daten selbst zurück: erst startet sie die Datenströme neu, dann verbindet sie neu.
- „Live“ blasst veraltete Werte so lange ab. In einer Messung erscheint ein Hinweis mit Vibration; die Lücke wird in der Aufnahme vermerkt.
- Service-Worker-Cache v106.

### Startseite ohne Tageshinweis (App 3.3.1)
- Die Karte „Tageshinweis“ auf der Startseite ist entfernt. Im Ergebnis einer Morgen- oder Ruhemessung steht der Hinweis weiterhin.
- Service-Worker-Cache v105.

### Graph auf der Startseite: Befinden und Belastung oder HRV (App 3.3.0)
- Unter den Messmodi zeigt ein Graph die letzten 4 Wochen mit zwei Linien. „Befinden“: Gesamtbefinden und Belastung. „HRV“: RMSSD am Morgen und bei der Atemübung. Wischen nach links oder rechts wechselt, die App merkt sich die Wahl. Einbrüche sind beerenrot markiert. Antippen zeigt die Werte
  eines Tages. Der Graph erscheint ab zwei Tagen mit Einträgen; fehlende Tage bleiben Lücken.
- Gesamtbefinden (0 bis 10): Mittel aus „Befinden“ und umgedrehter Erschöpfung (10 minus Wert). Fehlt eines, zählt das andere allein. Die früheren Stufen leicht/mittel/schwer zählen nicht mit.
- Belastung und Einbrüche kommen aus derselben Rechnung wie im Überblick. Hat ein gezeigter Tag mehr als 10 Punkte, liegt der höchste Tag oben im Graphen; angezeigt werden immer die Punkte.
- HRV: je Tag die erste Messung; Morgenwerte wie im Überblick. Die Skala in ms ist logarithmisch, weil Atemübungen meist höher liegen. Atemübung gestrichelt; zwischen verschiedenen
  Atemmustern wird keine Linie gezogen.
- Service-Worker-Cache v104.

### Live-Anzeigen aufgeräumt, eine Farbe je Messwert, Start mit einem Tipp (App 3.2.0)
- **Start:** Ruhe und Aktivität beginnen mit einem Tipp auf die Kachel. Morgen fragt vorher „Nur liegen“ oder „Mit Stehtest“, die Atemübung „Mit Gurt“ oder „Ohne Gurt“.
- **Bluetooth-Knopf** neben dem Lautsprecher und im Reiter „Live“ zeigt den Zustand; Antippen verbindet oder trennt. In der laufenden Messung gibt es ihn nicht.
- **„Angaben zur Messung“ entfernt**, auf der Messen-Seite und im Ergebnis. Bereits gespeicherte Angaben bleiben erhalten und werden im Ergebnis angezeigt.
- Laufende Messung und Reiter „Live“ bestehen aus farbigen Kacheln: Eine ist groß und zeigt ihre Kurve, Antippen einer kleinen macht diese groß, Antippen der großen
  wechselt den Zeitraum (5 min, 15 min, alles). Jeder Wert steht nur noch einmal da; Reiter, Zeitraumleiste und lange Texte sind weg. Ton und Markierung sind Icon-Knöpfe oben.
- **Feste Farbe je Messwert** in Messung, Live, Ergebnis und Verlauf, hell und dunkel: Puls Pfirsich, RMSSD Flieder, DFA α1 Mint, Stressindex Gelb, Puls-Hub Rosa, EKG Himmelblau.
  Der HTML-Bericht zum Weitergeben ist unverändert.
- **Atemübung:** Statt des roten Kreises wächst eine Monstera Ton in Ton im Atemtakt (Grafik gemeinfrei, siehe `docs/LICENSES-ICONS.md`). Antippen wechselt zu einem Panda, der
  mitatmet; die App merkt sich die Wahl. Kacheln darunter: RMSSD und Puls-Hub. Weitere Live-Werte gibt es in der Atemübung nicht mehr.
- **Spaziergang:** große Pulskachel mit Kurve und Pulsgrenze, daneben Gehzeit und α1. Der Notruf-Hinweis bleibt.
- **Live:** Glocke oben rechts schaltet den Alarm, „Capture“ heißt jetzt „… min sichern“. Das EKG steht nur noch hier, nicht mehr in der laufenden Messung.
- Service-Worker-Cache v103.

### Fehlerbehebung: doppelte Herzschläge in alten Aufnahmen (App 3.1.1, Auswertung 3.10.0)
- Bis App 2.5 konnte jede RR-Meldung des Gurts doppelt gespeichert werden (behoben am 20.12., siehe „doppelte Gurt-Daten“). Solche Aufnahmen zeigten weiter eine
  zu niedrige RMSSD (knapp 30 % zu wenig), und das Auswertefenster begann zu früh. Die Auswertung erkennt sie jetzt an Paaren gleicher Werte, die fast gleichzeitig
  ankamen (mindestens 5 Paare in Folge), zählt jeden Schlag einmal und rechnet Marker, Taktbeginn, Aufstehen und Gehende auf die richtige Zeit um.
- Alle Aufnahmen werden nach dem Update einmal neu ausgewertet. Damit ändern sich auch Durchschnitte und üblicher Bereich. Rohdaten und Exporte bleiben unverändert.
- Bei betroffenen Aufnahmen steht ein Hinweis mit der Zahl der entfernten Schläge. Das Referenzskript rechnet gleich.
- Service-Worker-Cache v102.

### Darstellung festlegen, Meldungen als Einblendung (App 3.1.0)
- „Mehr → Einstellungen → Darstellung“: automatisch wie das Handy, immer hell oder immer dunkel. Gilt für dieses Gerät und steht nicht im Backup.
- Rückmeldungen wie „Backup erstellt“ erscheinen über der Seite und verschwinden nach 4 bis 10 s von selbst, Tippen blendet sie sofort aus.
  Fehler und Hinweise, auf die man reagieren muss, bleiben bis zum Schließen stehen.
- Auch das automatische Backup meldet sich mit „Backup erstellt“, wenn die App offen ist und keine Messung läuft.
- Streifen der Android-Navigation unter dem Menü: Pflaume statt Rot. Chrome nimmt dafür nur `theme_color` aus dem Manifest und übernimmt die Änderung bei der
  installierten App erst später (frühestens nach einem Tag, App geschlossen, am Ladegerät und im WLAN).
- Service-Worker-Cache v101.

### Neues Aussehen „Sonnenaufgang“ (App 3.0.0)
- Warme Farben (Gelb, Orange, Pflaume) statt Rot, Schrift Nunito und Icons von Phosphor (MIT), hell und dunkel. Alles liegt in der App, nichts wird nachgeladen.
- **Menü unten** mit Icons. Messmodi als farbige Kacheln; dieselben Farben und Icons kennzeichnen die Messungen in den Listen.
- Tagebuch: Icons an Fragen, Aktivitäten und Uhrwerten. Stufen jetzt Mintgrün (leicht), Gelb (mittel), Koralle (schwer).
- Verlauf: Messpunkte orange, üblicher Bereich gelb, Garmin-Nachtwerte violett. Einbrüche und Werte außerhalb der Skala beerenrot, damit sie sich von den Messpunkten abheben.
- Sicherheitshinweise und Warnungen bleiben rot. Der HTML-Bericht zum Weitergeben ist unverändert.
- Neues App-Icon. Auswertung, Daten und Backups sind unverändert.
- **Messen entschlackt**, feste Vorgaben statt Auswahl: Morgen liegend oder mit Stehtest; Ruhe liegend, 5 min; Aktivität = Spaziergang auf der Strecke „TT“ mit offener
  Dauer und 2 min Erholung im Stehen; Atemübung = zyklisches Seufzen, 5 min im Liegen (davor wie bisher der Ausgangswert ohne Takt).
- Unter „Messung starten“ steht eine Zeile mit Lautsprecher-Knopf (Ton) und je nach Modus Liegen/Stehtest oder „Ohne Gurt üben“. Keine Erklärtexte mehr auf der Messen-Seite. Die Sicherheitshinweise stehen weiter vor dem Stehtest und während Spaziergang und Atemübung.
- **Ein Ton-Schalter** auf der Messen-Seite für Klangschale und alle Signaltöne. Ohne Ton zeigt Vibration das Ein-, Weiter-Ein- und Ausatmen an.
- Frühere Messungen mit anderen Lagen, Dauern, Strecken und Übungen bleiben erhalten und im Verlauf sichtbar. „Eigener Takt“ und „Dauer“ der Atemübung sind aus den
  Einstellungen verschwunden, ihre Werte bleiben in `settings.json`.
- Service-Worker-Cache v100.

### Messstart nach Nutzung des Gurts in einer anderen App (App 2.16.1)
- Wurde der Gurt zwischendurch mit einer anderen App (z. B. Elite HRV) benutzt, ließ sich erst nach einem Neustart wieder messen. Jetzt prüft die App vor
  jedem Start, ob wirklich EKG und Puls ankommen, und verbindet sonst von selbst neu.
- Abgebrochene Verbindungsversuche geben den Gurt frei. Nach einem erfolglosen Auswahldialog versucht der nächste Tipp wieder den direkten Weg.
- Reiter „Live“: „Mit Gurt verbinden“ erscheint auch, wenn seit 10 s keine Daten mehr kommen.
- Service-Worker-Cache v99.

### Überblick: alles auf einer Seite (App 2.16.0)
- Neuer erster Reiter **„Verlauf → Überblick“**: Befinden, Einbruch, Beschwerden, Belastung, HRV nachts und morgens und Puls morgens auf einer gemeinsamen
  Zeitachse (14 Tage, 4 Wochen, 3 Monate). Ein Tipp auf einen Tag zeigt die Einzelheiten. Darüber die letzten Werte als Kacheln, darunter die Tage rund um jeden Einbruch.
- **Keine Bewertung einzelner Tage:** Rot steht nur für Einbrüche. Unbekannte Tage sind schraffiert und zählen nie als beschwerdefrei. Frühere Symptomstufen und
  die 0–10-Werte der Abendabfrage bleiben getrennt.
- Aussagen erst mit genug Daten: üblicher Bereich ab 14 Tagen, gemeinsamer Verlauf rund um Einbrüche ab 5 Einbrüchen, Häufigkeit nach belastenden Tagen ab 5
  solchen Tagen und immer neben der Häufigkeit nach den übrigen. „Was noch mehr Daten braucht“ zeigt den Stand.
- Neue Einstellung „Belastender Tag ab … Punkten“ (Voreinstellung 7).
- Service-Worker-Cache v98.

### Garmin-Test (eigene Seite, App unverändert)
- Neue Testseite `garmin-test.html` (nicht in der App verlinkt): prüft, ob sich die Garmin Personal API direkt aus dem Browser abfragen lässt und welche
  Daten (Schritte, Stress, Schlaf, HRV, Body Battery, Puls) ankommen. Speichert nichts; der kopierbare Bericht enthält nur Feldnamen, keine Werte.

### Ruhe im Stehen getrennt (App 2.15.1)
- Ruhemessungen im Stehen haben einen eigenen Durchschnitt und zählen nicht in den der Ruhe (liegend oder sitzend), auch im Live-Bild.
- Service-Worker-Cache v97.

### Durchschnitt aller früheren gleichartigen Messungen (App 2.15.0)
- **Ø und Plus/Minus** beziehen sich überall auf **alle** früheren Messungen derselben Art, nicht mehr auf 7 oder 30 Tage und live nicht mehr auf die
  letzten 5 Minuten. Arten: Morgen, Ruhe, Gehen, übrige Aktivitäten, Atemübung je Muster. Lage und Tageszeit trennen nicht mehr. In Klammern steht die
  Zahl der Messungen. Demo und unsichere Messungen zählen nicht.
- Die Kacheln zeigen den Abstand zum Ø (z. B. „+4“) statt „im Rahmen“, „höher“, „niedriger“; die übliche Schwankung bleibt darunter stehen.
- Neu mit Ø und Plus/Minus: Ergebnis und Bericht von Gehen und Aktivitäten, der Puls während des Gehens. Im Stehtest entfällt der Live-Vergleich ab dem Aufstehen.
- Der **PNS-Index** steht wieder oben, neben dem Baevsky-Index.
- Service-Worker-Cache v96.

### Stressindex wieder oben, mit Farbzonen (App 2.14.0)
- Der **Stressindex nach Baevsky** steht nach Ruhe- und Morgenmessung und Stehtest wieder direkt bei Puls und RMSSD statt unter „Weitere Werte“, auch im Bericht.
  Hinter der Verlaufslinie liegen wieder die Zonen: grün = klassischer Ruhebereich 80–150, orange = darüber, grau = darunter.
- Live-Bild in Ruhe: Kachel „Baevsky“ mit denselben Zonen ist zurück (erster Wert nach 5 Minuten).
- Pfeile und „günstig“/„ungünstig“-Farben bleiben weg.
- Service-Worker-Cache v95.

### Ruhemessung nachtragen (App 2.13.0)
- Fehlt eine Aufnahme, lassen sich Puls und RMSSD von Hand nachtragen („Verlauf → Ruhe → Messung nachtragen“ oder unter „Mehr“) und später ändern.
  Gemessene Werte aus einer anderen App (z. B. Elite HRV) zählen mit: üblicher Bereich, 7-Tage-Mittel, Tageshinweis, Startvergleich. Ohne das Häkchen
  „Zählt mit“ ist der Eintrag nur ein hohler Punkt. `summaries.csv` hat dafür die neuen Spalten `mode` und `counts`; ältere Einträge zählen wie bisher nicht.
- Service-Worker-Cache v94.

### Update prüfen nennt den Grund (App 2.12.1)
- „Noch kein Service Worker registriert“ half nicht weiter, wenn das Einrichten der Offline-Version scheiterte (z. B. Speicher voll, Datei blockiert).
  „Update prüfen“ versucht es jetzt selbst noch einmal und nennt sonst den Grund. Eingerichtet wird gleich beim Öffnen, auch wenn der Start hakt.
- Service-Worker-Cache v93.

### Backup einspielen: jede Angabe einzeln (App 2.12.0)
- Schon vorhandene Tage, Belastungen, Wochenfragebögen und Angaben zu Messungen werden nicht mehr ganz übersprungen, sondern **Angabe für Angabe** abgeglichen.
  Was im Backup anders ist, überschreibt die vorhandene Angabe; leere Felder löschen nichts. Die Vorschau zeigt „bisher → neu“. Ohne Häkchen wird nur
  Leeres ergänzt. Werden mehrere Backups zusammen ausgewählt, zählt bei Abweichungen das neuere.
- **Behoben: Tage mit mehrzeiliger Notiz** wurden beim Einspielen nach der ersten Zeile abgeschnitten; auch Beschwerden, Aktivitäten, Uhrwerte und
  Abendabfrage dieses Tages fehlten danach. Die Backup-Dateien selbst sind vollständig: dasselbe Backup noch einmal einspielen repariert solche Tage.
- Service-Worker-Cache v92.

### Geschützter Speicher, Einspielen ohne Abbruch (App 2.11.0)
- **Geschützter Speicher:** Die Daten ziehen beim Start von selbst in einen dauerhaften Storage Bucket um (Chrome ab 122, wie in der Chor-App). Den nimmt
  Chrome vom Aufräumen bei vollem Handy aus. Alles wird kopiert und verglichen, erst dann gilt der neue Ort; die alte Datenbank wird beim nächsten
  Start gelöscht. Bei einem Fehler bleibt alles, wie es war. Stand und neuer Versuch unter „Mehr → Speicher“.
- **Backup einspielen** schreibt alles in einem Zug: Wird die App dabei beendet, ist nichts halb eingespielt. Die Auswertung macht nach einem Abbruch
  beim nächsten Start von selbst weiter. Der Bildschirm bleibt so lange an.
- **Automatisches Backup nur noch alle 3 Tage**, wenn es Neues gibt und die Daten im geschützten Speicher liegen; sonst wie bisher. Ausstehendes wird
  nach dem Schließen der App beim nächsten Start nachgeholt, nach der Ordner-Erlaubnis fragt sie nur, wenn ein Backup fällig ist.
- Tagebuch: Beim Tageswechsel erscheint das neue Datum erst zusammen mit dem neuen Formular; sehr schnelles Tippen geht nicht mehr verloren.
- **Fortschritt** als kleine schwebende Anzeige auf jeder Seite statt als Balken oben; ein Tipp führt zurück. Der Prozentwert steht auch im Tab-Titel.
- Service-Worker-Cache v91.

### Neu aufsetzen und alles löschen (App 2.10.0)
- **Neu aufsetzen:** „Mehr → Backup einspielen“ bietet jetzt auch „Alles löschen und neu aufsetzen“. Danach gilt genau der Stand des Backups, samt
  Einstellungen. Vorher steht dort, was nicht im Backup enthalten ist. Ganz oder gar nicht: Reicht der Speicher nicht, bleibt alles, wie es war.
- **Alle Daten löschen** unter „Mehr → Speicher“, mit doppelter Rückfrage. Backup-Dateien bleiben erhalten.
- **Fehler behoben:** Nach einem Datenverlust überschrieb „Backup-Ordner wählen“ ein dort vorhandenes `hrv-backup.zip` sofort mit dem (leeren)
  neuen Stand. Es bleibt jetzt als `hrv-backup_alt_<Datum>.zip` im Ordner.
- Service-Worker-Cache v90.

### Import: Auswertung läuft beim Wegklicken weiter (App 2.9.1)
- **Fehler behoben:** Wurde ein Backup eingespielt und während der Auswertung noch einmal ausgewählt, erschien „Cannot set properties of null
  (setting 'textContent')“ und die restlichen Aufnahmen blieben bis zum nächsten App-Start ohne Auswertung.
- Der Fortschritt steht oben auf jeder Seite; ein offener Verlauf wird danach aufgefrischt.
- Service-Worker-Cache v89.

### Mittlere Befunde der medizinischen Prüfung (App 2.9.0, Auswertung 3.9.0)
- **Pausen und Serien:** Pausen ab 2 s werden im EKG nachgesehen und mit Zeitpunkt genannt, statt als Erkennungsfehler zu gelten; plötzliche Serien
  schneller Schläge ebenso (`doku/RHYTHMUS.md`). Neue Spalten `pausen`, `laengste_pause_s`, `schnelle_serien` hinten in `verlauf.csv`
- **Ruhepuls** über 100 oder unter 45/min im Liegen oder Sitzen bekommt einen Hinweis
- **α1 live** wird wie im Bericht trendbereinigt. Die Werte sind im Mittel rund 0,1 niedriger, der Hinweis kommt dadurch etwas öfter
- **Stehtest:** Ein einzelner knapper Blutdruckwert heißt „möglicher Abfall, bitte wiederholen“. Manschette vor dem Hinlegen anlegen. Pulsschwelle
  40/min bei 12–19 Jahren (Alter in den Einstellungen). Eine kurze Spitze gleich nach dem Aufstehen gilt nicht mehr als grenzwertig
- **Spaziergänge:** Gehdauer als Verlauf, Erholung nur bei gleicher Haltung, neuer Erklärtext
- **Tagebuch:** Schrittskala von 0 bis zum eigenen höchsten Tag; nicht ausgefüllte Tage schraffiert und nicht als 0 gemittelt
- **Pulsgrenze:** 55-%-Regel entfernt; „Ruhepuls + 15“ wird nicht angeboten, wenn der Puls schon beim Stehen darüber liegt
- „Grund für den neuen Start“ einstellbar, senkrechte Linie in den Verlaufsgrafiken. Symptomliste bei Messungen wie im Tagebuch
- Medianschlag und QRS-Dauer sind als grobe Schätzung beschrieben, nicht als diagnostisches EKG
- Einstellungsseite: auf schmalen Handys nicht mehr zu breit; schnelles Tippen im nächsten Feld geht nicht mehr verloren
- Service-Worker-Cache v88

### Fester Start, Rhythmusprüfung, keine Entwarnung (App 2.8.0, Auswertung 3.8.0)
- **Unregelmäßige Herzschlagfolge** wird erkannt: Hinweis statt Vergleich, die Messung zählt nirgends mit (`doku/RHYTHMUS.md`). Neue Spalte
  `rhythmus_unregelmaessig` hinten in `verlauf.csv`. „Keine Extraschläge.“ heißt jetzt „Kein typisches Extraschlag-Muster gefunden.“
- **Fester Start:** letzte 4 Wochen gegen die ersten 4 Wochen, für Puls und RMSSD (Verlauf) und für die Beschwerden (Woche für Woche,
  Chat-Zusammenfassung). Neue Einstellung „Neuer Start ab“.
- **„locker“ ist weg:** α1 über 0,75 heißt „keine Entwarnung“, im Geh-Bericht zählt der Verlauf der nächsten 3 Tage.
- **Tageshinweis** behauptet nicht mehr „in deinem üblichen Bereich“ und meldet auch ungewöhnlich hohen RMSSD oder niedrigen Puls.
- Service-Worker-Cache v87.

### Keine Wertung einzelner Messungen (App 2.7.0)
- **Kacheln** in Ergebnis, Bericht und Live-Ansicht ohne Pfeile und ohne „günstig/ungünstig“-Farben. Statt dessen „im Rahmen“, „höher“ oder
  „niedriger“ gegen die eigene Schwankung (95-%-Prognosebereich, ab 5 früheren Werten). Die alte Regel (0,5 SD) schlug bei gleichbleibendem
  Zustand an 64–73 % der Tage an, die neue an 5–7 % (Simulation).
- **Oben nur Puls und RMSSD.** Atmung, DFA α1, Stressindex und PNS-Index stehen unter „Weitere Werte“, mit Hinweis, dass Stressindex und PNS
  keine zusätzliche Bestätigung sind. Live hat der Stressindex keine Kachel mehr, nur noch einen Reiter; aus den 7-Tage-Mitteln der
  Chat-Zusammenfassung sind beide entfernt (weiter in `verlauf.csv`).
- Feste „Norm“-Bereiche für Stressindex und PNS-Index sind aus den Verläufen entfernt. Beim Stehtest-Anstieg ist nur noch der Bereich ab
  30/min markiert, darunter kein Grün. Berechnung und gespeicherte Werte unverändert. Service-Worker-Cache v86.

### Woche für Woche und sicherer Stehtest (App 2.6.0, Auswertung 3.7.0)
- **Stehtest:** Sicherheitsregeln und Beschwerden vor dem Start, „Ich muss mich hinlegen“ im Stehen, Beschwerden beim und nach dem Stehen.
  Abbruch, rascher Pulsabfall, Beschwerden, unvollständiger Blutdruck und verkürztes Stehen gelten nie mehr als unauffällig; Hinweis bei
  sehr hohem oder niedrigem Blutdruck. Nach jedem Test steht der Schalter wieder auf „nur liegend“. Abbruchzeichen auch bei Aktivitäten
  und Atemübung. Der 112-Hinweis steht nur an diesen Stellen, nicht wieder in Fußzeile und Berichten.
- **Fehler behoben:** „7 Tage davor“ in der Chat-Zusammenfassung war das Mittel aller 14 Tage. Jetzt getrennte Zeiträume, mit Zahl der Tage.
  Fehlgeschlagene Aufnahmen zählen dort nicht mehr mit, unsichere Spaziergänge sind markiert.
- **Tagebuch:** Abendabfrage 0–10, fordernde Belastungen mit Uhrzeiten, Wochenfragebogen. Vom Vortag lassen sich nur noch Aktivitäten übernehmen.
- **Verlauf:** Wochenvergleich mit eigener Schwankung, Trend über 6 Wochen, Fragebogen- und Belastungsübersicht.
- **Export:** neue Spalten hinten in `verlauf.csv` und `summaries.csv`; `belastungsereignisse.csv` und `wochenfragebogen.csv` im Chat-Paket.
- Ein Neuzeichnen der Startseite löscht eine gerade getippte Strecke nicht mehr. Service-Worker-Cache v85.

### Referenz-Nachrechnung: Korrekturen nach dem ersten Lauf auf dem Handy
- Aktivitäten (Arztbesuch, Haushalt, Sonstiges) wertet nur die App aus; sie werden als „Nur in der App“ gezählt statt den Lauf abzubrechen.
  Ein Fehler beim Vergleich einer Aufnahme bricht den Lauf nie mehr ab.
- Aufnahmen mit weniger als 30 Herzschlägen lehnt jetzt auch die Python-Seite ab (wie `analyse()`); lehnen beide ab, zählt das als „Von beiden abgelehnt“. Service-Worker-Cache v84.
- Aufnahmen, die in einem früheren Lauf als Fehler endeten, werden beim nächsten „Fortsetzen“ erneut geprüft.

### CI nur noch Datenprüfung
- Die CI auf GitHub prüft nur noch, dass keine echten Daten ins öffentliche Repository geraten (`tools/check_no_real_data.py`).
  Unit-, Browser- und Paritätstests laufen lokal (`npm test`, `npm run test:e2e`).

### Referenz-Nachrechnung (optional)
- Neue Seite `referenz.html` (Link unter „Mehr“): rechnet alle Aufnahmen einmalig mit dem unveränderten Python-Referenzskript (Pyodide 314.0.8 im Web Worker)
  nach und vergleicht sie mit der JS-Auswertung der App. Python und Pakete (ca. 50 MB, nur Programmcode) kommen erst auf Wunsch von cdn.jsdelivr.net,
  neurokit2 von files.pythonhosted.org (SHA-256-geprüft); es werden keine Messdaten gesendet. Eigene CSP nur für diese Seite, die der App bleibt unverändert.
- Fortschritt je Aufnahme wird gespeichert (Fortsetzen nach Abbruch, „Neu beginnen“, „Abbrechen“), Bildschirm bleibt wach, Ergebnis mit Abweichungstabelle
  und teilbarem Bericht (Markdown, ohne Rohdaten, mit App-, Auswertungs- und Pyodide-/Paketversionen).
- Vergleichslogik und Toleranzen der Paritätstests liegen jetzt in `docs/analysis/paritaet.js` (eine Implementierung für Tests und App); die Sollwert-Berechnung
  in `docs/reference/expected_values.py` (von `tools/make_expected.py` genutzt, Ausgabe unverändert). `docs/reference/kardio_report.py` ist eine per Test abgeglichene Kopie des Referenzskripts.
- E2E-Test mit echtem Pyodide (`tools/pyodide_local.sh` lädt es lokal; ohne das Verzeichnis wird der Test übersprungen).
- Service-Worker-Cache v83.

### CI wieder grün
- Browser-Tests laufen mit dem vollen Chromium (`channel: 'chromium'`) statt mit chrome-headless-shell: Die Shell schloss die Seite,
  sobald der gespeicherte Backup-Ordner aus IndexedDB gelesen wurde, daher scheiterten die Backup-Tests nur in der CI.
- Drei Import-Tests warten jetzt, bis die App geladen ist, bevor sie eine Datei auswählen (sonst ging die Auswahl unter Last verloren).

### Sparsameres automatisches Backup
- Die ZIPs der Aufnahmen (samt Prüfsumme) werden im Arbeitsspeicher gemerkt und nur neu gebaut, wenn sich die Angaben der Aufnahme
  ändern (z. B. Notiz oder nachträgliche Angaben); höchstens 64 MB, damit der Tab nicht zu viel Arbeitsspeicher belegt. Ein Vollbackup ohne Änderungen an den Aufnahmen spart so Rechenzeit, Akku und Speicher.
- Nach Tagebuch- und Einstellungsänderungen sichert die App höchstens alle 10 Minuten (Entprellung 20 s bleibt). Geht die Seite in den
  Hintergrund oder wird geschlossen, startet ein ausstehendes Backup sofort. Das Backup nach einer Messung bleibt sofort.
- Während einer Messung (auch einer Atemübung ohne Gurt) startet kein geplantes Backup; das Backup nach der Messung erledigt es mit.
  Service-Worker-Cache v82.

### Weniger Hinweise
- Die 112-Hinweise sind aus der App und den Berichten entfernt (Fußzeile, Tagebuch, Extraschlag-Hinweis, Ruhe-, Geh- und Stehtest-Bericht);
  „Kein Medizinprodukt“ bleibt.
- Stehtest: kein blinkender Dauerhinweis mehr. Nur beim Zeitgeber erscheint 8 s lang „Jetzt aufstehen“ (mit Ton und Vibration);
  beim Aufstehen per Bewegungssensor oder Knopf erscheint nichts. Service-Worker-Cache v81.

### Tests schneller
- Playwright führt die Tests parallel aus (`fullyParallel`, 4 Worker): 1,2 statt 4 Minuten.

### Tagebuch: Bearbeiten-Modus
- Stift neben „Aktivitäten“ und „Symptome“ öffnet die ganze Liste zum Bearbeiten: je Eintrag die Art (kognitiv, körperlich, beides, keine),
  ein Auge zum Aus- und Einblenden und ein Papierkorb zum Löschen (mit Rückfrage). Dort auch neue Aktivitäten und Symptome anlegen.
  „Fertig“ schließt die Liste.
- Ausgeblendete bleiben in der Bearbeiten-Liste; gelöschte Standard-Einträge lassen sich dort zurückholen. Ist ein ausgeblendeter oder
  gelöschter Eintrag an einem Tag eingetragen, bleibt er an diesem Tag sichtbar; frühere Einträge ändern sich nicht.
- Einstellungen `diaryHidden` und `diaryRemoved` (im Backup unter app_settings.json). „Art der Aktivitäten ändern“ und die
  eingeklappten Felder für eigene Einträge sind entfallen. Service-Worker-Cache v80.

### Tagebuch übersichtlicher
- Die Uhrwerte (Garmin-Nacht-HRV, Schritte, Stress) stehen jetzt ganz oben als drei Kacheln mit großer Zahl, ohne eigene Überschrift.
- Der Hinweissatz unter dem Datum ist weg, ebenso die Farblegende der Stufen und die Zeile „Von der Uhr“.
- Befinden, Aktivitäten, Symptome und Notiz sind klar getrennte Abschnitte. 
- „Eigene Aktivität“ und „eigenes Symptom“ sind eingeklappt; auf schmalen Handys ragt die Auswahl der Art nicht mehr über den Rand. Service-Worker-Cache v79.

### Live-Bild im Stil der Ergebnisseite
- Die Kacheln im Reiter „Live“ und im Live-Bild während der Messung sehen jetzt aus wie auf der Ergebnisseite (`liveKpis` in `kpi.js`):
  Wert groß, Pfeil mit der Abweichung vom Ø der letzten 5 min (blau günstiger, orange ungünstiger, grau etwa gleich; erst ab 1/min,
  1 ms, 0,05 bzw. 5), Verlaufslinie der letzten 5 min mit gestricheltem Ø und Punkt für jetzt, unten der Ø. Puls und RMSSD groß;
  DFA α1 mit Bereich 0,75–1,5 und „unter/über der Schwelle“, Baevsky mit den festen Zonen. Die Verlaufslinien haben eine Mindestspanne
  (Puls ±5/min, RMSSD ±20 %), damit kleine Schwankungen nicht groß aussehen.

### Beenden: speichern oder verwerfen
- „Beenden“ öffnet statt der Rückfrage einen Dialog: **Speichern und auswerten**, **Verwerfen** oder **Weiter messen**. Bei fester Dauer
  heißt er „Messung vorzeitig beenden?“ und zeigt die bisherige Dauer. Verworfene Messungen landen im Papierkorb (30 Tage), ohne
  Auswertung und ohne Backup. Service-Worker-Cache v77.

### Atemübung ohne Gurt
- Bei „Atemübung“ neuer Knopf **„Nur üben, ohne Gurt“**: eigene Vollbild-Seite mit demselben Taktgeber (gewählte Übung und Dauer,
  Klangschale, Vibration, Ton am Ende), Restzeit und „Beenden“. Läuft nach der Uhr des Handys, ohne Bluetooth und ohne Ausgangswert-Minute;
  es entsteht keine Aufnahme und kein Eintrag. Am Ende „Fertig“ mit Dauer und Zahl der Atemzüge, „Noch einmal“ oder „Zurück“.
  Der Bildschirm bleibt an. Service-Worker-Cache v75.

### Fehlerbehebung: doppelte Gurt-Daten (EKG-Anzeige mit Schlägen paarweise, RMSSD zu niedrig)
- Kam eine Verbindung zum Gurt nach der 8-s-Zeitüberschreitung doch noch zustande und wurde danach erneut verbunden, hingen zwei
  Verbindungsobjekte am selben Gurt: jedes EKG-Paket und jeder RR-Wert kam doppelt. Live zeigte die Schläge paarweise (Abstand = ein
  Paket, etwa 0,56 s) und eine zu niedrige RMSSD. Jetzt liefert immer nur die zuletzt verbundene Verbindung Daten; ein aufgegebener
  Versuch wird abgemeldet (`PolarH10.abandon`). Zusätzlich überspringt die Live-Anzeige doppelte EKG-Pakete (gleicher Zeitstempel), wie
  es die Aufnahme schon tat. Aufnahmen verwarfen doppelte EKG-Pakete bereits, RR-Werte aber nicht: Aufnahmen aus einer solchen
  Sitzung können doppelte RR-Werte enthalten (erkennbar an zu niedriger RMSSD bei unauffälligem Puls).

### Fehlerbehebung: Backup nach der Messung
- Nach einem Neustart der App braucht Chrome (Android) für den Backup-Ordner wieder eine Erlaubnis, die es nur aus einem Tipp gibt. Das
  Backup am Ende der Messung konnte dann nicht schreiben; der Hinweis stand nur klein in der Ergebniskarte. Jetzt holt **„Messung starten“**
  (auch „Aufnahme starten“ und „Capture“ im Live-Bild) die Erlaubnis gleich mit, wenn sie fehlt (nur wenn kein Gurt-Auswahldialog nötig ist).
- Schlägt das Backup fehl, steht die Meldung zusätzlich oben im Hinweisbalken; unter „Mehr → Sichern“ steht der letzte erfolglose Versuch.
- Ein hängender Schreibvorgang blockiert spätere Backups nicht mehr (Abbruch nach 2 min). Service-Worker-Cache v76.

### Garmin-Stress und „Tageswerte eintragen“
- **Tagebuch:** neues Feld „Stress (Garmin, 0–100)“ für den Tagesdurchschnitt; Verlauf → Tagebuch mit Diagramm „Stress (Garmin)“ und
  7-Tage-Mittel, Spalte in „Alle Tage“, Tagesliste, Chat-Paket (`zusammenfassung.md`, Kurzfassung, Spalte `garmin_stress` hinten in
  `verlauf.csv`), `summaries.csv` Spalte `garmin_stress` hinten.
- **Neu unter „Mehr → Einstellungen“: „Tageswerte eintragen“.** Stress, Schritte oder Nacht-HRV für viele Tage auf einmal: eine Zeile je Tag
  mit Datum und Wert (ISO, `20.12.2026`, `20.12.` ohne Jahr, `20. Dezember`, auch mit Wochentag davor; Tausenderpunkt bei Schritten erlaubt).
  „Prüfen“ zeigt je Tag „neuer Tag“, „ergänzen“, „schon vorhanden“ oder „abweichend“ und listet unlesbare Zeilen; abweichende vorhandene Werte
  bleiben, außer „ersetzen“ ist angehakt. Neues Modul `docs/dayvalues.js`.
- **Fehlerbehebung Tagebuch:** Speichern behält jetzt Felder des Tageseintrags, die das Formular nicht kennt (vorher wurde der Eintrag ganz ersetzt).
- Service-Worker-Cache v74.

### Schritte im Tagebuch
- Neues Feld **„Schritte (Uhr)“** im Tagebuch neben der Garmin-Nacht-HRV (Tageswert von Hand übertragen, wird sofort gespeichert).
- **Heatmap „Anstrengung pro Tag“**: eigene dritte Zeile **Schritte** unter kognitiv und körperlich, **stufenlos**: je mehr Schritte,
  desto dunkler, linear in feinen Tönen je 500 Schritte, die als Verlauf wirken, auf fester Skala von 2000 (darunter ganz hell) bis 10 000 (ab da voll dunkel; `STEPS_FULL`, bei mehr Aktivität später anheben), nicht relativ zum eigenen Mittel, damit ein Anstieg
  über die Wochen sichtbar wird. Legende als Farbverlauf.
  Die Schritte fließen nicht in die Summe „körperlich“ ein (die bleibt die Summe der Aktivitätsstufen). Ø Schritte pro eingetragenem Tag darunter.
- Verlauf → Tagebuch: Diagramm **Schritte** mit 7-Tage-Mittel, Spalte in „Alle Tage“. Chat-Paket: Schritte in `zusammenfassung.md`
  (7-Tage-Mittel), Spalte `schritte` hinten in `verlauf.csv`, Spalte „Schritte“ in der Kurzfassung.
- `summaries.csv`: neue Spalte `steps` hinten (ältere Dateien ohne die Spalte bleiben gültig). Service-Worker-Cache v73.

### Neue Ergebnisseite für Ruhe, Morgen und Stehtest
Nur Darstellung; die Auswertung (3.6.0) und gespeicherte Ergebnisse bleiben unverändert. Service-Worker-Cache v72
(v71 enthielt kurzzeitig eine Diagnose „USB-Gerät prüfen“; sie ist wieder entfernt).
- **Kacheln mit Verlauf** statt der bisherigen Kacheln und „Auf einen Blick“: groß RMSSD und Baevsky (Stressindex), darunter
  Puls, PNS-Index, DFA α1 und Atmung. Jede Kachel zeigt den Wert, einen Pfeil mit der Abweichung vom eigenen Ø (blau günstiger,
  orange ungünstiger, grau etwa gleich, ab 0,5 SD der früheren Werte) und eine Verlaufslinie der letzten bis zu 14 vergleichbaren
  Messungen (30 Tage, gleiche Art wie beim bisherigen 7-Tage-Mittel): blaue Fläche = üblicher Bereich (RMSSD und Puls aus dem
  persönlichen Normalbereich, PNS −2 bis +2, DFA 0,75–1,5, Atmung Ø ± 1 SD), gestrichelt = Ø, Punkt = heute.
  Baevsky mit festen Zonen: grau unter 80, grün 80–150, orange über 150. Neues Modul `docs/kpi.js`, neue Funktion `recentValues`.
- **Stehtest-Karte**: Status („unauffällig“, „grenzwertig“, „auffällig“, „offen“), Einordnung, Kachel „Anstieg im Stehtest“ mit
  Verlauf und Zonen (unter/über 30/min), Puls- und Blutdruckgrafik, Prüfwerte als Chips, Blutdrucktabelle; die Zusatztexte
  eingeklappt unter „Mehr zum Stehtest“.
- **Hinweise ohne Wiederholung**: Sätze, die nur Kachelwerte wiederholen (RMSSD mit PNS/Stressindex, Atmung im normalen Bereich,
  Anstieg im Stehtest), werden neben den Kacheln ausgeblendet (`TILE_REPEATS` in `auswertung.js`); alle anderen Hinweise bleiben.
- **Details eingeklappt**: Pulsverlauf, Spektrum, Poincaré, Medianschlag und „Weitere Werte“ (SNS, Bremsfähigkeit, Normalbereich).
- Der HTML-Bericht beginnt mit denselben Kacheln und „Hinweise“; die ausführlichen Abschnitte bleiben. Atemübung, Gehen und
  Aktivität sind unverändert.

### Korrekturen aus echten Messungen (Auswertung 3.6.0)
Gespeicherte Auswertungen werden mit 3.6.0 neu berechnet. Referenzskript und Sollwerte der Paritätstests sind mitgezogen.

#### A. Lange RR-Abstände und 30:15-Quotient (Fehlerbehebung)
- Ein roher RR-Abstand über **2500 ms** gilt überall als **Signallücke** (der Gurt hat Schläge nicht gemeldet): Er zählt in
  `rr_luecken` (bisher leer oder 0; beim Stehtest auch in der Stehphase), wird in Pulsgrafiken nicht gezeichnet (Linie unterbrochen),
  und die Schläge, die die Kubios-Korrektur in die Lücke setzt, werden nicht als Puls gemittelt (Stehtest-Werte, geglätteter Puls,
  Geh- und Aktivitätsauswertung). Beim Stehtest erscheint der Hinweis „Signallücke im Stehen: … s ohne Pulssignal“.
- **30:15-Quotient** nicht bestimmbar, wenn in den Schlägen 1–40 nach dem Aufstehen ein roher RR über 2000 ms liegt, ein Schlag
  korrigiert wurde oder der Quotient über 2,0 liegt: „30:15-Quotient nicht bestimmbar (Signal direkt nach dem Aufstehen unterbrochen).“
  (Vorher wurde aus einer 8-s-Lücke ein Quotient von 4,88.) Service-Worker-Cache v64.

#### C. Signalqualität beim Gehen und bei Aktivitäten
- Neuer Hinweis, wenn mehr als **1 %** der Schläge korrigiert oder mehr als **30 %** der α1-Fenster unbrauchbar sind (bisher erst ab 5 %):
  „Viele Störungen (N Schläge): vermutlich schlechter Gurtkontakt. Auffällige Schläge nicht als Extraschläge werten; Spitze und α1 unsicher.
  Tipp: Elektroden anfeuchten, Gurt enger.“ Extraschlag-Muster zählen dann nicht als Extraschläge, sondern als Störungen (`messfehler`).
- **Spitze** = höchstes 10-s-Mittel nur aus Fenstern ohne korrigierten Schlag (ein 291-ms-Artefakt hob sie vorher von etwa 105 auf 111).
  Gibt es kein solches Fenster, wie bisher, aber als „unsicher“ markiert.
- **Live:** „Gurt prüfen (anfeuchten, Sitz)“ jetzt auch beim Gehen und bei Aktivitäten (auch im Taschenmodus), wenn der Live-Filter in den
  letzten 60 s mehr als 5 % der Schläge ersetzt hat, dreimal hintereinander (Prüfung alle 5 s). Service-Worker-Cache v65.

#### B. Pausen beim Gehen und bei Aktivitäten
- **Automatisch:** ab 120 s Gehzeit mindestens 30 s am Stück, in denen das 10-s-Mittel mehr als 12/min unter dem Median der Gehzeit liegt,
  gelten als Pause. Pausen fallen aus „Puls im Hauptabschnitt“ und aus den α1-Fenstern (Fenster mit mehr als 20 s Pause werden verworfen).
  Meldung: „Pause unterwegs von Minute X bis Y (Puls um Z); aus Hauptabschnitt und α1 herausgenommen.“ In der Pulsgrafik als graue Fläche.
  Puls je Minute bleibt unverändert (zeigt die Pause).
- **Knopf „Pause“ / „Weiter“** in der Geh-Anzeige, im Taschenmodus per 2-s-Druck (mittlere Zone). Marker `pause_start` / `pause_end`;
  gesetzte Pausen haben Vorrang vor der automatischen Erkennung. Service-Worker-Cache v66.

#### D. Text zur Erholung nach dem Stehenbleiben
- „Ein Anstieg … ungewöhnlich; oft verfälscht eine Messstörung …“ nur noch, wenn in den letzten 10 s vor dem Stehenbleiben oder 50–60 s
  danach korrigierte Schläge liegen.
- Bei Erholung im Stehen und einer Änderung zwischen −5 und +5/min stattdessen: „Im Stehen fällt der Puls oft kaum, weil die Wadenmuskeln
  nicht mehr pumpen und der Kreislauf das Stehen ausgleichen muss. Für die Erholung selbst ist Sitzen aussagekräftiger.“ Liegt ein Stehtest
  vor, steht daneben „Puls im Stehtest (letzte 3 min): X am <Datum, Uhrzeit>“ (neue Spalte `puls_stehen_letzte3`, hinten angehängt).
  Service-Worker-Cache v67.

#### E. Störungen am Anfang
- Geh- und Aktivitätsauswertung sowie Grafik beginnen beim ersten Lauf von 10 Schlägen, die alle innerhalb ±20 % ihres Medians liegen
  (vorher zeigten drei RR von 1280–1660 ms in den ersten 8 s kurz Puls 36–47). Davor wird nichts ausgewertet und nichts gezählt;
  der Startzeitpunkt bleibt die Gurtzeit 0. Hinweis „Ausgewertet ab Sekunde X …“.
- Neue synthetische Testaufnahmen `synth_08_stehtest_luecke.zip` (8-s-Lücke nach dem Aufstehen) und `synth_09_gehen_pause.zip`
  (Startstörung, 70 s Sitzpause, Signallücke) mit Sollwerten aus dem Referenzskript (`tools/make_synthetic.py OUT --nur-360`).
  Service-Worker-Cache v68.

#### F. Pulsgrenze ohne Dauervibration
- Neue Einstellungen unter „Mehr → Persönliche Einstellungen“: **„Pulsgrenze: Hinweis erst nach … s über der Grenze“** (Voreinstellung 0 =
  wie bisher, Vorschlag 20 s) und **„Pulsgrenze: frühestens alle … min wieder“** (Voreinstellung 1, wählbar 1–5). Liegt die Grenze knapp
  am normalen Gehpuls, vibriert es so nicht mehr 7- bis 10-mal pro Spaziergang. Service-Worker-Cache v69.

### Fehlerbehebung: automatisches Backup nach der Messung
- Braucht der Backup-Ordner nach dem App-Start wieder Erlaubnis (Chrome Android), kann das Backup am Ende der Messung nicht schreiben, weil dafür ein Tipp nötig ist.
  Die Ergebnisseite zeigt dann den Knopf **„Erlaubnis geben und sichern“**: Er fragt die Erlaubnis und startet das Backup gleich noch einmal. Service-Worker-Cache v63.

### Backup-Ordner: nach „Zulassen“ wird einfach geschrieben
- „Jetzt sichern“ fragt sofort die Erlaubnis (bei erteilter keine Abfrage) und schreibt dann ohne vorherige Prüfung mit queryPermission,
  die trotz Zusage „Erlaubnis fehlt“ meldete. Schlägt das Schreiben fehl, steht der echte Fehler in der Meldung.

### Backup-Ordner: Erlaubnis geht beim zweiten Mal nicht verloren
- „Jetzt sichern“ schreibt mit genau dem Ordner-Handle, dem die Erlaubnis gerade gegeben wurde (vorher wurde der Handle zwischendurch neu aus der
  Datenbank gelesen und kannte die Zusage nicht: „Backup konnte nicht geschrieben werden (Erlaubnis fehlt)“). Der Handle wird nach der Zusage neu gespeichert.
- Kommt die Erlaubnis trotzdem nicht an, öffnet sich gleich die Ordnerwahl, statt nur eine Fehlermeldung zu zeigen.

### Stehtest: eigene Einordnung und Grafik (Auswertung 3.5.0)
- Neue Karte **„Stehtest-Einordnung“** über den Kennzahlen: Gesamturteil (unauffällig / knapp / auffällig, „gerissen“ ja oder nein),
  Puls im Stehen gegen die Schwelle +30/min, höchster Pulsanstieg, größter Blutdruckabfall bis 3 min und danach gegen −20/−10 mmHg.
- **Grafik Puls und Blutdruck** auf einer Achse: geglätteter Puls, systolisch und diastolisch (Kurve durch die Messpunkte), Schwellenlinie des Pulses.
- Zusatzwerte: Pulsdruck, 30:15-Quotient (Ewing), RMSSD liegend gegen stehend, Puls steigt zwischen Minute 5 und 10 weiter, fehlende Messpunkte.
- Der Stehtest zählt nur die ersten 10 min Stehen, auch wenn die Aufnahme zum Eintragen länger läuft.

### Fehlerbehebung: letzter Blutdruckwert
- Die Messung beendet sich nicht mehr, solange der letzte Blutdruck („nach 10 min“) gemessen oder eingetragen wird (bis zu 3 min Nachfrist,
  „Test fertig – Blutdruck noch eintragen“).
- Service-Worker-Cache v60 (v59 war nicht rechtzeitig angehoben worden, daher kam das Update nicht an).

### Fehlerbehebung
- Stehtest: Wird das Einschwingen übersprungen, rücken die Blutdruck-Empfehlungen (und das Ende der Liegephase) jetzt mit vor, statt zu spät zu kommen.

### Tagebuch: gedeckte Farben, Linien-Icons, einzeilige Befindensskala
- Farbampel gedeckter (grün, ocker, rotbraun; dunkel angepasst), Heatmap in gedämpftem Violett und Blaugrün.
- Anstrengungs-Icons als Strich-Icons statt Emoji: Lucide „brain“ (ISC) für kognitiv, Tabler „run“ (MIT) für körperlich
  (Lizenzen in `docs/LICENSES-ICONS.md`).
- Befinden 0–10 steht in **einer Zeile** statt in zwei.

### Stehtest: Blutdruck-Liste und Walzen
- Alle sieben Empfehlungen stehen **von Anfang an als Liste** in der Messung (offen, jetzt messen, Wert, ausgelassen) mit Zeile
  „Nächste Empfehlung in mm:ss“. Wenn eine fällig ist, wird sie **von selbst** geöffnet, hervorgehoben, mit Ton und Vibration.
- Eingabe mit **Walzen** statt Listenfeld: nur mit dem Finger hoch oder runter ziehen, der Wert in der Mitte zählt (Einrasten,
  Pfeiltasten gehen auch). Start beim zuletzt eingetragenen Wert, sonst 120/80.

### Stehtest: Blutdruck als Empfehlung mit Marker
- Liegend jetzt **zwei Messungen**: zu Beginn (30 s nach Start der Liegephase) und am Ende (bei 3:00 der Liegephase, damit die Manschette
  vor dem Pulsfenster 60–5 s vor dem Aufstehen fertig ist). Bezug für die Änderungen im Stehen ist liegend am Ende.
- Im Stehen nach **1, 3, 5, 7 und 10 min** (vorher 1, 3, 5, 10: keine Pause von 5 bis 10 min mehr).
- Die Abfrage ist eine **Empfehlung** („jetzt messen“, 30 s vor der Marke). Nach dem Messen „Gemessen“ tippen: das setzt einen Marker
  (`Blutdruck <Zeitpunkt>` in markers.csv) mit der Uhrzeit der Messung; erst dann kommt die Eingabe (Auswahllisten, Speichern).
  Ohne „Gemessen“ verfällt die Empfehlung, wenn die nächste fällig wird. Eine laufende Eingabe wird nicht abgebrochen.

### Menü und Version
- Kein Titel „EKG-Logger“ mehr oben; nur die Menüleiste, über die volle Breite abgesetzt (Hintergrund, Schatten) und beim Scrollen
  oben fixiert.
- Mehr → Einstellungen: Anzeige der Version (App, Cache-Stand, Auswertung) und Knopf **„Update prüfen“**: fragt den Server nach
  einer neuen App-Version, lädt sie und bietet „Jetzt neu laden“ an (nicht während einer Messung).

### Tagebuch: Art der Anstrengung, Farbampel, Heatmap
- **Jede Aktivität hat eine Art:** 🧠 kognitiv, 💪 körperlich, 🧠💪 beides oder keine (Ruhe). Voreinstellung: Spaziergang, Haushalt,
  Sport körperlich; Arbeit, Arzttermin, Besuch/Treffen, Bildschirm, Autofahren kognitiv; Einkaufen beides; Hinlegen/Pause keine.
  Eigene Aktivitäten brauchen beim Anlegen eine Art; jede Zuordnung ist unter „Art der Aktivitäten ändern“ änderbar (Einstellung
  `actCat`, gilt für alle Tage). Das Icon steht an den Knöpfen und in der Tagesliste.
- **Stufen als Farbampel statt Text:** grau = nicht dabei, grün = leicht, orange = mittel, rot = schwer. Der Knopftext bleibt gleich,
  nichts springt mehr. Die Stufe 3 heißt jetzt „schwer“ (vorher „stark“; gespeichert wird weiter die Zahl 1–3).
- **Verlauf → Tagebuch: „Anstrengung pro Tag“** als Heatmap (kognitiv und körperlich, letzte 4 Wochen): Summe der Stufen aller
  Aktivitäten des Tages (leicht 1, mittel 2, schwer 3), „beides“ zählt in beiden Zeilen, leere Felder = kein Eintrag.
  Aktivitäten ohne Art werden nicht gezählt und genannt.

### Stehtest: Start beim Aufstehen
- Nach den 5 min Liegen wartet die App, bis der Beschleunigungssensor des Gurts (25 Hz, nur für diesen Zweck) das Aufstehen meldet
  (Rumpf dreht sich ≥ 45° gegenüber der Liegelage, 3 s lang). Der Stehtest beginnt dann mit dem Beginn der Bewegung; die 10 min
  Stehen und die Blutdruck-Abfragen zählen ab da. Ohne Signal: Knopf „Jetzt aufgestanden“. Meldet der Gurt keinen Sensor, bleibt
  die Zeitsteuerung wie bisher. Gespeichert: `stand_detection` (motion, manual, timer).

### Stehtest überarbeitet (Blutdruck, feste Dauer, Lean-Test-Mittel)
- **Immer 10 min Stehen** (vorher 3/5/10 wählbar), davor 5 min liegend. Hinweis zum Anlehnen (Schulterblätter an die Wand).
- **Blutdruck eintragen** während des Tests: Abfrage liegend (2:30 nach Beginn der Liegephase, vor dem Pulsfenster) und nach
  1, 3, 5 und 10 min Stehen, jeweils 30 s vor der Marke (so lange dauert das Messen). Zwei Auswahllisten (oben/unten)
  starten beim zuletzt eingetragenen Wert, in der ersten Messung bei 120/80; „Speichern“ oder „Auslassen“. Eine offene
  Abfrage gilt als ausgelassen, wenn die nächste fällig wird. Zusätzlich Knopf „Blutdruck“ für einen Wert zwischendurch.
  Gespeichert als `orthostatic_bp` in study_meta.json (Rohdatenformat nur ergänzt).
- **Auswertung:** Tabelle mit Änderung gegenüber liegend; Abfall systolisch ≥ 20 oder diastolisch ≥ 10 mmHg innerhalb von
  3 min = Schwelle der orthostatischen Hypotonie (später: „verzögert“); Pulsanstieg ≥ 30/min ohne Blutdruckabfall =
  Pulskriterium, das bei POTS verwendet wird (nur als Hinweis, keine Diagnose). Neu: Puls im Mittel der letzten 3 min
  Stehen (`puls_letzte3`, wie im NASA-Lean-Test üblich).

### App 2.5.0: Live-Dashboard (neuer Menüpunkt „Live“)
- Verbindet den Gurt ohne Aufnahme und zeigt Puls (10-s-Mittel, Ø/min/max der letzten 5 min), RMSSD (60 s), DFA α1 (2 min),
  Stressindex nach Baevsky (5 min, nicht trendbereinigt, erster Wert erst nach 5 min, weil kürzere Fenster höhere Werte liefern) und das Roh-EKG. Verlauf umschaltbar (Puls, HRV, α1, Stress, EKG),
  Zeitraum 2 / 5 / 15 min oder „alles“ (höchstens 30 min). Werte sind vorläufig (schneller Fehlerfilter, Fenster mit mehr
  als 3 % ersetzten Schlägen gelten als ungültig; Stressindex dann „unsicher“ ab 5 %).
- Haken „Alarm mit Vibration“: gilt für den Puls über der Pulsgrenze (höchstens einmal pro Minute) und für DFA α1 unter der
  Schwelle (zwei Fenster, danach 2 min Pause). Grenzen kommen aus den persönlichen Einstellungen.
- „Aufnahme starten“ (offene Ruhemessung ohne Einschwingphase) und „Capture“: Die letzten bis zu 15 min (RR und EKG) liegen
  nur im Arbeitsspeicher und werden erst mit Capture als normale Aufnahme „Ruhe (offen)“ gespeichert und ausgewertet
  (Lage wählbar und nachträglich änderbar; Mindestlänge 1 min; Hinweis in den Warnungen der Aufnahme).
- **Live-Bild auch in der laufenden Messung** (hinter „Live anzeigen“, beim Gehen und bei Aktivitäten immer sichtbar):
  dieselben Kacheln, Verlaufsreiter und Zeiträume wie im Reiter „Live“, angepasst an die Messart. Ruhe: Puls, RMSSD, α1,
  Stressindex, EKG. Stehtest und Atemübung: Puls, RMSSD, EKG. Gehen/Aktivität: Puls (mit Pulsgrenze als Linie) und α1
  (mit Schwelle) neben der großen Gehanzeige. **Stressindex nur in Ruhe**: Baevsky gilt für ruhende Kurzzeitmessungen in
  gleichbleibender Lage, beim Gehen, beim Wechsel Liegen→Stehen und bei getaktetem Atmen ist das 5-min-Fenster nicht
  vergleichbar. RMSSD und EKG entfallen beim Gehen (Bewegung stört beides). Das alte Roh-EKG-Feld der Messung ist im
  EKG-Reiter aufgegangen; Blindmodus blendet das ganze Live-Bild aus.
- Neu: `docs/livedash.js`, `docs/liveview.js`, Tests `tests/unit/livedash.test.js`, End-zu-Ende-Test „Live-Dashboard“.

Umsetzung der Audit-Befunde (Analyse-Version 3.4.0, Bericht `doku/AUDIT.md`). Die Python-Referenz und die Sollwerte der
Paritätstests wurden mit geändert; die Abweichungen gegenüber 3.3.0 sind klein (Stressindex −3 %, SDNN +0,2 %).

- **Stressindex, SDNN, SD1/SD2, RMSSD, pNN50 ohne Trendbereinigung.** Seit 2.4.0 liefen sie auf der trendbereinigten
  Folge (λ = 500). Das verkleinert die Spannweite MxDMn und SDNN und trieb den Stressindex bei langsam driftendem Puls
  etwa auf das Doppelte (reale Aufnahme: 225 statt 112; SDNN 26 statt 40 ms). Die Normwerte (Baevsky, Nunan 2010)
  gelten für unbereinigte Kurzzeitmessungen. Spektrum, DFA α1 und Bremsfähigkeit bleiben trendbereinigt.
- **Kohärenz Herz–Atmung** wird nur noch mit mindestens 6 Welch-Segmenten ausgegeben (bei 4 Hz und 256er-Segmenten ab
  etwa 3,7 min). Mit einem Segment ist die Magnitude-Squared-Coherence mathematisch immer 1; bei wenigen Segmenten stark
  nach oben verzerrt. Darunter „nicht bestimmbar“, Segmentzahl in `breath_coh_nseg`.
- **Pulstrend** aus der bereinigten statt der Roh-RR-Folge.
- **Extraschläge:** „QRS ähnlich/abweichend vom Referenz-QRS“ statt „eher Vorhof/Kammer“ (`kind`: `aehnlich`/`abweichend`).
  Aus einer einzelnen H10-Ableitung ist die Herkunft nicht sicher bestimmbar.
- **PNS-Index** als abgeleiteter Index beschrieben, nicht als Messung der Vagus-Aktivität; α1-0,75-Hinweis ergänzt um
  „Gruppenbefund, keine persönliche Schwellenbestimmung“.
- **LF/HF** und die normierten Anteile (LF n.u., HF n.u.) werden bei gemessener Atmung unter 9/min nicht mehr ausgegeben
  (`fd.atmung_langsam`), weil die Atemschwankung dann im LF-Band liegt; LF und HF in ms² bleiben.
- **Ergebniskarte nach der Messung:** neue Kachel **DFA α1** (auch bei Atemübungen) und unter den Werten (Puls, RMSSD,
  Atmung, Stressindex, PNS-Index, α1, Puls-Hub, Kopplung) der **Durchschnitt der letzten 7 Tage** mit Anzahl der Messungen:
  gleiche Art von Messung (Modus, Lage; bei Ruhe gleiche Tageszeit, bei Atemübung gleiches Muster), ohne diese Messung,
  ohne Demo und unsichere Messungen, RMSSD als geometrisches Mittel. DFA α1 steht nicht mehr in der Fußzeile.
- Neue Regressionstests `tests/unit/audit.test.js` (Stressindex bei Drift, Pulstrend mit verpasstem Schlag, Kohärenz bei
  kurzem Fenster und bei 300 s gekoppelt/ungekoppelt, EDR bei 4,5/5/6 Atemzügen je Minute).

- Live-α1 groß: eigene Anzeige (Wert in großer Schrift, darunter „locker“ / „unter der Schwelle“ mit Rand, Schwelle
  als Hinweis) statt einer kleinen Textzeile.
- Live-α1 und α1-Hinweis jetzt bei jeder Aktivität (Spaziergang, Arztbesuch, Haushalt, Sonstiges), nicht nur beim Gehen.
  Einstellungsschlüssel unverändert (`display.live_alpha1_walk`, `walk.alpha1_*`), nur die Beschriftungen ändern sich.

## 2.4.0

Umsetzung eines Reviews (UI/UX, Diagramme, Auswertung, Messprotokoll, Texte). Alle Werte in Tests sind synthetisch.

### Verlauf und Diagramme
- Diagramme werden in der echten Kartenbreite gezeichnet (Schrift 12 px statt 6,4 px auf dem Handy). Titel, Einheit
  und „zuletzt / 7-T.-Mittel“ stehen über dem Diagramm; Tageswerte als Punkte, 7-Tage-Mittel als Linie, die an
  Lücken über 3 Tage unterbrochen ist; üblicher Bereich als Fläche, Bezugslinien (Stressindex 80–150, PNS ±2)
  gestrichelt; Legende; Ausreißer als Dreieck am Rand mit Zahl; RMSSD auf logarithmischer Achse; Datumsachse mit
  Wochen- und Monatsanfängen.
- Zeitraum 4 Wochen / 3 Monate / 1 Jahr / Alles (Voreinstellung 3 Monate); ab 70 Punkten kleinere Punkte; bei einer
  Messung eine Hinweiskarte statt leerer Diagramme.
- Antippen zeigt Datum und Wert (mit Stehdauer, „unsicher“, Mahlzeit/Koffein). Stressindex und PNS-Index
  eingeklappt. Tabelle mit fixierter Datumsspalte, Einheiten im Kopf, 30 Zeilen und „Alle zeigen“.
- Aktivität, Atemübung, Tagebuch-Reiter, Detaildiagramme und HTML-Bericht im selben Stil; Erkennungsfehler als
  grauer Ring; Poincaré mit y-Achse; Dark Mode ohne weiße Flächen.
- Stehtest-Anstieg im Verlauf: liegen Tests verschiedener Dauer im Zeitraum, je Zeitpunkt (10, 5, 3, 1 min) ein
  eigenes Diagramm, Tests ohne bekannte Dauer gesondert; sonst ein Diagramm mit der Dauer in der Einheit.
- HTML-Bericht: Verlauf wie in der App nur aus Ruhe und Stehtest gleicher Lage, Morgen und Ruhe getrennt (vorher
  auch „Ruhe offen“).

### Bedienung
- Touchflächen mindestens 48 px (Chips 44 px), Befinden zweizeilig, Verlaufsreiter passen bei 360 px, Hinweis
  „Kein Medizinprodukt … 112“ steht am Seitenende statt fixiert am unteren Rand; Live-Regionen für Status und Warnungen; Dark Mode mit dunklem Text auf der
  Akzentfarbe; bei „Bewegung reduzieren“ kein Blinken.
- Bluetooth-Fehler auf Deutsch mit konkreter Hilfe.
- Ergebniskarte: „Was bedeuten die Werte?“ zum Aufklappen.
- Bei Extraschlägen in Ergebniskarte und Bericht eine Einordnung: kommen auch bei Gesunden häufig vor; oft oder mit
  Schwindel, Atemnot oder Brustschmerz ärztlich abklären lassen; bei Brustschmerz oder Ohnmacht 112.
- **Ton am Ende:** Messungen, die von selbst enden, schließen mit drei aufsteigenden Tönen und Vibration
  (auf der Startseite abschaltbar). Leerer Fortschrittsbalken bei offener Dauer ausgeblendet.
- **Speicher voll:** Daten werden nicht mehr verworfen, die App meldet das deutlich und beendet die Aufnahme
  trotzdem sauber.

### Üblicher Bereich und Tageshinweis
- „Persönlicher Normalbereich“ heißt jetzt „dein üblicher Bereich“ (Mittel ± 1 SD von ln RMSSD).
- Bezug: je Tag die erste Messung, letzte 60 Tage, Morgen gegen Morgen gleicher Lage, Ruhe gegen Ruhe gleicher
  Lage und Tageszeit; ab 5 Tagen, „vorläufig“ bis 14. Ohne Demo-Messungen, unsichere Messungen und Messungen mit
  Mahlzeit in den letzten 2 h oder Koffein am Messtag.
- Tageshinweis ab 10 Tagen Bezug, angelehnt an Plews et al. 2012/2013: 7-Tage-Mittel von ln RMSSD unter
  Mittel − 0,5 SD, oder heute unter Mittel − 2 SD, oder zwei Tage in Folge unter Mittel − 1 SD. Ein einzelner etwas
  niedriger Morgen löst keinen Hinweis mehr aus. Texte ohne Verhaltensanweisung.
- 7-Tage-Mittel: ein Wert je Tag, RMSSD auf ln gerechnet, nur innerhalb einer Lage; Chat-Zusammenfassung je Modus
  und Lage, mit Spaltenlegende.

### Auswertung 3.3.0 (gespeicherte Auswertungen werden automatisch neu berechnet)
- Spektrum: RR-Reihe mit kubischem Spline statt linear auf 4 Hz interpoliert (wie Kubios). HF steigt um etwa 25–30 %,
  LF/HF sinkt entsprechend: **Sprung im Verlauf ab dieser Version**. LF erst ab 2, VLF ab 5 Minuten Fenster;
  Frequenzwerte bei vielen korrigierten Schlägen als unsicher gekennzeichnet (`frequenz_unsicher`).
- Trendbereinigung wie Kubios (Smoothness Priors, λ = 500 auf der 4-Hz-Kurve, etwa 0,035 Hz; Tarvainen et al. 2002)
  vor allen HRV-Werten außer RR-Mittel und Puls, auch für die α1-Fenster beim Gehen und in der Aktivität. Langsame
  Driften (Einschwingen, Haltungswechsel) zählen nicht mehr als Variabilität. An einer echten Ruhe-Aufnahme mit
  Drift: SDNN 53 → 35 ms, Stressindex 73 → 108, SNS-Index +0,24 → −0,18, α1 1,15 → 1,04; RMSSD und HF fast
  unverändert. α1 beim Gehen fällt um etwa 0,05–0,25, was dem Vorgehen der α1-Studien näherkommt.
  Keine neuen Spalten: die Werte ersetzen die bisherigen (**Sprung im Verlauf** bei SDNN, Stressindex, VLF, LF, α1).
- Atmung aus dem EKG ab 3 Atemzügen/min (vorher ab 6): Atemübung 4/8 ergibt 5,2 statt 6,1/min.
- EKG-Lücken werden über `time_s` erkannt; Atmung, Puls-Hub und Form der Extraschläge nur aus lückenlosen
  Abschnitten (`ekg_luecken`, `ekg_luecken_s`).
- Datenqualität im Auswertefenster: `korrigiert_anteil_pct`, `rr_luecken`, Schläge ohne Hautkontakt werden wie
  Messfehler ersetzt; `qualitaet_unsicher` = 1 ab 5 % korrigiert oder bei RR-Lücken. RR-Lücken über den gleitenden
  Median der Ankunftszeit (robust gegen das Sekundenraster des H10); lief die App im Hintergrund, „nicht beurteilbar“
  statt blind (mit echten Gurtdaten geprüft).
- Stehtest aus bereinigten RR, bezogen auf den Aufsteh-Marker; `stehtest_min`. Hinweis zur ärztlichen Abklärung
  in Karte und Bericht nur ab 30/min Anstieg; nach dem Aufstehsignal Hinweis zum Hinsetzen bei Schwindel.
- Gehen: α1-Fenster gelten bis 3 % korrigiert (vorher 5 %); „VT1“-Aussage erst bei zwei unabhängigen Abschnitten.
- Gehen: Klartext nennt, aus wie vielen der 2-min-Fenster α1 stammt; „Puls im Hauptabschnitt“ statt „gleichmäßiger
  Abschnitt“; nach dem Stehenbleiben mit Richtung („um 12 gefallen“ bzw. „gestiegen“ statt „fiel um -12“) und einem
  Hinweis auf eine mögliche Messstörung, wenn der Puls stieg. Gefunden bei der Prüfung mit echten Gurtdaten.
- Aufnahmen mit weniger als 30 Schlägen: die Ergebnisseite nennt den Grund („Zu wenige Herzschläge …“) statt „noch
  nicht ausgewertet“; die Referenz bricht mit derselben Meldung ab statt mit einem Indexfehler.
- Stressindex, SNS und PNS null statt unendlich bei konstanter Folge.
- Bericht einer Atemübung: kein Ruhe-Normalbereich und keine „Gleichmäßigkeit“ der Atmung mehr (bei
  vorgegebenem Takt nicht aussagekräftig); die Atemfrequenz aus dem EKG ist als Schätzung gekennzeichnet.
- Hinweis „App im Hintergrund“ nennt, was fehlen kann: Live-Hinweise und die Zählung von Lücken im Pulssignal.
- Gehen und Aktivität: Extraschlag-Muster direkt neben einem Erkennungsfehler (±3 Schläge) zählen nicht als
  Extraschlag (meist Bewegungsstörungen); sie werden korrigiert und als „auffällige Abstände“ genannt.
  zusammenfassung.md nennt die Form nur, wenn das EKG sie einordnen konnte, sonst einmal „Form unklar“.
- Mayer-Wellen-Hinweis nur noch bei einem deutlichen LF-Gipfel zwischen 4,5 und 9/min (mindestens 3-mal über dem
  Median des LF-Bands) und mit „vermutlich“; vorher stand er bei fast jeder Ruhemessung (langsame Drift am
  unteren Bandrand).
- Klartexte vorsichtiger: P-Welle ohne Rhythmusdiagnose, RMSSD mit Altersvorbehalt und ohne Gesunden-Vergleich bei
  der Atemübung, Einheiten und Grammatik. Die Referenz `reference/kardio_report.py` ist gleich geändert; Parität und
  Sollwerte neu (`doku/PARITAET.md`). `rr_raw.csv` darf `arrival_ms` und Kontaktspalten enthalten (nur ergänzt).

### Texte
- Einheitlich „eher Vorhof/Kammer“, „Stressindex“, „Erkennungsfehler“, Dezimalkomma, Einheiten; Geh-Bericht ohne
  Kausalaussage, „Puls Hauptabschnitt“ statt „Puls gleichmäßig“; Mayer-Wellen „vermutlich“; zusammenfassung.md
  „Hinweise je Messung“ statt „Auffälligkeiten“.
- Automatisches Backup: Schreibfehler im Backup-Ordner werden nicht mehr verschluckt, die Meldung nennt jetzt Fehlername
  und Text (z. B. `NotAllowedError`). Schlägt das Schreiben fehl, wird die vorhandene `hrv-backup.zip` gelöscht und neu
  angelegt (häufige Ursache auf Android: Datei gesperrt oder von anderer App angelegt) und das Schreiben einmal wiederholt.
  Die genaue Ursache des gemeldeten Fehlers ließ sich ohne Gerät nicht reproduzieren; die neue Meldung zeigt sie.
- Audit-Skripte (nur synthetische Daten) unter `tools/audit/`, Bericht in `doku/AUDIT.md`.

## 2.3.0

- Tagebuch: Knopf „Vom Vortag übernehmen“ auf einem noch leeren Tag (übernimmt Befinden, Aktivitäten und
  Symptome mit Stufen; Garmin-Nacht-HRV und Notiz gelten nur für den Tag und werden nicht übernommen).
- Verlauf: neuer Reiter „Tagebuch“ mit Befinden (und 7-Tage-Mittel), Garmin-Nacht-HRV, Symptomen und Aktivitäten
  der letzten 4 Wochen als Stufen-Raster (Graustufen, häufigste zuerst, Anzahl Tage) und einer Liste aller Tage.
  Datenformat unverändert.

## 2.2.0

### Zeitbasis und Korrekturen
- Zeitbasis ist die **Gurtzeit**: EKG-Samples durch die geschätzte Abtastrate (ohne EKG: Summe der RR-Abstände).
  Feste Dauern enden nach Gurtzeit, auch wenn Android den Timer der Seite drosselt. Markierungen liegen auf der
  letzten Gurtzeit plus höchstens 3 s Wanduhr; `markers.csv` hat die neue Spalte `uncertain` (1 = App war seit
  dem letzten Paket im Hintergrund oder Lücke > 3 s). `study_meta.json`: `wall_duration_seconds`, `time_base`.
- Lage und Tageszeit werden immer gespeichert (Tageszeit sonst aus der Uhrzeit: vor 11 morgens, ab 18 abends).
- Gehen: angefangene letzte Minute zählt erst ab 30 s; letzte Minute der Erholung (Puls, RMSSD) neben dem Mittel der
  letzten 3 Ruhemessungen in derselben Haltung; Hinweis bei Erholung im Sitzen/Liegen.
- Rhythmus ohne sichtbare P-Welle: „ohne/mit Extraschlägen“ plus Hinweis zur P-Welle statt „Sinus“.
- Ruhe-Verlauf, Normalbereich und Ruhe-Tabelle nur aus Ruhe und Stehtest; Berichte anderer Aufnahmen sagen das.

### Live-Werte
- Live-Filter für RR-Abstände; Live-RMSSD alle 5 s über die letzte Minute (Ruhe ohne feste Dauer und Atemübung,
  abschaltbar), mit 5-min-Verlauf und Startwert, ohne Farben; „Gurt prüfen“ nach drei ungültigen Fenstern.
- Live-α1 beim Gehen (alle 20 s, 2-min-Fenster): „locker“/„unter der Schwelle“; nach zwei gültigen Fenstern unter
  der Schwelle drei kurze Vibrationen, dann 120 s Pause. Hinweise (auch Pulsgrenze) werden als Marker
  `alarm_alpha1`/`alarm_puls` gespeichert und in der Pulsgrafik des Geh-Berichts gezeigt.

### Atemübung
- Erst 1 min Ausgangswert ohne Takt, dann der Taktgeber für die gewählte Dauer (Marker `takt_start`). Neuer
  „Eigener Takt“ (3–6 s ein, 4–8 s aus, Voreinstellung 4/6), Vibration optional, Hinweis „Bequem atmen, nicht
  pressen.“. Puls-Hub je Atemzyklus live (Mittel der letzten 3) und im Bericht (Median im Takt und vorher), eigene
  Spalten `puls_hub_takt`, `puls_hub_vorher` und eigener Verlauf. `study_meta.json`: `pacer_inhale_s`,
  `pacer_exhale_s`, `pacer_start_seconds`.

### Einstellungen, Bezugswerte, Tageshinweis
- Neue Seite „Mehr → Persönliche Einstellungen“ (`settings.json`, Format `hrv-settings`) mit Hilfetext und
  „Voreinstellung“ je Feld; Pulsgrenze und Alter wurden dorthin übernommen. Export „Einstellungen exportieren“,
  Import mit Vergleich alt → neu, getrennt von den Aufnahmen bestätigt; reiner Einstellungs-Container erlaubt.
- Das Vollbackup enthält immer `settings.json` (Manifest-Schlüssel `settings`); die bisherigen
  Oberflächen-Einstellungen stehen jetzt in `app_settings.json`.
- Bezugswerte: ln RMSSD Mittel ± 1 SD und Puls über die letzten 30 Messungen; Rangfolge gleiche Lage + Tageszeit,
  gleiche Lage, Startwert aus den Einstellungen, keiner. Tageshinweis nach jeder Morgen-/Ruhemessung und auf der
  Startseite.
- Pre-Commit-Prüfung lehnt jede `settings.json` und jeden Backup-Container ohne `"synthetic": true` ab, auch
  verschachtelt. Auswertung 3.2.0.

## 2.1.0

### Messmodi
- Vier Modi statt fünf Messarten: **Morgen** (liegend, Stehtest optional), **Ruhe** (Lage und Dauer wählbar),
  **Aktivität** (Spaziergang wie bisher; Arztbesuch, Haushalt, Sonstiges laufen einfach mit: Live-Puls,
  Pulsgrenze, Taschenmodus, Ende mit „Fertig“; Auswertung Pulsverlauf, Mittel, Spitze, Zeit über der Grenze) und
  **Atemübung**. „Stehtest“ und „Frei“ als eigene Messarten entfallen; alte Aufnahmen bleiben und werden den
  Modi zugeordnet.
- „Einschwingen überspringen“ während der Messung (`settle_skipped` in `study_meta.json`).
- Atemübungen 4/6, 4/8 und zyklisches Seufzen, 3/5/10/15/20 min oder offen, Klangschale (im Gerät erzeugt,
  keine Audiodateien) für Ein-, Weiter-Ein- und Ausatmen.

### Tagebuch
- Neuer Reiter: ein Tag pro Seite, Wischen oder Pfeile zum Nachtragen, Befinden, Aktivitäten und Symptome mit
  Stufen, eigene Einträge, Garmin-Nacht-HRV, Notiz; ersetzt den Tageseintrag. `summaries.csv` um `symptoms` und
  `activities` ergänzt.

### Verlauf, Sichern, Aufräumen
- Verlauf mit Tabs je Modus statt Auswahlliste; eigener Verlauf für Atemübungen und für Aktivitäten je Art.
- Automatisches Sichern schreibt jetzt immer ein Vollbackup in dieselbe Datei `hrv-backup.zip` im gewählten
  Backup-Ordner (vorher einzelne Dateien je Messung bzw. Downloads).
- Demo-Gurt aus der Oberfläche entfernt (nur noch per `?demo` für Tests). Auswertung 3.1.0 (ergänzte Spalten
  `modus`, `aktivitaet`, `aktiv_*`, `atemuebung`; Ruhe- und Geh-Werte unverändert).

## 2.0.0 – unveröffentlicht (erstes Deployment)

### Robustheit
- `analysis/analyse.js` heißt jetzt `analysis/auswertung.js`: Die Tracking-Sperrliste EasyPrivacy blockiert
  Dateien namens `analyse.js`; mit aktivem Blocker startete die App deshalb nicht. Ein Test prüft die Dateinamen.
- Offline-Cache lädt neue Versionen immer frisch (vorher konnten alte und neue Programmdateien gemischt werden,
  dann startete die App nicht). Startprüfung `boot-check.js`: startet das Programm nicht, werden einmal
  automatisch nur die Programmdateien neu geladen (Daten bleiben), sonst erscheint eine Fehlermeldung.
- Blockiert ein anderer Tab die Datenbank, zeigt die App einen Hinweis und macht danach automatisch weiter
  (vorher blieb sie still hängen). Fehler beim Aufbau einer Ansicht erscheinen als Meldung oben statt still.
- Die Abfrage des gemerkten Gurts verzögert den Start nicht mehr.

### Ordner
- App liegt jetzt in `docs/` (GitHub Pages aus `main` / `docs`), Dokumentation in `doku/`; kein Branch
  `gh-pages` und kein Veröffentlichungsskript mehr. Datenbankname und Cache-Präfix unverändert.

### Gehen
- Neue Messart „Gehen“: Start mit einem Tipp, Dauer offen/5/10/15/20 min, Marker „Stehen bleiben“ (automatisch
  mit Vibration bei fester Dauer), 2 min Erholung mit Countdown, automatisches Ende 125 s nach dem Marker.
- Live-Puls groß, optionale Pulsgrenze mit kurzer Vibration (höchstens einmal pro Minute), zwei Faustregeln als
  Hilfe, Taschenmodus (schwarzer Overlay, Touch-Sperre, 2-s-Druck), Strecke als Chips.
- `study_meta.json` ergänzt um `walk_end_seconds`, `recovery_posture`, `route`, `hr_limit_bpm`,
  `planned_walk_seconds`; `summaries.csv` um `walk_hr_steady_bpm`, `walk_hrr60_bpm`, `route` (fehlende Spalten = unbekannt).
- Auswertung als Port von `walk_analysis` aus `kardio_report.py` Version 3 (Auswertung 3.0.0), Paritätstests mit
  zwei Geh-Fixtures und 8 Geh-Härtefällen; neue Ruhe-Meldung „Kurze Messung“.
- Ergebniskarte, zwei getrennte Grafiken (Puls mit Grenzlinie und Erholung, α1 je Fenster mit Linie bei 0,75),
  Verlauf je Strecke, Geh-Bericht, eigene Tabelle in Kurzfassung und Chat-Zusammenfassung. Gehen zählt nie zu
  Ruhe-Trends, Normalbereich oder Ruhe-Mitteln.
- Demo-Gurt simuliert einen Spaziergang (Anstieg, zügiger Abschnitt, Erholung nach dem Marker).
- Nicht umgesetzt (optional): Schrittfrequenz aus dem Beschleunigungssensor (ACC) des H10.

### Phase E – Spike, Atemübung, Deployment
- Pyodide-Spike durchgeführt und verworfen: gleiche Ergebnisse, aber ≈ 50 MB und 15–90 s Start
  (`doku/SPIKE_PYODIDE.md`, reproduzierbar mit `tools/pyodide_spike/`).
- Atemübung geprüft: geführtes Atmen 4 s/6 s, nicht in Trends, Normalbereich und Mitteln.
- Veröffentlichung ohne GitHub Actions direkt aus `main`, Ordner `docs/` (Anleitung `doku/DEPLOYMENT.md`); Manifest mit fester `id`, damit die installierte App an die Adresse gebunden bleibt.
- README vollständig.

### Phase D – Verlauf, Backup, Chat-Paket, Bericht
- Verlauf als kleine Einzeldiagramme mit gemeinsamer Zeitachse (Puls, RMSSD, Stressindex, PNS-Index,
  Stehtest-Anstieg, Befinden, Garmin-Nacht-HRV), 7-Tage-Mittel, persönlicher Normalbereich ab 5 vergleichbaren
  Messungen, Filter, Tabelle.
- Vollbackup im Format aus `IMPORT_FORMAT.md` (teilen oder speichern, optional Backup-Ordner), automatisches
  Backup nach jeder Messung, Hinweis wenn das letzte Vollbackup älter als 7 Tage ist.
- Chat-Paket (verlauf.csv, zusammenfassung.md, Rohdaten der letzten N Messungen) und „Kurzfassung kopieren“.
- E2E-Tests: Backup → leeres Profil → Wiederherstellen verlustfrei; Chat-Paket < 5 MB; Bericht ohne externe Quellen.
- Fehler behoben: versteckte Bedienelemente wurden durch CSS wieder sichtbar; Text des Start-Knopfs war unsichtbar.
- Ergebnisansicht wertet eine noch nicht ausgewertete Aufnahme sofort aus.

### Phase C – Import, Protokolle, Kontext, Ergebniskarte
- Datenbank Version 2 per Migration (neue Speicher für Original-ZIPs, Auswertungen, Einträge ohne Rohdaten,
  Einstellungen); Aufnahmen aus Version 1 bleiben erhalten (E2E-Test).
- Erster Start: „Backup einspielen“ oder „Leer starten“. Import von hrv-backup-Containern, einzelnen
  Aufnahme-ZIPs und summaries.csv mit Vorschau, Duplikat-Erkennung und Prüfsummen. Originale bleiben unverändert;
  nachträgliche Angaben werden nur beim Export in study_meta.json ergänzt.
- Messarten Ruhe, Stehtest (Aufsteh-Signal mit Vibration, Ton und Vollbild-Hinweis, `stand_at_seconds`), Frei und
  Atemübung (4 s ein, 6 s aus); einstellbare Einschwingphase, Blindmodus, Warnung bei Kontaktverlust.
- Optionale Angaben (Lage, Tageszeit, Befinden, Symptome, Mahlzeit, Koffein, Notiz, Garmin-Nacht-HRV),
  Tageseintrag ohne Messung.
- Ergebniskarte direkt nach der Messung, Detailansicht mit Diagrammen, eigenständiger HTML-Bericht.
- Abtastrate des Gurts wird geschätzt (`ecg_sampling_rate_estimated_hz`), Hintergrund-Ereignisse werden vermerkt
  (`background_events`).
- Einordnung von Extraschlägen (Vorhof/Kammer) mit geschätzter Zuordnung RR-Zeitachse ↔ EKG
  (`doku/PARITAET.md`).
- Demo-Gurt: Vorhof-/Kammer-Extraschläge, Pulsanstieg beim Aufstehen, langsame Atmung, Kontaktverlust,
  Verbindungsabbruch.
- Fehler behoben: Lesen eines nicht vorhandenen Datensatzes lieferte ein Objekt statt „nichts“.

### Phase B – Auswertung
- Auswertung in JavaScript im Web Worker (`docs/analysis/`, `worker.js`), Portierung von
  `reference/kardio_report.py` inkl. NeuroKit2- und SciPy-Bausteinen. Parität: alle Sollwerte innerhalb der Toleranzen
  (`doku/PARITAET.md`).
- Service Worker räumt nur noch eigene Caches auf (gemeinsamer Origin unter github.io).

### Phase A – Infrastruktur
- `.gitignore`, Pre-Commit-Hook und CI-Prüfung gegen echte Daten (`tools/check_no_real_data.py`).
- Tests: Vitest (Unit, Parität), Playwright (Demo-Gurt), GitHub-Actions-Workflow.
- ZIP lesen und komprimiert schreiben ohne Bibliothek (Compression Streams).

## 1.0.0 – Entwurf
- Aufnahme von RR und Roh-EKG (Polar H10, Web Bluetooth), Sicherung alle 3 s, Reconnect, Wake Lock,
  Lückenerkennung, Demo-Gurt, ZIP-Export im KardioAS-Format.
