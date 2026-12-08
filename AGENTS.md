# Essensplan – Arbeitsweise

Dieses Repository ist der Hauptort der Entwicklung. Das private Repository
`ha-essensplan` des Maintainers dient nur noch dazu, große Funktionen zuerst
testweise zu parken; was fertig ist, kommt hierher.

## Ablauf einer Änderung

- Änderungen laufen über einen Pull Request auf `main`. Beim Merge legt der Workflow
  automatisch das Release `v<Version>` an, sofern es für die Version in
  `custom_components/essensplan/manifest.json` noch keines gibt. Für eine neue Version
  die Versionsnummer im Manifest und in `const.py` anheben. Das Frontend wird unter
  `/essensplan_static/<Version>/` ausgeliefert und lädt alles relativ dazu; im Frontend
  steht deshalb keine Versionsnummer und kein absoluter `/essensplan_static`-Pfad
  (`tests/test_frontend.py` prüft beides).
- Bei jeder Änderung an Funktionen, Bedienung, Installation oder Verhalten die
  `README.md` und den `CHANGELOG.md` im selben Commit aktualisieren. Dabei die README auf
  veraltete Stellen prüfen (Versionsnummern, Dateinamen, entfernte oder umbenannte
  Bedienelemente, Funktionsliste, Grenzen). Ändert sich die Oberfläche, die Bilder mit
  `python tools/readme_screenshots.py` neu erzeugen und ansehen.
- Vor dem Pull Request alle Prüfungen ausführen: Python-Unittests, Node-Unit-Tests,
  Browser-Test `tests/frontend.cjs` und die Laufzeittests `tests/ha_runtime_*.py` gegen
  ein echtes Home Assistant (siehe README, „Entwicklungsprüfungen“). Ergebnisse und
  nicht Geprüftes gehören in die Beschreibung des Pull Requests.

## Einspielen auf der Home-Assistant-Installation des Maintainers

- Neue Versionen spielt der Maintainer selbst ein. Nicht auf dieser Installation
  installieren, keine Sicherungen anlegen und keinen Neustart auslösen, außer es wird
  ausdrücklich darum gebeten.
- Datenänderungen über die Integration (z. B. Rezepte, Mengen, Tags) nur nach Absprache
  und erst, wenn die dafür nötige Version dort läuft.

## Was nicht ins Repository gehört

Echte Rezepte, Gerätenamen, Netzwerkadressen, Zugangsdaten und Sicherungen. Bilder und
Beispiele verwenden erfundene Testdaten.
