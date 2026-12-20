# Mithelfen

Bitte beschreibe in einem Issue das erwartete und beobachtete Verhalten,
Home-Assistant- und Essensplan-Version und die Schritte zum Nachstellen.
Nutze Testrezepte und anonymisierte Screenshots. Teile keine Zugangsdaten,
Sicherungen oder Dateien aus `.storage`.

Änderungen lassen sich mit folgenden Befehlen prüfen:

```sh
python -m unittest discover -s tests -v
node --test tests/frontend-unit.cjs tests/image-upload-unit.cjs tests/panel-unit.cjs tests/cook-unit.cjs tests/plan-unit.cjs tests/ocr-unit.cjs
node --check custom_components/essensplan/frontend/essensplan-card.js
```

Für den Browser-Test Playwright und Chromium installieren, dann
`node tests/frontend.cjs` ausführen (einzelne Szenarien: `node tests/frontend.cjs week`).
Die Szenarien liegen unter `tests/browser/`. Der Test simuliert die
HA-Schnittstelle; er braucht keine produktive Instanz oder Zugangsdaten.

Ändert sich eine Funktion, die Bedienung oder die Installation, gehören
`README.md` und `CHANGELOG.md` in denselben Pull Request, damit die
Beschreibung immer dem aktuellen Stand entspricht.

Die vollständige Arbeitsweise (Ablauf, Releases, Prüfungen) steht in [AGENTS.md](AGENTS.md).
