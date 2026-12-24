import {
  counts,
  hasLimits,
  hasOptions,
  holdsTogether,
  keyFor,
  limits,
  valueFor,
  type Condition,
  type Field,
  type FormDefinition,
  type Kind,
  type Option,
  type Words,
} from './model';

type Lang = keyof Words;

export type Edit =
  | { readonly do: 'title'; readonly lang: Lang; readonly text: string }
  | { readonly do: 'add'; readonly kind: Kind; readonly at?: number }
  | { readonly do: 'remove'; readonly field: string }
  | { readonly do: 'move'; readonly field: string; readonly to: number }
  | { readonly do: 'label'; readonly field: string; readonly lang: Lang; readonly text: string }
  | { readonly do: 'kind'; readonly field: string; readonly kind: Kind }
  | { readonly do: 'required'; readonly field: string; readonly on: boolean }
  | { readonly do: 'whole'; readonly field: string; readonly on: boolean }
  | { readonly do: 'limit'; readonly field: string; readonly side: 'min' | 'max'; readonly to: number | undefined }
  | { readonly do: 'showIf'; readonly field: string; readonly when: Condition | undefined }
  | { readonly do: 'addOption'; readonly field: string }
  | { readonly do: 'removeOption'; readonly field: string; readonly option: string }
  | { readonly do: 'labelOption'; readonly field: string; readonly option: string; readonly lang: Lang; readonly text: string };

export interface Draft {
  readonly form: FormDefinition;
  readonly past: readonly FormDefinition[];
  readonly future: readonly FormDefinition[];
  /** Counts up through undo as well. An id used twice would hand a new field the answer of a deleted one. */
  readonly serial: number;
  /** The edit that is still being typed, so that a word is one step to undo and not one step per letter. */
  readonly typing: string | null;
  /** Ids of fields whose condition the last edit had to drop. */
  readonly released: readonly string[];
}

export const draftOf = (form: FormDefinition): Draft => {
  const ids = form.fields.flatMap((field) => [field.id, ...(field.options ?? []).map((option) => option.id)]);
  const serial = Math.max(0, ...ids.map((id) => Number(id.replace(/\D/g, '')) || 0));
  return { form, past: [], future: [], serial, typing: null, released: [] };
};

const starters: readonly Words[] = [
  { en: 'First', ar: 'الأول' },
  { en: 'Second', ar: 'الثاني' },
];
const names: Record<Kind, Words> = {
  text: { en: 'New line', ar: 'سطر جديد' },
  long: { en: 'Details', ar: 'التفاصيل' },
  number: { en: 'Number', ar: 'العدد' },
  date: { en: 'Date', ar: 'التاريخ' },
  time: { en: 'Time', ar: 'الوقت' },
  choice: { en: 'Pick one', ar: 'اختر واحدًا' },
  checklist: { en: 'Tick all that apply', ar: 'أشِّر على ما ينطبق' },
  yesno: { en: 'Yes or no?', ar: 'نعم أو لا؟' },
  email: { en: 'Email', ar: 'البريد الإلكتروني' },
  phone: { en: 'Mobile', ar: 'الجوال' },
  signature: { en: 'Signature', ar: 'التوقيع' },
};

/**
 * One edit to the form. An edit that changes nothing, or cannot be made, returns the same draft.
 * Typing on is applied to the form as it was before the first letter: on the way to a limit of 200 there is a moment
 * when it says 2, and that moment must leave no trace.
 */
export function edit(draft: Draft, change: Edit): Draft {
  const typing = typingTag(change);
  const before = typing !== null && typing === draft.typing ? draft.past.at(-1) : undefined;
  const base = before ?? draft.form;
  const turned = change.do === 'kind' ? change.field : null;
  const { form, released } = repaired(apply(base, change, draft.serial), turned);
  if (form === base) return before ? { ...draft, form, past: draft.past.slice(0, -1), typing: null, released } : draft;
  return {
    form,
    past: before ? draft.past : [...draft.past.slice(-99), base],
    future: [],
    serial: draft.serial + 3,
    typing,
    released,
  };
}

