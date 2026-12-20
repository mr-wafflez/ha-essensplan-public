# Änderungen

## 0.26.2

- **Screenshot-Import, Liter:** Liest die Texterkennung bei Flüssigkeiten das „l“ als Ziffer oder großes I („11 Gemüsebrühe“, „0,51 Milch“, „1 I Fond“), macht die Vorschau daraus „1 l Gemüsebrühe“, „0,5 l Milch“ usw. und markiert die Zeile mit **Bitte prüfen**. Andere Zutaten wie „11 Eier“ bleiben unverändert.

Dazu Aufräumen ohne sichtbare Änderung an Bedienung oder Daten (0.26.1 wurde nicht einzeln veröffentlicht):

- **Rezeptfenster:** Rezeptdetails und das Formular zum Einplanen sind getrennte Fenster im Code; der Kochmodus startet immer mit ausdrücklich übergebenem Rezept, Portionen und (falls eingeplant) Platz statt mit zwischengespeicherten Werten.
- **Rezepteditor und Zutatenpanel:** Der Editor liegt im eigenen Modul `card/editor.mjs`. Editor und Zutatenpanel sind in kleinere Teile zerlegt (Zutatenzeilen, Screenshot-Import, Bild, Speichern bzw. Trefferliste, Suche, Produktabruf, Barcode-Scan, Open-Food-Facts-Eintrag).
- **Klicks:** Alle Knöpfe der Ansicht (auch Heute-Kacheln, Tag-Filter, Favoriten und Koch-Banner) laufen über den einen zentralen Klick-Listener; Dialoge binden ihre Knöpfe weiterhin selbst.
- **README-Bilder:** `tools/readme_screenshots.py` verwendet feste Schriften aus `tools/fonts/` und schaltet Übergangseffekte beim Aufnehmen ab, damit die Bilder nicht von den Schriften des Rechners oder vom Zeitpunkt abhängen. Die Bilder sind neu erzeugt; die Karte erscheint darin in der runden Schrift, die sie auf Apple-Geräten zeigt.
- **Browser-Test:** `tests/frontend.cjs` führt neun unabhängige Szenarien unter `tests/browser/` aus, jedes mit frischer Seite. Einzelne Szenarien lassen sich gezielt starten, z. B. `node tests/frontend.cjs week shopping`.

## 0.26.0

- **Kochmodus aus der Rezeptliste:** In den Rezeptdetails unter **Rezepte** gibt es neben **Einplanen** jetzt **👩‍🍳 Kochmodus**. Er startet mit den Grundportionen des Rezepts, auch für Rezepte, die nicht eingeplant sind. Nach dem Schließen bist du wieder in der Rezeptliste.

## 0.25.1

- **Rezeptwahl auf dem Handy:** Wischen in einem offenen Fenster (z. B. der Rezeptwahl) scrollt jetzt das Fenster und nicht mehr den Wochenplan dahinter. Auf dem Handy scrollt das ganze Fenster, damit mehr Rezepte Platz haben; die Kopfzeile mit ✕ bleibt oben stehen. Solange ein Fenster offen ist, bleibt die Seite dahinter stehen.

## 0.25.0

- **Einkaufsliste nach Abteilungen:** Die Einträge sind nach Supermarkt-Abteilungen sortiert (Obst & Gemüse, Brot & Backwaren, Fleisch & Fisch, Kühlregal, Nudeln/Reis/Vorrat, Konserven & Soßen, Gewürze & Öl, Tiefkühl, Sonstiges). Abgehakte Einträge wandern zusammengeklappt unter **Erledigt** ans Ende.
- **Kompakter Wochenplan:** Freie Plätze sind nur noch eine schmale Zeile mit **＋**, damit die Woche auf einen Blick passt.
- **Kochen direkt aus „Heute“:** Jede Heute-Kachel hat einen Knopf **👩‍🍳 Kochen**, der gleich den Kochmodus öffnet. Ohne Bild ist die Kachel niedriger. Das lange Drücken auf eine Kachel (öffnete den Wochenplan) entfällt; der Wochenplan ist über die Navigation erreichbar.
- **Namen für die Gerichte:** In den Optionen der Integration kannst du den Plätzen eines Tages Namen geben, z. B. „Mittag, Abend“. Sie erscheinen statt „Gericht 1“ und „Gericht 2“ überall in der Karte.
- **Zutatenkatalog:** Der Knopf und Dialog „Zutaten & Nährwerte“ in der Rezeptansicht heißen jetzt **Zutatenkatalog**.

