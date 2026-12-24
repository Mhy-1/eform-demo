import { useRef, type PointerEvent, type ReactNode } from 'react';
import { shown, type Answer } from '../form/answers';
import type { Field } from '../form/model';
import { Mark } from './marks';
import { read, speak, type Lang } from './text';

interface WritingProps {
  field: Field;
  answer: Answer | undefined;
  lang: Lang;
  /** Names this sheet's controls, so that two sheets on one page never share an id. */
  name: string;
  wrong?: string;
  write: (answer: Answer | undefined) => void;
}

/** The signature is kept in units of its own. The line is this high, and at least this wide. */
const inkBox = { width: 600, height: 120 };

/** The part of a row that is filled in. */
export function Writing({ field, answer, lang, name, wrong, write }: WritingProps) {
  const t = speak(lang);
  const seen = shown(field, answer);
  const own = {
    id: name,
    'aria-required': field.required || undefined,
    'aria-invalid': !!wrong || undefined,
    'aria-describedby': wrong ? `${name}-red` : undefined,
  };
  const text = seen && 'text' in seen ? seen.text : '';
  const put = (value: string) => write(value ? { text: value } : undefined);

  switch (field.kind) {
    case 'long':
      return (
        <div className="grow" data-text={text}>
          <textarea
            {...own}
            className="pen"
            rows={2}
            dir={text ? 'auto' : undefined}
            value={text}
            maxLength={6000}
            onChange={(e) => put(e.target.value)}
          />
        </div>
      );
    case 'date':
    case 'time':
      return (
        <Clockwork
          {...own}
          kind={field.kind}
          text={text}
          put={put}
          pick={field.kind === 'date' ? t('Pick a date', 'اختر التاريخ') : t('Pick a time', 'اختر الوقت')}
        />
      );
    case 'yesno': {
      const yes = seen && 'yes' in seen ? seen.yes : undefined;
      return (
        <Boxes own={own} label={read(field.label, lang)} one>
          {[true, false].map((value) => (
            <Box key={String(value)} name={name} one on={yes === value} set={(on) => write(on ? { yes: value } : undefined)}>
              {value ? t('Yes', 'نعم') : t('No', 'لا')}
            </Box>
          ))}
        </Boxes>
      );
    }
    case 'choice': {
      const pick = seen && 'pick' in seen ? seen.pick : undefined;
      return (
        <Boxes own={own} label={read(field.label, lang)} one>
          {field.options!.map((option) => (
            <Box
              key={option.id}
              name={name}
              one
              on={pick === option.id}
              set={(on) => write(on ? { pick: option.id } : undefined)}
            >
              {read(option.label, lang)}
            </Box>
          ))}
        </Boxes>
      );
    }
    case 'checklist': {
      const picks = seen && 'picks' in seen ? seen.picks : [];
      const set = (id: string, on: boolean) => {
        const next = on ? [...picks, id] : picks.filter((one) => one !== id);
        write(next.length ? { picks: next } : undefined);
      };
      return (
        <Boxes own={own} label={read(field.label, lang)}>
          {field.options!.map((option) => (
            <Box key={option.id} name={name} on={picks.includes(option.id)} set={(on) => set(option.id, on)}>
              {read(option.label, lang)}
            </Box>
          ))}
        </Boxes>
      );
    }
    case 'signature':
      return <SignHere own={own} lang={lang} answer={seen} write={write} />;
    default: {
      const leftToRight = field.kind === 'number' || field.kind === 'phone' || field.kind === 'email';
      return (
        <input
          {...own}
          className="pen"
          type="text"
          inputMode={
            field.kind === 'number' ? 'decimal' : field.kind === 'phone' ? 'tel' : field.kind === 'email' ? 'email' : undefined
          }
          autoComplete="off"
          spellCheck={field.kind === 'text' ? undefined : false}
          dir={leftToRight ? 'ltr' : text ? 'auto' : undefined}
          maxLength={6000}
          value={text}
          onChange={(e) => put(e.target.value)}
        />
      );
    }
  }
}

