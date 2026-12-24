import {
  hasLimits,
  isKey,
  limits,
  problems,
  type Condition,
  type Field,
  type FormDefinition,
  type Kind,
  type Option,
  type Words,
} from './model';
import { isRecord, isShared, named, ruleFor, shared, type Rule } from './rules';

const draft = 'https://json-schema.org/draft/2020-12/schema';

interface When {
  readonly properties: Readonly<
    Record<
      string,
      { readonly const: string | boolean } | { readonly type: 'array'; readonly contains: { readonly const: string } } | false
    >
  >;
  readonly required?: readonly string[];
}
export interface FormSchema {
  readonly $schema: typeof draft;
  readonly title?: string;
  readonly description?: string;
  readonly type: 'object';
  readonly properties: Readonly<Record<string, Rule>>;
  readonly required?: readonly string[];
  readonly additionalProperties: false;
  readonly allOf?: readonly {
    readonly if: When;
    readonly then?: { readonly required: readonly string[] };
    readonly else: When;
  }[];
  readonly $defs?: Readonly<Record<string, Rule>>;
}

/** The form as standard JSON Schema. It accepts a piece of data exactly when `check` finds nothing wrong with it. */
export function toJsonSchema(form: FormDefinition): FormSchema {
  const required = form.fields.filter((field) => field.required && !field.showIf).map((field) => field.key);
  const conditions = form.fields.flatMap((field) => {
    const when = field.showIf && whenFor(form, field.showIf);
    if (!when) return [];
    return {
      if: when,
      ...(field.required && { then: { required: [field.key] } }),
      else: { properties: { [field.key]: false } } as const,
    };
  });
  const used = Object.keys(shared)
    .filter(isShared)
    .filter((name) => form.fields.some((field) => field.kind === name));
  return {
    $schema: draft,
    ...named(form.title),
    type: 'object',
    properties: Object.fromEntries(form.fields.map((field) => [field.key, ruleFor(field)])),
    ...(required.length && { required }),
    additionalProperties: false,
    ...(conditions.length && { allOf: conditions }),
    ...(used.length && { $defs: Object.fromEntries(used.map((name) => [name, shared[name]])) }),
  };
}

/** `required` is what makes the condition false when the leading answer is missing. Without it, absence would match. */
function whenFor(form: FormDefinition, { field, is }: Condition): When | null {
  const lead = form.fields.find((other) => other.id === field);
  if (!lead) return null;
  if (typeof is === 'boolean') return { properties: { [lead.key]: { const: is } }, required: [lead.key] };
  const value = lead.options?.find((option) => option.id === is)?.value;
  if (value === undefined) return null;
  const test = lead.kind === 'checklist' ? ({ type: 'array', contains: { const: value } } as const) : { const: value };
  return { properties: { [lead.key]: test }, required: [lead.key] };
}

export type Opened =
  | { readonly ok: true; readonly form: FormDefinition }
  | { readonly ok: false; readonly why: 'tooBig' | 'notJson' | 'notAForm' }
  /** `at` is the first place in the file that says something this form cannot. */
  | { readonly ok: false; readonly why: 'notOurs'; readonly at: string };

/**
 * Reads a saved schema back into a form. The reading is lenient and the acceptance is not: the form that was read is
 * printed again, and the file is taken only if the two are identical. A rule edited by hand cannot slip in half
 * understood, and a rule added to the format later cannot be forgotten here without a test going red.
 */
export function openSchema(text: string): Opened {
  if (text.length > 400_000) return { ok: false, why: 'tooBig' };
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return { ok: false, why: 'notJson' };
  }
  if (!isRecord(file) || !isRecord(file.properties)) return { ok: false, why: 'notAForm' };
  const entries = Object.entries(file.properties);
  if (entries.length > limits.fields) return { ok: false, why: 'tooBig' };
  const stranger = entries.find(([key]) => !isKey(key));
  if (stranger) return { ok: false, why: 'notOurs', at: `properties.${stranger[0]}` };

  const plain = entries.map(([key, rule], i) => fieldFrom(`f${i + 1}`, key, isRecord(rule) ? rule : {}));
  const required = new Set(Array.isArray(file.required) ? file.required : []);
  const conditions = Array.isArray(file.allOf) ? file.allOf : [];
  const fields = plain.map((field): Field => {
    const own = conditions.find(
      (c) => isRecord(c) && isRecord(c.else) && isRecord(c.else.properties) && Object.hasOwn(c.else.properties, field.key),
    );
    const showIf = own && conditionFrom(plain, own.if);
    return { ...field, required: own ? !!showIf && isRecord(own.then) : required.has(field.key), ...(showIf && { showIf }) };
  });
  const form: FormDefinition = { title: wordsFrom(file), fields };
  const at = firstDifference(toJsonSchema(form), file);
  if (at !== null) return { ok: false, why: 'notOurs', at };
  return problems(form).length ? { ok: false, why: 'notAForm' } : { ok: true, form };
}