## 0.24.0

- **Vorschläge für die Woche:** Im Wochenplan füllt **✨ Vorschläge für freie Plätze** die freien Plätze ab heute. Länger nicht gekochte Gerichte und Favoriten kommen zuerst, unter der Woche eher schnelle. Jeden Vorschlag kannst du abwählen oder tauschen; eingeplant wird in einem Schritt.
- **Rückgängig statt Rückfrage:** Ein Gericht aus dem Plan entfernen und ein Rezept löschen geht sofort. Danach steht unten 10 Sekunden lang **Rückgängig** bereit, ebenso nach dem Einplanen von Vorschlägen.
- **Schlankere Rezeptkarten:** Die Karten zeigen nur noch Bild, Name, Dauer und Tags. **Bearbeiten** und **Mengen & Nährwerte** sind in den Rezeptdetails, die der Name oder das Buchsymbol öffnet. **Rezept löschen** gibt es nur noch im Editor.
- **Rezeptwahl:** Chips für **★ Favoriten**, **⏱ bis 30 Min.** und **🌱 vegetarisch**, Sortierung nach Favoriten, **Lange nicht gekocht**, **Zuletzt gekocht** oder A–Z. Jede Kachel zeigt Dauer und wann zuletzt gekocht. Die Auswahl bleibt bis zum Neuladen.

## 0.23.0

Die Karte ist intern einfacher aufgebaut; die Bedienung bleibt gleich:

- Alle Dialoge (Rezept, Einplanen, Gericht, Menge, Zutaten, Mengen & Nährwerte, Kochmodus) öffnen und schließen auf dieselbe Weise. Nach dem Schließen landet der Fokus wieder auf dem Knopf, der den Dialog geöffnet hat. Mit nicht gespeicherten Zuordnungen fragt der Zutaten-Dialog nach, bevor er schließt, auch bei Escape.
- Die Einheitenauswahl in der Einkaufsliste zeigt dieselben Bezeichnungen wie im Rezept-Editor (z. B. „Stück“, „EL“).
- Intern: ein einziger Klick-Listener statt neuer Klick-Handler bei jedem Neuzeichnen; Einheiten und Ansichten sind nur noch an einer Stelle festgelegt.

## 0.22.1

Aufgeräumt und schneller, ohne sichtbare Änderung in der Bedienung:

- **Weniger Rechenarbeit in Home Assistant:** Der Abgleich mit einer externen Einkaufsliste, die Einkaufslisten-Entität und der Sensor „Essensplan Heute“ berechnen nur noch, was sie brauchen, statt bei jedem Aufruf alle Nährwerte und Tags. Nährwerte und automatische Tags werden einmal pro Datenstand berechnet.
- Häkchen vergangener Einkaufswochen werden nicht mehr bei jeder Änderung mitgeprüft; sie werden ohnehin nicht mehr angezeigt. Häkchen der aktuellen und späterer Wochen bleiben wie bisher.
- Die Karte lädt nach einer Änderung nur noch einmal neu.
- Die Dateien der Karte liegen unter einer Adresse mit Versionsnummer; nach einem Update kommen alle Teile garantiert aus derselben Version. Bestehende Dashboard-Ressourcen werden automatisch umgestellt.
- Intern: Änderungen am Datenbestand sind je eine eigene Funktion, doppelte Prüfungen (Zahlen, Abschnittsüberschriften, Zubereitungsdauer) und die Anfragen an Open Food Facts sind zusammengefasst.

## 0.22.0

