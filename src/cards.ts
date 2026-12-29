import { Type, type Static } from "typebox";

const text = Type.String({ minLength: 1 });
const option = Type.Object({
  label: text,
  description: Type.Optional(text),
  recommended: Type.Optional(Type.Boolean()),
});
export const parameters = Type.Object({
  questions: Type.Array(
    Type.Object({
      question: text,
      label: Type.Optional(text),
      options: Type.Optional(
        Type.Array(option, {
          maxItems: 8,
          description: "Omit for free text. Other is automatic.",
        }),
      ),
      multi: Type.Optional(Type.Boolean()),
    }),
    { minItems: 1, description: "Independent decisions, usually 1–3." },
  ),
});
export type Question = Static<typeof parameters>["questions"][number];
export type Answer = { question: string; selected: string[]; text?: string };
export type Result =
  | { status: "answered"; answers: Answer[] }
  | { status: "cancelled" | "unavailable" };

export function plain(value: string) {
  return value
    .replace(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu, " ")
    .trim();
}

export class Card {
  question: string;
  label: string;
  options: NonNullable<Question["options"]>;
  multi: boolean;
  cursor = 0;
  selected = new Set<number>();
  draft = "";
  custom = "";

  constructor(q: Question, index: number) {
    this.question = plain(q.question);
    this.label = plain(q.label ?? "") || `F${index + 1}`;
    this.options = (q.options ?? []).map((o) => ({
      ...o,
      label: plain(o.label),
      description: plain(o.description ?? ""),
    }));
    this.multi = q.multi === true;
    const labels = this.options.map((o) => o.label);
    if (
      !this.question ||
      labels.includes("") ||
      new Set(labels).size !== labels.length ||
      (this.multi && !labels.length)
    ) {
      throw new Error(
        "ask needs non-empty questions, distinct non-empty choices and options for multi.",
      );
    }
  }

  get answered() {
    return this.selected.size > 0 || !!this.custom;
  }

  choose(index: number) {
    if (!this.options[index]) return;
    this.cursor = index;
    if (!this.multi) {
      this.selected.clear();
      this.custom = "";
    }
    if (!this.selected.delete(index)) this.selected.add(index);
  }

  saveText(value: string) {
    const text = plain(value);
    if (!text) return false;
    if (!this.multi) this.selected.clear();
    this.custom = this.draft = text;
    return true;
  }

  answer(): Answer {
    return {
      question: this.question,
      selected: Array.from(this.selected, (i) => this.options[i].label),
      ...(this.custom ? { text: this.custom } : {}),
    };
  }
}

export function summary(answer: Answer) {
  return [...answer.selected, answer.text].filter(Boolean).join(", ");
}

export class Deck {
  cards: Card[];
  page = 0;
  reviewIndex = 0;
  editingReview = false;

  constructor(questions: Question[]) {
    if (!questions.length)
      throw new Error("ask requires at least one question.");
    this.cards = questions.map((q, i) => new Card(q, i));
  }

  get current(): Card | undefined {
    return this.cards[this.page];
  }

  move(delta: number) {
    if (this.cards.length === 1) return;
    this.editingReview = false;
    this.page = Math.max(0, Math.min(this.cards.length, this.page + delta));
  }

  edit(index: number) {
    this.page = this.reviewIndex = index;
    this.editingReview = true;
  }

  advance(): Result | undefined {
    if (!this.current?.answered) return;
    if (this.cards.length === 1) return this.submit();
    this.page = this.editingReview ? this.cards.length : this.page + 1;
    this.editingReview = false;
  }

  submit(): Result | undefined {
    const missing = this.cards.findIndex((c) => !c.answered);
    if (missing !== -1) {
      this.edit(missing);
      return;
    }
    return { status: "answered", answers: this.cards.map((c) => c.answer()) };
  }
}
