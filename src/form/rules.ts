import type { Field, Words } from './model';

/**
 * The part of JSON Schema a field can be described with. `ruleFor` is the only place that says what a field accepts:
 * the red pencil, the schema file, the types and the import all read its answer.
 *
 * The file is standard JSON Schema and nothing else, so it opens in a strict validator. `title` is the English label
 * and `description` the Arabic one.
 */
export interface Rule {
  readonly title?: string;
  readonly description?: string;
  readonly $ref?: string;
  readonly type?: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  readonly const?: string;
  readonly oneOf?: readonly Rule[];
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly items?: Rule;
  readonly uniqueItems?: boolean;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly properties?: Readonly<Record<string, Rule>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: false;
}

export type Keyword =
  'type' | 'oneOf' | 'minLength' | 'maxLength' | 'pattern' | 'minimum' | 'maximum' | 'minItems' | 'maxItems' | 'uniqueItems';
export interface Break {
  readonly rule: Keyword;
  readonly limit?: number;
}

const oneLine = '^.*\\S.*$';
const anyLines = '\\S';

/**
 * `format: "date"` is only a remark to most validators, and they would let 30 February through. The calendar is
 * written out instead, leap years included, for 1900 to 2099.
 */
const calendar =
  '^((19|20)\\d\\d-((0[13578]|1[02])-(0[1-9]|[12]\\d|3[01])|(0[469]|11)-(0[1-9]|[12]\\d|30)|02-(0[1-9]|1\\d|2[0-8]))|((19|20)(0[48]|[2468][048]|[13579][26])|2000)-02-29)$';

export const shared = {
  date: { type: 'string', pattern: calendar },
  time: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' },
  email: { type: 'string', maxLength: 254, pattern: '^[^\\s@]+@[^\\s@.]+(\\.[^\\s@.]+)+$' },
  phone: { type: 'string', pattern: '^\\+?\\d{8,15}$' },
  signature: {
    oneOf: [
      {
        type: 'object',
        properties: { typed: { type: 'string', maxLength: 80, pattern: oneLine } },
        required: ['typed'],
        additionalProperties: false,
      },
      {
        type: 'object',
        properties: { drawn: { type: 'string', maxLength: 8000, pattern: '^M[ML\\d ]+$' } },
        required: ['drawn'],
        additionalProperties: false,
      },
    ],
  },
} as const satisfies Record<string, Rule>;
export type Shared = keyof typeof shared;
export const isShared = (name: string): name is Shared => Object.hasOwn(shared, name);

export const named = ({ en, ar }: Words): Pick<Rule, 'title' | 'description'> => ({
  ...(en && { title: en }),
  ...(ar && { description: ar }),
});
const limited = <K extends string>(keyword: K, limit: number | undefined) =>
  (limit === undefined ? {} : { [keyword]: limit }) as Partial<Record<K, number>>;

export function ruleFor(field: Field): Rule {
  const name = named(field.label);
  const { kind, min, max } = field;
  switch (kind) {
    case 'text':
    case 'long':
      return {
        ...name,
        type: 'string',
        ...limited('minLength', min),
        ...limited('maxLength', max),
        pattern: kind === 'text' ? oneLine : anyLines,
      };
    case 'number':
      return { ...name, type: field.whole ? 'integer' : 'number', ...limited('minimum', min), ...limited('maximum', max) };
    case 'yesno':
      return { ...name, type: 'boolean' };
    case 'choice':
      return { ...name, oneOf: optionRules(field) };
    case 'checklist':
      return {
        ...name,
        type: 'array',
        items: { oneOf: optionRules(field) },
        uniqueItems: true,
        minItems: min ?? 1,
        ...limited('maxItems', max),
      };
    default:
      return { ...name, $ref: `#/$defs/${kind}` };
  }
}

const optionRules = (field: Field): Rule[] =>
  (field.options ?? []).map((option) => ({ const: option.value, ...named(option.label) }));

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Letters as JSON Schema counts them: an emoji is one, although JavaScript stores it as two. */
export const lengthOf = (text: string) => [...text].length;

/** Reads a rule the way a JSON Schema validator does, and names the first keyword the value breaks. */
export function breaks(rule: Rule, value: unknown): Break | null {
  const no = (name: Keyword, limit?: number): Break => (limit === undefined ? { rule: name } : { rule: name, limit });
  if (rule.$ref) {
    const name = rule.$ref.replace('#/$defs/', '');
    return isShared(name) ? breaks(shared[name], value) : no('type');
  }
  if (rule.oneOf) return rule.oneOf.filter((one) => !breaks(one, value)).length === 1 ? null : no('oneOf');
  if (rule.const !== undefined) return value === rule.const ? null : no('type');
  switch (rule.type) {
    case 'string': {
      if (typeof value !== 'string') return no('type');
      const length = lengthOf(value);
      if (rule.maxLength !== undefined && length > rule.maxLength) return no('maxLength', rule.maxLength);
      if (rule.pattern && !new RegExp(rule.pattern, 'u').test(value)) return no('pattern');
      if (rule.minLength !== undefined && length < rule.minLength) return no('minLength', rule.minLength);
      return null;
    }
    case 'number':
    case 'integer':
      if (typeof value !== 'number' || !Number.isFinite(value)) return no('type');
      if (rule.type === 'integer' && !Number.isInteger(value)) return no('type');
      if (rule.minimum !== undefined && value < rule.minimum) return no('minimum', rule.minimum);
      if (rule.maximum !== undefined && value > rule.maximum) return no('maximum', rule.maximum);
      return null;
    case 'boolean':
      return typeof value === 'boolean' ? null : no('type');
    case 'array':
      if (!Array.isArray(value)) return no('type');
      if (rule.items && value.some((item) => breaks(rule.items!, item))) return no('oneOf');
      if (rule.uniqueItems && new Set(value).size !== value.length) return no('uniqueItems');
      if (rule.minItems !== undefined && value.length < rule.minItems) return no('minItems', rule.minItems);
      if (rule.maxItems !== undefined && value.length > rule.maxItems) return no('maxItems', rule.maxItems);
      return null;
    case 'object': {
      if (!isRecord(value)) return no('type');
      const properties = rule.properties ?? {};
      const whole =
        (rule.required ?? []).every((key) => Object.hasOwn(value, key)) &&
        Object.entries(value).every(([key, inner]) => Object.hasOwn(properties, key) && !breaks(properties[key]!, inner));
      return whole ? null : no('type');
    }
    default:
      return null;
  }
}
