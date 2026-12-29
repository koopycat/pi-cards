import test from "node:test";
import assert from "node:assert/strict";
import type {
  ExtensionAPI,
  ExtensionContext,
  ExtensionToolContext,
  ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import {
  CURSOR_MARKER,
  isFocusable,
  KeybindingsManager,
  TUI_KEYBINDINGS,
  visibleWidth,
  type Component,
  type KeybindingsConfig,
} from "@earendil-works/pi-tui";
import { Deck, parameters, type Question, type Result } from "../src/cards.ts";
import { showCards } from "../src/dialog.ts";
import cards from "../src/index.ts";

const choice = {
  question: "Ansicht?",
  options: [{ label: "Liste", recommended: true }, { label: "Board" }],
};
const free = { question: "Name?" };

const testTheme = {
  fg: (_: string, value: string) => value,
  bold: (s: string) => s,
};

function fakeTui(bindings?: KeybindingsConfig) {
  const controller = new AbortController();
  const keys = new KeybindingsManager(TUI_KEYBINDINGS, bindings);
  const terminal = { rows: 24 };
  let component!: Component;
  const ctx = {
    mode: "tui",
    ui: {
      custom(factory: (...args: unknown[]) => Component) {
        return new Promise<Result>((done) => {
          component = factory(
            { terminal, requestRender() {} },
            testTheme,
            keys,
            done,
          );
          if (isFocusable(component)) component.focused = true;
        });
      },
    },
  } as unknown as ExtensionToolContext;
  return {
    ctx,
    controller,
    press(...keys: string[]) {
      for (const key of keys) component.handleInput!(key);
    },
    render(width = 80, rows = 24) {
      terminal.rows = rows;
      return component.render(width);
    },
  };
}

function dialog(questions: Question[], bindings?: KeybindingsConfig) {
  const ui = fakeTui(bindings);
  return { ...ui, result: showCards(ui.ctx, questions, ui.controller.signal) };
}

function askTool() {
  let tool!: ToolDefinition<typeof parameters, Result>;
  cards({
    registerCommand() {},
    registerTool(definition: typeof tool) {
      tool = definition;
    },
  } as unknown as ExtensionAPI);
  return tool;
}

void test("no default consent, missing cards route back before submit", () => {
  const deck = new Deck([choice, free]);
  assert.equal(deck.current?.answered, false);
  deck.move(1);
  assert.equal(deck.current?.saveText("  "), false);
  deck.current?.saveText("Team");
  deck.advance();
  assert.equal(deck.submit(), undefined);
  assert.equal(deck.page, 0);
  deck.current?.choose(1);
  deck.advance();
  assert.equal(deck.page, 2);
  assert.equal(deck.submit()?.status, "answered");
});

void test("reject invalid questions and duplicate choices", () => {
  for (const qs of [
    [],
    [{ question: " " }],
    [{ ...free, multi: true }],
    [{ ...choice, options: [{ label: "A" }, { label: " A" }] }],
  ]) {
    assert.throws(() => new Deck(qs));
  }
});

void test("single question sends immediately, no review", async () => {
  const ui = dialog([choice]);
  ui.press("2");
  assert.deepEqual(await ui.result, {
    status: "answered",
    answers: [{ question: "Ansicht?", selected: ["Board"] }],
  });
});

void test("multi + free text, review and correction preserve other answers", async () => {
  const ui = dialog([choice, { ...choice, multi: true }, free]);
  ui.press("1", "2", "3", "X", "\r", "\r", "P", "i", "\r");
  assert.match(ui.render()[0], /prüfen/);
  ui.press("\x1b[C", "2", "\r");
  assert.deepEqual(await ui.result, {
    status: "answered",
    answers: [
      { question: "Ansicht?", selected: ["Board"] },
      { question: "Ansicht?", selected: ["Board"], text: "X" },
      { question: "Name?", selected: [], text: "Pi" },
    ],
  });
});

void test("escape retains drafts across navigation; digits in input are text", async () => {
  const ui = dialog([choice, free]);
  ui.press(
    "3",
    "7",
    "\x1b",
    "\t",
    "A",
    "\x1b",
    "\x1b[D",
    "3",
    "8",
    "\r",
    "\r",
    "\r",
  );
  assert.deepEqual(await ui.result, {
    status: "answered",
    answers: [
      { question: "Ansicht?", selected: [], text: "78" },
      { question: "Name?", selected: [], text: "A" },
    ],
  });
});

void test("cancel and interrupt never return partial answers", async () => {
  for (const abort of [true, false]) {
    const ui = dialog([choice, free]);
    ui.press("1", "X");
    if (abort) ui.controller.abort();
    else ui.press("\x1b", "\x1b");
    assert.deepEqual(await ui.result, { status: "cancelled" });
  }
});

void test("ask abort after answering one card discards partial answers and terminates", async () => {
  const ui = fakeTui();
  const result = askTool().execute(
    "ask-abort",
    { questions: [choice, free] },
    ui.controller.signal,
    undefined,
    ui.ctx,
  );
  ui.press("1", "X");
  assert.match(ui.render()[0], /2\/2/);
  ui.controller.abort();
  assert.deepEqual(await result, {
    content: [{ type: "text", text: JSON.stringify({ status: "cancelled" }) }],
    details: { status: "cancelled" },
    terminate: true,
  });
});

void test("ask is unavailable headlessly without terminating", async () => {
  const tool = askTool();
  for (const mode of ["print", "json", "rpc"]) {
    const result = await tool.execute(
      "ask-headless",
      { questions: [choice] },
      undefined,
      undefined,
      { mode } as ExtensionToolContext,
    );
    assert.deepEqual(result, {
      content: [
        { type: "text", text: JSON.stringify({ status: "unavailable" }) },
      ],
      details: { status: "unavailable" },
      terminate: false,
    });
  }
});

void test("narrow terminal and resize with wide characters", async () => {
  const ui = dialog([{ ...choice, question: "🎛️ Ansicht 東京?" }]);
  for (const width of [80, 16, 5, 1, 40]) {
    for (const line of ui.render(width)) assert.ok(visibleWidth(line) <= width);
  }
  ui.controller.abort();
  await ui.result;
});

void test("multi-select hints separate editing custom text, continuing, and sending", async () => {
  const ui = dialog([{ ...choice, multi: true }, free]);
  const screen = () => ui.render().join("\n");
  assert.match(screen(), /Space Wählen/);
  assert.doesNotMatch(screen(), /Enter Weiter/);
  ui.press("1", "\x1b[A");
  assert.match(screen(), /Enter Weiter · 3 Eingeben/);
  ui.press("3", "X");
  assert.match(screen(), /Enter Übernehmen · Esc Entwurf behalten/);
  ui.press("\x1b");
  assert.match(screen(), /Eigene Antwort … · Entwurf/);
  assert.match(screen(), /3 Bearbeiten/);
  ui.press("3", "\r");
  assert.match(screen(), /Space Entfernen/);
  ui.press("\r", "A", "\r");
  assert.match(screen(), /Enter Alle absenden/);
  ui.press("\r");
  assert.deepEqual(await ui.result, {
    status: "answered",
    answers: [
      { question: "Ansicht?", selected: ["Liste"], text: "X" },
      { question: "Name?", selected: [], text: "A" },
    ],
  });
});

void test("single-card hints show the configured keys and that confirmation sends", async () => {
  const ui = dialog([choice], {
    "tui.select.up": "k",
    "tui.select.down": "j",
    "tui.select.confirm": "y",
    "tui.select.cancel": "x",
  });
  assert.match(ui.render().join("\n"), /y Wählen & senden · x Abbruch/);
  assert.match(ui.render().join("\n"), /k\/j Fokus/);
  ui.press("j", "y");
  assert.deepEqual(await ui.result, {
    status: "answered",
    answers: [{ question: "Ansicht?", selected: ["Board"] }],
  });
});

void test("short resized terminal keeps focus, draft and action hints and can page to clipped text", async () => {
  const question = `Zum Kontext: ${"Langer Text für diese Entscheidung. ".repeat(12)}Welche Option?`;
  const options = Array.from({ length: 8 }, (_, i) => ({
    label: `Option ${i + 1}`,
  }));
  const ui = dialog([{ question, options, multi: true }, { question }]);
  const small = () => {
    const lines = ui.render(32, 10);
    assert.ok(lines.length <= 7);
    assert.ok(lines.every((line) => visibleWidth(line) <= 32));
    return lines.join("\n");
  };
  ui.render();
  ui.press(...Array<string>(7).fill("\x1b[B"));
  assert.match(small(), /❯ □ 8 Option 8/);
  assert.match(small(), /Esc Abbruch/);
  assert.match(small(), /PgUp\/PgDn lesen/);
  for (let i = 0; i < 40 && !small().includes("Zum Kontext:"); i++)
    ui.press("\x1b[5~");
  assert.match(small(), /Zum Kontext:/);
  assert.match(ui.render().join("\n"), /❯ □ 8 Option 8/);
  ui.press(" ", "\r", "東", "京");
  assert.ok(small().includes(CURSOR_MARKER));
  assert.match(small(), /東京/);
  assert.match(small(), /Esc Entwurf behalten/);
  assert.match(ui.render().join("\n"), /東京/);
  ui.press("\r");
  assert.match(small(), /Antworten prüfen/);
  assert.match(small(), /Enter Alle absenden/);
  ui.press("\r");
  const result = await ui.result;
  assert.equal(result.status, "answered");
  if (result.status === "answered") {
    assert.deepEqual(result.answers[0]?.selected, ["Option 8"]);
    assert.equal(result.answers[1]?.text, "東京");
  }
});

void test("compact tool history shows decisions and expanded history shows full questions", () => {
  const render = askTool().renderResult!;
  const theme = testTheme as Parameters<typeof render>[2];
  const context = {
    args: {
      questions: [
        { question: "Welche Ansicht?", label: "Ansicht" },
        { question: "Wie heißt das Board?", label: "Name" },
      ],
    },
  } as Parameters<typeof render>[3];
  const result = {
    content: [],
    details: {
      status: "answered" as const,
      answers: [
        { question: "Welche Ansicht?", selected: ["Liste"] },
        { question: "Wie heißt das Board?", selected: [], text: "Team" },
      ],
    },
  };
  assert.deepEqual(
    render(result, { expanded: false, isPartial: false }, theme, context)
      .render(80)
      .map((line) => line.trimEnd()),
    ["Ansicht: Liste · Name: Team"],
  );
  const expanded = render(
    result,
    { expanded: true, isPartial: false },
    theme,
    context,
  )
    .render(80)
    .join("\n");
  assert.match(expanded, /Welche Ansicht\?: Liste/);
  assert.match(expanded, /Wie heißt das Board\?: Team/);
});

void test("headless never opens a dialog", async () => {
  for (const mode of ["print", "json", "rpc"]) {
    assert.deepEqual(await showCards({ mode } as ExtensionContext, [choice]), {
      status: "unavailable",
    });
  }
});