const wordsFrom = (rule: Record<string, unknown>): Words => ({
  en: typeof rule.title === 'string' ? rule.title.slice(0, limits.label) : '',
  ar: typeof rule.description === 'string' ? rule.description.slice(0, limits.label) : '',
});

function kindFrom(rule: Record<string, unknown>): Kind {
  if (typeof rule.$ref === 'string') {
    const name = rule.$ref.replace('#/$defs/', '');
    return isShared(name) ? name : 'text';
  }
  if (Array.isArray(rule.oneOf)) return 'choice';
  switch (rule.type) {
    case 'number':
    case 'integer':
      return 'number';
    case 'boolean':
      return 'yesno';
    case 'array':
      return 'checklist';
    default:
      return rule.pattern === '\\S' ? 'long' : 'text';
  }
}

function fieldFrom(id: string, key: string, rule: Record<string, unknown>): Omit<Field, 'required'> {
  const kind = kindFrom(rule);
  const number = (value: unknown) => (typeof value === 'number' ? value : undefined);
  const list = kind === 'checklist' && isRecord(rule.items) ? rule.items.oneOf : rule.oneOf;
  const min = number(rule.minLength ?? rule.minimum ?? rule.minItems);
  const max = number(rule.maxLength ?? rule.maximum ?? rule.maxItems);
  return {
    id,
    key,
    kind,
    label: wordsFrom(rule),
    ...(rule.type === 'integer' && { whole: true }),
    ...(hasLimits(kind) && min !== undefined && !(kind === 'checklist' && min === 1) && { min }),
    ...(hasLimits(kind) && max !== undefined && { max }),
    ...((kind === 'choice' || kind === 'checklist') && { options: Array.isArray(list) ? list.map(optionFrom) : [] }),
  };
}

const optionFrom = (rule: unknown, i: number): Option =>
  isRecord(rule)
    ? { id: `o${i + 1}`, value: typeof rule.const === 'string' ? rule.const : '', label: wordsFrom(rule) }
    : { id: `o${i + 1}`, value: '', label: { en: '', ar: '' } };

function conditionFrom(fields: readonly Omit<Field, 'required'>[], when: unknown): Condition | undefined {
  if (!isRecord(when) || !isRecord(when.properties)) return undefined;
  const [key, test] = Object.entries(when.properties)[0] ?? [];
  const lead = fields.find((field) => field.key === key);
  if (!lead || !isRecord(test)) return undefined;
  const wanted = isRecord(test.contains) ? test.contains.const : test.const;
  if (typeof wanted === 'boolean') return { field: lead.id, is: wanted };
  const option = lead.options?.find((o) => o.value === wanted);
  return option && { field: lead.id, is: option.id };
}

/** The path of the first place where two JSON values part, or null. Property order counts: it is the order of the rows. */
function firstDifference(ours: unknown, theirs: unknown, path = ''): string | null {
  const step = (key: string | number) => (typeof key === 'number' ? `${path}[${key}]` : path ? `${path}.${key}` : key);
  if (Array.isArray(ours) && Array.isArray(theirs)) {
    for (let i = 0; i < Math.max(ours.length, theirs.length); i++) {
      if (i >= ours.length || i >= theirs.length) return step(i);
      const at = firstDifference(ours[i], theirs[i], step(i));
      if (at !== null) return at;
    }
    return null;
  }
  if (isRecord(ours) && isRecord(theirs)) {
    const [mine, others] = [Object.keys(ours), Object.keys(theirs)];
    for (let i = 0; i < Math.max(mine.length, others.length); i++) {
      const key = others[i] ?? mine[i]!;
      if (mine[i] !== others[i]) return step(key);
      const at = firstDifference(ours[key], theirs[key], step(key));
      if (at !== null) return at;
    }
    return null;
  }
  return Object.is(ours, theirs) ? null : path;
}
