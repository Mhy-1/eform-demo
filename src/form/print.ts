import type { Field, FormDefinition } from './model';

/**
 * JSON as a person would lay it out. What fits on the line stays on it, and short facts about one thing share lines
 * the way words do, so a field reads as a few lines and not as a ladder.
 */
export function printJson(value: unknown, width = 80, indent = 0, lead = 0): string {
  const flat = flatJson(value);
  if (typeof value !== 'object' || value === null || indent + lead + flat.length < width) return flat;
  const inner = ' '.repeat(indent + 2);
  const list = Array.isArray(value);
  const parts = list
    ? value.map((item) => printJson(item, width, indent + 2))
    : Object.entries(value).map(([key, item]) => {
        const name = `${JSON.stringify(key)}: `;
        return name + printJson(item, width, indent + 2, name.length);
      });
  if (!parts.length) return flat;
  const together = Object.values(value).every((item) => typeof item !== 'object');
  const lines = together ? fill(parts, width - indent - 2) : parts;
  const [open, close] = list ? '[]' : '{}';
  // One answer to pick from is one thing: it keeps its braces beside it.
  if (together && !lead && indent) return `${open} ${lines.join(`,\n${inner}`)} ${close}`;
  return `${open}\n${lines.map((line) => inner + line).join(',\n')}\n${' '.repeat(indent)}${close}`;
}

function fill(parts: readonly string[], width: number): string[] {
  const lines: string[] = [];
  for (const part of parts) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + part.length + 3 < width) lines[lines.length - 1] = `${last}, ${part}`;
    else lines.push(part);
  }
  return lines;
}

function flatJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(flatJson).join(', ')}]`;
  if (typeof value === 'object' && value !== null) {
    const parts = Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${flatJson(item)}`);
    return parts.length ? `{ ${parts.join(', ')} }` : '{}';
  }
  return JSON.stringify(value);
}

export interface Gloss {
  readonly type: string;
  readonly min?: number;
  readonly max?: number;
  readonly when?: string;
}

/** A field's rule in the fewest marks that still say it: `string 2..60`, `one of 4`, `if anyoneHurt`. */
export function gloss(form: FormDefinition, field: Field): Gloss {
  const { min, max, showIf, options } = field;
  const lead = showIf && form.fields.find((other) => other.id === showIf.field);
  const type = {
    text: 'string',
    long: 'string',
    number: field.whole ? 'integer' : 'number',
    yesno: 'boolean',
    choice: `one of ${options?.length}`,
    checklist: `any of ${options?.length}`,
    date: 'date',
    time: 'time',
    email: 'email',
    phone: 'phone',
    signature: 'signature',
  }[field.kind];
  const wanted = lead?.options?.find((option) => option.id === showIf?.is)?.value;
  const when =
    lead &&
    (lead.kind === 'yesno'
      ? `if ${showIf.is ? '' : 'not '}${lead.key}`
      : `if ${lead.key} ${lead.kind === 'checklist' ? 'has' : 'is'} ${wanted}`);
  return { type, ...(min !== undefined && { min }), ...(max !== undefined && { max }), ...(when && { when }) };
}
