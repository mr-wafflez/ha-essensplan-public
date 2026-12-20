# Essensplan für Home Assistant

Eine lokale Custom Integration mit eigener Dashboard-Karte. Kein zusätzlicher Server, kein Cloud-Konto und keine extern geladenen Frontend-Abhängigkeiten. Die Oberfläche übernimmt Farben aus deinem HA-Theme und ist für Maus und Touch gedacht.

## Funktionen

- Rezepte als Karten anlegen, bearbeiten, ansehen und löschen; optional mit lokalem Bild.
- 1 bis 6 Gerichte pro Tag einstellen, auf Wunsch mit Namen wie „Mittag, Abend“, jedes mit eigenen Portionen planen und wochenweise blättern.
- Tageskachel: Alle Gerichte des Tages sehen; Tippen/Klicken öffnet das jeweilige Rezept, **👩‍🍳 Kochen** startet gleich den Kochmodus.
- Eine einzige Navigation oben in der Karte (Heute, Woche, Rezepte, Einkauf); Rezeptansichten haben einen Zurück-Button und führen zur Ausgangsansicht zurück.
- Separate Dashboard-Unterseite für Zutaten und Zubereitung; alternativ innerhalb derselben Karte navigieren.
- Kochmodus aus den Rezeptdetails, der Heute-Kachel oder direkt aus der Rezeptliste: Zutaten bereitlegen und abhaken, dann ein Zubereitungsschritt pro Bildschirm in großer Schrift mit den passenden Zutatenmengen. Der Fortschritt liegt in Home Assistant und erscheint auf allen Geräten; Timer aus dem Schritttext laufen in Home Assistant weiter, Sprachsteuerung über Assist, fehlende Zutaten auf die Einkaufsliste, mehrere Gerichte gleichzeitig, Notiz und Bewertung fürs nächste Mal.
- Warmes, modernes Design mit großen Rezeptbildern, hell und dunkel passend zum HA-Theme; auf Wunsch mit den Farben des HA-Themes.
- Zutaten automatisch zur eigenen nativen HA-To-do-Liste aggregieren und abhaken; in der Karte nach Supermarkt-Abteilungen sortiert, Erledigtes zusammengeklappt am Ende.
- Tagesgericht als Sensor für andere Karten oder Automationen.
- Lokale Speicherung in Home Assistant, einschließlich Häkchen und Plan; Aktualisierung um lokale Mitternacht.
- Gleichzeitiges Bearbeiten wird durch Revisionen geprüft; fehlgeschlagenes Speichern veröffentlicht keine ungesicherten Änderungen.
- Mealprep: einmal kochen, Reste an anderen Tagen einplanen, Gerichte als gekocht abhaken.
- Vorschläge für die freien Plätze einer Woche: länger nicht Gekochtes und Favoriten zuerst, unter der Woche eher schnelle Gerichte.
- Entfernen und Löschen ohne Rückfrage, dafür mit **Rückgängig**.
- Rezepte aus bis zu drei Screenshots importieren; die Texterkennung läuft lokal.
- Kategorien und Tags für Rezepte, automatisch „vegetarisch“ und „schnell“, Filter in Rezeptliste und Rezeptwahl.
- Optionales Nährwertmodul: Kalorien und Makros pro Portion, Zuordnung einmal pro Zutat für alle Rezepte, eine Suche für Lebensmittel (Bundeslebensmittelschlüssel) und Supermarktprodukte, Barcode-Scan, fehlende Produkte bei Open Food Facts eintragen.

Die Integration enthält ihre Dashboard-Karte bereits. Bei einer neuen Einrichtung steht der vollständige Plan direkt als **Essensplan** in der Seitenleiste bereit. Vorhandene Essensplan-Dashboards werden weiterverwendet.

## Nährwertmodul

Aktiviere das Modul unter **Einstellungen → Geräte & Dienste → Essensplan →
Konfigurieren**. Danach gibt es zwei Stellen:

- **Zutatenkatalog** (oben unter **Rezepte**): Jede Zutat steht hier einmal,
  die häufigsten zuerst. Essensplan schlägt den passenden Eintrag aus dem
  Bundeslebensmittelschlüssel vor, bevorzugt rohe Grundzutaten. Mit
  **Übernehmen** gilt die Zuordnung für alle Rezepte mit dieser Zutat. Mit
  **Ändern** suchst du selbst, scannst einen Barcode oder markierst die Zutat
  als **zählt nicht**. Gewürze, Salz und Wasser sind von Anfang an so markiert.
- **Mengen & Nährwerte** (in den Rezeptdetails): eine
  kompakte Tabelle mit Menge und Einheit pro Zutat. Daneben steht, was noch fehlt:
  Menge, Zuordnung oder Gewicht. Ein Speichern übernimmt Mengen und neue
  Zuordnungen gemeinsam.

Gramm und Kilogramm werden direkt gerechnet. Stück, EL, TL, Bund, Dose und
Prise rechnet Essensplan über das Gewicht der Zutat um, Milliliter über die
Dichte. Für häufige Zutaten sind Startwerte hinterlegt, etwa 1 Zwiebel = 80 g,
1 Knoblauchzehe = 4 g und 1 EL = 10 g. Unter **Gewicht pro Einheit** kannst du
jeden Wert überschreiben. Eine Menge ohne Einheit zählt als Stück.

Die Rezeptkarte zeigt Kalorien, Protein, Kohlenhydrate und Fett pro Portion.
In den Details stehen auch die Werte für das Gesamtgericht und welche Zutaten
noch fehlen. Fehlende Mengen, Zuordnungen oder Gewichte führen zu einer als
unvollständig gekennzeichneten Summe.

Zuordnungen aus früheren Versionen, die direkt an einer Rezeptzutat hängen,
gelten in diesem Rezept weiter. In **Mengen & Nährwerte** kannst du sie durch
die Zuordnung aus der Zutatenliste ersetzen.

