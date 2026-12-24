import { edit, draftOf, type Edit } from '../src/form/build';
import { kinds, type Field, type FormDefinition } from '../src/form/model';
import type { Answer, Answers } from '../src/form/answers';

/** A small seeded generator: a failing case is found again from the number in its message. */
export interface Dice {
  (): number;
  below(n: number): number;
  chance(p: number): boolean;
  pick<T>(list: readonly T[]): T;
}

export function dice(seed: number): Dice {
  let a = seed >>> 0;
  const next = (() => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Dice;
  next.below = (n) => Math.floor(next() * n);
  next.chance = (p) => next() < p;
  next.pick = (list) => list[next.below(list.length)]!;
  return next;
}

/** Labels that have broken things before: comment ends, inherited names, no Latin letters, quotes, emoji. */
export const labels = [
  'Site',
  'Was anyone hurt?',
  'constructor',
  'To string',
  '*/ alert(1) /*',
  '"quoted" \\ back',
  '2nd driver',
  'الموقع',
  '',
  '__proto__',
  'Site',
  'Crème brûlée',
  '🧯 Extinguisher',
  'value of',
  '${x} `y`',
  'a',
] as const;

export function anyEdit(roll: Dice, form: FormDefinition): Edit {
  const field = form.fields.length ? roll.pick(form.fields).id : 'f0';
  const fieldWithOptions = form.fields.filter((one) => one.options);
  const chosen = fieldWithOptions.length ? roll.pick(fieldWithOptions) : undefined;
  const lang = roll.pick(['en', 'en', 'ar'] as const);
  const text = roll.pick(labels);
  switch (roll.below(14)) {
    case 0:
      return { do: 'title', lang, text };
    case 1:
    case 2:
    case 3:
      return { do: 'add', kind: roll.pick(kinds), at: roll.below(form.fields.length + 1) };
    case 4:
      return { do: 'remove', field };
    case 5:
      return { do: 'move', field, to: roll.below(form.fields.length + 2) - 1 };
    case 6:
      return { do: 'label', field, lang, text };
    case 7:
      return { do: 'kind', field, kind: roll.pick(kinds) };
    case 8:
      return { do: 'required', field, on: roll.chance(0.6) };
    case 9:
      return { do: 'whole', field, on: roll.chance(0.5) };
    case 10:
      return {
        do: 'limit',
        field,
        side: roll.pick(['min', 'max'] as const),
        to: roll.pick([undefined, -3, 0, 1, 2, 3, 5, 12, 2.5]),
      };
    case 11: {
      const lead = roll.pick(form.fields.length ? form.fields : [undefined]);
      const is = lead?.options && roll.chance(0.8) ? roll.pick(lead.options).id : roll.chance(0.5);
      return { do: 'showIf', field, when: lead && roll.chance(0.9) ? { field: lead.id, is } : undefined };
    }
    case 12:
      return { do: 'addOption', field: chosen?.id ?? field };
    default: {
      const option = chosen?.options ? roll.pick(chosen.options).id : 'o0';
      return roll.chance(0.5)
        ? { do: 'removeOption', field: chosen?.id ?? field, option }
        : { do: 'labelOption', field: chosen?.id ?? field, option, lang, text };
    }
  }
}

/** A form nobody would draw, reached only through the builder. */
export function anyForm(roll: Dice, edits = 45): FormDefinition {
  let draft = draftOf({ title: { en: roll.pick(labels), ar: '' }, fields: [] });
  for (const kind of ['yesno', 'choice', 'checklist'] as const) draft = edit(draft, { do: 'add', kind });
  for (let i = 0; i < edits; i++) draft = edit(draft, anyEdit(roll, draft.form));
  for (const { id, showIf } of draft.form.fields) {
    const leads = draft.form.fields.filter((one) => one.options ?? one.kind === 'yesno');
    if (showIf || !leads.length || roll.chance(0.5)) continue;
    const lead = roll.pick(leads);
    draft = edit(draft, {
      do: 'showIf',
      field: id,
      when: { field: lead.id, is: lead.options ? roll.pick(lead.options).id : roll.chance(0.7) },
    });
  }
  return draft.form;
}

const texts = [
  '',
  ' ',
  'a',
  'ok',
  'North yard',
  '  padded  ',
  '🧯🧯',
  'دعوى',
  'x'.repeat(13),
  'two\nlines',
  '12',
  '٤٢',
  '-3',
  '2.5',
  '1e3',
  '12a',
  '.',
];
const dates = [
  '2026-12-24',
  '2024-02-29',
  '2025-02-29',
  '2026-02-30',
  '24/12/2026',
  '2026/1/5',
  '١٤٤٨-٠٧-١٤',
  '2026-13-01',
  '1899-12-31',
  '2000-02-29',
  '1900-02-29',
];
const times = ['14:20', '9:05', '24:00', '23:59', '٠٨:٣٠', '8'];
const phones = ['+966 50 123 4567', '0501234567', '12345', '٠٥٠١٢٣٤٥٦٧', '+', '(011) 234-5678'];
const emails = ['a@b.co', 'a@b', 'a b@c.sa', 'lina.aziz@example.com', '@x.sa', 'a@b..co'];

/** An answer that suits the field, unless the dice say otherwise. */
export function anyAnswer(roll: Dice, field: Field, good: number): Answer | undefined {
  if (roll.chance(0.05)) return undefined;
  const fits = roll.chance(good);
  if (!fits && roll.chance(0.15))
    return roll.pick<Answer>([{ yes: true }, { pick: 'o0' }, { text: 'hello' }, { sign: { typed: '' } }]);
  switch (field.kind) {
    case 'yesno':
      return { yes: roll.chance(0.6) };
    case 'choice':
      return { pick: roll.pick(field.options!).id };
    case 'checklist': {
      const least = fits ? (field.min ?? 1) : 0;
      const most = fits ? (field.max ?? field.options!.length) : field.options!.length;
      const shuffled = [...field.options!].sort(() => roll() - 0.5);
      return { picks: shuffled.slice(0, least + roll.below(most - least + 1)).map((option) => option.id) };
    }
    case 'signature':
      return roll.pick<Answer>([
        { sign: { typed: 'Huda' } },
        { sign: { drawn: 'M1 2L30 44' } },
        ...(fits ? [] : [{ sign: { typed: ' ' } }, { sign: { drawn: '' } }]),
      ]);
    case 'date':
      return { text: fits ? '2026-12-24' : roll.pick(dates) };
    case 'time':
      return { text: fits ? '14:20' : roll.pick(times) };
    case 'phone':
      return { text: fits ? '0501234567' : roll.pick(phones) };
    case 'email':
      return { text: fits ? 'a@b.co' : roll.pick(emails) };
    case 'number': {
      if (!fits) return { text: roll.pick(texts) };
      const low = field.min ?? (field.max ?? 10) - 10;
      return { text: String(Math.min(Math.ceil(low), field.max ?? Infinity)) };
    }
    default:
      return { text: fits ? 'x'.repeat(field.min ?? Math.min(field.max ?? 4, 4)) : roll.pick(texts) };
  }
}

export const anyAnswers = (roll: Dice, form: FormDefinition, good = 0.9): Answers =>
  Object.fromEntries(
    form.fields.flatMap((field) => {
      const answer = anyAnswer(roll, field, good);
      return answer ? [[field.id, answer]] : [];
    }),
  );

const strange: readonly unknown[] = [
  null,
  true,
  false,
  0,
  -1,
  2.5,
  7,
  1e21,
  '',
  ' ',
  'ok',
  '2026-02-30',
  '2024-02-29',
  'near\nmiss',
  '🧯',
  [],
  [1],
  ['first'],
  ['first', 'first'],
  ['first', 'second'],
  {},
  { typed: 'Huda' },
  { typed: 'Huda', drawn: 'M1 1' },
  { drawn: 'M0 0L4 4' },
  { drawn: '<svg>' },
  'first',
  'second',
];

/** The same data after somebody else's code has been at it. */
export function damage(roll: Dice, form: FormDefinition, data: Readonly<Record<string, unknown>>): unknown {
  if (roll.chance(0.02)) return roll.pick(strange);
  const copy: Record<string, unknown> = { ...data };
  const key = form.fields.length ? roll.pick(form.fields).key : 'x';
  const what = roll.below(5);
  if (what === 0) Reflect.deleteProperty(copy, key);
  else if (what === 1) copy[roll.pick(['extra', 'constructor', 'toString', 'Site'])] = roll.pick(strange);
  else copy[key] = roll.pick(strange);
  return copy;
}
