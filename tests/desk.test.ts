import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toData, validate } from '../src/form/answers';
import { draftOf } from '../src/form/build';
import { printJson } from '../src/form/print';
import { toJsonSchema } from '../src/form/schema';
import { cuts, drop, wholeWay } from '../src/studio/bend';
import { blend, deskReducer, freshDesk, most, packDesk, unpackDesk, type Desk } from '../src/studio/desk';
import { anyAnswers, anyForm, dice } from './generate';

test('a desk comes back from storage saying the same', () => {
  for (let seed = 1; seed <= 120; seed++) {
    const roll = dice(seed * 2003);
    const form = anyForm(roll);
    const answers = anyAnswers(roll, form, 0.8);
    const pad = {
      ...freshDesk('en').pads[0]!,
      untouched: false,
      draft: draftOf(form),
      answers,
      number: seed,
      torn: roll.chance(0.5),
    };
    const back = unpackDesk(packDesk({ pads: [pad], at: 0 }), 'en')!.pads[0]!;
    assert.deepEqual(toJsonSchema(back.draft.form), toJsonSchema(form));
    assert.deepEqual(toData(back.draft.form, back.answers), toData(form, answers), `seed ${seed}`);
    assert.deepEqual([back.number, back.torn], [seed, pad.torn]);
  }
});

test('storage that is broken, foreign or hostile is left alone', () => {
  const good = packDesk(deskReducer(freshDesk('en'), { do: 'write', field: 'f1', answer: { text: 'Here' } }));
  for (const text of [null, '', 'null', '[]', '{', '{"pads":[]}', '{"pads":[{"schema":"{}"}]}', good.slice(0, -40)]) {
    assert.equal(unpackDesk(text, 'en'), null, String(text));
  }
  const file = JSON.parse(good);
  file.pads[0].number = -4;
  file.pads[0].answers = {
    f1: { text: 9 },
    f2: 'x',
    f11: { sign: { drawn: 'M0 0"/><script>' } },
    __proto__: { f3: { yes: true } },
  };
  const desk = unpackDesk(JSON.stringify(file), 'en')!;
  assert.deepEqual([desk.at, desk.pads[0]!.number, desk.pads[0]!.answers], [0, 1, {}]);
});

const write = (desk: Desk, field: string, text: string) => deskReducer(desk, { do: 'write', field, answer: { text } });
const turnTo = (desk: Desk, at: number) => deskReducer(desk, { do: 'choose', at });
const saying = (text: string) => unpackDesk(text, 'en')!.pads.map((pad) => toData(pad.draft.form, pad.answers));

test('what a tab stores and reads back is the same text, so reading alone never makes it write', () => {
  for (let seed = 1; seed <= 80; seed++) {
    const roll = dice(seed * 5081);
    const form = anyForm(roll);
    const [first, ...rest] = freshDesk('ar').pads;
    const pad = { ...first!, untouched: false, draft: draftOf(form), answers: anyAnswers(roll, form, 0.7) };
    const text = packDesk({ pads: [pad, ...rest], at: 0 });
    assert.equal(packDesk(unpackDesk(text, 'en')!), text, `seed ${seed}`);
  }
});

test('an untouched desk is the same in both languages, also half way through its first line', () => {
  const half = deskReducer(freshDesk('en'), { do: 'write', by: 'sample', field: 'f1', answer: { text: 'Nor' } });
  assert.equal(packDesk(half), packDesk(freshDesk('ar')));
  assert.equal(saying(packDesk(half))[0]!.site, 'North yard, gate 4');
});

test('a tab writes only the pads it changed', () => {
  const start = freshDesk('en');
  const base = packDesk(start);
  const theirs = packDesk(write(start, 'f9', 'Huda Salem'));
  assert.equal(blend(base, base, theirs), theirs);
  const mine = packDesk(write(turnTo(start, 1), 'f4', '0501234567'));
  const both = saying(blend(base, mine, theirs));
  assert.deepEqual([both[0]!.reportedBy, both[1]!.mobile], ['Huda Salem', '0501234567']);
  assert.equal(blend(base, mine, null), mine);
  assert.equal(blend(base, mine, 'not a desk'), mine);
});