const typingTag = (change: Edit) =>
  change.do === 'title' || change.do === 'label' || change.do === 'labelOption' || change.do === 'limit'
    ? JSON.stringify({ ...change, text: 0, to: 0 })
    : null;

/** The pencil was lifted: whatever is typed next is its own step. */
export const settle = (draft: Draft): Draft => (draft.typing === null ? draft : { ...draft, typing: null });

export function undo(draft: Draft): Draft {
  const form = draft.past.at(-1);
  if (!form) return draft;
  return { ...draft, form, past: draft.past.slice(0, -1), future: [draft.form, ...draft.future], typing: null, released: [] };
}

export function redo(draft: Draft): Draft {
  const [form, ...future] = draft.future;
  if (!form) return draft;
  return { ...draft, form, past: [...draft.past, draft.form], future, typing: null, released: [] };
}

const clean = (text: string) => text.replace(/\p{Cc}+/gu, ' ').slice(0, limits.label);

function apply(form: FormDefinition, change: Edit, serial: number): FormDefinition {
  if (change.do === 'title') {
    const text = clean(change.text);
    return form.title[change.lang] === text ? form : { ...form, title: { ...form.title, [change.lang]: text } };
  }
  if (change.do === 'add') {
    if (form.fields.length >= limits.fields) return form;
    const label = names[change.kind];
    const field: Field = {
      id: `f${serial + 1}`,
      key: keyFor(label.en, keysBut(form)),
      kind: change.kind,
      label,
      required: false,
      ...(hasOptions(change.kind) && { options: freshOptions(serial) }),
    };
    const at = Math.min(Math.max(change.at ?? form.fields.length, 0), form.fields.length);
    return { ...form, fields: form.fields.toSpliced(at, 0, field) };
  }
  const at = form.fields.findIndex((field) => field.id === change.field);
  const field = form.fields[at];
  if (!field) return form;
  if (change.do === 'remove') return { ...form, fields: form.fields.toSpliced(at, 1) };
  if (change.do === 'move') {
    const to = Math.min(Math.max(change.to, 0), form.fields.length - 1);
    return to === at ? form : { ...form, fields: form.fields.toSpliced(at, 1).toSpliced(to, 0, field) };
  }
  const next = changed(form, field, change, serial);
  return next === field ? form : { ...form, fields: form.fields.with(at, next) };
}

const keysBut = (form: FormDefinition, id?: string) =>
  new Set(form.fields.filter((field) => field.id !== id).map((field) => field.key));

const freshOptions = (serial: number): Option[] =>
  starters.map((label, i) => ({ id: `o${serial + 2 + i}`, value: valueFor(label.en, new Set()), label }));

