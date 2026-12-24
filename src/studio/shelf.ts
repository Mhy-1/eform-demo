import { shown, type Answer, type Answers } from '../form/answers';
import { draftOf } from '../form/build';
import type { FormDefinition } from '../form/model';
import { printJson } from '../form/print';
import { breaks, isRecord, shared } from '../form/rules';
import { openSchema, toJsonSchema } from '../form/schema';
import { blank, newer, samplePads, type Desk, type News, type Pad, type Stamp } from './desk';
import type { Lang } from './text';

/**
 * The desk as text. It is a list of pads by id, each with the stamp of its last change, and an entry is replaced only by a
 * newer one. So there is nothing to compare with what was there before, storing twice stores nothing, and tabs that have
 * heard of the same changes hold the same desk.
 */
type Entry = Stamp & Readonly<Record<string, unknown>>;

const isEntry = (one: unknown): one is Entry =>
  isRecord(one) &&
  typeof one.id === 'string' &&
  /^[a-z0-9-]{1,40}$/.test(one.id) &&
  typeof one.by === 'string' &&
  Number.isSafeInteger(one.rev) &&
  Number(one.rev) > 0 &&
  Number(one.rev) < 1e12;

function entriesIn(text: string | null): Map<string, Entry> {
  const entries = new Map<string, Entry>();
  let saved: unknown;
  try {
    saved = JSON.parse(text ?? '');
  } catch {
    return entries;
  }
  if (!isRecord(saved) || !Array.isArray(saved.pads)) return entries;
  for (const one of saved.pads) {
    if (isEntry(one) && newer(one, entries.get(one.id))) entries.set(one.id, one);
  }
  return entries;
}

/** Of an untouched sample only that it is one: it is drawn afresh, in the language of the page. */
function entryOf(pad: Pad): Entry {
  const { id, rev, by, born, number, torn, sample } = pad;
  if (pad.untouched) return { id, rev, by, untouched: true };
  return { id, rev, by, born, number, torn, sample, schema: printJson(toJsonSchema(pad.draft.form)), answers: packed(pad) };
}

/**
 * What storage should say once this desk is added to what it says now, or null when there is nothing newer here. An entry
 * this version cannot read stays where it is.
 */
export function stored(text: string | null, desk: Desk): string | null {
  const entries = entriesIn(text);
  const isNews = (one: Stamp) => one.rev > 0 && newer(one, entries.get(one.id));
  const news = [
    ...desk.pads.filter(isNews).map(entryOf),
    ...desk.gone.filter(isNews).map(({ id, rev, by }): Entry => ({ id, rev, by, gone: true })),
  ];
  if (!news.length) return null;
  for (const one of news) entries.set(one.id, one);
  const all = [...entries.values()];
  // A mark only has to outlive the tabs that still hold its pad. The oldest go, or they would fill the storage for ever.
  const marks = all.filter((one) => one.gone === true).sort((one, other) => (newer(one, other) ? -1 : 1));
  const old = new Set(marks.slice(100));
  const next = JSON.stringify({
    pads: all.filter((one) => !old.has(one)).sort((one, other) => (one.id < other.id ? -1 : 1)),
  });
  return next === text ? null : next;
}

/** What was stored may be old, cut short or edited by hand. A pad that cannot be read is passed over, and only that one. */
export function readShelf(text: string | null, lang: Lang): News {
  const entries = [...entriesIn(text).values()];
  const fresh = new Map(samplePads(lang).map((pad) => [pad.id, pad]));
  return {
    pads: entries.flatMap((entry) => padFrom(entry, fresh.get(entry.id)) ?? []),
    // The samples belong to the desk, and are never taken off it.
    gone: entries.filter(({ id, gone }) => gone === true && !fresh.has(id)).map(({ id, rev, by }) => ({ id, rev, by })),
    highest: Math.max(0, ...entries.map(({ rev }) => rev)),
  };
}

function padFrom({ id, rev, by, ...saved }: Entry, sample: Pad | undefined): Pad | null {
  if (saved.untouched === true) return sample ? { ...sample, rev, by } : null;
  if (typeof saved.schema !== 'string') return null;
  const opened = openSchema(saved.schema);
  if (!opened.ok) return null;
  const count = (value: unknown, least: number) =>
    Number.isSafeInteger(value) && Number(value) >= least ? Number(value) : least;
  return {
    ...blank,
    id,
    rev,
    by,
    born: sample ? 0 : count(saved.born, 1),
    draft: draftOf(opened.form),
    answers: readAnswers(opened.form, saved.answers),
    number: count(saved.number, 1),
    torn: saved.torn === true,
    sample: saved.sample === true,
  };
}

/** Ids are renumbered by place, which is how `openSchema` will number them again. */
function packed({ draft, answers }: Pad): Answers {
  return Object.fromEntries(
    draft.form.fields.flatMap((field, i) => {
      const answer = shown(field, answers[field.id]);
      if (!answer || !readAnswer(answer)) return [];
      const place = (id: string) => `o${field.options!.findIndex((option) => option.id === id) + 1}`;
      const kept: Answer =
        'pick' in answer ? { pick: place(answer.pick) } : 'picks' in answer ? { picks: answer.picks.map(place) } : answer;
      return [[`f${i + 1}`, kept]];
    }),
  );
}

function readAnswers(form: FormDefinition, saved: unknown): Answers {
  if (!isRecord(saved)) return {};
  return Object.fromEntries(
    form.fields.flatMap((field) => {
      const answer = readAnswer(Object.hasOwn(saved, field.id) ? saved[field.id] : undefined);
      return answer ? [[field.id, answer]] : [];
    }),
  );
}

function readAnswer(saved: unknown): Answer | null {
  if (!isRecord(saved)) return null;
  const { text, pick, picks, yes, sign } = saved;
  if (typeof text === 'string') return { text };
  if (typeof pick === 'string') return { pick };
  if (Array.isArray(picks)) return { picks: picks.filter((id) => typeof id === 'string') };
  if (typeof yes === 'boolean') return { yes };
  if (!isRecord(sign)) return null;
  if (typeof sign.drawn === 'string') return breaks(shared.signature, sign) ? null : { sign: { drawn: sign.drawn } };
  return typeof sign.typed === 'string' ? { sign: { typed: sign.typed } } : null;
}