test('two tabs that each open a form keep both, and one that starts over clears the rest', () => {
  const start = freshDesk('en');
  const open = (en: string) => deskReducer(start, { do: 'open', form: { title: { en, ar: '' }, fields: [] } });
  const titles = (text: string) => unpackDesk(text, 'en')!.pads.map((pad) => pad.draft.form.title.en);
  const base = packDesk(start);
  assert.deepEqual(titles(blend(base, packDesk(open('Mine')), packDesk(open('Theirs')))).slice(3), ['Mine', 'Theirs']);
  const full = packDesk(open('Mine'));
  assert.deepEqual(titles(blend(full, base, full)).slice(3), []);
});

test('taking in another tab keeps the undo of the pads it did not change', () => {
  const edited = deskReducer(turnTo(freshDesk('en'), 1), { do: 'build', edit: { do: 'remove', field: 'f2' } });
  const other = write(turnTo(unpackDesk(packDesk(edited), 'en')!, 0), 'f9', 'Huda Salem');
  const taken = deskReducer(edited, { do: 'take', desk: unpackDesk(packDesk(other), 'en')! });
  assert.equal(taken.pads[1], edited.pads[1]);
  assert.deepEqual(
    [taken.at, taken.pads[1]!.draft.past.length, toData(taken.pads[0]!.draft.form, taken.pads[0]!.answers).reportedBy],
    [1, 1, 'Huda Salem'],
  );
  const typing = deskReducer(turnTo(taken, 0), { do: 'write', by: 'sample', field: 'f1', answer: { text: 'N' } });
  assert.equal(typing.pads[0], taken.pads[0], 'the first line must not write over a person');
});

test('the next sheet is empty and has the next number, and the form stays as it was edited', () => {
  const steps = [
    { do: 'build', edit: { do: 'label', field: 'f1', lang: 'en', text: 'Place' } },
    { do: 'tear' },
    { do: 'next' },
  ] as const;
  const [pad] = steps.reduce<Desk>(deskReducer, freshDesk('en')).pads;
  assert.deepEqual([pad!.number, pad!.torn, pad!.answers, pad!.draft.form.fields[0]!.key], [483, false, {}, 'place']);
  assert.ok(validate(pad!.draft.form, pad!.answers).length > 0);
});

test('a full desk gives up only its last pad, and only samples call themselves made up', () => {
  const { form } = freshDesk('en').pads[0]!.draft;
  const open = (desk: Desk, en: string) => deskReducer(desk, { do: 'open', form: { ...form, title: { en, ar: '' } } });
  const names = (desk: Desk) => desk.pads.map((pad) => pad.draft.form.title.en);
  const full = ['D', 'E', 'F'].reduce(open, freshDesk('en'));
  assert.equal(full.pads.length, most);
  const next = open(full, 'G');
  assert.deepEqual([names(next).slice(0, 5), names(next)[5], next.at], [names(full).slice(0, 5), 'G', 5]);
  assert.deepEqual(
    unpackDesk(packDesk(next), 'en')!.pads.map((pad) => pad.sample),
    [true, true, true, false, false, false],
  );
});

test('samples follow the language until somebody writes on them', () => {
  const touched = deskReducer(freshDesk('en'), { do: 'write', field: 'f9', answer: { text: 'Huda' } });
  const spoken = deskReducer(touched, { do: 'speak', lang: 'ar' });
  assert.equal(spoken.pads[0], touched.pads[0]);
  assert.equal(toData(spoken.pads[1]!.draft.form, spoken.pads[1]!.answers).driver, 'عمر حداد');
});

test('laying out JSON for paper changes only the spaces', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const schema = toJsonSchema(anyForm(dice(seed)));
    for (const width of [20, 53, 80, Infinity]) assert.deepEqual(JSON.parse(printJson(schema, width)), schema);
  }
});

test('paper keeps its length while it is torn: it starts flat, bends, and ends flat and lifted', () => {
  const [width, count, height] = [592, 16, 66];
  const flat = Array.from({ length: count + 1 }, (_, i) => (i * width) / count);
  assert.deepEqual(
    cuts(0, 0, width, count, height).map(({ x }) => Math.round(x)),
    flat,
  );
  for (let front = 0; front <= wholeWay(width); front += 40) {
    const edges = cuts(front, 0, width, count, height);
    for (let i = 0; i < count; i++) {
      const [a, b] = [edges[i]!, edges[i + 1]!];
      assert.ok(Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - width / count) < 1e-6);
    }
  }
  assert.ok(cuts(wholeWay(width), 0, width, count, height).every(({ y, z }) => y === drop && z === height));
});
