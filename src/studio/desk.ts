import { shown, type Answer, type Answers } from '../form/answers';
import { draftOf, edit, redo, settle, undo, type Draft, type Edit } from '../form/build';
import type { FormDefinition } from '../form/model';
import { printJson } from '../form/print';
import { breaks, isRecord, shared } from '../form/rules';
import { samples } from '../form/samples';
import { openSchema, toJsonSchema } from '../form/schema';
import type { Lang } from './text';

export interface Pad {
  readonly draft: Draft;
  readonly answers: Answers;
  readonly number: number;
  /** Fields the visitor has been in and left. Nobody is corrected before that. */
  readonly left: readonly string[];
  /** Tearing off was tried with gaps, so every gap is marked. */
  readonly tried: boolean;
  readonly torn: boolean;
  /** One of the pads the desk starts with, whose people and places are made up. */
  readonly sample: boolean;
  /** Still the sample as it came, so it can follow the language of the page. */
  readonly untouched: boolean;
}

export interface Desk {
  readonly pads: readonly Pad[];
  readonly at: number;
}

export type Act =
  | { readonly do: 'choose'; readonly at: number }
  | { readonly do: 'write'; readonly field: string; readonly answer: Answer | undefined; readonly by?: 'sample' }
  | { readonly do: 'leave'; readonly field: string }
  | { readonly do: 'try' }
  | { readonly do: 'tear' }
  | { readonly do: 'next' }
  | { readonly do: 'build'; readonly edit: Edit }
  | { readonly do: 'settle' | 'undo' | 'redo' }
  | { readonly do: 'open'; readonly form: FormDefinition }
  | { readonly do: 'speak'; readonly lang: Lang }
  | { readonly do: 'put'; readonly desk: Desk }
  /** Another tab has stored something. */
  | { readonly do: 'take'; readonly desk: Desk };

export const most = 6;
const blank = { answers: {}, left: [], tried: false, torn: false, sample: false, untouched: false } as const;

const samplePads = (lang: Lang): Pad[] =>
  samples(lang).map(({ form, answers, number }) => ({
    ...blank,
    draft: draftOf(form),
    answers,
    number,
    sample: true,
    untouched: true,
  }));

export const freshDesk = (lang: Lang): Desk => ({ pads: samplePads(lang), at: 0 });

export function deskReducer(desk: Desk, act: Act): Desk {
  const pad = desk.pads[desk.at]!;
  const change = (changes: Partial<Pad>): Desk => ({
    ...desk,
    pads: desk.pads.with(desk.at, { ...pad, untouched: false, ...changes }),
  });
  const rebuild = (draft: Draft) => (draft === pad.draft ? desk : change({ draft }));
  switch (act.do) {
    case 'choose':
      return act.at === desk.at || !desk.pads[act.at] ? desk : { ...desk, at: act.at };
    case 'write': {
      // The first line is still being written by itself, and somebody has meanwhile written on this sheet elsewhere.
      if (act.by === 'sample' && !pad.untouched) return desk;
      const { [act.field]: _before, ...rest } = pad.answers;
      const answers = act.answer ? { ...rest, [act.field]: act.answer } : rest;
      return change({ answers, untouched: act.by === 'sample' });
    }
    case 'leave':
      return pad.left.includes(act.field) ? desk : change({ left: [...pad.left, act.field], untouched: pad.untouched });
    case 'try':
      return pad.tried ? desk : change({ tried: true, untouched: pad.untouched });
    case 'tear':
      return change({ torn: true });
    case 'next':
      return change({ ...blank, sample: pad.sample, number: pad.number + 1 });
    case 'build':
      return rebuild(edit(pad.draft, act.edit));
    case 'settle':
      return pad.draft.typing === null ? desk : rebuild(settle(pad.draft));
    case 'undo':
      return rebuild(undo(pad.draft));
    case 'redo':
      return rebuild(redo(pad.draft));
    case 'open': {
      // A full desk gives up its last pad. The studio says which, and offers it back.
      const pads = [...desk.pads.slice(0, most - 1), { ...blank, draft: draftOf(act.form), number: 1 }];
      return { pads, at: pads.length - 1 };
    }
    case 'speak': {
      const fresh = samplePads(act.lang);
      return {
        ...desk,
        pads: desk.pads.map((one, i) => (one.untouched && fresh[i] ? { ...fresh[i], left: one.left, tried: one.tried } : one)),
      };
    }
    case 'put':
      return act.desk;
    case 'take': {
      // A pad that says the same stays the object it was, with its undo and its marks.
      const pads = act.desk.pads.map((one, i) => (same(kept(one), kept(desk.pads[i])) ? desk.pads[i]! : one));
      return { pads, at: pads[desk.at] ? desk.at : 0 };
    }
  }
}

