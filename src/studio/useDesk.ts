import { useEffect, useReducer, useRef, useState, type Dispatch } from 'react';
import { deskReducer, freshDesk, type Act, type Desk } from './desk';
import { readShelf, stored } from './shelf';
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
function write(key: string, text: string) {
  try {
    localStorage.setItem(key, text);
  } catch {
    // Without storage the desk lasts as long as the page does.
  }
}

const newTab = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(16).padStart(2, '0')).join('');

function firstDesk(lang: Lang): Desk {
  const desk = deskReducer(freshDesk(lang, newTab()), { do: 'take', news: readShelf(read(shelf), lang) });
  const open = read(marker);
  return {
    ...desk,
    at: Math.max(
      0,
      desk.pads.findIndex(({ id }) => id === open),
    ),
  };
}

/**
 * The desk, kept in the browser and shared by its tabs. A tab stores what is newer in it than in storage, and takes in
 * what is newer there: when another tab writes, after writing itself, and when it comes back from having been frozen.
 */
export function useDesk(lang: Lang): [Desk, Dispatch<Act>] {
  const [first] = useState(() => read(shelf) === null && read(marker) === null);
  const [desk, act] = useReducer(deskReducer, lang, firstDesk);

  useEffect(() => {
    const hear = (text: string | null) => text && act({ do: 'take', news: readShelf(text, lang) });
    const keep = () => {
      const text = stored(read(shelf), desk);
      if (text === null) return;
      write(shelf, text);
      hear(text);
    };
    const told = (e: StorageEvent) => e.key === shelf && hear(e.newValue);
    const thawed = (e: PageTransitionEvent) => e.persisted && hear(read(shelf));

    const soon = setTimeout(keep, 250);
    window.addEventListener('pagehide', keep);
    window.addEventListener('storage', told);
    window.addEventListener('pageshow', thawed);
    return () => {
      clearTimeout(soon);
      window.removeEventListener('pagehide', keep);
      window.removeEventListener('storage', told);
      window.removeEventListener('pageshow', thawed);
    };
  }, [desk, lang]);

  const open = desk.pads[desk.at]!.id;
  const opened = useRef(open);
  useEffect(() => {
    if (opened.current !== open) write(marker, open);
    opened.current = open;
  }, [open]);

  useFirstWriting(first, desk, act);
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