function changed(
  form: FormDefinition,
  field: Field,
  change: Exclude<Edit, { do: 'title' | 'add' | 'remove' | 'move' }>,
  serial: number,
): Field {
  switch (change.do) {
    case 'label': {
      const label = { ...field.label, [change.lang]: clean(change.text) };
      if (label.en === field.label.en && label.ar === field.label.ar) return field;
      return { ...field, label, key: change.lang === 'en' ? keyFor(label.en, keysBut(form, field.id)) : field.key };
    }
    case 'kind': {
      if (change.kind === field.kind) return field;
      const { min, max, whole, options = field.spare?.options, spare, ...rest } = field;
      const [was, is] = [counts(field.kind), counts(change.kind)];
      const kept = { ...spare?.limits, ...(was && { [was]: { ...limitsOf(min, max), ...(whole && { whole }) } }) };
      return {
        ...rest,
        kind: change.kind,
        ...(is && kept[is]),
        ...(hasOptions(change.kind) && { options: options ?? freshOptions(serial) }),
        spare: { ...spare, limits: kept, ...(options && { options }) },
      };
    }
    case 'required':
      return field.required === change.on ? field : { ...field, required: change.on };
    case 'whole': {
      if (field.kind !== 'number' || !!field.whole === change.on) return field;
      const { whole: _whole, ...rest } = field;
      return change.on ? { ...rest, whole: true } : rest;
    }
    case 'limit':
      return withLimit(field, change.side, change.to);
    case 'showIf': {
      const { showIf, spare: { showIf: _before, ...spare } = {}, ...others } = field;
      const rest = { ...others, ...(field.spare && { spare }) };
      if (!change.when) return showIf ? rest : field;
      const next = { ...rest, showIf: change.when };
      const same = showIf?.field === change.when.field && showIf.is === change.when.is;
      return same || !holdsTogether({ ...form, fields: form.fields.map((f) => (f.id === field.id ? next : f)) }, next)
        ? field
        : next;
    }
    case 'addOption': {
      const options = field.options;
      if (!options || options.length >= limits.options) return field;
      const label = { en: `Option ${options.length + 1}`, ar: `خيار ${options.length + 1}` };
      const value = valueFor(label.en, new Set(options.map((option) => option.value)));
      return { ...field, options: [...options, { id: `o${serial + 1}`, value, label }] };
    }
    case 'removeOption': {
      const options = field.options?.filter((option) => option.id !== change.option);
      if (!options?.length || options.length === field.options?.length) return field;
      return { ...field, options };
    }
    case 'labelOption': {
      const option = field.options?.find((one) => one.id === change.option);
      if (!option || !field.options) return field;
      const label = { ...option.label, [change.lang]: clean(change.text) };
      if (label.en === option.label.en && label.ar === option.label.ar) return field;
      const taken = new Set(field.options.filter((one) => one !== option).map((one) => one.value));
      const next = { ...option, label, value: change.lang === 'en' ? valueFor(label.en, taken) : option.value };
      return { ...field, options: field.options.map((one) => (one === option ? next : one)) };
    }
  }
}

const limitsOf = (min: number | undefined, max: number | undefined): Pick<Field, 'min' | 'max'> => ({
  ...(min !== undefined && { min }),
  ...(max !== undefined && { max }),
});

/** The two limits never cross. The one being set wins, and pushes the other along. */
function withLimit(field: Field, side: 'min' | 'max', to: number | undefined): Field {
  if (!hasLimits(field.kind) || (to !== undefined && !Number.isFinite(to))) return field;
  const counted = field.kind !== 'number';
  const top = field.options?.length ?? limits.letters;
  const value = to === undefined ? undefined : counted ? Math.min(Math.max(Math.round(to), 1), top) : to || 0;
  let min = side === 'min' ? value : field.min;
  let max = side === 'max' ? value : field.max;
  if (min !== undefined && max !== undefined && min > max) {
    if (side === 'min') max = min;
    else min = max;
  }
  if (field.kind === 'checklist' && min === 1) min = undefined;
  if (min === field.min && max === field.max) return field;
  const { min: _min, max: _max, ...rest } = field;
  return { ...rest, ...limitsOf(min, max) };
}

/**
 * What an edit elsewhere can break: a condition whose lead is gone or changed, and ticks asked for beyond the options.
 * When the lead has only been `turned` into another type, the condition is set aside, and stands again if it turns back.
 */
function repaired(form: FormDefinition, turned: string | null): { form: FormDefinition; released: string[] } {
  const released: string[] = [];
  let touched = false;
  const fields = form.fields.map((field) => {
    let next = field;
    if (field.showIf && !holdsTogether(form, field)) {
      released.push(field.id);
      const { showIf, ...rest } = field;
      next = showIf.field === turned ? { ...rest, spare: { ...rest.spare, showIf } } : rest;
    } else if (!field.showIf && turned !== null && field.spare?.showIf?.field === turned) {
      const { showIf, ...spare } = field.spare;
      const again = { ...field, showIf, spare };
      if (holdsTogether(form, again)) next = again;
    }
    if (next.options && next.kind === 'checklist') {
      const top = next.options.length;
      if ((next.max ?? 0) > top) next = withLimit(next, 'max', top);
      if ((next.min ?? 0) > top) next = withLimit(next, 'min', top);
    }
    touched ||= next !== field;
    return next;
  });
  return { form: touched ? { ...form, fields } : form, released };
}