type Own = { id: string; 'aria-required'?: boolean; 'aria-invalid'?: boolean; 'aria-describedby'?: string };

/** The date is written like any other answer. The browser's own picker is one button away. */
function Clockwork({
  kind,
  text,
  put,
  pick,
  ...own
}: Own & { kind: 'date' | 'time'; text: string; put: (text: string) => void; pick: string }) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <span className="clockwork">
      <input
        {...own}
        className="pen"
        type="text"
        dir="ltr"
        inputMode={kind === 'date' ? 'numeric' : undefined}
        autoComplete="off"
        placeholder={kind === 'date' ? 'YYYY-MM-DD' : 'HH:MM'}
        maxLength={40}
        value={text}
        onChange={(e) => put(e.target.value)}
      />
      <button
        type="button"
        className="picker"
        aria-label={pick}
        title={pick}
        onClick={() => {
          try {
            picker.current?.showPicker();
          } catch {
            document.getElementById(own.id)?.focus();
          }
        }}
      >
        <Mark name={kind === 'date' ? 'calendar' : 'clock'} />
      </button>
      <input
        ref={picker}
        className="native"
        type={kind}
        tabIndex={-1}
        aria-hidden
        value={native(kind, text)}
        onChange={(e) => put(e.target.value)}
      />
    </span>
  );
}
const native = (kind: 'date' | 'time', text: string) =>
  (kind === 'date' ? /^\d{4}-\d\d-\d\d$/ : /^\d\d:\d\d$/).test(text) ? text : '';

const Boxes = ({ own, label, one, children }: { own: Own; label: string; one?: boolean; children: ReactNode }) => (
  <div
    {...own}
    className="boxes"
    role={one ? 'radiogroup' : 'group'}
    aria-label={label}
    tabIndex={-1}
    {...(!one && { 'aria-required': undefined })}
  >
    {children}
  </div>
);

/** A box to tick. One that is ticked can be cleared again, also where only one may be. */
const Box = ({
  name,
  one,
  on,
  set,
  children,
}: {
  name: string;
  one?: boolean;
  on: boolean;
  set: (on: boolean) => void;
  children: ReactNode;
}) => (
  <label className="box">
    <input
      type={one ? 'radio' : 'checkbox'}
      name={name}
      checked={on}
      onChange={(e) => set(e.target.checked)}
      onClick={() => one && on && set(false)}
      onKeyDown={(e) => {
        if (one && on && (e.key === 'Backspace' || e.key === 'Delete')) set(false);
      }}
    />
    <span className="square">{on && <Mark name="tick" />}</span>
    <span>{children}</span>
  </label>
);

/** Sign by drawing on the line, or by typing on it. A drag draws, a click puts the caret there. */
function SignHere({
  own,
  lang,
  answer,
  write,
}: {
  own: Own;
  lang: Lang;
  answer: Answer | undefined;
  write: (answer: Answer | undefined) => void;
}) {
  const t = speak(lang);
  const stroke = useRef<{ id: number; path: string; x: number; y: number; drawing: boolean } | null>(null);
  const sign = answer && 'sign' in answer ? answer.sign : undefined;
  const drawn = sign && 'drawn' in sign ? sign.drawn : '';

  const place = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const within = (at: number, from: number, to: number) => Math.min(Math.max(at, from), to);
    // The drawing itself says how it lies on the screen, so the ink lands under the pointer whatever the width.
    const screen = e.currentTarget.querySelector('svg')!.getScreenCTM()!;
    const { x, y } = new DOMPoint(within(e.clientX, box.left, box.right), within(e.clientY, box.top, box.bottom)).matrixTransform(
      screen.inverse(),
    );
    return { x: Math.max(0, Math.round(x)), y: within(Math.round(y), 0, inkBox.height) };
  };
  const down = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    stroke.current = { id: e.pointerId, path: drawn, ...place(e), drawing: false };
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const now = stroke.current;
    if (!now || now.id !== e.pointerId) return;
    const { x, y } = place(e);
    if (Math.hypot(x - now.x, y - now.y) < (now.drawing ? 4 : 8)) return;
    if (!now.drawing) {
      e.currentTarget.setPointerCapture(e.pointerId);
      (document.activeElement as HTMLElement | null)?.blur();
      now.path += `M${now.x} ${now.y}`;
      now.drawing = true;
    }
    if (now.path.length > 7900) return;
    now.path += `L${x} ${y}`;
    Object.assign(now, { x, y });
    write({ sign: { drawn: now.path } });
  };
  const up = () => (stroke.current = null);

  return (
    <div className="sign" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <Ink path={drawn} />
      {drawn ? (
        <div id={own.id} role="img" tabIndex={-1} aria-label={t('Signed by hand', 'موقّع بخط اليد')} />
      ) : (
        <input
          {...own}
          className="pen"
          type="text"
          dir={sign ? 'auto' : undefined}
          autoComplete="off"
          maxLength={80}
          placeholder={t('Draw it here, or type your name', 'ارسمه هنا أو اكتب اسمك')}
          value={sign && 'typed' in sign ? sign.typed : ''}
          onChange={(e) => write(e.target.value ? { sign: { typed: e.target.value } } : undefined)}
        />
      )}
      {sign && (
        <button type="button" className="wipe" onClick={() => write(undefined)}>
          {t('Clear', 'مسح')}
        </button>
      )}
    </div>
  );
}

