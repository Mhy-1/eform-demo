import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toData, type Answers } from '../src/form/answers';
import { draftOf, edit, redo, settle, undo, type Draft, type Edit } from '../src/form/build';
import { kinds, problems, type FormDefinition } from '../src/form/model';
import { answersFor, samples } from '../src/form/samples';
import { toJsonSchema } from '../src/form/schema';
import { anyEdit, anyForm, dice } from './generate';

const all = (draft: Draft, ...edits: Edit[]) => edits.reduce(edit, draft);
const [safety, , starter] = samples('en');
const find = (form: FormDefinition, key: string) => form.fields.find((field) => field.key === key)!;

test('no run of edits can leave a form that contradicts itself', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const roll = dice(seed * 6151);
    let draft = draftOf(anyForm(roll, 10));
    for (let i = 0; i < 40; i++) {
      const change = anyEdit(roll, draft.form);
      draft = roll.chance(0.1) ? undo(draft) : roll.chance(0.05) ? redo(draft) : edit(draft, change);
      assert.deepEqual(problems(draft.form), [], `seed ${seed}, edit ${i}: ${JSON.stringify(change)}`);
    }
  }
});

test('undo walks back to the first form and redo comes forward again', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const roll = dice(seed * 389);
    const start = draftOf(anyForm(roll, 8));
    let draft = start;
    for (let i = 0; i < 30; i++) draft = settle(edit(draft, anyEdit(roll, draft.form)));
    let back = draft;
    while (back.past.length) back = undo(back);
    assert.equal(back.form, start.form);
    while (back.future.length) back = redo(back);
    assert.equal(back.form, draft.form);
  }
});

test('renaming and moving a field keeps its answer, under its new name and in its new place', () => {
  const before = draftOf(safety!.form);
  const id = find(before.form, 'reportedBy').id;
  const answers: Answers = { ...safety!.answers, [id]: { text: 'Huda Salem' } };
  const after = all(before, { do: 'label', field: id, lang: 'en', text: 'Seen by' }, { do: 'move', field: id, to: 0 });
  assert.equal(Object.entries(toData(after.form, answers))[0]?.join(': '), 'seenBy: Huda Salem');
  assert.equal(Object.keys(toData(after.form, answers)).length, Object.keys(toData(before.form, answers)).length);
  const relabelled = all(before, { do: 'labelOption', field: 'f4', option: 'o1', lang: 'en', text: 'Close call' });
  assert.equal(toData(relabelled.form, answers).whatWasIt, 'close-call');
});

test('changing the type and back brings the answer back', () => {
  const start = draftOf(safety!.form);
  const asNumber = edit(start, { do: 'kind', field: 'f1', kind: 'yesno' });
  assert.ok(!('site' in toData(asNumber.form, safety!.answers)));
  const back = edit(asNumber, { do: 'kind', field: 'f1', kind: 'text' });
  assert.equal(toData(back.form, safety!.answers).site, 'North yard, gate 4');
});

test('every type there and back leaves the form and the data as they were', () => {
  const start = draftOf(starter!.form);
  // As it stands, without what is only remembered for the way back.
  const active = (form: FormDefinition) => ({ ...form, fields: form.fields.map(({ spare: _spare, ...field }) => field) });
  for (const field of start.form.fields) {
    for (const kind of kinds) {
      const there = edit(start, { do: 'kind', field: field.id, kind });
      assert.deepEqual(problems(there.form), [], `${field.key} as ${kind}`);
      assert.ok(!JSON.stringify(toJsonSchema(there.form)).includes('spare'));
      const back = edit(there, { do: 'kind', field: field.id, kind: field.kind });
      assert.deepEqual(active(back.form), active(start.form), `${field.key} to ${kind} and back`);
      assert.deepEqual(toData(back.form, starter!.answers), toData(start.form, starter!.answers));
    }
  }
});

test('by way of every other pair of types, nothing is lost either', () => {
  const start = draftOf(starter!.form);
  const { id, options, showIf: _showIf } = find(start.form, 'toHandOver');
  for (const one of kinds) {
    for (const two of kinds) {
      const back = all(
        start,
        { do: 'kind', field: id, kind: one },
        { do: 'kind', field: id, kind: two },
        { do: 'kind', field: id, kind: 'checklist' },
      );
      assert.deepEqual(find(back.form, 'toHandOver').options, options, `${one}, ${two}`);
      assert.deepEqual(find(back.form, 'bootSize').showIf, find(start.form, 'bootSize').showIf, `${one}, ${two}`);
    }
  }
});

test('a condition set in the meantime, or taken away, is not overruled by the way back', () => {
  const start = draftOf(starter!.form);
  const lead = find(start.form, 'contract').id;
  const waiting = find(start.form, 'endsOn').id;
  const team = find(start.form, 'team');
  const when = { field: team.id, is: team.options![0]!.id };
  const away = edit(start, { do: 'kind', field: lead, kind: 'text' });
  assert.deepEqual(away.released, [waiting]);
  const changed = all(away, { do: 'showIf', field: waiting, when }, { do: 'kind', field: lead, kind: 'choice' });
  assert.deepEqual(find(changed.form, 'endsOn').showIf, when);
  const cleared = all(
    away,
    { do: 'showIf', field: waiting, when },
    { do: 'showIf', field: waiting, when: undefined },
    { do: 'kind', field: lead, kind: 'choice' },
  );
  assert.equal(find(cleared.form, 'endsOn').showIf, undefined);
});

