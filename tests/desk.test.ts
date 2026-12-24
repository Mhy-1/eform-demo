import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toData, validate } from '../src/form/answers';
import { cuts, drop, wholeWay } from '../src/studio/bend';
import { printJson } from '../src/form/print';
import { toJsonSchema } from '../src/form/schema';
import { deskReducer, freshDesk, most, type Desk } from '../src/studio/desk';
import { anyForm, dice } from './generate';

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
    next.pads.map((pad) => pad.sample),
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
