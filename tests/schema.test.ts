import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';

import { check, toData, validate, visibleFields, type Answers } from '../src/form/answers';
import { draftOf, edit } from '../src/form/build';
import { problems, type FormDefinition } from '../src/form/model';
import { answersFor, samples } from '../src/form/samples';
import { openSchema, toJsonSchema } from '../src/form/schema';
import { anyAnswers, anyForm, damage, dice } from './generate';

/** Ajv as it comes, strict mode included. A warning would mean the file is not as plain as it claims. */
function compile(form: FormDefinition) {
  const complain = (...words: unknown[]) => assert.fail(words.join(' '));
  const ajv = new Ajv2020({ logger: { log: complain, warn: complain, error: complain } });
  // What a visitor pastes elsewhere is the saved text, so that is what gets compiled.
  return ajv.compile(JSON.parse(JSON.stringify(toJsonSchema(form))));
}
const seeds = Array.from({ length: 250 }, (_, i) => i + 1);

test('the exported schema accepts a filled sheet exactly when the form does', () => {
  const seen = { yes: 0, no: 0 };
  for (const seed of seeds) {
    const roll = dice(seed);
    const form = anyForm(roll);
    const accepts = compile(form);
    for (let i = 0; i < 24; i++) {
      const answers = anyAnswers(roll, form, i % 2 ? 1 : 0.5);
      const data = JSON.parse(JSON.stringify(toData(form, answers)));
      const clean = validate(form, answers).length === 0;
      assert.equal(accepts(data), clean, `seed ${seed}, sheet ${i}: ${JSON.stringify(data)}`);
      seen[clean ? 'yes' : 'no']++;
    }
  }
  const share = seen.yes / (seen.yes + seen.no);
  assert.ok(share > 0.25 && share < 0.75, `both answers must be common, or this proves little: ${JSON.stringify(seen)}`);
});

test('data from elsewhere is judged the same by the form and by the schema', () => {
  const seen = { yes: 0, no: 0 };
  for (const seed of seeds) {
    const roll = dice(seed * 7919);
    const form = anyForm(roll);
    const accepts = compile(form);
    for (let i = 0; i < 24; i++) {
      const data = damage(roll, form, toData(form, anyAnswers(roll, form, 1)));
      const clean = check(form, data).length === 0;
      assert.equal(accepts(data), clean, `seed ${seed}, data ${i}: ${JSON.stringify(data)}`);
      seen[clean ? 'yes' : 'no']++;
    }
  }
  assert.ok(seen.yes > 500 && seen.no > 500, JSON.stringify(seen));
});

test('a field that is not asked is never required and never appears in the data', () => {
  let hidden = 0;
  for (const seed of seeds) {
    const roll = dice(seed * 104729);
    const form = anyForm(roll);
    const answers = anyAnswers(roll, form, 0.9);
    const visible = visibleFields(form, answers);
    const data = toData(form, answers);
    const issues = validate(form, answers);
    for (const field of form.fields.filter((one) => !visible.includes(one))) {
      hidden++;
      assert.ok(!Object.hasOwn(data, field.key), `seed ${seed}: ${field.key} leaked`);
      assert.ok(!issues.some((issue) => issue.field === field.id), `seed ${seed}: ${field.key} was held against the visitor`);
    }
  }
  assert.ok(hidden > 200, `${hidden} hidden fields`);
});

test('a field behind an unasked field is not asked either', () => {
  const [, exit] = samples('en');
  let draft = draftOf(exit!.form);
  const id = (key: string) => draft.form.fields.find((field) => field.key === key)!.id;
  draft = edit(draft, { do: 'add', kind: 'yesno' });
  const middle = draft.form.fields.at(-1)!;
  draft = edit(draft, { do: 'showIf', field: middle.id, when: { field: id('carryingGoods'), is: true } });
  draft = edit(draft, { do: 'add', kind: 'text' });
  const last = draft.form.fields.at(-1)!;
  draft = edit(draft, { do: 'required', field: last.id, on: true });
  draft = edit(draft, { do: 'showIf', field: last.id, when: { field: middle.id, is: true } });
  const answers = { ...exit!.answers, [middle.id]: { yes: true }, [last.id]: { text: 'kept on the paper' } };
  const asked = (given: Answers) => visibleFields(draft.form, given).map((field) => field.id);
  assert.ok(asked(answers).includes(last.id));
  const closed = { ...answers, [id('carryingGoods')]: { yes: false } };
  assert.ok(!asked(closed).includes(middle.id) && !asked(closed).includes(last.id));
  const data = toData(draft.form, closed);
  assert.ok(!(middle.key in data) && !(last.key in data));
});

test('writing that cannot be read as its type is refused by both, not dropped from the data', () => {
  const [, exit] = samples('en');
  const odometer = exit!.form.fields.find((field) => field.key === 'odometer')!;
  const answers = { ...exit!.answers, [odometer.id]: { text: '12a' } };
  assert.equal(toData(exit!.form, answers).odometer, '12a');
  assert.deepEqual(
    validate(exit!.form, answers).filter((issue) => issue.field === odometer.id),
    [{ field: odometer.id, rule: 'type' }],
  );
});

test('a number that a computer would round is refused, not rounded', () => {
  let draft = draftOf({ title: { en: 'Numbers', ar: '' }, fields: [] });
  draft = edit(draft, { do: 'add', kind: 'number' });
  const accepts = compile(draft.form);
  const { id, key } = draft.form.fields[0]!;
  const read = (text: string) => toData(draft.form, { [id]: { text } })[key];
  for (const text of ['12345678901234567890', '9007199254740993', '0.12345678901234567891', '-98765432109876543.21']) {
    assert.equal(read(text), text);
    assert.ok(!accepts({ [key]: read(text) }) && validate(draft.form, { [id]: { text } }).length === 1, text);
  }
  const kept: Record<string, number> = {
    '0042.500': 42.5,
    '.5': 0.5,
    '+7': 7,
    '-0': 0,
    '0.0000001': 1e-7,
    '100000000000000000000000': 1e23,
    '٤٢٫٥': 42.5,
    '9007199254740991': 9007199254740991,
  };
  for (const [text, number] of Object.entries(kept)) assert.equal(read(text), number, text);
});

