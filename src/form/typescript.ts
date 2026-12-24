import type { Field, FormDefinition } from './model';
import { ruleFor, shared, isShared, type Rule } from './rules';

/** The type of the data, for the code that receives it. Limits do not fit in a type, so they stand in the comments. */
export function toTypeScript(form: FormDefinition): string {
  const lines = form.fields.flatMap((field) => [
    `  /** ${note(form, field)} */`,
    `  ${field.key}${field.required && !field.showIf ? '' : '?'}: ${typeFor(ruleFor(field))};`,
  ]);
  return [`/** ${comment(form.title.en || form.title.ar)} */`, `export interface ${typeName(form)} {`, ...lines, '}', ''].join(
    '\n',
  );
}

export function typeName(form: FormDefinition): string {
  const words =
    form.title.en
      .normalize('NFKD')
      .replace(/[\u0300-\u036f'’]/g, '')
      .match(/[A-Za-z0-9]+/g) ?? [];
  const name = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('');
  return /^[A-Z]/.test(name) ? name : 'Form' + name;
}

export function typeFor(rule: Rule): string {
  if (rule.$ref) {
    const name = rule.$ref.replace('#/$defs/', '');
    return isShared(name) ? typeFor(shared[name]) : 'unknown';
  }
  if (rule.oneOf) return rule.oneOf.map(typeFor).join(' | ');
  if (rule.const !== undefined) return JSON.stringify(rule.const);
  if (rule.type === 'array') {
    const item = typeFor(rule.items ?? {});
    return item.includes('|') ? `(${item})[]` : `${item}[]`;
  }
  if (rule.type === 'object') {
    return `{ ${Object.entries(rule.properties ?? {})
      .map(([key, inner]) => `${key}: ${typeFor(inner)}`)
      .join('; ')} }`;
  }
  return rule.type === 'integer' ? 'number' : (rule.type ?? 'unknown');
}

function note(form: FormDefinition, field: Field): string {
  const parts = [comment(field.label.en || field.label.ar || field.key)];
  const { min, max, showIf } = field;
  const unit = { text: ' letters', long: ' letters', checklist: ' ticked' }[field.kind as string] ?? '';
  if (min !== undefined && max !== undefined) parts.push(`${min} to ${max}${unit}`);
  else if (min !== undefined) parts.push(`${min}${unit} or more`);
  else if (max !== undefined) parts.push(`${max}${unit} at most`);
  if (field.whole) parts.push('Whole number');
  const lead = showIf && form.fields.find((other) => other.id === showIf.field);
  if (lead) {
    const answer = typeof showIf.is === 'boolean' ? String(showIf.is) : lead.options?.find((o) => o.id === showIf.is)?.value;
    parts.push(lead.kind === 'checklist' ? `Only if ${lead.key} has ${answer}` : `Only if ${lead.key} is ${answer}`);
  }
  return parts.join('. ').replaceAll('?.', '?');
}

/** A label is free text, and one that holds an end-of-comment mark would spill into the code. */
const comment = (text: string) => text.replaceAll('*/', '* /').replace(/[\r\n\u2028\u2029]+/g, ' ');