- **Einkaufswoche springt nicht mehr um:** Einplanen ändert die Woche der Einkaufsliste nicht mehr, auch nicht in einer synchronisierten Liste wie Apple Erinnerungen. Die Woche wählst du mit den neuen Pfeilen in der Einkaufsliste. Eine gewählte Woche bleibt, bis sie vorbei ist; danach zeigt die Liste von selbst die aktuelle Woche.
- Rezeptwahl und Tagesauswahl auf dem Handy: Abstand zu Notch und Home-Leiste, **✕** oben zum Schließen. Überschrift, Suche und Filter bleiben stehen, nur die Rezepte scrollen. Kein blauer Fokusrahmen mehr um die Überschrift.

## 0.21.0

- **Einplanen mit zwei Tipps:** Freien Platz antippen, dann das Rezept. Das Formular mit Datum, Platz und Portionen entfällt; geplant wird mit den Grundportionen des Rezepts. Portionen und Mealprep bleiben über einen Tipp auf das Gericht erreichbar.
- Die Rezeptwahl zeigt Bildkacheln mit Favoriten zuerst. Auf dem Handy öffnet sich die Tastatur erst beim Tippen ins Suchfeld.
- Aus der Rezeptliste: Kalendersymbol, dann einen der nächsten 14 Tage antippen. Der nächste freie Platz wird verwendet; das volle Formular liegt unter **Mehr Optionen**.
- **Behoben:** Das Einplanen einer anderen Woche löschte die Häkchen der aktuellen Einkaufswoche. Häkchen bleiben jetzt für jede Woche mit geplanten Gerichten erhalten.

## 0.20.1

- Assist: „Wie viel … brauche ich?“ sagt bei einer Zutat ohne Mengenangabe jetzt „Für … steht im Rezept keine Menge.“ statt nur den Namen.
- Die Sammeländerung `set_tags` kann zusätzlich die Zubereitungsdauer (`minutes`) vieler Rezepte auf einmal setzen oder entfernen.

## 0.20.0

- **Kochmodus in Home Assistant:** Schritt, Häkchen, Portionen und eigene Mengen liegen in Home Assistant. Nach einem Neuladen geht es an derselben Stelle weiter, und alle Geräte zeigen denselben Schritt. **✕** pausiert nur; **Weiter kochen** in der Karte führt zurück.
- **Timer:** Zeiten aus dem Schritttext („15 Minuten köcheln“) starten mit einem Tipp; eigene Timer über **⏱ +**. Sie laufen in Home Assistant weiter, klingeln im Kochmodus und lösen das Ereignis `essensplan_timer_finished` aus. Benachrichtigungsdienste sind optional in den Integrationsoptionen wählbar.
- **Sprachsteuerung mit Assist:** „Nächster Schritt“, „Schritt wiederholen“, „Wie viel Hackfleisch brauche ich?“, „Schritt-Timer starten“, „Kochtimer zehn Minuten“, „Wie lange noch?“.
- **Sensor „Essensplan Kochmodus“** mit aktivem Gericht, Schritt und Timern für eigene Automationen.
- **Fehlt:** Beim Bereitlegen setzt **Fehlt** die Zutat mit Menge auf die Einkaufsliste dieser Woche.
- **Fertig-Dialog:** Bewertung, Notiz fürs nächste Mal (erscheint beim nächsten Kochen), Foto als Rezeptbild, als gekocht markieren, Reste einplanen.
- **Abschnitte:** Zeilen wie „Für die Soße:“ gliedern Zutaten und Zubereitung; sie zählen nicht als Schritt und nicht für Einkauf oder Nährwerte.
- **Mengen im Zubereitungstext** rechnen mit den Portionen mit (markiert).
- **Tablet quer** mit Schritt und Zutaten nebeneinander; Schriftgröße in drei Stufen; **mehrere Gerichte gleichzeitig** mit Umschalter.
- **Neues Design:** warme Farben, große Rezeptbilder, das heutige Gericht als Bildkarte, Vorschaubilder im Wochenplan, Favorit-Stern auf dem Bild; hell und dunkel passend zum HA-Theme. `design: ha` in der Kartenkonfiguration behält die Farben des HA-Themes.

## 0.19.2

