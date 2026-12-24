import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toData } from '../src/form/answers';
import { draftOf } from '../src/form/build';
import { toJsonSchema } from '../src/form/schema';
import { deskReducer, freshDesk, most, newer, type Act, type Desk, type Stamp } from '../src/studio/desk';
import { readShelf, stored } from '../src/studio/shelf';
import { anyAnswers, anyForm, dice, type Dice } from './generate';

const take = (desk: Desk, text: string | null) => deskReducer(desk, { do: 'take', news: readShelf(text, 'en') });
const load = (text: string | null, tab = 'b') => take(freshDesk('en', tab), text);
const doing = (desk: Desk, ...acts: Act[]) => acts.reduce(deskReducer, desk);
const write = (field: string, text: string): Act => ({ do: 'write', field, answer: { text } });
const open = (en: string): Act => ({ do: 'open', form: { title: { en, ar: '' }, fields: [] } });
const entries = (text: string | null): (Stamp & Record<string, unknown>)[] => JSON.parse(text ?? '{"pads":[]}').pads;
const said = (desk: Desk, at: number) => toData(desk.pads[at]!.draft.form, desk.pads[at]!.answers);
/** Everything a desk would store, which is also all that two tabs must agree on. */
const whole = (desk: Desk) => stored(null, desk);

test('a desk comes back from storage saying the same, and has nothing to add to it', () => {
  for (let seed = 1; seed <= 120; seed++) {
    const roll = dice(seed * 2003);
    const form = anyForm(roll);
    const answers = anyAnswers(roll, form, 0.8);
    const changed = doing(freshDesk('en'), { do: 'next' });
    const pad = { ...changed.pads[0]!, draft: draftOf(form), answers, number: seed, torn: roll.chance(0.5) };
    const text = whole({ ...changed, pads: changed.pads.with(0, pad) });
    const back = load(text);
    assert.deepEqual(toJsonSchema(back.pads[0]!.draft.form), toJsonSchema(form));
    assert.deepEqual(said(back, 0), toData(form, answers), `seed ${seed}`);
    assert.deepEqual([back.pads[0]!.number, back.pads[0]!.torn], [seed, pad.torn]);
    assert.equal(whole(back), text, `seed ${seed}`);
    assert.equal(stored(text, back), null);
  }
});

test('a tab that was only looked at has nothing to store, in either language or half way through its first line', () => {
  const looked = doing(
    freshDesk('en'),
    { do: 'choose', at: 2 },
    { do: 'speak', lang: 'ar' },
    { do: 'leave', field: 'f1' },
    { do: 'try' },
  );
  const half = doing(freshDesk('en'), { do: 'write', by: 'sample', field: 'f1', answer: { text: 'Nor' } });
  for (const desk of [freshDesk('en'), looked, half]) assert.equal(whole(desk), null);
  const theirs = whole(doing(freshDesk('en', 'z'), write('f9', 'Huda Salem')));
  for (const desk of [freshDesk('en'), looked, half]) assert.equal(stored(theirs, desk), null);
});

test('storage that is broken, foreign or hostile is left alone', () => {
  const good = whole(doing(freshDesk('en'), write('f1', 'Here')))!;
  for (const text of [null, '', 'null', '[]', '{', '{"pads":[]}', '{"pads":[{"schema":"{}"}]}', good.slice(0, -40)]) {
    assert.deepEqual(readShelf(text, 'en'), { pads: [], gone: [], highest: 0 }, String(text));
  }
  const change = (changes: object) => JSON.stringify({ pads: [{ ...entries(good)[0], ...changes }] });
  for (const changes of [{ rev: -1 }, { rev: 1e300 }, { rev: '7' }, { by: 7 }, { id: '__proto__' }, { id: '' }]) {
    assert.deepEqual(readShelf(change(changes), 'en').pads, [], JSON.stringify(changes));
  }
  const odd = load(
    change({ number: -4, torn: 'yes', answers: { f1: { text: 9 }, f2: 'x', f11: { sign: { drawn: 'M0 0"/><script>' } } } }),
  );
  assert.deepEqual([odd.pads[0]!.number, odd.pads[0]!.torn, odd.pads[0]!.answers], [1, false, {}]);
  const emptied = load(JSON.stringify({ pads: ['s0', 's1', 's2'].map((id) => ({ id, rev: 9, by: 'x', gone: true })) }));
  assert.equal(emptied.pads.length, 3, 'the samples cannot be taken off the desk');
});

