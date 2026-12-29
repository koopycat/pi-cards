# pi-cards

Eine Entscheidung pro Karte. Mehrere unabhängige Entscheidungen pro Interaktion. Der Nutzer behält die Kontrolle über seine Antworten.

## Installation

```sh
pi install git:github.com/koopycat/pi-cards
```

Pi neu starten oder `/reload` ausführen. Für eine einzelne Sitzung ohne Installation: `pi -e git:github.com/koopycat/pi-cards`.

## Ausprobieren

In Pi `/cards-demo` eingeben. Die Demo zeigt Einfachauswahl, Mehrfachauswahl und Freitext, ohne das Modell aufzurufen. Am Ende erscheint eine lokale Zusammenfassung.

Für einen echten Tool-Aufruf in derselben Sitzung: „Frag mich mit ask nach Ansicht, sichtbaren Feldern und dem Namen meines Aufgabenboards.“ Die Prompt-Regeln empfehlen dem Modell das Tool, erzwingen seine Verwendung aber nicht.

Für die lokale Entwicklung statt der GitHub-Version im geklonten Repository `pi install "$PWD"` ausführen. Änderungen werden mit `/reload` geladen.

## Bedienung

- ↑/↓ bewegt den Fokus. Empfehlungen sind nicht vorausgewählt.
- Einfachauswahl: Enter oder Ziffer übernimmt die Option. Eine einzelne Frage wird direkt abgeschickt.
- Mehrfachauswahl: Leertaste oder Ziffer schaltet Optionen um. Enter geht nach der Auswahl weiter. Die Ziffer bei „Eigene Antwort“ öffnet die Eingabe; Leertaste entfernt dort eine gespeicherte eigene Antwort.
- Freitext: Enter übernimmt, Esc verlässt die Eingabe und behält den Entwurf innerhalb dieses Dialogs. Nur übernommene Antworten werden gesendet.
- Außerhalb des Textfelds: ←/→ oder Shift+Tab/Tab wechselt Karten. Esc bricht den gesamten Dialog ohne Teilantworten ab.
- Übersicht: ↑/↓ wählt eine Karte, → öffnet sie zum Bearbeiten. Enter springt zur ersten offenen Frage oder sendet alle fertigen Antworten.
- Die Tastenhinweise zeigen, was gerade möglich ist. Wenn nicht alles ins Terminal passt, blättern `PgUp` und `PgDn` durch den Text, ohne Antworten zu ändern.

## Integration

`ask` erwartet `questions` mit `question`, optionalem `label`, `options` (bis acht Einträge mit `label`, optional `description` und `recommended`) und `multi`. Ohne Optionen öffnet sich die Texteingabe. Der Client ergänzt die eigene Antwort automatisch. Die Antworten kommen in Fragenreihenfolge als `selected` und optional `text` zurück.

Der Inline-Dialog meldet Pi, dass er auf eine Antwort wartet. In Print, JSON und RPC sowie bei bereits offenem Dialog liefert das Tool `unavailable`. Abbruch liefert `cancelled`. Das Tool ist kein Berechtigungsdialog. Antworten auf echte Tool-Aufrufe werden Teil des Sitzungsverlaufs und gehen an das Modell; keine Geheimnisse eingeben.

## Entwicklung

Getestet mit Pi 1.10.0 und Node 24. Pi stellt die Laufzeitabhängigkeiten bereit.

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` führt `pnpm format:check`, `pnpm lint`, `pnpm typecheck` und `pnpm test` aus. Formatierung anwenden: `pnpm format`. Die CI führt denselben Check mit Node 24 aus.
