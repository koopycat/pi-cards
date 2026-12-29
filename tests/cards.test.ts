import test from 'node:test';
import assert from 'node:assert/strict';
import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { matchesKey, visibleWidth, type Component } from '@earendil-works/pi-tui';
import { Deck, type Question, type Result } from '../src/cards.ts';
import { showCards } from '../src/dialog.ts';

const choice = { question: 'Ansicht?', options: [{ label: 'Liste', recommended: true }, { label: 'Board' }] };
const free = { question: 'Name?' };

function dialog(questions: Question[]) {
  const controller = new AbortController();
  let component!: Component;
  const ctx = {
    mode: 'tui',
    ui: { custom(factory: (...args: unknown[]) => Component) {
      return new Promise<Result>(done => {
        component = factory(
          { terminal: { rows: 24 }, requestRender() {} },
          { fg: (_: string, value: string) => value, bold: (s: string) => s },
          { matches: (data: string, action: string) => matchesKey(data, action.endsWith('cancel') ? 'escape' : action.endsWith('confirm') ? 'enter' : action.endsWith('up') ? 'up' : 'down') },
          done,
        );
      });
    } },
  } as unknown as ExtensionContext;
  const result = showCards(ctx, questions, controller.signal);
  return {
    result, controller,
    press(...keys: string[]) { for (const key of keys) component.handleInput!(key); },
    render(width = 80) { return component.render(width); },
  };
}

test('no default consent, missing cards route back before submit', () => {
  const deck = new Deck([choice, free]);
  assert.equal(deck.current?.answered, false);
  deck.move(1);
  assert.equal(deck.current?.saveText('  '), false);
  deck.current?.saveText('Team');
  deck.advance();
  assert.equal(deck.submit(), undefined);
  assert.equal(deck.page, 0);
  deck.current?.choose(1);
  deck.advance();
  assert.equal(deck.page, 2);
  assert.equal(deck.submit()?.status, 'answered');
});

test('reject invalid questions and duplicate choices', () => {
  for (const qs of [[], [{question:' '}], [{...free, multi:true}], [{...choice, options:[{label:'A'}, {label:' A'}]}]]) {
    assert.throws(() => new Deck(qs));
  }
});

test('single question sends immediately, no review', async () => {
  const ui = dialog([choice]);
  ui.press('2');
  assert.deepEqual(await ui.result, {status:'answered', answers:[{question:'Ansicht?', selected:['Board']}]});
});

test('multi + free text, review and correction preserve other answers', async () => {
  const ui = dialog([choice, {...choice, multi:true}, free]);
  ui.press('1', '2', '3', 'X', '\r', '\r', 'P', 'i', '\r');
  assert.match(ui.render()[0], /prüfen/);
  ui.press('\x1b[C', '2', '\r');
  assert.deepEqual(await ui.result, {status:'answered', answers:[
    {question:'Ansicht?', selected:['Board']},
    {question:'Ansicht?', selected:['Board'], text:'X'},
    {question:'Name?', selected:[], text:'Pi'},
  ]});
});

test('escape retains drafts across navigation; digits in input are text', async () => {
  const ui = dialog([choice, free]);
  ui.press('3', '7', '\x1b', '\t', 'A', '\x1b', '\x1b[D', '3', '8', '\r', '\r', '\r');
  assert.deepEqual(await ui.result, {status:'answered', answers:[
    {question:'Ansicht?', selected:[], text:'78'}, {question:'Name?', selected:[], text:'A'},
  ]});
});

test('cancel and interrupt never return partial answers', async () => {
  for (const abort of [true, false]) {
    const ui = dialog([choice, free]);
    ui.press('1', 'X');
    if (abort) ui.controller.abort(); else ui.press('\x1b', '\x1b');
    assert.deepEqual(await ui.result, {status:'cancelled'});
  }
});

test('narrow terminal and resize with wide characters', async () => {
  const ui = dialog([{...choice, question:'🎛️ Ansicht 東京?'}]);
  for (const width of [80, 16, 5, 1, 40]) {
    for (const line of ui.render(width)) assert.ok(visibleWidth(line) <= width);
  }
  ui.controller.abort();
  await ui.result;
});

test('headless never opens a dialog', async () => {
  for (const mode of ['print','json','rpc']) {
    assert.deepEqual(await showCards({mode} as ExtensionContext, [choice]), {status:'unavailable'});
  }
});