test('one pad that cannot be read costs only itself', () => {
  const desk = doing(
    freshDesk('en'),
    { do: 'choose', at: 1 },
    write('f4', '0501234567'),
    { do: 'choose', at: 2 },
    write('f3', '0509876543'),
  );
  const good = entries(whole(desk));
  for (const bad of [{ schema: 'half a fi' }, { id: 's0', rev: 5, by: 'x', schema: '{"title": ' }, null, 7]) {
    const text = JSON.stringify({ pads: [bad, ...good] });
    const read = load(text);
    assert.deepEqual([said(read, 1).mobile, said(read, 2).mobile], ['0501234567', '0509876543']);
    assert.equal(said(read, 0).site, 'North yard, gate 4');
    const next = entries(stored(text, doing(read, { do: 'choose', at: 1 }, write('f4', '0500000000'))));
    assert.deepEqual(
      next.find(({ id }) => id === 's2'),
      good[1],
      'the other good pad is as it was',
    );
    const fixed = doing(read, { do: 'choose', at: 0 }, write('f9', 'Huda Salem'));
    assert.equal(said(load(stored(text, fixed)), 0).reportedBy, 'Huda Salem', 'and a change outranks the bad one');
  }
});

test('a tear in one tab and the next sheet in the other settle at once', () => {
  let [one, two] = [freshDesk('en', 'one'), freshDesk('en', 'two')];
  one = doing(one, { do: 'tear' });
  const first = stored(null, one)!;
  one = take(one, first);
  two = doing(take(two, first), { do: 'next' });
  const second = stored(first, two)!;
  one = take(one, second);
  assert.deepEqual([one.pads[0]!.number, one.pads[0]!.torn], [483, false]);
  assert.deepEqual([stored(second, one), stored(second, two)], [null, null]);
});

test('a form opened in one tab and filled in another is one pad', () => {
  let one = doing(freshDesk('en', 'one'), ...['D', 'E', 'F'].map(open));
  let text = stored(null, one);
  const two = doing(take(freshDesk('en', 'two'), text), { do: 'choose', at: 5 }, { do: 'tear' });
  text = stored(text, two);
  one = take(one, text);
  assert.equal(one.pads.length, most);
  assert.deepEqual([one.pads[5]!.torn, new Set(one.pads.map(({ id }) => id)).size], [true, most]);
});

test('starting over takes the opened forms off in every tab, and bringing the old pad back lays them down again', () => {
  const before = doing(freshDesk('en', 'one'), write('f9', 'Huda Salem'), open('Mine'));
  const cleared = doing(before, { do: 'put', desk: freshDesk('en') });
  let text = stored(stored(null, before), cleared);
  const other = take(load(stored(null, before)), text);
  assert.deepEqual([other.pads.length, other.pads[0]!.untouched], [3, true]);
  text = stored(text, doing(cleared, { do: 'put', desk: before }));
  assert.deepEqual([take(other, text).pads.length, said(take(other, text), 0).reportedBy], [4, 'Huda Salem']);
});

test('hundreds of forms opened and taken off leave no trace, and never push out a pad that is still there', () => {
  let desk = doing(freshDesk('en', 'f'), { do: 'choose', at: 2 }, write('f3', '0509876543'));
  let text = stored(null, desk);
  for (let i = 0; i < 700; i++) {
    desk = doing(desk, open(`Form ${i}`));
    text = stored(text, desk) ?? text;
    if (i % 50 === 0) desk = load(text, 'f');
  }
  const kept = load(text, 'g');
  assert.equal(kept.pads.length, most);
  assert.deepEqual(said(kept, 2), { ...said(freshDesk('en'), 2), mobile: '0509876543' });
  assert.equal(entries(text).filter(({ gone }) => gone).length, 100);
  assert.equal(stored(text, desk), null, 'what was forgotten is not written again');
});

test('taking in another tab keeps the open pad open, and the undo of the pads that did not change', () => {
  const mine = doing(freshDesk('en', 'one'), open('Mine'), { do: 'build', edit: { do: 'add', kind: 'text' } });
  const theirs = doing(freshDesk('en', 'two'), open('Theirs'), { do: 'choose', at: 0 }, write('f9', 'Huda Salem'));
  const both = take(mine, whole(theirs));
  assert.equal(both.pads.length, 5);
  assert.equal(both.pads[both.at], mine.pads[mine.at]);
  assert.equal(said(both, 0).reportedBy, 'Huda Salem');
  const typing = doing({ ...both, at: 0 }, { do: 'write', by: 'sample', field: 'f1', answer: { text: 'N' } });
  assert.equal(typing.pads[0], both.pads[0], 'the first line must not write over a person');
});

/** Tabs of one browser: they share a storage, and each hears late, or not at all while it is frozen, what the others wrote. */
class Browser {
  storage: string | null = null;
  writes = 0;
  /** The last change to every pad, as its tab would store it. */
  readonly last = new Map<string, Stamp>();
  readonly tabs: { desk: Desk; heard: string[]; frozen: boolean }[];