test('days are real days, and Arabic digits are digits', () => {
  const [safety] = samples('en');
  const { form } = safety!;
  const read = (date: string) => {
    const answers = answersFor(form, { date });
    return {
      date: toData(form, answers).date,
      wrong: validate(form, answers).some((issue) => issue.field === 'f2' && issue.rule === 'pattern'),
    };
  };
  assert.deepEqual(read('24/12/2026'), { date: '2026-12-24', wrong: false });
  assert.deepEqual(read('٢٤/١٢/٢٠٢٦'), { date: '2026-12-24', wrong: false });
  assert.deepEqual(read('2024-02-29'), { date: '2024-02-29', wrong: false });
  assert.deepEqual(read('2023-02-29'), { date: '2023-02-29', wrong: true });
  assert.deepEqual(read('1900-02-29'), { date: '1900-02-29', wrong: true });
  for (let day = Date.UTC(1900, 0, 1); day < Date.UTC(2100, 0, 1); day += 86_400_000) {
    const date = new Date(day).toISOString().slice(0, 10);
    assert.ok(!read(date).wrong, date);
  }
});

test('letters are counted as JSON Schema counts them: an emoji is one', () => {
  let draft = draftOf({ title: { en: 'Emoji', ar: '' }, fields: [] });
  draft = edit(draft, { do: 'add', kind: 'text' });
  const { id, key } = draft.form.fields[0]!;
  draft = edit(draft, { do: 'limit', field: id, side: 'max', to: 2 });
  const accepts = compile(draft.form);
  assert.ok(accepts({ [key]: '🧯🧯' }) && !check(draft.form, { [key]: '🧯🧯' }).length);
  assert.ok(!accepts({ [key]: '🧯🧯🧯' }) && check(draft.form, { [key]: '🧯🧯🧯' }).length);
});

test('a saved form opens as the same form', () => {
  for (const seed of seeds) {
    const form = anyForm(dice(seed * 31));
    const saved = JSON.stringify(toJsonSchema(form), null, 2);
    const opened = openSchema(saved);
    assert.ok(opened.ok, `seed ${seed}: ${JSON.stringify(opened)}`);
    assert.deepEqual(sameIds(opened.form), sameIds(form), `seed ${seed}`);
    assert.deepEqual(problems(opened.form), []);
  }
  for (const { form } of samples('en')) {
    const opened = openSchema(JSON.stringify(toJsonSchema(form)));
    assert.deepEqual(opened, { ok: true, form });
  }
});

/** Ids are private to a sitting, so two forms are the same when they match with ids replaced by positions. */
function sameIds(form: FormDefinition): FormDefinition {
  const fieldId = new Map(form.fields.map((field, i) => [field.id, `f${i}`]));
  const optionId = (field: string, id: string | boolean) =>
    typeof id === 'boolean'
      ? id
      : `o${form.fields.find((one) => one.id === field)?.options?.findIndex((option) => option.id === id)}`;
  return {
    ...form,
    fields: form.fields.map(({ spare: _spare, ...field }) => ({
      ...field,
      id: fieldId.get(field.id)!,
      ...(field.options && { options: field.options.map((option, i) => ({ ...option, id: `o${i}` })) }),
      ...(field.showIf && {
        showIf: { field: fieldId.get(field.showIf.field)!, is: optionId(field.showIf.field, field.showIf.is) },
      }),
    })),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

test('a file that says something the form cannot is refused, and the place is named', () => {
  const saved = JSON.stringify(toJsonSchema(samples('en')[0]!.form));
  const changed = (change: (file: Loose) => void) => {
    const file = JSON.parse(saved);
    change(file);
    return openSchema(JSON.stringify(file));
  };
  const at = (path: string) => ({ ok: false, why: 'notOurs', at: path });
  assert.deepEqual(openSchema('{"title": '), { ok: false, why: 'notJson' });
  assert.deepEqual(openSchema('[]'), { ok: false, why: 'notAForm' });
  assert.deepEqual(openSchema('{"name":"triplicate"}'), { ok: false, why: 'notAForm' });
  assert.deepEqual(
    changed((f) => (f.properties.site.pattern = '^A')),
    at('properties.site.pattern'),
  );
  assert.deepEqual(
    changed((f) => (f.properties.site.format = 'uri')),
    at('properties.site.format'),
  );
  assert.deepEqual(
    changed((f) => f.required.push('mobile')),
    at('required[7]'),
  );
  assert.deepEqual(
    changed((f) => (f.allOf[0].if.required = [])),
    at('allOf[0].if.required[0]'),
  );
  assert.deepEqual(
    changed((f) => (f.allOf[0].if.properties = { constructor: { const: true } })),
    at('allOf'),
  );
  assert.deepEqual(
    changed((f) => (f.properties = JSON.parse('{"__proto__": {"type": "boolean"}}'))),
    at('properties.__proto__'),
  );
  assert.deepEqual(
    changed((f) => (f.additionalProperties = true)),
    at('additionalProperties'),
  );
  assert.deepEqual(
    changed((f) => (f.properties.whatWasIt.oneOf[1].const = 'near-miss')),
    { ok: false, why: 'notAForm' },
  );
  assert.deepEqual(openSchema(' '.repeat(400_001)), { ok: false, why: 'tooBig' });
});
