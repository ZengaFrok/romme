# Rommé

Werbefreies Rommé gegen den Computer, gedacht für ein Galaxy Tablet und für Einsteiger.

- `docs/` – das Spiel (reine Web-App, keine Abhängigkeiten)
  - `engine.js` – Regeln und Computergegner
  - `ui.js`, `style.css`, `index.html` – Oberfläche
  - `sw.js`, `manifest.webmanifest` – Installation und Offline-Betrieb
- `test/` – `node --test test/engine.test.js`
- `tools/icons.py` – erzeugt die App-Symbole

Lokal starten: `python -m http.server 8123 --bind 127.0.0.1 --directory docs`, dann http://localhost:8123

Nach jeder Änderung am Spiel `VERSION` in `docs/sw.js` erhöhen, sonst behält das Tablet die alte Fassung.

## Regeln

110 Karten (2 × 52 und 6 Joker), 13 auf der Hand. Erstes Auslegen ab 30 Punkten (0/30/40 einstellbar).
Joker dürfen eingetauscht werden, sobald man ausgelegt hat; eine Kombination enthält immer mehr echte Karten als Joker.
Ass unten (A-2-3) oder oben (D-K-A), nicht über Eck. Die letzte Karte wird abgelegt. Hand-Rommé zählt doppelt.
