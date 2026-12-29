import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  getKeybindings,
  Input,
  Key,
  matchesKey,
  truncateToWidth,
  visibleWidth,
  wrapTextWithAnsi,
  type KeyId,
} from "@earendil-works/pi-tui";
import {
  Deck,
  summary,
  type Card,
  type Question,
  type Result,
} from "./cards.ts";

const keyNames: Record<string, string> = {
  up: "↑",
  down: "↓",
  enter: "Enter",
  escape: "Esc",
  "ctrl+c": "Ctrl+C",
  "ctrl+j": "Ctrl+J",
};

function hint(key: KeyId | undefined, action: string) {
  return key ? `${keyNames[key] ?? key} ${action}` : "";
}

function hasDraft(card: Card) {
  return card.draft !== card.custom && card.draft.trim() !== "";
}

export async function showCards(
  ctx: ExtensionContext,
  questions: Question[],
  signal?: AbortSignal,
): Promise<Result> {
  if (signal?.aborted) return { status: "cancelled" };
  if (ctx.mode !== "tui") return { status: "unavailable" };
  const deck = new Deck(questions);
  return ctx.ui.custom<Result>(
    (tui, theme, keys, done) => {
      let input: Input | undefined;
      let focused = false;
      let warning = "";
      let closed = false;
      let scroll: number | undefined;
      let viewport = { start: 0, size: 0, maxStart: 0, width: 0, height: 0 };
      const count = deck.cards.length;

      function close(result: Result) {
        if (closed) return;
        closed = true;
        signal?.removeEventListener("abort", cancel);
        done(result);
      }
      function cancel() {
        close({ status: "cancelled" });
      }
      signal?.addEventListener("abort", cancel, { once: true });
      if (signal?.aborted) queueMicrotask(cancel);

      function openText() {
        const card = deck.current!;
        input = new Input({ prompt: "› " });
        input.focused = focused;
        input.setValue(card.draft);
        input.onEscape = () => {
          card.draft = input!.getValue();
          input = undefined;
        };
        input.onSubmit = (value) => {
          if (!card.saveText(value)) {
            warning = "Bitte eine Antwort eingeben.";
            return;
          }
          input = undefined;
          if (!card.multi) advance();
        };
      }
      function enterPage() {
        if (deck.current?.options.length === 0) openText();
      }
      function advance() {
        const result = deck.advance();
        if (result) close(result);
        else enterPage();
      }
      enterPage();

      function handle(data: string) {
        if (matchesKey(data, Key.ctrl("c"))) return cancel();
        const pageUp = matchesKey(data, Key.pageUp);
        if (pageUp || matchesKey(data, Key.pageDown)) {
          if (viewport.size > 0) {
            scroll = Math.max(
              0,
              Math.min(
                viewport.maxStart,
                viewport.start + (pageUp ? -1 : 1) * viewport.size,
              ),
            );
          }
          return;
        }
        warning = "";
        scroll = undefined;
        if (input) return input.handleInput(data);
        if (keys.matches(data, "tui.select.cancel")) return cancel();
        const confirm = keys.matches(data, "tui.select.confirm");
        const direction = keys.matches(data, "tui.select.up")
          ? -1
          : keys.matches(data, "tui.select.down")
            ? 1
            : 0;
        const card = deck.current;
        if (!card) {
          if (confirm) {
            const result = deck.submit();
            if (result) return close(result);
            enterPage();
          } else if (direction) {
            deck.reviewIndex = (deck.reviewIndex + count + direction) % count;
          } else if (matchesKey(data, Key.right) || matchesKey(data, Key.tab)) {
            deck.edit(deck.reviewIndex);
            enterPage();
          } else if (
            matchesKey(data, Key.left) ||
            matchesKey(data, Key.shift("tab"))
          ) {
            deck.move(-1);
            enterPage();
          }
          return;
        }
        const prev =
          matchesKey(data, Key.left) || matchesKey(data, Key.shift("tab"));
        if (prev || matchesKey(data, Key.right) || matchesKey(data, Key.tab)) {
          deck.move(prev ? -1 : 1);
          return enterPage();
        }
        const other = card.options.length;
        if (direction) {
          card.cursor = (card.cursor + direction + other + 1) % (other + 1);
          return;
        }
        const digit = /^[1-9]$/.test(data) ? Number(data) - 1 : -1;
        if (digit > other) return;
        if (digit >= 0) card.cursor = digit;
        if (card.multi && confirm && card.answered) return advance();
        if (digit < 0 && !confirm && !matchesKey(data, Key.space)) return;
        if (card.cursor === other) {
          if (card.multi && card.custom && matchesKey(data, Key.space))
            card.custom = "";
          else openText();
        } else if (card.multi && confirm) {
          warning = "Mit Leertaste oder Ziffer auswählen.";
        } else {
          card.choose(card.cursor);
          if (!card.multi) advance();
        }
      }

      function render(width: number) {
        if (width < 1) return [];
        const card = deck.current;
        const accent = (s: string) => theme.fg("accent", s);
        const muted = (s: string) => theme.fg("muted", s);
        const wrap = (s: string) => wrapTextWithAnsi(s, Math.max(2, width));
        const finish =
          count === 1
            ? "Absenden"
            : deck.editingReview
              ? "Zur Übersicht"
              : "Weiter";
        const confirm = keys.getKeys("tui.select.confirm")[0];
        const cancel = hint(
          keys.getKeys("tui.select.cancel")[0] ?? Key.ctrl("c"),
          "Abbruch",
        );
        const directions = [
          keys.getKeys("tui.select.up")[0],
          keys.getKeys("tui.select.down")[0],
        ]
          .filter((key) => key !== undefined)
          .map((key) => keyNames[key] ?? key);
        const moveFocus = directions.length
          ? `${directions.join("/")} Fokus`
          : "";
        const rows: string[] = [];
        let title: string;
        let focus = 0;
        let actions: string[];
        let navigation: string[] = [];
        // Pi's fullscreen layout keeps a transcript row and a two-line footer.
        const height = Math.max(1, tui.terminal.rows - 3);

        if (!card) {
          title = theme.bold("Antworten prüfen");
          deck.cards.forEach((c, i) => {
            const active = i === deck.reviewIndex;
            if (active) focus = rows.length;
            const status = c.answered ? theme.fg("success", "✓") : muted("○");
            const value = c.answered ? summary(c.answer()) : "offen";
            rows.push(
              ...wrap(
                `${active ? accent("❯") : " "} ${status} ${c.label}: ${value}${hasDraft(c) ? " · Entwurf" : ""}`,
              ),
            );
          });
          actions = [
            hint(
              confirm,
              deck.cards.every((c) => c.answered)
                ? "Alle absenden"
                : "Erste offene Frage",
            ),
            cancel,
          ];
          navigation = [moveFocus, "→/Tab Bearbeiten"];
        } else {
          const step = count > 1 ? `${deck.page + 1}/${count}` : "";
          const status = card.answered ? "✓" : "○";
          const context = `${card.label}${step ? ` · ${step}` : ""} · ${status}${card.multi ? " · Mehrfachauswahl" : ""}`;
          title = muted(
            visibleWidth(context) <= width
              ? context
              : `${status} ${step ? `${step} · ` : ""}${card.label}`,
          );
          rows.push(...wrap(theme.bold(card.question)));
          if (input) {
            const inputKeys = getKeybindings();
            const submit =
              inputKeys.getKeys("tui.input.submit")[0] ?? Key.ctrl("j");
            const keepDraft = inputKeys
              .getKeys("tui.select.cancel")
              .find((key) => key !== Key.ctrl("c"));
            actions = [
              hint(submit, card.multi ? "Übernehmen" : finish),
              keepDraft
                ? hint(keepDraft, "Entwurf behalten")
                : "Ctrl+C Abbruch",
            ];
          } else {
            if (height > 8) rows.push("");
            const other = card.options.length;
            for (let i = 0; i <= other; i++) {
              const option = card.options[i];
              const active = i === card.cursor;
              if (active) focus = rows.length;
              const checked = option ? card.selected.has(i) : !!card.custom;
              const mark = checked
                ? theme.fg("success", "✓")
                : card.multi
                  ? "□"
                  : " ";
              const label = option
                ? option.label + (option.recommended ? " · empfohlen" : "")
                : card.custom
                  ? `Eigene Antwort: ${card.custom}`
                  : "Eigene Antwort …";
              rows.push(
                ...wrap(
                  `${active ? accent("❯") : " "} ${mark} ${i + 1} ${active ? accent(label) : label}${!option && hasDraft(card) ? muted(" · Entwurf") : ""}`,
                ),
              );
              if (option?.description)
                rows.push(...wrap(muted(`  ${option.description}`)));
            }
            if (card.cursor === other) {
              const edit =
                card.custom || hasDraft(card) ? "Bearbeiten" : "Eingeben";
              actions =
                card.multi && card.answered
                  ? [
                      hint(confirm, finish),
                      `${other + 1} ${edit}`,
                      card.custom ? "Space Entfernen" : "",
                      cancel,
                    ]
                  : [hint(confirm, edit), cancel];
            } else if (card.multi) {
              actions = [
                card.selected.has(card.cursor)
                  ? "Space Abwählen"
                  : "Space Wählen",
                card.answered ? hint(confirm, finish) : "",
                cancel,
              ];
            } else {
              actions = [
                hint(confirm, count === 1 ? "Wählen & senden" : "Wählen"),
                cancel,
              ];
            }
            navigation = [
              moveFocus,
              count > 1 ? "←→ Karten" : "",
              other
                ? card.multi
                  ? "Ziffer Option umschalten"
                  : "Ziffer Direktwahl"
                : "",
            ];
          }
        }

        function hintLines(items: string[]) {
          const lines: string[] = [];
          let line = "";
          for (const item of items) {
            if (!item) continue;
            const joined = line ? `${line} · ${item}` : item;
            if (line && visibleWidth(joined) > width) {
              lines.push(...wrap(muted(line)));
              line = item;
            } else line = joined;
          }
          if (line) lines.push(...wrap(muted(line)));
          return lines;
        }

        const header = height > 2 ? [title] : [];
        const field = input?.render(Math.max(width, 5)) ?? [];
        const available = height - header.length - field.length;
        const footer = [
          ...(warning ? wrap(theme.fg("warning", warning)) : []),
          ...hintLines(actions),
        ].slice(0, Math.max(0, available - 1));
        const room = available - footer.length;
        const paging = "PgUp/PgDn lesen";
        const pagingAndNavigation = navigation[0]
          ? `${paging} · ${navigation[0]}`
          : paging;
        const extra =
          rows.length > room && room > 1
            ? [
                muted(
                  visibleWidth(pagingAndNavigation) <= width
                    ? pagingAndNavigation
                    : paging,
                ),
              ]
            : hintLines(navigation).slice(0, Math.max(0, room - rows.length));
        const size = room - extra.length;
        const maxStart = Math.max(0, rows.length - size);
        // Wrapping changes line offsets on resize. Return to the focused row.
        if (width !== viewport.width || height !== viewport.height)
          scroll = undefined;
        const start = Math.min(
          maxStart,
          scroll ?? Math.max(0, focus - size + 1),
        );
        viewport = { start, size, maxStart, width, height };
        return [
          ...header,
          ...rows.slice(start, start + size),
          ...field,
          ...footer,
          ...extra,
        ].map((line) => truncateToWidth(line, width));
      }
      return {
        get focused() {
          return focused;
        },
        set focused(value: boolean) {
          focused = value;
          if (input) input.focused = value;
        },
        handleInput(data: string) {
          if (closed) return;
          handle(data);
          if (!closed) tui.requestRender();
        },
        render,
        invalidate() {
          input?.invalidate();
        },
        dispose() {
          signal?.removeEventListener("abort", cancel);
        },
      };
    },
    { blocked: { kind: "question", message: "Rückfragen beantworten" } },
  );
}
