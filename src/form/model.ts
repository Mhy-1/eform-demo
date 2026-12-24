/** One form, written once. The sheet, its checks, its schema, its types and its data are all read from this. */

export interface Words {
  readonly en: string;
  readonly ar: string;
}

export const kinds = [
  'text',
  'long',
  'number',
  'date',
  'time',
  'choice',
  'checklist',
  'yesno',
  'email',
  'phone',
  'signature',
] as const;
export type Kind = (typeof kinds)[number];

/** `value` is what the data carries. It follows the label; `id` never changes. */
export interface Option {
  readonly id: string;
  readonly value: string;
  readonly label: Words;
}

/** The field is asked only when another one is answered with `is`: an option id, or yes or no. */
export interface Condition {
  readonly field: string;
  readonly is: string | boolean;
}

export interface Limits {
  readonly min?: number;
  readonly max?: number;
  readonly whole?: boolean;
}

/** What a field had as another type, kept for the way back. It says nothing about the form as it stands, and no file carries it. */
export interface Spare {
  readonly options?: readonly Option[];
  /** By what they count, because 60 letters are not 60 ticks. */
  readonly limits?: Readonly<Partial<Record<'letters' | 'value' | 'ticks', Limits>>>;
  readonly showIf?: Condition;
}

/** `key` is the property name in the data. It follows the label; answers hang on `id`, so renaming cannot lose one. */
export interface Field {
  readonly id: string;
  readonly key: string;
  readonly kind: Kind;
  readonly label: Words;
  readonly required: boolean;
  /** Letters for text, the value for a number, ticks for a checklist. */
  readonly min?: number;
  readonly max?: number;
  readonly whole?: boolean;
  readonly options?: readonly Option[];
  readonly showIf?: Condition;
  readonly spare?: Spare;
}

export interface FormDefinition {
  readonly title: Words;
  readonly fields: readonly Field[];
}

export const limits = { fields: 40, options: 12, label: 80, letters: 5000 } as const;

export const hasOptions = (kind: Kind) => kind === 'choice' || kind === 'checklist';
/** What the limits of a type count, or null when it has none. */
export function counts(kind: Kind): 'letters' | 'value' | 'ticks' | null {
  if (kind === 'text' || kind === 'long') return 'letters';
  if (kind === 'number') return 'value';
  return kind === 'checklist' ? 'ticks' : null;
}
export const hasLimits = (kind: Kind) => counts(kind) !== null;
/** Kinds another field can wait on. */
export const canLead = (kind: Kind) => hasOptions(kind) || kind === 'yesno';

const keyShape = /^[a-z][A-Za-z0-9]*$/;
const valueShape = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** `constructor` is "present" on every object, so a validator that looks it up would never miss it. */
export const isKey = (text: string) => keyShape.test(text) && !(text in {});
export const isValue = (text: string) => valueShape.test(text);

const latinWords = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .match(/[A-Za-z0-9]+/g) ?? [];

/** "Was anyone hurt?" becomes `wasAnyoneHurt`. A label with no Latin letters becomes `field`. */
export function keyFor(label: string, taken: ReadonlySet<string>): string {
  const camel = latinWords(label)
    .map((word, i) => (i ? word.charAt(0).toUpperCase() : word.charAt(0).toLowerCase()) + word.slice(1))
    .join('');
  const base = /^[a-z]/.test(camel) ? camel : 'field' + camel;
  return firstFree(
    base,
    (n) => base + n,
    (key) => !isKey(key) || taken.has(key),
  );
}

/** "Near miss" becomes `near-miss`. */
export function valueFor(label: string, taken: ReadonlySet<string>): string {
  const base = latinWords(label).join('-').toLowerCase() || 'option';
  return firstFree(
    base,
    (n) => `${base}-${n}`,
    (value) => taken.has(value),
  );
}

function firstFree(base: string, numbered: (n: number) => string, busy: (name: string) => boolean): string {
  let name = base;
  for (let n = 2; busy(name); n++) name = numbered(n);
  return name;
}

/** True when `field` waits on `lead`, directly or through others. */
export function waitsOn(form: FormDefinition, field: Field, lead: string): boolean {
  const seen = new Set<string>();
  for (let at: Field | undefined = field; at?.showIf && !seen.has(at.id);) {
    if (at.showIf.field === lead) return true;
    seen.add(at.id);
    const next: string = at.showIf.field;
    at = form.fields.find((other) => other.id === next);
  }
  return false;
}

/** Everything that would make a definition contradict itself. Empty for every form the builder can reach. */
export function problems(form: FormDefinition): string[] {
  const found: string[] = [];
  const ids = new Set<string>();
  const keys = new Set<string>();
  if (form.fields.length > limits.fields) found.push('too many fields');
  for (const field of form.fields) {
    const say = (what: string) => found.push(`${field.key}: ${what}`);
    if (ids.has(field.id)) say('id used twice');
    if (keys.has(field.key)) say('key used twice');
    if (!isKey(field.key)) say('key is not a plain property name');
    ids.add(field.id);
    keys.add(field.key);
    if (!!field.options !== hasOptions(field.kind)) say('options do not fit the type');
    if (field.options) {
      const { length } = field.options;
      if (!length || length > limits.options) say('wrong number of options');
      if (new Set(field.options.map((o) => o.id)).size !== length) say('option id used twice');
      if (new Set(field.options.map((o) => o.value)).size !== length) say('option value used twice');
      if (!field.options.every((o) => isValue(o.value))) say('option value is not plain');
    }
    if (field.whole && field.kind !== 'number') say('only a number can be whole');
    for (const limit of [field.min, field.max]) {
      if (limit === undefined) continue;
      if (!hasLimits(field.kind)) say('this type has no limits');
      else if (!Number.isFinite(limit)) say('limit is not a number');
      else if (field.kind !== 'number') {
        const top = field.options?.length ?? limits.letters;
        if (!Number.isInteger(limit) || limit < 1 || limit > top) say('limit is out of range');
      }
    }
    if (field.kind === 'checklist' && field.min === 1) say('one tick is already the least');
    if (field.min !== undefined && field.max !== undefined && field.min > field.max) say('smallest is above largest');
    if (field.showIf && !holdsTogether(form, field)) say('waits on an answer that cannot be given');
  }
  return found;
}

/** A condition stands only while its lead exists, can still give that answer, and does not wait on this field. */
export function holdsTogether(form: FormDefinition, field: Field): boolean {
  if (!field.showIf) return true;
  const { field: leadId, is } = field.showIf;
  const lead = form.fields.find((other) => other.id === leadId);
  if (!lead || lead.id === field.id || waitsOn(form, lead, field.id)) return false;
  if (lead.kind === 'yesno') return typeof is === 'boolean';
  return !!lead.options?.some((option) => option.id === is);
}
