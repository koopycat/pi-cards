import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import {
  parameters,
  plain,
  summary,
  type Question,
  type Result,
} from "./cards.ts";
import { showCards } from "./dialog.ts";

const demo: Question[] = [
  {
    label: "Ansicht",
    question: "Wie möchtest du deine Aufgaben sehen?",
    options: [
      {
        label: "Liste",
        description: "Passt auch in ein schmales Terminal.",
        recommended: true,
      },
      { label: "Board", description: "Gruppiert Aufgaben nach Status." },
    ],
  },
  {
    label: "Details",
    question: "Welche Angaben sollen sichtbar sein?",
    multi: true,
    options: [
      { label: "Priorität" },
      { label: "Termin" },
      { label: "Projekt" },
    ],
  },
  { label: "Name", question: "Wie soll dein Arbeitsbereich heißen?" },
];

export default function cards(pi: ExtensionAPI) {
  let busy = false;
  async function ask(
    ctx: ExtensionContext,
    questions: Question[],
    signal?: AbortSignal,
  ): Promise<Result> {
    if (busy) return { status: "unavailable" };
    busy = true;
    try {
      return await showCards(ctx, questions, signal);
    } finally {
      busy = false;
    }
  }

  pi.registerCommand("cards-demo", {
    description: "Drei Beispielkarten ohne Modellaufruf ausprobieren",
    async handler(_args, ctx) {
      const result = await ask(ctx, demo);
      if (result.status === "answered")
        ctx.ui.notify(
          "Demo: " + result.answers.map(summary).join(" · "),
          "info",
        );
      else
        ctx.ui.notify(
          result.status === "cancelled"
            ? "Demo abgebrochen."
            : "Kartendialog nicht verfügbar.",
          "warning",
        );
    },
  });

  pi.registerTool<typeof parameters, Result>({
    name: "ask",
    label: "Rückfragen",
    parameters,
    executionMode: "sequential",
    description:
      "Ask the user interactive clarification questions. One decision per card. Set multi only for compatible options. Omit options for free text.",
    promptSnippet: "Collect decisions from the user in interactive cards",
    promptGuidelines: [
      "Prefer ask for necessary user decisions not resolved by context. Never use ask for permissions, rhetorical questions or closing offers.",
      "Call ask alone. Group independent decisions (normally 1–3); wait before asking dependent questions. Use the user’s language.",
      "For ask, offer 2–4 useful options when appropriate. Explain recommendations in description. Never add Other; free text is built in.",
      "If ask is cancelled, stop without assuming consent. If unavailable, ask in chat instead.",
    ],
    async execute(_id, { questions }, signal, _update, ctx) {
      const details = await ask(ctx, questions, signal);
      return {
        content: [{ type: "text", text: JSON.stringify(details) }],
        details,
        terminate: details.status === "cancelled",
      };
    },
    renderCall(_args, theme) {
      return new Text(theme.fg("toolTitle", theme.bold("Rückfragen")), 0, 0);
    },
    renderResult(result, { expanded }, theme, context) {
      const value = result.details;
      if (!value)
        return new Text(
          result.content[0]?.type === "text"
            ? plain(result.content[0].text)
            : "",
          0,
          0,
        );
      if (value.status !== "answered")
        return new Text(
          theme.fg(
            "warning",
            value.status === "cancelled" ? "Abgebrochen" : "Nicht verfügbar",
          ),
          0,
          0,
        );
      return new Text(
        value.answers
          .map((answer, i) => {
            const label = expanded
              ? answer.question
              : context.args.questions?.[i]?.label || answer.question;
            return theme.fg("muted", plain(label) + ": ") + summary(answer);
          })
          .join(expanded ? "\n" : theme.fg("dim", " · ")),
        0,
        0,
      );
    },
  });
}