  constructor(tabs: number) {
    this.tabs = Array.from({ length: tabs }, (_, i) => ({ desk: freshDesk('en', `tab${i}`), heard: [], frozen: false }));
  }
  act(i: number, act: Act) {
    const tab = this.tabs[i]!;
    const before = new Map([...tab.desk.pads, ...tab.desk.gone].map((one) => [one.id, one]));
    tab.desk = deskReducer(tab.desk, act);
    const changed = new Set(
      [...tab.desk.pads, ...tab.desk.gone].filter((one) => newer(one, before.get(one.id))).map(({ id }) => id),
    );
    for (const one of entries(whole(tab.desk)))
      if (changed.has(one.id) && newer(one, this.last.get(one.id))) this.last.set(one.id, one);
  }
  save(i: number) {
    const text = stored(this.storage, this.tabs[i]!.desk);
    if (text === null) return false;
    assert.notEqual(text, this.storage, 'a write that says nothing new');
    this.storage = text;
    this.writes++;
    this.tabs[i]!.desk = take(this.tabs[i]!.desk, text);
    this.tabs.forEach((tab, other) => other !== i && !tab.frozen && tab.heard.push(text));
    return true;
  }
  hear(i: number) {
    const tab = this.tabs[i]!;
    const text = tab.heard.shift();
    if (text !== undefined) tab.desk = take(tab.desk, text);
  }
  freeze(i: number) {
    Object.assign(this.tabs[i]!, { frozen: true, heard: [] });
  }
  thaw(i: number) {
    const tab = this.tabs[i]!;
    tab.frozen = false;
    tab.desk = take(tab.desk, this.storage);
  }
}

const anyAct = (roll: Dice, desk: Desk, past: Desk[]): Act =>
  roll.pick<() => Act>([
    () => write(roll.pick(['f1', 'f9', 'f3']), roll.pick(['one', 'two', 'three', ''])),
    () => write('f1', String(roll.below(1000))),
    () => ({ do: 'tear' }),
    () => ({ do: 'next' }),
    () => ({ do: 'build', edit: { do: 'label', field: 'f1', lang: 'en', text: roll.pick(['Place', 'Site', 'Where']) } }),
    () => ({ do: 'undo' }),
    () => ({ do: 'choose', at: roll.below(desk.pads.length) }),
    () => ({ do: 'choose', at: roll.below(desk.pads.length) }),
    () => open(`Form ${roll.below(100)}`),
    () => ({ do: 'speak', lang: roll.pick(['en', 'ar'] as const) }),
    () => ({ do: 'put', desk: roll.chance(0.5) || !past.length ? freshDesk('en') : roll.pick(past) }),
  ])();

test('any number of tabs, in any order of events, end with one desk, lose no last change, and stop writing', () => {
  const met = { frozen: 0, ties: 0, gone: 0 };
  for (let seed = 1; seed <= 600; seed++) {
    const roll = dice(seed * 9973);
    const count = 2 + roll.below(2);
    const browser = new Browser(count);
    const past: Desk[] = [];
    for (let step = 0; step < 60; step++) {
      const i = roll.below(count);
      const tab = browser.tabs[i]!;
      if (tab.frozen) {
        if (roll.chance(0.25)) browser.thaw(i);
        continue;
      }
      const what = roll();
      if (what < 0.5) browser.act(i, anyAct(roll, tab.desk, past));
      else if (what < 0.72) browser.save(i);
      else if (what < 0.94) browser.hear(i);
      else {
        // Leaving a page stores it first, but a page can also be stopped before it gets that far.
        if (roll.chance(0.7)) browser.save(i);
        browser.freeze(i);
        met.frozen++;
      }
      if (roll.chance(0.1)) past.push(tab.desk);
    }
    const revisions = browser.tabs.map(({ desk }) => desk.clock);
    if (new Set(revisions).size < count) met.ties++;

    browser.tabs.forEach((tab, i) => tab.frozen && browser.thaw(i));
    let rounds = 0;
    for (let busy = true; busy; rounds++) {
      assert.ok(rounds <= count + 1, `seed ${seed}: the tabs are still writing`);
      busy = false;
      for (let i = 0; i < count; i++) busy = browser.save(i) || busy;
      for (let i = 0; i < count; i++) while (browser.tabs[i]!.heard.length) browser.hear(i);
    }
    const settled = browser.writes;
    for (let i = 0; i < count; i++) browser.save(i);
    assert.equal(browser.writes, settled, `seed ${seed}: written again without a change`);

    const all = entries(browser.storage);
    assert.equal(new Set(all.map(({ id }) => id)).size, all.length, `seed ${seed}: a pad twice`);
    assert.deepEqual(
      new Map(all.map((one) => [one.id, one])),
      new Map([...browser.last].sort(([a], [b]) => (a < b ? -1 : 1))),
      `seed ${seed}`,
    );
    for (const { desk } of browser.tabs) {
      assert.equal(whole(desk), browser.storage, `seed ${seed}: ${desk.tab} sees another desk`);
      assert.deepEqual(
        desk.pads.map(({ id }) => id),
        browser.tabs[0]!.desk.pads.map(({ id }) => id),
      );
      assert.ok(desk.pads[desk.at], `seed ${seed}: nothing is open`);
    }
    met.gone += browser.tabs[0]!.desk.gone.length;
  }
  assert.ok(met.frozen > 200 && met.ties > 30 && met.gone > 200, JSON.stringify(met));
});