- **Kochmodus per Link:** `cook=1` in der Adresse der Rezeptansicht (z. B. `/essensplan-plan/rezept?from=today&cook=1`) öffnet den Kochmodus direkt, etwa von einem Knopf im Tablet-Dashboard.
- **Kochmodus:** In den Rezeptdetails öffnet **👩‍🍳 Kochmodus** eine bildschirmfüllende Ansicht. Zuerst die Zutaten zum Abhaken, dann ein Zubereitungsschritt pro Bildschirm in großer Schrift mit den Zutaten, die im Schritt vorkommen. Weiter per Knopf, Wischen oder Pfeiltaste; **Fertig** markiert ein geplantes Gericht als gekocht. Der Bildschirm bleibt beim Kochen an (Screen Wake Lock).
- **Portionen anpassen:** In Rezeptdetails und Kochmodus rechnen **−**/**+** die Zutatenmengen für die gewünschten Portionen um, ohne Plan oder Einkaufsliste zu ändern.
- **Vorhandene Menge eintragen:** Im Kochmodus die Menge einer Zutat antippen und eintragen, wie viel da ist. **Rest anpassen** rechnet alle Zutaten im selben Verhältnis um, **Nur diese Zutat** ändert nur diese eine Menge. Rezept, Plan und Einkaufsliste bleiben unverändert.
- Hintergrund-Aktualisierungen schließen den Kochmodus nicht.

## 0.18.0

- **Kategorien und Tags:** Jedes Rezept kann eine Kategorie aus einer festen Liste und bis zu 12 freie Tags haben. Im Editor stehen schon verwendete Tags zum Antippen bereit.
- Automatische Tags **schnell** (bis 30 Minuten) und **vegetarisch** (keine Fleisch-, Wurst- oder Fischzutat) werden berechnet, nicht gespeichert.
- Rezeptkarten und Rezeptdetails zeigen die Tags als Chips. Über der Rezeptliste filtern Chips nach Kategorie und Tags; die Suche findet auch Tags. Die Rezeptwahl im Wochenplan filtert ebenfalls nach Kategorie oder Tag.
- Neue Änderung `set_tags` setzt Kategorie und Tags für viele Rezepte auf einmal.

## 0.17.0

- **Bei Open Food Facts eintragen:** Findet das Nachschlagen eines Barcodes kein Produkt mit Nährwerten, kannst du Name, Marke, Packungsgröße und die vier Werte pro 100 g von der Packung eintragen, optional mit Foto der Nährwerttabelle. Das Produkt ist danach sofort ausgewählt.
- Dafür ein eigenes Open-Food-Facts-Konto in den Integrationsoptionen hinterlegen (Benutzername, nicht E-Mail). Ohne Konto bleibt die Funktion ausgeblendet. Der Testserver von Open Food Facts ist wählbar.
- Vorhandene Nährwerte und Produktnamen werden nicht überschrieben; Produkte mit Angaben pro Portion lehnt Essensplan ab. Eintragen erst nach ausdrücklicher Bestätigung.

## 0.16.1

- Suche: „Zwiebel, rot“ und „Zwiebel rot“ finden wie „rote Zwiebel“ die Speisezwiebel statt „Weintraube rot“. Bei der Schreibweise mit Komma gilt der Teil davor als Hauptwort; Farb- und Eigenschaftswörter wie „rot“ oder „frisch“ suchen nicht mehr allein.
- Nennt die Suche eine Sorte, rückt der passende Vorschlag nach vorn, z. B. „Paprika, gelb“ → „Gemüsepaprika gelb, roh“ und „Tomaten, passiert“ → „Tomaten passiert/Tomatenpüree“.
- `AGENTS.md` beschreibt die Arbeitsweise im Repository.

## 0.16.0

- Schneller und sparsamer: Home Assistant meldet Änderungen und den Tageswechsel an die geöffneten Karten, statt dass jede Karte jede Minute den ganzen Datenstand abruft. Ein Abruf ist bei 82 Rezepten rund 82 KB statt 190 KB groß; die Zutatenliste lädt erst mit den Nährwert-Dialogen.
- Die Karte ist in Module aufgeteilt (Plan, Rezepte, Nährwerte, Einkauf, Styles, Hilfsfunktionen). Für die Bedienung ändert sich nichts.
- GitHub Actions testet die Integration zusätzlich in einem echten Home Assistant (älteste unterstützte und aktuelle Version), bevor ein Release entsteht.

## 0.15.0

- Eine Suche statt zwei: **Suchen** zeigt Lebensmittel aus dem Bundeslebensmittelschlüssel und Supermarktprodukte von Open Food Facts in einer Liste, jeweils mit kcal pro 100 g.
- **Scannen** steht direkt neben der Suche: Kamera öffnen, Barcode erkennen, Produkt wird sofort nachgeschlagen und ausgewählt. Ohne Live-Kamera öffnet derselbe Knopf die Fotoaufnahme.
- Barcode-Nummer von Hand und eigene Werte liegen unter **Weitere Optionen**.
- Gewicht pro Einheit fragt nur noch nach den Einheiten, die in den Rezepten vorkommen; bei ml/l die Dichte.

## 0.14.2

- Mengen & Nährwerte: Vollständige Zutaten färben nur noch den Status grün, nicht mehr die ganze Zeile.
- Neue Abbildungen in der README für Wochenplan, Rezeptwahl, Aktionsmenü, Zutatenliste, Mengen-Tabelle und Screenshot-Import; `tools/readme_screenshots.py` erzeugt sie reproduzierbar aus Testrezepten.

## 0.14.1

- **Produkte suchen**: Supermarktprodukte bei Open Food Facts per Suchbegriff finden (nur in Deutschland verkaufte Produkte mit vollständigen Nährwerten). Gesendet wird nur der Suchbegriff; die Auswahl läuft über den geprüften Barcode-Abruf.
- „Hackfleisch“ und „gemischtes Hack“ schlagen jetzt „Rind/Schwein, Hackfleisch gemischt, roh“ vor; Rinder- und Schweinehack werden erkannt.
- Produktwerte von Open Food Facts werden auf zwei Nachkommastellen gerundet.

## 0.14.0

- Neue Zutatenliste **Zutaten & Nährwerte**: Jede Zutat wird einmal zugeordnet und gilt in allen Rezepten. Häufige Zutaten stehen oben, offene Zutaten zeigen einen Vorschlag zum Übernehmen. Alle Vorschläge lassen sich gesammelt übernehmen und prüfen.
- **Mengen & Nährwerte** ersetzt „Nährwerte zuordnen“: kompakte Tabelle mit Menge und Einheit pro Zutat und dem jeweiligen Status (Menge fehlt, nicht zugeordnet, Gewicht fehlt). Ein Speichern übernimmt Mengen und Zuordnungen gemeinsam.
- Gewicht pro Stück, EL, TL, Bund, Dose und Prise sowie die Dichte für ml pro Zutat, mit Startwerten für häufige Zutaten. Mengen ohne Einheit zählen als Stück.
- Bessere BLS-Vorschläge: rohe Grundzutaten vor Fertiggerichten („Zwiebel“ → „Speisezwiebel roh“), Wortformen und zusammengesetzte Wörter, Mengenangaben im Namen werden ignoriert.
- Gewürze, Salz, Pfeffer und Wasser zählen standardmäßig nicht für die Nährwerte.
- Barcode und eigene Werte liegen unter „Eigene Werte oder Barcode“ an der jeweiligen Zutat.

## 0.13.0

- Eine einzige Navigation oben in der Karte (Heute, Woche, Rezepte, Einkauf) auf allen Ansichten, auch auf der Tageskachel. Die doppelten Schaltflächen unter der Tageskachel entfallen.
- Rezeptdetails haben einen Zurück-Button und führen zur Ausgangsansicht zurück. Die Herkunft steht als `from` in der Adresse und bleibt dadurch bei Dashboard-Pfaden erhalten.
- Wochenplan als Tageskacheln statt Formularen: Gericht, Portionen und Status auf einen Blick, Häkchen für „gekocht“ direkt an der Kachel.
- Ein Tipp auf ein Gericht öffnet ein Aktionsmenü (ansehen, Portionen und Mealprep ändern, anderes Rezept, Reste, gekocht, entfernen). Ein Tipp auf einen freien Platz öffnet die Rezeptwahl. Alle Änderungen gelten sofort, ungespeicherte Entwürfe entfallen. Entfernen fragt einmal nach.
- Eine leere Tageskachel öffnet direkt die Rezeptwahl für heute.
- `dashboard.yaml` enthält nur noch eine sichtbare Ansicht. Die übrigen Pfade bleiben als Unterseiten für bestehende Verknüpfungen.

## 0.12.1

- Kamera direkt beim Antippen anfordern und bei fehlender Live-Kamera auf Fotoaufnahme wechseln.

## 0.12.0

- Barcode-Scan per Kamera oder Foto direkt in der Nährwertzuordnung.
- Markenprodukte über Open Food Facts abrufen, lokal speichern und erneut verwenden.

## 0.11.0

- Lokale BLS-Vorschläge für Rezeptzutaten und manuelle Nährwerte.
- Kalorien und Makros pro Gericht und Portion mit Kennzeichnung fehlender Werte.

## 0.10.0

- Grundlage für das optionale Nährwertmodul im Home-Assistant-Optionsdialog.

## 0.9.0

- Lokaler Rezeptimport aus bis zu drei sortierbaren Screenshots.
- Getrennte Korrekturansichten für Zutaten und Zubereitung mit Bildausschnitten.
- Fortsetzungen und identische Überlappungen zusammenführen. Zutaten und Schritte separat oder gemeinsam ergänzen.

## 0.8.0

- Rezeptwahl direkt in freien Wochenplanplätzen mit Suche, Favoriten und Kochverlauf.
- Mealprep zeigt freie Restportionen, bietet einen direkten Einplanungsdialog und unterscheidet geplante von vorbereiteten Resten.
- Lokale Screenshot-Prüfung mit Bildausschnitt und Hinweisen für unsichere Zutatenzeilen.
- GitHub Actions prüft und baut das Installations-ZIP. Die README zeigt drei Beispiele.

## 0.7.2

- Die Kartennavigation kann zwischen echten Home-Assistant-Tabs wechseln.

## 0.7.1

- Kochtag und Restetermin direkt im selben Dialog einplanen und gemeinsam speichern.

## 0.7.0

- Suche nach Rezepten und Zutaten sowie Favoritenfilter.
- Lokaler Screenshot-Import ergänzt vorhandene Rezepte ohne Dubletten.
- Mealprep: Kochmengen und vorbereitete Portionen verknüpfen.
- Offene Einkaufsmengen pro Woche ergänzen.

## 0.6.8

- Screenshot-Import erkennt Zutatenüberschriften mit Symbolen, benannte Gruppen und zusammengefasste Zutaten mit eigenen Mengen.

## 0.6.7

- Screenshot-Import auf Zutaten beschränkt. Unterstützt mehrere Zutatenblöcke und blendet Begleittext aus.

## 0.6.6

- Deutsche Rezept-Screenshots lokal im Browser erkennen und als Entwurf übernehmen.

## 0.6.5

- Zutaten über einzelne Felder für Name, Menge und Einheit eingeben.
- Zeilen hinzufügen und entfernen; Enter wechselt zur nächsten Zutat.

## 0.6.4

- Rezeptkarten unterstützen Zutaten ohne Mengenangabe sowie leere Zutaten- und Zubereitungslisten.
- Die Einkaufsliste führt unbezifferte Zutaten als „Menge offen“.

## 0.6.3

- Lokales Hintergrundmotiv für die ganze Essensplan-Ansicht, auch neben und unter der Karte.

## 0.6.2

- Warme Farbverläufe und eine dezente Kräuterillustration innerhalb der Karte.

## 0.6.1

- Glasoptik mit abgerundeten Karten, Navigationsleiste und schwebenden Aktionsbuttons.

## 0.6.0

- Bildbasierte Rezeptübersicht, Detaildialog, Zubereitungsdauer und direktes Einplanen aus der Rezeptkarte.

## 0.5.0

- Einstellbare Anzahl von Gerichten pro Tag und separate Portionen pro Gericht.

## 0.4.1 und älter

- 0.4.1: Schalter für die Einkaufssynchronisation
- 0.4.0: Einkaufssynchronisation
- 0.3.0: Automatische Einrichtung des Essensplan-Panels
- 0.2.0: Rezeptbilder