/** A long signature is drawn smaller where there is less room than it was written in, and never cut. */
export function Ink({ path }: { path: string }) {
  const furthest = Math.max(inkBox.width, ...Array.from(path.matchAll(/(\d+) \d+/g), ([, x]) => Number(x)));
  return (
    <svg className="ink" viewBox={`0 0 ${furthest} ${inkBox.height}`} preserveAspectRatio="xMinYMid meet" aria-hidden>
      <path d={path} />
    </svg>
  );
}

/** The same answer as writing on paper, with nothing to operate: for the copies, the torn sheets and the printer. */
export function Written({
  field,
  answer,
  lang,
  only,
}: {
  field: Field;
  answer: Answer | undefined;
  lang: Lang;
  only?: 'ticked';
}) {
  const t = speak(lang);
  const seen = shown(field, answer);
  const tick = (key: string, on: boolean, label: string) =>
    (on || !only) && (
      <span className="box" key={key}>
        <span className="square">{on && <Mark name="tick" />}</span>
        <span>{label}</span>
      </span>
    );
  if (field.kind === 'yesno') {
    const yes = seen && 'yes' in seen ? seen.yes : undefined;
    return (
      <div className="boxes">
        {tick('yes', yes === true, t('Yes', 'نعم'))}
        {tick('no', yes === false, t('No', 'لا'))}
      </div>
    );
  }
  if (field.options) {
    const on = (id: string) => !!seen && (('pick' in seen && seen.pick === id) || ('picks' in seen && seen.picks.includes(id)));
    return <div className="boxes">{field.options.map((option) => tick(option.id, on(option.id), read(option.label, lang)))}</div>;
  }
  if (!seen) return null;
  if ('sign' in seen && 'drawn' in seen.sign) return <Ink path={seen.sign.drawn} />;
  return (
    <p className="pen" dir={field.kind === 'text' || field.kind === 'long' || field.kind === 'signature' ? 'auto' : 'ltr'}>
      {'text' in seen ? seen.text : 'sign' in seen && 'typed' in seen.sign ? seen.sign.typed : ''}
    </p>
  );
}

/** The answer in a few words, for the narrow edge of a copy. */
export function inWords(field: Field, answer: Answer | undefined, lang: Lang): string {
  const t = speak(lang);
  const seen = shown(field, answer);
  if (!seen) return '';
  if ('text' in seen) return seen.text;
  if ('yes' in seen) return seen.yes ? t('Yes', 'نعم') : t('No', 'لا');
  if ('sign' in seen) return 'typed' in seen.sign ? seen.sign.typed : '';
  const ids = 'pick' in seen ? [seen.pick] : seen.picks;
  return field
    .options!.filter((option) => ids.includes(option.id))
    .map((option) => read(option.label, lang))
    .join(t(', ', '، '));
}