test('a new field never inherits the answer of a deleted one', () => {
  const start = draftOf(safety!.form);
  const last = start.form.fields.at(-1)!.id;
  const seen = new Set(start.form.fields.map((field) => field.id));
  let draft = edit(start, { do: 'remove', field: last });
  for (let i = 0; i < 5; i++) {
    draft = edit(draft, { do: 'add', kind: 'text' });
    const { id } = draft.form.fields.at(-1)!;
    assert.ok(!seen.has(id), `${id} was used before`);
    seen.add(id);
    draft = undo(draft);
  }
});

test('deleting a field frees the ones that waited on it, says which, and one undo restores both', () => {
  const start = draftOf(starter!.form);
  const lead = find(start.form, 'contract').id;
  const waiting = find(start.form, 'endsOn').id;
  const draft = edit(start, { do: 'remove', field: lead });
  assert.deepEqual(draft.released, [waiting]);
  assert.equal(find(draft.form, 'endsOn').showIf, undefined);
  assert.equal(toJsonSchema(draft.form).allOf?.length, 1);
  assert.equal(undo(draft).form, start.form);
});

test('so does deleting the option they waited for, or changing the type of the field', () => {
  const start = draftOf(starter!.form);
  const { id, options } = find(start.form, 'contract');
  const waiting = find(start.form, 'endsOn').id;
  const fixed = options!.find((option) => option.value === 'fixed-term')!.id;
  assert.deepEqual(edit(start, { do: 'removeOption', field: id, option: fixed }).released, [waiting]);
  assert.deepEqual(edit(start, { do: 'removeOption', field: id, option: options![0]!.id }).released, []);
  assert.deepEqual(edit(start, { do: 'kind', field: id, kind: 'text' }).released, [waiting]);
});

test('two fields cannot wait on each other', () => {
  let draft = draftOf({ title: { en: 'Loop', ar: '' }, fields: [] });
  draft = all(draft, { do: 'add', kind: 'yesno' }, { do: 'add', kind: 'yesno' }, { do: 'add', kind: 'yesno' });
  const [a, b, c] = draft.form.fields.map((field) => field.id) as [string, string, string];
  draft = all(
    draft,
    { do: 'showIf', field: b, when: { field: a, is: true } },
    { do: 'showIf', field: c, when: { field: b, is: true } },
  );
  assert.equal(edit(draft, { do: 'showIf', field: a, when: { field: c, is: true } }), draft);
  assert.equal(edit(draft, { do: 'showIf', field: a, when: { field: a, is: true } }), draft);
});

test('a word is one step to undo, and a limit on its way to 200 does not disturb the other one', () => {
  const start = draftOf(safety!.form);
  const typed = ['P', 'Pl', 'Pla', 'Place'].reduce((d, text) => edit(d, { do: 'label', field: 'f1', lang: 'en', text }), start);
  assert.equal(typed.form.fields[0]!.key, 'place');
  assert.equal(undo(typed).form, start.form);
  const limited = [2, 20, 200].reduce((d, to) => edit(d, { do: 'limit', field: 'f5', side: 'max', to }), start);
  assert.deepEqual([find(limited.form, 'whatHappened').min, find(limited.form, 'whatHappened').max], [10, 200]);
  const crossed = edit(settle(limited), { do: 'limit', field: 'f5', side: 'max', to: 4 });
  assert.deepEqual([find(crossed.form, 'whatHappened').min, find(crossed.form, 'whatHappened').max], [4, 4]);
});

test('keys stay plain and unique, whatever the labels say', () => {
  let draft = draftOf({ title: { en: '', ar: 'نموذج' }, fields: [] });
  for (const text of ['Site', 'Site', 'constructor', '__proto__', 'الموقع', '2nd driver', 'Crème brûlée']) {
    draft = edit(draft, { do: 'add', kind: 'text' });
    draft = settle(edit(draft, { do: 'label', field: draft.form.fields.at(-1)!.id, lang: 'en', text }));
  }
  assert.deepEqual(
    draft.form.fields.map((field) => field.key),
    ['site', 'site2', 'constructor2', 'proto', 'field', 'field2ndDriver', 'cremeBrulee'],
  );
});

test('the samples are sound, and each is a few answers short', () => {
  for (const lang of ['en', 'ar'] as const) {
    for (const { form, answers } of samples(lang)) {
      assert.deepEqual(problems(form), []);
      assert.ok(Object.keys(answers).length >= 6);
    }
  }
  assert.deepEqual(answersFor(safety!.form, { whatWasIt: 'spill' }), { f4: { pick: 'o4' } });
});