Die Suche und Berechnung laufen lokal. Der mitgelieferte Katalog ist ein Auszug
aus dem [Bundeslebensmittelschlüssel 4.0](https://blsdb.de/download) des
Max Rubner-Instituts. [Quellen- und Lizenzhinweise](docs/bls-attribution.md)

### Suchen und Scannen

Unter **Ändern** gibt es ein Suchfeld mit **Suchen** und daneben **Scannen**:

- **Suchen** zeigt in einer Liste zuerst passende **Lebensmittel** aus dem
  Bundeslebensmittelschlüssel und darunter **Produkte** aus dem Supermarkt von
  Open Food Facts, jeweils mit kcal pro 100 g. Produkte sind auf in Deutschland
  verkaufte Artikel mit vollständigen Nährwerten beschränkt. Home Assistant
  sendet dafür nur den Suchbegriff.
- **Scannen** öffnet die Kamera. Sobald der Barcode erkannt ist, schlägt
  Essensplan das Produkt nach und wählt es aus. Die Erkennung läuft lokal mit
  ZXing; an Open Food Facts geht nur die Barcode-Nummer. Die Live-Kamera braucht
  HTTPS und eine Kameraerlaubnis. Ohne Live-Kamera öffnet **Scannen** die
  Fotoaufnahme bzw. Bildauswahl.
- Unter **Weitere Optionen** kannst du eine Barcode-Nummer von Hand eingeben
  oder eigene Werte pro 100 g eintragen.

### Fehlende Produkte bei Open Food Facts eintragen

Viele Produkte, besonders unverarbeitetes Gemüse wie rote Zwiebeln, stehen bei
Open Food Facts ohne Nährwerte. Findet das Nachschlagen eines Barcodes nichts
Brauchbares, erscheint **Bei Open Food Facts eintragen**:

1. Produktname, Marke und Packungsgröße von der Packung übernehmen.
2. Kalorien, Eiweiß, Kohlenhydrate und Fett **pro 100 g** eintragen.
3. Optional ein Foto der Nährwerttabelle aufnehmen (wird wie Rezeptbilder auf
   höchstens 1600 px verkleinert).
4. Bestätigen, dass die Werte von der Packung stammen, und **Eintragen**.

Das Produkt ist danach sofort ausgewählt. Voraussetzung ist ein eigenes, kostenloses
Konto bei Open Food Facts, eingetragen unter **Einstellungen → Geräte & Dienste →
Essensplan → Konfigurieren** (Benutzername, nicht die E-Mail-Adresse). Das Passwort
liegt wie andere Zugangsdaten von Integrationen in der HA-Konfiguration. Zum
Ausprobieren gibt es die Option **Testserver**; er braucht ein eigenes Konto auf
`world.openfoodfacts.net`. Ohne Konto ist die Funktion ausgeblendet.

Essensplan überschreibt keine vorhandenen Nährwerte und keinen vorhandenen
Produktnamen. Produkte, deren Angaben pro Portion erfasst sind, lehnt es ab.
Eingetragene Daten stehen öffentlich unter ODbL, Fotos unter CC BY-SA.

Prüfe die Werte eines Produkts, die Daten stammen von der Community. Essensplan
unterstützt Angaben pro 100 g und pro 100 ml. Bestätigte Produkte werden lokal
gespeichert und beim erneuten Scannen desselben Barcodes ohne Abruf
wiederverwendet.

[Open Food Facts](https://world.openfoodfacts.org/) stellt die Produktdaten
unter der [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/) bereit.
Die mitgelieferte ZXing-Bibliothek und ihre Lizenztexte liegen in
`custom_components/essensplan/frontend/barcode/`.

## Einblicke

![Heute: das geplante Gericht als großes Bild](docs/images/heute.png)
![Wochenplan mit Tageskacheln, Mealprep und gekochten Gerichten](docs/images/wochenplan.png)
![Wochenplan im dunklen Theme](docs/images/dunkel.png)
![Rezeptwahl aus einem freien Platz im Wochenplan](docs/images/rezeptwahl.png)
![Aktionsmenü eines Gerichts mit Mealprep und Resten](docs/images/mealprep.png)
![Vorschläge für die freien Plätze einer Woche](docs/images/vorschlaege.png)
![Einkaufsliste nach Supermarkt-Abteilungen, Erledigtes am Ende](docs/images/einkauf.png)
![Zutatenkatalog: jede Zutat einmal zuordnen](docs/images/zutaten-naehrwerte.png)
![Eine Suche für Lebensmittel und Produkte, daneben Scannen](docs/images/suche.png)
![Mengen & Nährwerte eines Rezepts mit Status je Zutat](docs/images/mengen-naehrwerte.png)
![Lokaler Rezeptimport aus einem Screenshot mit Prüfhinweis](docs/images/screenshot-pruefung.png)

Die Abbildungen verwenden erfundene Testrezepte. `python tools/readme_screenshots.py`
erzeugt sie mit dem aktuellen Stand neu (benötigt Node.js und Playwright mit Chromium). Die Schriften
dafür liegen unter `tools/fonts/` (Inter und Nunito, SIL Open Font License), damit die Bilder nicht von
den auf dem Rechner installierten Schriften abhängen; nur die Emojis kommen aus der Systemschrift.

## Rezeptkarten

Die Suche unter **Rezepte** findet Namen, Zutaten, Kategorien und Tags. Mit
**★ Favorit** markierst du ein Rezept; **Nur Favoriten** schränkt die Ansicht ein.

Eine Karte zeigt Bild, Name, Dauer und Tags. Ein Tipp auf den Namen oder das
Buchsymbol öffnet die Rezeptdetails mit Zutaten, Zubereitung, Nährwerten und den
Knöpfen **Einplanen**, **👩‍🍳 Kochmodus**, **Bearbeiten** und **Mengen & Nährwerte**.
**Kochmodus** startet gleich mit den Grundportionen des Rezepts, auch wenn es nicht
eingeplant ist. Gelöscht wird
im Editor mit **Rezept löschen**. Danach erscheint unten **Rückgängig**. Ein
eingeplantes Rezept lässt sich erst löschen, wenn es aus dem Plan entfernt ist.

### Kategorien und Tags

Jedes Rezept bekommt im Editor optional eine **Kategorie** aus einer festen Liste
(Nudeln, Reis & Getreide, Kartoffeln, Suppe & Eintopf, Salat, Auflauf & Ofen,
Pfanne & Wok, Wraps, Burger & Brot, Frühstück, Süßes, Snacks & Beilagen) und
beliebige **Tags**, mit Komma getrennt, höchstens 12 mit je 30 Zeichen. Schon
verwendete Tags stehen darunter zum Antippen, damit dieselbe Schreibweise bleibt.

Zwei Tags vergibt Essensplan selbst, ohne sie zu speichern:

- **schnell**: Zubereitungsdauer bis 30 Minuten.
- **vegetarisch**: keine Zutat mit Fleisch, Wurst oder Fisch im Namen und keine
  entsprechende Nährwert-Zuordnung. Gewürze wie „Hähnchen Gewürz“, die nicht
  zählen, werden übersprungen. Die Erkennung ist eine Hilfe, keine Garantie.

Die Karten zeigen Kategorie, Tags und automatische Tags als Chips. Über der Liste
filtern Chips nach Kategorie (eine zur Zeit) und Tags (alle gewählten müssen
passen). In der Rezeptwahl des Wochenplans grenzen **★ Favoriten**, **⏱ bis 30 Min.**
und **🌱 vegetarisch** mit einem Tipp ein; Kategorien und übrige Tags stehen in einer
Auswahlliste.

![Rezeptübersicht mit Kategorie- und Tag-Filter](docs/images/rezepte-tags.png)

Beim Anlegen oder Bearbeiten öffnet **Rezept aus Screenshots** den lokalen
Import. Wähle ein bis drei Bilder und sortiere sie bei Bedarf in Lesereihenfolge.
Bei mehreren Bildern startest du die OCR mit **Screenshots lesen**.

Die Vorschau trennt Zutaten und Zubereitung und zeigt die passenden
Bildausschnitte. Identische Zeilen an überlappenden Seitenrändern werden
zusammengeführt. Prüfe unsichere Mengen und Fortsetzungen im bearbeitbaren Text.
Liest die Erkennung bei Flüssigkeiten das „l“ als Ziffer (z. B. „11 Gemüsebrühe“ statt
„1 l Gemüsebrühe“), korrigiert die Vorschau das und markiert die Zeile mit **Bitte prüfen**.
Überschriften wie „Zutaten“ und „Zubereitung“ und nummerierte Schritte helfen der
Erkennung. Stark abweichende Layouts können eine manuelle Korrektur erfordern.

Übernimm Zutaten, Zubereitung oder beides. Der Import ergänzt vorhandene Inhalte
und speichert das Rezept erst, wenn du **Rezept speichern** wählst. Beim
Übernehmen, Verwerfen, Verlassen des Editors oder bei einer neuen Auswahl werden
die lokalen Bildvorschauen freigegeben.

Die lokale OCR verwendet Tesseract.js 7.0.0, Tesseract.js Core 7.0.0 und
deutsche Sprachdaten aus tessdata_fast 4.1.0. Engine, Sprachdaten und
Lizenztexte liegen im Integrationspaket. Es gibt keinen Upload des Screenshots
und keine externe Verbindung zur Auswertung.

Einplanen braucht zwei Tipps:

- **Im Wochenplan:** freien Platz antippen, dann das Rezept. Die Rezepte erscheinen
  als Bildkacheln, Favoriten zuerst. Auch die leere Tageskachel öffnet diese Auswahl.
- **Aus den Rezepten:** Kalendersymbol oder **Einplanen** im Detaildialog, dann einen
  der nächsten 14 Tage. Das Gericht landet am nächsten freien Platz; volle Tage sind
  ausgegraut.

Geplant wird mit den Grundportionen des Rezepts. Portionen und Mealprep änderst du
danach mit einem Tipp auf das Gericht, oder vorher über **Mehr Optionen** (Datum, Platz,
Portionen, Mealprep, Ersetzen eines belegten Platzes). Jede Kachel zeigt Dauer und
wann das Gericht zuletzt gekocht wurde. Sortieren lässt sich nach **Favoriten zuerst**,
**Lange nicht gekocht**, **Zuletzt gekocht** oder **A–Z**; Filter und Sortierung
bleiben bis zum Neuladen der Seite. Auf dem Handy öffnet sich die Tastatur erst,
wenn du ins Suchfeld tippst. Die Einkaufsliste wird neu berechnet; ihre Woche
ändert sich dadurch nicht.

**✨ Vorschläge für freie Plätze** im Wochenplan füllt die freien Plätze der
angezeigten Woche ab heute. Gewählt werden zuerst Gerichte, die lange nicht gekocht
wurden, und Favoriten; gut bewertete Gerichte rücken nach vorn. Von Montag bis
Freitag kommen schnelle Gerichte (bis 30 Minuten) nach vorn, lange (über 45
Minuten) nach hinten. Ein Gericht, das drei Tage davor oder danach schon geplant
ist, wird nicht vorgeschlagen; innerhalb einer Woche rückt es nach hinten. Jeden
Vorschlag kannst du abwählen oder mit **↻ Anderes** tauschen. **Einplanen**
übernimmt alle gewählten Vorschläge mit den Grundportionen in einem Schritt.

Ein Gericht aus dem Plan entfernen, ein Rezept löschen oder Vorschläge einplanen
geschieht ohne Rückfrage. Danach steht unten für 10 Sekunden **Rückgängig** bereit.
Das geht, bis sich danach etwas anderes ändert, auch auf einem anderen Gerät, und
nur bis Home Assistant neu startet.

Am Kochplatz stehen die noch unverplanten Portionen und **Reste einplanen**.
Mit **Als gekocht markieren** bestätigst du ab dem Kochtag die Zubereitung.
Erst dann zeigt der Plan verknüpfte Termine als vorbereitet. Der Kochstatus
kann rückgängig gemacht werden und ändert die Einkaufsmengen nicht.

Die Zubereitungsdauer ist optional und lässt sich im Rezepteditor ergänzen.
Rezepte ohne Bild oder mit einer nicht mehr erreichbaren Bilddatei verwenden eine
lokale Illustration. Bestehende lokale Bildreferenzen bleiben erhalten.
Der Rezepteditor prüft Format, Dateisignatur, Decodierbarkeit und Größe, bevor er
das Bild über die angemeldete Home-Assistant-Bildverwaltung hochlädt. Die
Dateigrenze kann in der Kartenkonfiguration mit `image_max_mb: 10` geändert werden
(1–20 MB, Standard 20 MB). Das gilt für die betreffende Karte, unabhängig vom
eigenen Uploadlimit der HA-Bildverwaltung.

Zutatenmengen, Zutatenliste und Zubereitung können offenbleiben. Bestehende
Rezepte müssen dafür nicht migriert werden. Eine Übersicht der Änderungen steht
im [Changelog](CHANGELOG.md).

## Installation

**Über den Marketplace (HACS)** – empfohlen, weil Updates dann automatisch angeboten werden:

1. Füge im **Marketplace** (bzw. HACS) `https://github.com/mr-wafflez/ha-essensplan-public` als benutzerdefiniertes Repository mit der Kategorie **Integration** hinzu.
2. Installiere **Essensplan** und starte Home Assistant neu.
3. Öffne **Einstellungen → Geräte & Dienste → Integration hinzufügen → Essensplan** und bestätige die Einrichtung.
4. Öffne **Essensplan** in der Seitenleiste und lege dein erstes Rezept an.

**Manuell:** Lade unter [Releases](https://github.com/mr-wafflez/ha-essensplan-public/releases) das aktuelle `essensplan-<Version>.zip`, entpacke es und kopiere **nur den Ordner `custom_components/essensplan`** nach `/config/custom_components/essensplan`. Danach wie oben ab Schritt 2 weiter.

Die Karte wird automatisch geladen. Separate Dateien unter `www`, manuelle Dashboard-Ressourcen und das Kopieren einer Dashboard-Konfiguration sind für die erste Einrichtung nicht nötig. Die Integration ist einmal pro HA-Installation vorgesehen. `/config` bezeichnet den Konfigurationsordner der laufenden HA-Instanz.

Wenn bereits ein Dashboard mit einer Essensplan-Karte vorhanden ist, wird dieses verwendet und kein zusätzlicher Seitenleisteneintrag angelegt. In einem eigenen Dashboard kannst du die Karte über **Karte hinzufügen → Essensplan** auswählen.

### Aktualisierung von einer älteren Version

1. Sichere deine HA-Konfiguration. Installiere das angebotene Update im Marketplace oder ersetze bei manueller Installation `/config/custom_components/essensplan` durch den neuen Ordner.
2. Prüfe die HA-Konfiguration, starte Home Assistant neu und lade das Dashboard neu.

Rezepte, Bilder, Wochenplan und Einkaufsstatus werden weiterverwendet. Bestehende Dashboard-Konfigurationen bleiben erhalten. Eine bisher manuell eingetragene Ressourcenadresse `/local/essensplan-card.js?...` wird bei Ressourcen im Speichermodus automatisch auf das mitgelieferte Modul umgestellt. Die alte Datei unter `www` wird danach nicht mehr benötigt und kann nach erfolgreicher Prüfung entfernt werden.

Ab 0.5.0 wird ein bisheriges Tagesgericht automatisch als „Gericht 1“ übernommen. Das neue Planformat wird mit der nächsten erfolgreichen Änderung gespeichert. Für eine Rückkehr zu 0.4.x das zuvor erstellte Backup verwenden.

Rezepte mit offenen Mengen benötigen mindestens Version 0.6.4. Für ein Downgrade auf eine ältere Version einen dazu passenden Datenstand aus einer Sicherung verwenden.

Bei YAML-definierten Ressourcen kannst du den bisherigen `essensplan-card.js`-Eintrag aus der Ressourcenliste entfernen: Das Modul lädt nun über die Integration. Die YAML-Datei wird von der Integration nicht bearbeitet.

## Kochmodus

In den Rezeptdetails stellst du mit **−** und **+** die Portionen ein, für die du gerade kochst. Die Zutatenmengen rechnen sich sofort um, auch Gramm-, Liter- und Löffelangaben im Zubereitungstext (farbig markiert). Der Plan und die Einkaufsliste bleiben dabei unverändert; **Zurück auf …** stellt die geplante Menge wieder her.

**👩‍🍳 Kochmodus** öffnet eine bildschirmfüllende Ansicht. Den Knopf gibt es auch auf der Heute-Kachel und in den Rezeptdetails der Rezeptliste:

1. **Zutaten bereitlegen:** alle Zutaten mit umgerechneten Mengen zum Abhaken, darüber die Notiz vom letzten Mal. **Fehlt** setzt eine Zutat mit der Menge auf die Einkaufsliste dieser Woche; ein zweiter Tipp nimmt sie wieder herunter.
2. **Ein Schritt pro Bildschirm** in großer Schrift. Darunter bzw. auf dem Tablet quer daneben stehen die Zutaten des Schritts und aufklappbar alle Zutaten.
3. Weiter mit **Nächster Schritt**, Wischen, der Pfeiltaste oder per Sprache. Tippst du auf die Menge einer Zutat, gibst du ein, wie viel du davon hast: **Rest anpassen** rechnet alle anderen Zutaten im selben Verhältnis um, **Nur diese Zutat** ändert nur diese Menge.
4. **Fertig ✓** öffnet den Abschluss: Bewertung mit Sternen, **Notiz fürs nächste Mal**, optional ein Foto vom Ergebnis als Rezeptbild, im Plan als gekocht markieren und, wenn mehr Portionen gekocht wurden als geplant, gleich die **Reste einplanen**.

![Kochmodus: Zutaten bereitlegen, eine Zutat fehlt](docs/images/kochmodus-zutaten.png)
![Kochmodus: Schritt mit Abschnitt, laufendem Timer und Zutaten](docs/images/kochmodus-schritt.png)
![Kochmodus auf dem Tablet quer: Schritt links, Zutaten rechts](docs/images/kochmodus-tablet.png)

### In Home Assistant statt im Browser

Schritt, Häkchen, Portionen und eigene Mengen liegen in Home Assistant. Lädt das Tablet neu oder geht der Bildschirm aus, geht es an derselben Stelle weiter; Handy und Tablet zeigen denselben Schritt. **✕** schließt den Kochmodus nur, ein Hinweis **Weiter kochen** in der Karte führt zurück, **Beenden** verwirft die Sitzung. Nach 24 Stunden ohne Änderung wird sie gelöscht.

### Timer

Steht im Schritt eine Zeit wie „15 Minuten köcheln“ oder „10–12 Min.“, erscheint **⏱ 15 Min. starten** (bei Spannen die kürzere Zeit). **⏱ +** stellt einen eigenen Timer. Timer laufen in Home Assistant weiter, auch wenn das Tablet schläft, lassen sich pausieren und löschen und stehen oben im Kochmodus und im Hinweis der Karte. Ist die Zeit um, klingelt der Timer im geöffneten Kochmodus, bis du **Aus** tippst.

Zusätzlich gibt es das Ereignis `essensplan_timer_finished` (mit `label` und `recipe`) für eigene Automationen, etwa eine Ansage auf einem Lautsprecher. Unter **Einstellungen → Geräte & Dienste → Essensplan → Konfigurieren** kannst du außerdem Benachrichtigungsdienste wählen, z. B. die Companion-App auf dem Handy.

### Sprachsteuerung mit Assist

Mit dem Standard-Sprachassistenten von Home Assistant (auch über Sprach-Satelliten) steuerst du den gerade offenen Kochmodus:

| Sag … | Wirkung |
|---|---|
| „Nächster Schritt“, „Schritt zurück“ | blättert und liest den Schritt vor |
| „Schritt wiederholen“, „Lies den Schritt vor“ | liest den aktuellen Schritt vor |
| „Wie viel Hackfleisch brauche ich?“ | nennt die Menge für die gewählten Portionen, oder dass das Rezept keine Menge angibt |
| „Schritt-Timer starten“ | startet den Timer aus dem aktuellen Schritt |
| „Kochtimer zehn Minuten“ | startet einen eigenen Timer |
| „Wie lange noch?“ | nennt die Restzeit aller Timer |

„Kochtimer“ statt „Timer“ lässt die eingebauten Timer von Home Assistant unberührt.

### Abschnitte und mehrere Gerichte

Eine eigene Zeile, die mit Doppelpunkt endet, etwa „Für die Soße:“, wird in Zutaten und Zubereitung zur Abschnittsüberschrift. Sie zählt nicht als Schritt, landet nicht auf der Einkaufsliste und erscheint im Kochmodus über den Schritten des Abschnitts.

Mit **🍲 +** kochst du ein weiteres Gericht gleichzeitig, etwa am Mealprep-Tag; heute geplante Gerichte stehen zuerst zur Wahl. Oben wechselst du zwischen den Gerichten, Timer gelten für alle. **AA** vergrößert die Schrift in drei Stufen, gemerkt pro Gerät.

Solange der Kochmodus offen ist, hält die Karte den Bildschirm wach, sofern der Browser das unterstützt (Screen Wake Lock, nur über HTTPS oder localhost). Welche Zutaten zu einem Schritt gehören, erkennt Essensplan am Namen im Schritttext. Zeitangaben im Text werden nicht umgerechnet.

Der Sensor **Essensplan Kochmodus** zeigt das aktive Gericht oder „aus“, mit Schritt, Portionen und Timern als Attribute, etwa um beim Kochen das Küchenlicht heller zu schalten.

Um von einer anderen Dashboard-Karte direkt das heutige Rezept zu öffnen, navigiere auf die Rezept-Unterseite, z. B. `/essensplan-plan/rezept?meal_date=2026-11-30&from=today`. Ohne `meal_date` zeigt sie das heutige Gericht, mit `meal_slot=1` das zweite Gericht des Tages.

## Mehrere Gerichte pro Tag

Unter **Einstellungen → Geräte & Dienste → Essensplan → Konfigurieren → Gerichte pro Tag** wählst du **1 bis 6**. Der Standard bleibt ein Gericht. Mit **2** kannst du zum Beispiel mittags einen Salat und abends ein Hauptgericht einplanen. Die Plätze heißen neutral „Gericht 1“, „Gericht 2“ usw. Unter **Namen der Gerichte** kannst du ihnen eigene Namen geben, durch Komma getrennt in der Reihenfolge der Plätze, z. B. „Mittag, Abend“ (höchstens 30 Zeichen pro Name). Ein leeres Feld stellt die neutralen Namen wieder her.

Jeder Platz im Wochenplan ist eine eigene Kachel mit Gericht, Portionen und Status. Ein Tipp auf ein Gericht öffnet ein Aktionsmenü: Rezept ansehen, Portionen und Mealprep ändern, anderes Rezept wählen, Reste einplanen, als gekocht markieren oder aus dem Plan entfernen. Das Häkchen rechts markiert ein Gericht direkt als gekocht. Freie Plätze dürfen leer bleiben; sie sind nur eine schmale Zeile mit **＋**, damit die Woche auf einen Blick passt. „Aus dem Plan entfernen“ entfernt nur das gewählte Gericht, sofort und mit **Rückgängig**. Alle geplanten Gerichte werden für die Einkaufsliste zusammengezählt, auch dasselbe Rezept an mehreren Plätzen oder Tagen. Tageskachel und Rezept-Links berücksichtigen den gewählten Platz.

Wenn du die Anzahl verringerst, bleiben zusätzlich belegte Plätze sichtbar, bearbeitbar und in der Einkaufsliste enthalten, bis du sie ausdrücklich leerst. Änderungen gelten sofort, es gibt keine ungespeicherten Entwürfe mehr. Wurde der Plan zwischenzeitlich anderswo geändert, meldet der geöffnete Dialog das; öffne ihn dann erneut.

Für **Mealprep** wähle beim Einplanen **Mehr Optionen** oder tippe im Wochenplan auf das Gericht und
wähle **Portionen und Mealprep ändern**. Beispiel: Für Montag 2 Portionen am Platz und **Insgesamt kochen: 6**
eintragen. **Reste einplanen** zeigt die übrigen 4 Portionen. Wähle im selben
Dialog Mittwoch und einen freien Platz, dann speichere beide Termine gemeinsam.
Du kannst den Restetermin auch offenlassen und später über **Vorbereitet**
eintragen. Die Zutaten zählen für 6 Portionen am Kochtag. Ein Kochtag
kann erst entfernt werden, wenn seine vorbereiteten Portionen gelöst sind.

## Einkaufsliste mit anderen Apps synchronisieren

Unter **Einstellungen → Geräte & Dienste → Essensplan → Konfigurieren** kannst du **Einkaufsliste synchronisieren** ein- oder ausschalten und eine Ziel-Einkaufsliste auswählen. Sie muss Hinzufügen, Ändern und Entfernen von Einträgen unterstützen. Beim Ausschalten bleiben die ausgewählte Liste und ihre Einträge erhalten; zum Fortsetzen reicht erneutes Einschalten. Bei einer neuen Einrichtung ist der Schalter aus. Bereits aktive Verbindungen aus Version 0.4.0 bleiben beim Update eingeschaltet.

Essensplan ergänzt dort seine offenen Zutaten. Abhaken und erneutes Öffnen werden in beide Richtungen abgeglichen. Mengen und benötigte Zutaten kommen weiterhin aus Rezepten und Wochenplan; zusätzliche Einkäufe in der Zielliste bleiben erhalten. Der Abgleich läuft nach Änderungen und spätestens beim nächsten erfolgreichen 30-Sekunden-Durchlauf.

Für **Apple Erinnerungen auf dem iPhone** wird eine normale HA-Liste mit der Erinnerungen-Synchronisation der Companion-App gekoppelt. Die generierte `todo.essensplan_einkaufsliste` darf dafür nicht direkt gekoppelt werden, da sie keine frei hinzugefügten Einträge unterstützt.

Die genaue Einrichtung, Wiederherstellung nach Verbindungsfehlern und die Grenzen des iPhone-Hintergrundabgleichs stehen unter [Einkaufslisten und Apple Erinnerungen](docs/shopping-sync.md). Dafür werden im Essensplan keine Apple-Zugangsdaten gespeichert.

### Automatisches Panel und eigene Dashboards

Das automatisch angelegte Panel öffnet den Wochenplan. Seine Navigation bietet Heute, Wochenplan, Rezepte und Einkauf. Bei einem Entladen oder Entfernen der Integration wird nur dieses automatisch erzeugte Panel entfernt. Benutzerdefinierte Dashboards und Rezeptdaten bleiben erhalten.

Die folgende Dashboard-Konfiguration ist eine optionale Alternative für angepasste Tablet-Ansichten.

## Die Tageskachel in deinem vorhandenen Tablet-Dashboard

```yaml
type: custom:essensplan-card
mode: today
title: Heute auf dem Tisch
detail_path: /essensplan-plan/rezept
week_path: /essensplan-plan/woche
```

Dazu das unten beschriebene eigene Dashboard mit URL `essensplan-plan` erstellen. Wenn du andere Dashboard-/View-Pfade verwendest, die beiden Pfade anpassen. Die ausgewählte Mahlzeit wird als `meal_date=YYYY-MM-DD` und ab dem zweiten Platz zusätzlich mit `meal_slot=1` usw. in der lokalen URL mitgegeben (Zählung ab 0).

Ein Link auf die Rezeptansicht mit zusätzlich `cook=1` öffnet gleich den Kochmodus, zum Beispiel `/essensplan-plan/rezept?from=today&cook=1` für das heutige Gericht. So kann ein Knopf im eigenen Dashboard direkt mit dem Kochen starten. Der Zusatz wird danach aus der Adresse entfernt; schließt du den Kochmodus, bleibt die Rezeptansicht offen.

Die Karte erscheint im warmen Essensplan-Design, hell oder dunkel wie das HA-Theme. Mit `design: ha` übernimmt sie stattdessen die Farben deines HA-Themes.

Ohne `detail_path` und `week_path` öffnet sich die jeweilige Ansicht direkt in derselben Karte. Die Navigation oben in der Karte erlaubt die Bedienung auch ohne langes Drücken. Ein eigener Essensplan-Editor im visuellen Karteneditor ist noch nicht enthalten; die Kartenkonfiguration erfolgt per YAML.

## Fertiges Dashboard

Optional: Erstelle unter **Einstellungen → Dashboards → Dashboard hinzufügen** ein leeres eigenes Dashboard, Titel „Essensplan“, URL **essensplan-plan**. Öffne dessen Rohkonfigurationseditor und setze den Inhalt von `dashboard.yaml` ein. Dadurch entsteht eine Ansicht „Essensplan“, in der die Karte selbst zwischen Heute, Woche, Rezepte und Einkauf wechselt. Wochenplan, Rezepte, Einkauf und Rezept bleiben als Unterseiten erhalten, damit bestehende Verknüpfungen wie `/essensplan-plan/woche` weiter funktionieren. Unterseiten erscheinen nicht als Tabs.

Das Beispiel ist eine vollständige Dashboard-Konfiguration. Nicht ungeprüft über die Rohkonfiguration deines bestehenden Haupt-Dashboards kopieren.

Der warme Verlauf mit Kräutermotiv wird im automatischen Panel bereits hinter
der Karte angezeigt. In einem bestehenden **eigenen Essensplan-Dashboard** lässt
er sich über die Dashboard-Einstellung **Hintergrund** oder im
Rohkonfigurationseditor ergänzen. Für den Rohkonfigurationseditor nur diesen
Abschnitt auf derselben Ebene wie `views:` ergänzen:

```yaml
background:
  image: /essensplan_static/dashboard-background.svg?v=0.6.3
  opacity: 100
  size: cover
```

Die Grafik wird lokal von der Integration ausgeliefert. Hat eine Ansicht einen
eigenen Hintergrund, hat dieser Vorrang. Die Glaskarten übernehmen weiterhin
die Farben des Home-Assistant-Themes.

Du kannst jede Ansicht auch einzeln nutzen:

```yaml
type: custom:essensplan-card
mode: week
```

Weitere Modi: `today`, `recipes`, `detail`, `shopping`.

Nur wenn du ausdrücklich echte Home-Assistant-Tabs zusätzlich zur Navigation der Karte
willst, kannst du die Karten über `view_paths` verbinden. Das ist nicht empfohlen,
weil dann zwei Navigationen sichtbar sind. Setze dieselben
Pfade in jeder Essensplan-Karte des Dashboards:

```yaml
view_paths:
  today: /essensplan-plan/heute
  week: /essensplan-plan/woche
  detail: /essensplan-plan/rezept
  recipes: /essensplan-plan/rezepte
  shopping: /essensplan-plan/einkauf
```

Damit wechselt auch die ausgewählte Ansicht oben im Dashboard. Einzelkarten
ohne diese Pfade wechseln weiterhin innerhalb der Karte. Bestehende
`detail_path`- und `week_path`-Angaben werden weiter unterstützt.

## Erstes Rezept und erster Wochenplan

1. Öffne „Rezepte“ und drücke „+ Rezept“.
2. Trage Name und Grundportionen ein. Zutaten, Zubereitung, Dauer und Bild kannst du sofort oder später ergänzen.
3. Speichere das Rezept. Unter „Woche“ einen freien Platz antippen und das Rezept antippen – fertig. Die Anzahl der Plätze ist in den Integrationseinstellungen wählbar.
4. Die Einkaufsliste zeigt die aktuelle Woche und wird bei jeder Änderung neu berechnet. Mit den Pfeilen in der Einkaufsliste wählst du eine spätere Woche, zum Beispiel wenn du am Wochenende für die nächste Woche einkaufst. Einplanen stellt sie nicht um.
5. Ein Gericht antippen und „Aus dem Plan entfernen“ wählen entfernt nur das Gericht dieses Platzes.
6. Tageskachel antippen: Zutaten und Zubereitung, mit Zurück-Button. **👩‍🍳 Kochen** auf der Kachel öffnet gleich den Kochmodus. Ist heute noch nichts geplant, öffnet sie die Rezeptauswahl.

### Beispiel: Hähnchen-Kokos-Curry, Grundrezept für 4 Portionen

Beispiele für einzelne Zutatenzeilen:

| Zutat | Menge | Einheit |
| --- | --- | --- |
| Hähnchenbrust | 500 | g |
| Kokosmilch | 400 | ml |
| Paprika | 2 | Stück |

Zubereitungsfeld, ein Schritt pro Zeile:

```text
Hähnchen in mundgerechte Stücke schneiden. Paprika würfeln und Frühlingszwiebeln in Ringe schneiden.
Öl in einer großen Pfanne erhitzen und Hähnchen anbraten.
Currypaste und Paprika kurz mitbraten, dann Kokosmilch zugeben.
Sanft köcheln lassen, bis das Hähnchen durchgegart und die Paprika nach Wunsch weich ist. Frühlingszwiebeln zugeben und abschmecken.
```

Im Rezepteditor hat jede Zutat eine eigene Zeile mit Name, Menge und Einheit. Menge und Einheit werden für die Einkaufsliste verwendet. Dezimalzeichen: Komma oder Punkt. Erlaubte Einheiten: `g`, `kg`, `ml`, `l`, `Stück`, `EL`, `TL`, `Prise`, `Bund`, `Dose` oder leer. Mengen lassen sich auch später gesammelt unter **Mengen & Nährwerte** nachtragen.

Ist die Menge unbekannt, gib nur den Zutatennamen ein und lasse Menge und Einheit leer.
Das Rezept zeigt dann nur den Zutatennamen. Beim Einplanen erscheint
„Paprika (Menge offen)“ auf der Einkaufsliste.

Ein Rezeptbild kann direkt im Editor mit **Bild auswählen** hinzugefügt werden. Die Vorschau erscheint sofort; hochgeladen wird es erst mit **Rezept speichern**. **Bild entfernen** entfernt die Bildzuordnung beim nächsten Speichern. Abbrechen verwirft eine neu ausgewählte Datei ohne Upload. Vorhandene `/local/`-Bilder bleiben beim Bearbeiten erhalten.

Unterstützt werden JPEG, PNG, WebP und GIF bis 20 MB. Das Bild wird im Browser auf höchstens 1600 Pixel Kantenlänge verkleinert und als JPEG ohne ursprüngliche Dateimetadaten an die native, angemeldete HA-Bildverwaltung gesendet. Transparente Bereiche werden weiß, bei GIF wird ein Einzelbild verwendet. HEIC-Dateien gegebenenfalls vorher als JPEG exportieren. Die Bildverwaltung ist eine Abhängigkeit der Integration; kein eigener Upload-Server und kein manuell eingetragener Bildpfad sind nötig.

Wie andere native HA-Bilder ist ein hochgeladenes Rezeptbild über seine zufällige Bildadresse ohne zusätzliche Anmeldung abrufbar. Beim Ersetzen oder Entfernen einer Zuordnung wird die alte Bilddatei nicht automatisch aus der HA-Bildverwaltung gelöscht, da sie in anderen Rezepten oder Dashboards verwendet werden könnte.

## Regeln der Einkaufsliste

- Namen werden ohne Groß-/Kleinschreibung und mit Unicode-Normalisierung verglichen. „Paprika“ und „paprika“ passen zusammen, „rote Paprika“ und „Paprika“ bleiben getrennt.
- `kg` und `g` werden zu Gramm, `l` und `ml` zu Millilitern umgerechnet. EL, TL, Stück, Bund usw. bleiben getrennt. Die Gewichte pro Einheit aus dem Nährwertmodul werden für die Einkaufsliste nicht verwendet; sie schätzt keine Stückgewichte oder Dosenfüllmengen.
- Mengen werden anhand von geplanten Portionen / Grundportionen skaliert und mit maximal drei Nachkommastellen angezeigt.
- Zutaten ohne Mengenangabe erscheinen pro Zutat und Einkaufswoche einmal als „Menge offen“. Sie bleiben von bezifferten Mengen derselben Zutat getrennt.
- Über **Menge ergänzen** kannst du im Essensplan die offene Menge für diese Einkaufswoche eintragen. Das Rezept bleibt unverändert. Eine leere Menge setzt den Eintrag zurück.
- Unveränderte Positionen derselben Einkaufswoche behalten ihren Haken. Ändert sich die Gesamtmenge, wird die Position erneut offen.
- Haken gehören zu ihrer Woche. Wechselst du die Einkaufswoche und wieder zurück, sind sie noch da, solange in der Woche Gerichte geplant sind.
- Die Einkaufswoche wechselt nur über die Pfeile in der Einkaufsliste oder **Einkaufsliste für diese Woche anzeigen** im Wochenplan, nie durch Einplanen. Eine gewählte Woche bleibt, bis sie vorbei ist; danach zeigt die Liste von selbst die aktuelle Woche.
- Die Liste enthält alle geplanten Tage der gewählten Woche, auch bereits vergangene Tage. Es wird nicht aus einer Vorratsliste abgezogen.
- In der Karte ist die Liste nach Supermarkt-Abteilungen sortiert (Obst & Gemüse, Brot & Backwaren, Fleisch & Fisch, Kühlregal, Nudeln/Reis/Vorrat, Konserven & Soßen, Gewürze & Öl, Tiefkühl, Sonstiges). Die Abteilung ergibt sich aus dem Zutatennamen, bei zugeordneten Lebensmitteln ersatzweise aus dem Bundeslebensmittelschlüssel. Abgehakte Einträge stehen zusammengeklappt unter **Erledigt**. Die HA-To-do-Liste und synchronisierte Listen behalten ihre eigene Reihenfolge.
- Die generierte Liste erlaubt nur Abhaken, keine freie Bearbeitung von Text, Menge oder Reihenfolge. Zusätzliche Einträge entstehen nur über **Fehlt** im Kochmodus; sie gehören zur Einkaufswoche, in der sie angelegt wurden. Weitere Haushaltsartikel in einer separaten Einkaufsliste führen.
- Abschnittsüberschriften wie „Für die Soße:“ erscheinen nicht auf der Liste.

### Native Home-Assistant-Karte

Die Integration legt zusätzlich eine To-do-Entität an. Ihr Standardname ist normalerweise `todo.essensplan_einkaufsliste`; den tatsächlichen Namen unter **Einstellungen → Geräte & Dienste → Entitäten** prüfen.

```yaml
type: todo-list
entity: todo.essensplan_einkaufsliste
title: Einkauf für den Essensplan
```

Der Tagesgericht-Sensor heißt normalerweise `sensor.essensplan_heute`. Sein Zustand enthält die Namen aller Tagesgerichte. Das Attribut `meals` enthält pro geplantem Gericht `slot` (ab 0), `recipe_id`, `name` und `servings`; `meals_per_day` gibt die Einstellung an. Die bisherigen Attribute `recipe_id` und `servings` beziehen sich weiter auf das erste belegte Gericht. Umbenannte bzw. schon vergebene Entitäts-IDs können abweichen. Die eigene Karte findet den zugehörigen Sensor anhand seiner Attribute.

## Daten, Backup und Berechtigungen

Rezepte, Plan und Einkaufsstatus liegen im HA-Konfigurationsordner unter `.storage/essensplan`, laufende Kochsitzungen und Timer unter `.storage/essensplan.cooking`. Vollständige HA-Backups mit dem Konfigurationsordner verwenden. Die Datei nicht im laufenden Betrieb von Hand bearbeiten. Ein Entfernen und erneutes Hinzufügen der Integration löscht die Rezeptdatei nicht absichtlich.

Alle angemeldeten HA-Nutzer können diese gemeinsame Haushaltssammlung über die API lesen und bearbeiten. Eine ausgeblendete Dashboard-Schaltfläche ist keine Berechtigungssperre. Keine eigenen Tokens, externen Benutzerkonten oder externen Rezeptdienste erforderlich; nur das Eintragen bei Open Food Facts nutzt optional ein eigenes Konto dort.

Die Karte lädt Daten über die angemeldete HA-WebSocket-Verbindung. Home Assistant meldet jede Änderung und den Tageswechsel an alle geöffneten Karten, die dann neu laden; ein Abruf alle zehn Minuten dient nur als Rückfall. Die umfangreiche Zutatenliste des Nährwertmoduls wird erst geladen, wenn ein Nährwert-Dialog geöffnet wird. Während der Rezeptbearbeitung wird der ungespeicherte Text nicht durch Hintergrundabrufe ersetzt; ein inzwischen geänderter Datenstand verhindert das Überschreiben beim Speichern. Dann abbrechen, Daten neu öffnen und Änderungen übernehmen.

Die Dateien der Karte liegen unter einer Adresse mit der Versionsnummer (`/essensplan_static/<Version>/…`). Nach einem Update lädt der Browser so alle Teile neu, statt alte aus dem Zwischenspeicher mit neuen zu mischen. Eine vorhandene Dashboard-Ressource der Karte stellt die Integration beim Start selbst auf die neue Adresse um.

## Grenzen und nächste sinnvolle Erweiterungen

Noch nicht enthalten: Drag & Drop, eigene Abteilungen oder Reihenfolgen für die Einkaufsliste, Import von Rezept-Webseiten, Vorratsverwaltung, automatische Synonym-Erkennung und individuelle Nutzerrechte. Im Zubereitungstext werden nur Mengen mit Einheit (g, kg, ml, l, EL, TL, Becher, Dose, Prise) umgerechnet, nicht Stückzahlen wie „2 Eier“.

Das Layout reagiert auf schmale Displays. Ein vollständiger Wochenplan oder langes Rezept kann scrollen; die Tageskachel ist die kompakte Variante für dein Tablet-Dashboard. Offene Fenster wie die Rezeptwahl scrollen für sich, die Seite dahinter bleibt so lange stehen. 

## Entwicklungsprüfungen

```sh
python -m unittest discover -s tests -v
node --test tests/frontend-unit.cjs tests/image-upload-unit.cjs tests/panel-unit.cjs tests/cook-unit.cjs tests/plan-unit.cjs tests/ocr-unit.cjs
node --check custom_components/essensplan/frontend/essensplan-card.js
node --check custom_components/essensplan/frontend/card/*.mjs
```

Die Laufzeittests `tests/ha_runtime_*.py` starten die Integration in einem echten Home Assistant mit temporärem Konfigurationsordner (Frontend-Registrierung, Einkaufslisten-Abgleich, Optionen, WebSocket-Befehle). Sie brauchen Python 3.14 und `pip install homeassistant`, Aufruf z. B. mit `python tests/ha_runtime_websocket.py custom_components/essensplan`. GitHub Actions führt sie gegen die älteste unterstützte (laut `hacs.json`) und die aktuelle Home-Assistant-Version aus.

Die Karte besteht aus `frontend/essensplan-card.js` (Laden, Navigation, Darstellung) und den Modulen unter `frontend/card/` (Plan, Rezepte, Rezepteditor, Kochmodus, Nährwerte, Einkauf, Styles, Hilfsfunktionen). Es gibt keinen Build-Schritt; Home Assistant lädt die Module direkt.

`tests/frontend.cjs` führt die Browser-Tests über Playwright mit simulierter HA-WebSocket-Grenze aus. Jedes Szenario unter `tests/browser/` (z. B. `week`, `shopping`, `cooking`) startet auf einer frischen Seite mit denselben Grunddaten aus `tests/browser/harness.cjs`. Ein Fehler betrifft so nur einen Bereich. Er benötigt Playwright und dessen Chromium. Im Codex-Runtime kann er `CODEX_PRIMARY_RUNTIME_NODE_MODULES` verwenden, andernfalls löst er Playwright aus lokal installierten Node-Modulen auf. Ausführen mit `node tests/frontend.cjs`, einzelne Szenarien mit z. B. `node tests/frontend.cjs week shopping`.

Zum Bauen des Installationsarchivs: `python tools/build_release.py`.

### Mithelfen

Fehler und Vorschläge bitte über [GitHub Issues](https://github.com/mr-wafflez/ha-essensplan-public/issues) melden. Hinweise zu Tests und vertraulichen Daten stehen in [CONTRIBUTING.md](CONTRIBUTING.md).

Essensplan steht unter [Apache 2.0](LICENSE). Hinweise zu mitgelieferter Software stehen in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Technische Grundlagen

- [Eigene Dashboard-Karten](https://developers.home-assistant.io/docs/frontend/custom-ui/custom-card/)
- [WebSocket-Erweiterungen](https://developers.home-assistant.io/docs/frontend/extending/websocket-api/)
- [To-do-Entitäten](https://developers.home-assistant.io/docs/core/entity/todo/)
- [Config Flow](https://developers.home-assistant.io/docs/core/integration/config_flow/)

## Automatisierter Paketbau

GitHub Actions führt auf Pull Requests, auf `main` und bei `v*`-Tags die Tests aus und hinterlegt das ZIP als Workflow-Artefakt. Bei Tags prüft der Build die Übereinstimmung mit der Manifestversion. Nach einem erfolgreichen Lauf auf `main` legt der Workflow Tag und Release `v<Version>` mit dem ZIP und den Notizen aus dem Changelog an, sofern es für die Version aus `manifest.json` noch kein Release gibt. Ein Merge mit neuer Version erzeugt so automatisch das Release, das der Marketplace als Update anbietet.
