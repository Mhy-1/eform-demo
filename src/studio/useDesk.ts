import { useEffect, useReducer, useRef, useState, type Dispatch } from 'react';
import { blend, deskReducer, freshDesk, packDesk, unpackDesk, type Act, type Desk } from './desk';
import type { Lang } from './text';

const shelf = 'triplicate:1';
/** Which pad was open. It is kept apart, because looking at another pad changes nothing on the desk. */
const marker = 'triplicate:at';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
/** False when there is no storage. The desk then lasts as long as the page does. */
function write(key: string, text: string): boolean {
  try {
    localStorage.setItem(key, text);
    return true;
  } catch {
    return false;
  }
}

function stored(lang: Lang): Desk | null {
  const at = read(marker);
  const desk = unpackDesk(read(shelf), lang) ?? (at === null ? null : freshDesk(lang));
  return desk && { ...desk, at: desk.pads[Number(at)] ? Number(at) : 0 };
}

/**
 * The desk, kept in the browser and shared by its tabs. A tab stores only what was changed in it, and takes in what was
 * changed in another as it happens, or when it comes back from having been frozen.
 */
export function useDesk(lang: Lang): [Desk, Dispatch<Act>] {
  const [found] = useState(() => stored(lang));
  const [desk, act] = useReducer(deskReducer, lang, (first) => found ?? freshDesk(first));
  /** What this tab knows to be in storage, or would find there if nobody had changed anything. */
  const seen = useRef<string | null>(null);

  useEffect(() => {
    const mine = packDesk(desk);
    const known = (seen.current ??= mine);
    const take = (text: string) => {
      const next = unpackDesk(text, lang);
      if (next) act({ do: 'take', desk: next });
    };
    let kept = mine === known;
    const keep = () => {
      if (kept) return;
      const text = blend(known, mine, read(shelf));
      kept = write(shelf, text);
      if (!kept) return;
      seen.current = text;
      if (text !== mine) take(text);
    };
    const hear = (text: string | null) => {
      if (!text || text === seen.current) return;
      seen.current = text;
      take(blend(known, mine, text));
    };
    const stored = (e: StorageEvent) => e.key === shelf && hear(e.newValue);
    const thawed = (e: PageTransitionEvent) => e.persisted && hear(read(shelf));

    const soon = setTimeout(keep, 250);
    window.addEventListener('pagehide', keep);
    window.addEventListener('storage', stored);
    window.addEventListener('pageshow', thawed);
    return () => {
      clearTimeout(soon);
      window.removeEventListener('pagehide', keep);
      window.removeEventListener('storage', stored);
      window.removeEventListener('pageshow', thawed);
    };
  }, [desk, lang]);

  const opened = useRef(desk.at);
  useEffect(() => {
    if (opened.current !== desk.at) write(marker, String(desk.at));
    opened.current = desk.at;
  }, [desk.at]);

  useFirstWriting(!found, desk, act);
  return [desk, act];
}

/** On a first visit the first line is written while you watch, so the copies are seen to follow before a word is read. */
function useFirstWriting(first: boolean, desk: Desk, act: Dispatch<Act>) {
  const [line] = useState(() => {
    const pad = desk.pads[0];
    const field = pad?.draft.form.fields[0]?.id;
    const answer = field && pad.answers[field];
    return first && !calm() && answer && 'text' in answer ? { field, text: answer.text } : null;
  });
  useEffect(() => {
    if (!line) return;
    const { field, text } = line;
    const put = (length: number) =>
      act({ do: 'write', by: 'sample', field, answer: length ? { text: text.slice(0, length) } : undefined });
    let length = 0;
    const next = () => {
      put(++length);
      if (length < text.length) timer = window.setTimeout(next, text[length] === ' ' ? 130 : 62);
      else stop();
    };
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', finish, true);
      window.removeEventListener('keydown', finish, true);
    };
    const finish = () => {
      stop();
      put(text.length);
    };
    put(0);
    let timer = window.setTimeout(next, 900);
    window.addEventListener('pointerdown', finish, true);
    window.addEventListener('keydown', finish, true);
    return stop;
  }, [line, act]);
}