/** Ids are renumbered by place, which is how `openSchema` will number them again. */
function packed({ draft, answers }: Pad): Answers {
  return Object.fromEntries(
    draft.form.fields.flatMap((field, i) => {
      const answer = shown(field, answers[field.id]);
      // Only what will be read back: a tab that stored more than it reads would find its own text changed.
      if (!answer || !readAnswer(answer)) return [];
      const place = (id: string) => `o${field.options!.findIndex((option) => option.id === id) + 1}`;
      const kept: Answer =
        'pick' in answer ? { pick: place(answer.pick) } : 'picks' in answer ? { picks: answer.picks.map(place) } : answer;
      return [[`f${i + 1}`, kept]];
    }),
  );
}

/** What is stored of a pad. Of an untouched sample only that it is one: it is drawn afresh, in the language of the page. */
const kept = (pad: Pad | undefined) =>
  pad &&
  (pad.untouched
    ? { untouched: true }
    : {
        schema: printJson(toJsonSchema(pad.draft.form)),
        answers: packed(pad),
        number: pad.number,
        torn: pad.torn,
        sample: pad.sample,
      });
const same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

export const packDesk = (desk: Desk): string => JSON.stringify({ pads: desk.pads.map(kept) });

/** The pads in a stored text, unread, or null when it is not one. */
function padsIn(text: string | null): unknown[] | null {
  try {
    const saved: unknown = JSON.parse(text ?? '');
    return isRecord(saved) && Array.isArray(saved.pads) ? saved.pads.slice(0, most) : null;
  } catch {
    return null;
  }
}

/**
 * What to store when another tab may have stored something too. `base` is what this tab last saw there: only the pads it
 * has changed since are its own to write, and every other one stays as the other tab left it.
 */
export function blend(base: string, mine: string, theirs: string | null): string {
  const [was, ours, now] = [padsIn(base) ?? [], padsIn(mine) ?? [], padsIn(theirs)];
  if (!now) return mine;
  const pads = Array.from({ length: Math.max(ours.length, now.length) }, (_, i) => {
    if (same(ours[i], was[i])) return [now[i]];
    // Both tabs laid a new pad in the same place. There is room for the two of them.
    return was[i] === undefined && !same(ours[i], now[i]) ? [ours[i], now[i]] : [ours[i]];
  });
  return JSON.stringify({ pads: pads.flat().filter(Boolean).slice(0, most) });
}

/** What was stored may be old, cut short or edited by hand. A pad that cannot be read is left out; no pads, no desk. */
export function unpackDesk(text: string | null, lang: Lang): Desk | null {
  const fresh = samplePads(lang);
  const pads = (padsIn(text) ?? []).flatMap((pad, i): Pad[] => {
    if (!isRecord(pad)) return [];
    if (pad.untouched === true) return fresh[i] ? [fresh[i]] : [];
    if (typeof pad.schema !== 'string') return [];
    const opened = openSchema(pad.schema);
    if (!opened.ok) return [];
    const { number, torn, sample } = pad;
    return [
      {
        ...blank,
        draft: draftOf(opened.form),
        answers: readAnswers(opened.form, pad.answers),
        number: Number.isSafeInteger(number) && Number(number) > 0 ? Number(number) : 1,
        torn: torn === true,
        sample: sample === true,
      },
    ];
  });
  return pads.length ? { pads, at: 0 } : null;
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
