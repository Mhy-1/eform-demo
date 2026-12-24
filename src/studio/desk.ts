import type { Answer, Answers } from '../form/answers';
import { draftOf, edit, redo, settle, undo, type Draft, type Edit } from '../form/build';
import type { FormDefinition } from '../form/model';
import { samples } from '../form/samples';
import type { Lang } from './text';

/**
 * Which change to a pad came last. Every change gets a revision above all that its tab has ever seen, and the higher one
 * wins. The tab's name settles a tie, so every tab comes to the same answer, in whatever order it hears of the changes.
 */
export interface Stamp {
  readonly id: string;
  /** 0 until somebody changes the pad. */
  readonly rev: number;
  readonly by: string;
}
export const newer = (one: Stamp, other: Stamp | undefined) =>
  !other || one.rev > other.rev || (one.rev === other.rev && one.by > other.by);

export interface Pad extends Stamp {
  /** The revision it was laid down with, which keeps the pads in one order everywhere. */
  readonly born: number;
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
  /** Pads that were taken off. They are remembered, or another tab would bring them back. */
  readonly gone: readonly Stamp[];
  readonly at: number;
  /** The highest revision this tab has seen. */
  readonly clock: number;
  readonly tab: string;
}

/** What was found in storage. `highest` counts pads that could not be read as well. */
export interface News {
  readonly pads: readonly Pad[];
  readonly gone: readonly Stamp[];
  readonly highest: number;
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
  /** Lays the pads of another desk in the place of all that is here. */
  | { readonly do: 'put'; readonly desk: Desk }
  /** Another tab has stored something. */
  | { readonly do: 'take'; readonly news: News };

export const most = 6;
export const blank = { answers: {}, left: [], tried: false, torn: false, sample: false, untouched: false } as const;

export const samplePads = (lang: Lang): Pad[] =>
  samples(lang).map(({ form, answers, number }, i) => ({
    ...blank,
    id: `s${i}`,
    rev: 0,
    by: '',
    born: 0,
    draft: draftOf(form),
    answers,
    number,
    sample: true,
    untouched: true,
  }));

export const freshDesk = (lang: Lang, tab = 'a'): Desk => ({ pads: samplePads(lang), gone: [], at: 0, clock: 0, tab });

const byAge = (one: Pad, other: Pad) => one.born - other.born || (one.id < other.id ? -1 : 1);

/** Lays pads on the desk, each in the place of its older self, and takes others off. The pad being read stays open. */
function laid(desk: Desk, pads: readonly Pad[], gone: readonly Stamp[], clock: number): Desk {
  const moved = new Set([...pads, ...gone].map(({ id }) => id));
  const all = [...desk.pads.filter(({ id }) => !moved.has(id)), ...pads].sort(byAge);
  const open = all.findIndex(({ id }) => id === desk.pads[desk.at]?.id);
  return {
    ...desk,
    pads: all,
    gone: [...desk.gone.filter(({ id }) => !moved.has(id)), ...gone],
    at: open < 0 ? Math.min(desk.at, all.length - 1) : open,
    clock,
  };
}

/** Takes in what is newer than what lies here, pad by pad. When nothing is, the desk stays the object it was. */
function taken(desk: Desk, news: News): Desk {
  const here = new Map([...desk.pads, ...desk.gone].map((one) => [one.id, one]));
  const isNews = (one: Stamp) => newer(one, here.get(one.id));
  const [pads, gone] = [news.pads.filter(isNews), news.gone.filter(isNews)];
  const clock = Math.max(desk.clock, news.highest);
  return pads.length || gone.length || clock > desk.clock ? laid(desk, pads, gone, clock) : desk;
}

export function deskReducer(desk: Desk, act: Act): Desk {
  const pad = desk.pads[desk.at]!;
  const now = { rev: desk.clock + 1, by: desk.tab };
  /** For what only this tab needs to know. */
  const note = (changes: Partial<Pad>): Desk => ({ ...desk, pads: desk.pads.with(desk.at, { ...pad, ...changes }) });
  const change = (changes: Partial<Pad>): Desk => ({ ...note({ untouched: false, ...changes, ...now }), clock: now.rev });
  const rebuild = (draft: Draft) => (draft === pad.draft ? desk : change({ draft }));
  switch (act.do) {
    case 'choose':
      return act.at === desk.at || !desk.pads[act.at] ? desk : { ...desk, at: act.at };
    case 'write': {
      const { [act.field]: _before, ...rest } = pad.answers;
      const answers = act.answer ? { ...rest, [act.field]: act.answer } : rest;
      if (act.by !== 'sample') return change({ answers });
      // The first line writes itself, but never over what somebody has meanwhile written on this sheet in another tab.
      return pad.untouched ? note({ answers }) : desk;
    }
    case 'leave':
      return pad.left.includes(act.field) ? desk : note({ left: [...pad.left, act.field] });
    case 'try':
      return pad.tried ? desk : note({ tried: true });
    case 'tear':
      return change({ torn: true });
    case 'next':
      return change({ ...blank, sample: pad.sample, number: pad.number + 1 });
    case 'build':
      return rebuild(edit(pad.draft, act.edit));
    case 'settle':
      return pad.draft.typing === null ? desk : note({ draft: settle(pad.draft) });
    case 'undo':
      return rebuild(undo(pad.draft));
    case 'redo':
      return rebuild(redo(pad.draft));
    case 'open': {
      const id = `${desk.tab}-${now.rev}`;
      // A full desk gives up its last pad. The studio says which, and offers it back. Two tabs that open a form at the same
      // moment keep both, one too many, until the next is opened: better than taking away what somebody just laid down.
      const leaving = desk.pads.slice(most - 1).map((one) => ({ id: one.id, ...now }));
      const next = laid(desk, [{ ...blank, id, ...now, born: now.rev, draft: draftOf(act.form), number: 1 }], leaving, now.rev);
      return { ...next, at: next.pads.findIndex((one) => one.id === id) };
    }
    case 'speak': {
      const fresh = new Map(samplePads(act.lang).map((one) => [one.id, one]));
      const speak = (one: Pad): Pad => {
        const again = one.untouched && fresh.get(one.id);
        return again ? { ...one, draft: again.draft, answers: again.answers } : one;
      };
      return { ...desk, pads: desk.pads.map(speak) };
    }
    case 'put': {
      const kept = new Set(act.desk.pads.map(({ id }) => id));
      const leaving = desk.pads.filter(({ id }) => !kept.has(id)).map(({ id }) => ({ id, ...now }));
      return {
        ...laid(
          desk,
          act.desk.pads.map((one) => ({ ...one, ...now })),
          leaving,
          now.rev,
        ),
        at: act.desk.at,
      };
    }
    case 'take':
      return taken(desk, act.news);
  }
}
