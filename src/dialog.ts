import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { Input, Key, matchesKey, truncateToWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui';
import { Deck, summary, type Question, type Result } from './cards.ts';

export async function showCards(ctx: ExtensionContext, questions: Question[], signal?: AbortSignal): Promise<Result> {
  if (signal?.aborted) return { status: 'cancelled' };
  if (ctx.mode !== 'tui') return { status: 'unavailable' };
  const deck = new Deck(questions);
  return ctx.ui.custom<Result>((tui, theme, keys, done) => {
    let input: Input | undefined;
    let focused = false;
    let warning = '';
    let closed = false;
    const count = deck.cards.length;

    function close(result: Result) {
      if (closed) return;
      closed = true;
      signal?.removeEventListener('abort', cancel);
      done(result);
    }
    function cancel() { close({ status: 'cancelled' }); }
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) queueMicrotask(cancel);

    function openText() {
      const card = deck.current!;
      input = new Input({ prompt: '› ' });
      input.focused = focused;
      input.setValue(card.draft);
      input.onEscape = () => {
        card.draft = input!.getValue();
        input = undefined;
      };
      input.onSubmit = value => {
        if (!card.saveText(value)) {
          warning = 'Bitte eine Antwort eingeben.';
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
      warning = '';
      if (matchesKey(data, Key.ctrl('c'))) return cancel();
      if (input) return input.handleInput(data);
      if (keys.matches(data, 'tui.select.cancel')) return cancel();
      const confirm = keys.matches(data, 'tui.select.confirm');
      const direction = keys.matches(data, 'tui.select.up') ? -1 : keys.matches(data, 'tui.select.down') ? 1 : 0;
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
        } else if (matchesKey(data, Key.left) || matchesKey(data, Key.shift('tab'))) {
          deck.move(-1);
          enterPage();
        }
        return;
      }
      const prev = matchesKey(data, Key.left) || matchesKey(data, Key.shift('tab'));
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
        if (card.multi && card.custom && matchesKey(data, Key.space)) card.custom = '';
        else openText();
      } else if (card.multi && confirm) {
        warning = 'Mit Leertaste oder Ziffer auswählen.';
      } else {
        card.choose(card.cursor);
        if (!card.multi) advance();
      }
    }

    function render(width: number) {
      if (width < 1) return [];
      const card = deck.current;
      const accent = (s: string) => theme.fg('accent', s);
      const dim = (s: string) => theme.fg('muted', s);
      const wrap = (s: string) => wrapTextWithAnsi(s, Math.max(2, width));
      const title = card ? `Rückfrage ${deck.page + 1}/${count} · ${card.label}` : 'Antworten prüfen';
      const lines = [accent(theme.bold(title))];
      const rows: string[] = [];
      let focus = 0;
      let help: string;
      if (!card) {
        deck.cards.forEach((c, i) => {
          const active = i === deck.reviewIndex;
          if (active) focus = rows.length;
          const value = c.answered ? summary(c.answer()) : 'noch offen';
          rows.push(...wrap((active ? accent('❯ ') : '  ') + c.label + ' · ' + (active ? accent(value) : value)));
        });
        help = '↑↓ Karte  → Bearbeiten  Enter ' + (deck.cards.every(c => c.answered) ? 'Absenden' : 'Offene Frage') + '  Esc Abbruch';
      } else {
        lines.push(...wrap(theme.bold(card.question)));
        if (input) {
          rows.push(...input.render(Math.max(width, 5)));
          help = 'Enter Übernehmen  Esc Entwurf behalten';
        } else {
          const labels = card.options.map(o => o.label + (o.recommended ? '  · empfohlen' : ''));
          labels.push('Eigene Antwort' + (card.custom ? `: ${card.custom}` : card.draft ? ' (Entwurf)' : ' …'));
          labels.forEach((label, i) => {
            const active = i === card.cursor;
            if (active) focus = rows.length;
            const checked = i === card.options.length ? !!card.custom : card.selected.has(i);
            const mark = checked ? '✓' : card.multi ? '□' : ' ';
            const row = `${active ? '❯' : ' '} ${mark} ${i + 1}  ${label}`;
            rows.push(...wrap(active ? accent(row) : checked ? theme.fg('success', row) : row));
            const desc = card.options[i]?.description;
            if (desc) rows.push(...wrap(dim('       ' + desc)));
          });
          help = (card.multi ? 'Space/Ziffer Umschalten  Enter Weiter' : '↑↓ Auswahl  Enter/Ziffer Wählen') + (count > 1 ? '  ←→ Karten' : '') + '  Esc Abbruch';
        }
      }
      const footer = [...(warning ? [theme.fg('warning', warning)] : []), ...wrap(dim(help))];
      const room = Math.max(2, tui.terminal.rows - lines.length - footer.length - 6);
      const start = Math.max(0, Math.min(rows.length - room, focus - Math.floor(room / 3)));
      return [...lines, '', ...rows.slice(start, start + room), '', ...footer].map(s => truncateToWidth(s, width));
    }
    return {
      get focused() { return focused; },
      set focused(value: boolean) { focused = value; if (input) input.focused = value; },
      handleInput(data: string) {
        if (closed) return;
        handle(data);
        if (!closed) tui.requestRender();
      },
      render,
      invalidate() { input?.invalidate(); },
      dispose() { signal?.removeEventListener('abort', cancel); },
    };
  }, { blocked: { kind: 'question', message: 'Rückfragen beantworten' } });
}
