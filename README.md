# pi-cards

Interaktive Entscheidungskarten für den Pi Coding Agent. Eine Entscheidung pro Karte, mehrere unabhängige Entscheidungen pro Rückfrage — und keine Option ist vorausgewählt.

![Rückfrage-Karte in Pi mit den Optionen Liste, Board, Tabelle und Eigene Antwort](assets/demo-card.png)

## Installation

Voraussetzung: Pi ist installiert. Pi stellt die Laufzeitabhängigkeiten bereit; getestet mit Pi 1.10.0 und Node 24.

```sh
pi install git:github.com/koopycat/pi-cards
```

Pi neu starten oder `/reload` ausführen.

<details>
<summary>Einzelne Sitzung ohne Installation</summary>

```sh
pi -e git:github.com/koopycat/pi-cards
```

</details>

## Schnellstart

In Pi `/cards-demo` eingeben. Die Demo öffnet drei Karten und zeigt Einfachauswahl, Mehrfachauswahl und Freitext — ohne Modellaufruf. Am Ende erscheint eine lokale Zusammenfassung.

Für einen echten Tool-Aufruf in derselben Sitzung:

> Frag mich mit ask nach Ansicht, sichtbaren Feldern und dem Namen meines Aufgabenboards.

Die Prompt-Regeln empfehlen dem Modell das Tool, erzwingen seine Verwendung aber nicht.

## Warum Karten?

- **Eine Entscheidung pro Karte.** Mehrere unabhängige Fragen bleiben in einem Ablauf, ohne zu einem langen Chat-Textblock zu werden.
- **Keine stille Vorauswahl.** Empfehlungen sind markiert, aber nicht gewählt. Der Fokus ändert keine Antwort.
- **Kontrolle über das Senden.** `Esc` in der Eingabe merkt sich den Entwurf; nur übernommene Antworten werden gesendet. `Esc` außerhalb der Eingabe bricht ohne Teilantworten ab.
- **Für das Terminal gebaut.** Tastaturbedienung, klare Zustände und lesbare Hinweise auch in schmalen oder niedrigen Pi-Terminals.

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

## Grenzen und Datenschutz

- Der Inline-Dialog meldet Pi, dass er auf eine Antwort wartet. In Print, JSON und RPC sowie bei bereits offenem Dialog liefert das Tool `unavailable`. Abbruch liefert `cancelled`.
- Das Tool ist kein Berechtigungsdialog.
- Antworten auf echte Tool-Aufrufe werden Teil des Sitzungsverlaufs und gehen an das Modell; keine Geheimnisse eingeben.

## Entwicklung

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` führt `pnpm format:check`, `pnpm lint`, `pnpm typecheck` und `pnpm test` aus. Formatierung anwenden: `pnpm format`. Die CI führt denselben Check mit Node 24 aus.
