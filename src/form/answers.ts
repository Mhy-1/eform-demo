import type { Condition, Field, FormDefinition } from './model';
import { breaks, isRecord, ruleFor, type Keyword } from './rules';

export type Signature = { readonly typed: string } | { readonly drawn: string };

/** What is on the paper, before anyone decides what it means. Ticks point at option ids, so relabelling keeps them. */
export type Answer =
  | { readonly text: string }
  | { readonly pick: string }
  | { readonly picks: readonly string[] }
  | { readonly yes: boolean }
  | { readonly sign: Signature };

/** Keyed by field id. */
export type Answers = Readonly<Record<string, Answer>>;
export type Data = Readonly<Record<string, unknown>>;

export interface Issue {
  /** The field's id, or null when the trouble is with the data as a whole. */
  readonly field: string | null;
  readonly rule: Keyword | 'required' | 'notAsked' | 'unknown';
  readonly limit?: number;
}

const isPlain = (kind: Field['kind']) => ['text', 'long', 'number', 'date', 'time', 'email', 'phone'].includes(kind);

/** The answer as this field shows it. After a change of type, one that no longer fits shows as blank and is kept. */
export function shown(field: Field, answer: Answer | undefined): Answer | undefined {
  if (!answer) return undefined;
  if ('text' in answer) return isPlain(field.kind) ? answer : undefined;
  if ('yes' in answer) return field.kind === 'yesno' ? answer : undefined;
  if ('sign' in answer) return field.kind === 'signature' ? answer : undefined;
  const ids = new Set(field.options?.map((option) => option.id));
  if ('pick' in answer) return field.kind === 'choice' && ids.has(answer.pick) ? answer : undefined;
  if (field.kind !== 'checklist') return undefined;
  const picks = answer.picks.filter((id) => ids.has(id));
  return picks.length ? { picks } : undefined;
}

/** ٠١٢ and ۰۱۲ are the same digits as 012. */
export const westernDigits = (text: string) =>
  text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 0xf));

const pad = (part: string) => part.padStart(2, '0');

/** 24/12/2026 and 2026/12/24 are one day. The day comes before the month, as it is written here. */
function isoDate(text: string): string {
  const [a, b, c, more] = text.split(/[-/.]/).map((part) => part.trim());
  if (!a || !b || !c || more !== undefined || ![a, b, c].every((part) => /^\d+$/.test(part))) return text;
  if (a.length === 4) return `${a}-${pad(b)}-${pad(c)}`;
  return c.length === 4 ? `${c}-${pad(b)}-${pad(a)}` : text;
}

/** The digits that count and where they stand: 0042.500 and 42.5 are the same, and so are 100 and 1e2. */
function essence(number: string): string {
  const [digits = '', power = '0'] = number.replace(/^[+-]/, '').split('e');
  const [whole = '', part = ''] = digits.split('.');
  const from = (whole + part).replace(/^0+/, '');
  const to = from.replace(/0+$/, '');
  return to && `${to}e${Number(power) - part.length + from.length - to.length}`;
}

/**
 * The value an answer carries into the data, or undefined for a blank. Writing that cannot be read as the field's type
 * goes through as it stands: the schema then refuses it for the same reason the form does. Dropping it instead would
 * make the data look clean while the paper does not.
 */
export function valueOf(field: Field, answer: Answer | undefined): unknown {
  const seen = shown(field, answer);
  if (!seen) return undefined;
  if ('yes' in seen) return seen.yes;
  if ('pick' in seen) return field.options?.find((option) => option.id === seen.pick)?.value;
  if ('picks' in seen) {
    return field.options?.filter((option) => seen.picks.includes(option.id)).map((option) => option.value);
  }
  if ('sign' in seen) {
    if ('drawn' in seen.sign) return seen.sign.drawn ? seen.sign : undefined;
    const typed = seen.sign.typed.trim();
    return typed ? { typed } : undefined;
  }
  const text = seen.text.trim();
  if (!text) return undefined;
  switch (field.kind) {
    case 'number': {
      const digits = westernDigits(text).replace('٫', '.');
      const number = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(digits) ? Number(digits) : NaN;
      // Past sixteen digits or so a computer rounds, and what was written is not what would be saved.
      return Number.isFinite(number) && essence(String(number)) === essence(digits) ? number || 0 : text;
    }
    case 'date':
      return isoDate(westernDigits(text));
    case 'time':
      return westernDigits(text).replace(/^(\d):/, '0$1:');
    case 'phone':
      return westernDigits(text).replace(/[\s()-]/g, '');
    default:
      return text;
  }
}

/** The fields that are asked, given which conditions hold. A field behind an unasked field is not asked either. */
function asked(form: FormDefinition, holds: (condition: Condition, lead: Field) => boolean): readonly Field[] {
  const byId = new Map(form.fields.map((field) => [field.id, field]));
  const known = new Map<string, boolean>();
  const isAsked = (field: Field): boolean => {
    const before = known.get(field.id);
    if (before !== undefined) return before;
    known.set(field.id, false);
    const lead = field.showIf && byId.get(field.showIf.field);
    const answer = !field.showIf || (!!lead && isAsked(lead) && holds(field.showIf, lead));
    known.set(field.id, answer);
    return answer;
  };
  return form.fields.filter(isAsked);
}

export function visibleFields(form: FormDefinition, answers: Answers): readonly Field[] {
  return asked(form, ({ is }, lead) => {
    const answer = shown(lead, answers[lead.id]);
    if (!answer) return false;
    if ('yes' in answer) return answer.yes === is;
    if ('pick' in answer) return answer.pick === is;
    return 'picks' in answer && answer.picks.includes(String(is));
  });
}

/** What the filled sheet says: the asked fields that were answered, in the order they are printed. */
export function toData(form: FormDefinition, answers: Answers): Data {
  const entries = visibleFields(form, answers).map((field) => [field.key, valueOf(field, answers[field.id])] as const);
  return Object.fromEntries(entries.filter(([, value]) => value !== undefined));
}

/** Everything wrong with a piece of data, from anywhere. Empty exactly when the exported schema accepts it. */
export function check(form: FormDefinition, data: unknown): Issue[] {
  if (!isRecord(data)) return [{ field: null, rule: 'type' }];
  const visible = new Set(
    asked(form, ({ is }, lead) => {
      const value = Object.hasOwn(data, lead.key) ? data[lead.key] : undefined;
      if (typeof is === 'boolean') return value === is;
      const wanted = lead.options?.find((option) => option.id === is)?.value;
      return Array.isArray(value) ? value.includes(wanted) : value === wanted;
    }),
  );
  const issues: Issue[] = [];
  for (const field of form.fields) {
    const given = Object.hasOwn(data, field.key);
    if (!visible.has(field)) {
      if (given) issues.push({ field: field.id, rule: 'notAsked' });
    } else if (!given) {
      if (field.required) issues.push({ field: field.id, rule: 'required' });
    } else {
      const broken = breaks(ruleFor(field), data[field.key]);
      if (broken) issues.push({ field: field.id, ...broken });
    }
  }
  const keys = new Set(form.fields.map((field) => field.key));
  if (Object.keys(data).some((key) => !keys.has(key))) issues.push({ field: null, rule: 'unknown' });
  return issues;
}

export const validate = (form: FormDefinition, answers: Answers): Issue[] => check(form, toData(form, answers));
