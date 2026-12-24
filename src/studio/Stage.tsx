import { useDeferredValue, useLayoutEffect, useRef, type Dispatch } from 'react';
import { flushSync } from 'react-dom';
import type { Issue } from '../form/answers';
import type { Edit } from '../form/build';
import { Canary, Pink, White, type Filled, type Language } from './Copies';
import type { Act } from './desk';
import { takeAway } from './files';
import { Mark } from './marks';
import { Pad, type TornFrom } from './Pad';
import type { Copy } from './Paper';
import { Pencil } from './Pencil';
import { Tear } from './Tear';
import { speak } from './text';
import { DataTools, RuleTools } from './Tools';
import { Torn } from './Torn';
import { calm } from './useDesk';
import type { Rows } from './useRows';
import { Writing } from './Writing';

export type Mode = 'fill' | 'build';
/** Where a tear is: under way, by the button or from where the pointer took hold, or just done, with where the sheets were. */
export type Tearing = { readonly grip: number | null } | TornFrom | null;

interface StageProps {
  filled: Filled;
  mode: Mode;
  torn: boolean;
  complete: boolean;
  marked: ReadonlyMap<string, Issue>;
  liftLabel: Record<Copy, string>;
  front: Copy;
  setFront: (copy: Copy) => void;
  language: Language;
  setLanguage: (language: Language) => void;
  chosen: string | null;
  choose: (field: string) => void;
  tearing: Tearing;
  setTearing: (tearing: Tearing) => void;
  tear: (grip: number | null) => void;
  /** The last hole gave: the copies are off, and this is where they were. */
  finish: (from: TornFrom) => void;
  /** The pad in words, for whoever cannot see it. */
  description: string;
  act: Dispatch<Act>;
  edit: (change: Edit) => void;
  settle: () => void;
}

/** The pad, the tear and the torn copies: everything on the desk that is paper. */
export function Stage(props: StageProps) {
  const { filled, mode, torn, complete, marked, front, setFront, language, setLanguage, tearing, setTearing, act, edit, settle } =
    props;
  const { form, answers, number, lang } = filled;
  const t = speak(lang);
  const mirrored = lang === 'ar';
  const body = useRef<HTMLDivElement>(null);
  const grip = tearing && 'grip' in tearing ? tearing : null;

  // The torn copies are drawn while there is time, as soon as the sheet is complete, and typing does not wait for them.
  const later = useDeferredValue(filled);
  const ready = useDeferredValue(complete && mode === 'fill');
  const apart = torn ? filled : ready ? later : null;

  // The next sheet comes down onto the desk from where the last pad left it.
  const wasTorn = useRef(torn);
  useLayoutEffect(() => {
    if (wasTorn.current && !torn && !calm()) {
      const from = { transform: 'translateY(-110%)' };
      body.current?.animate([from, { transform: 'none' }], { duration: 640, easing: 'cubic-bezier(.16,.8,.24,1)' });
    }
    wasTorn.current = torn;
  }, [torn]);

  /** A copy is drawn out sideways from under the ones above it and laid on top. */
  const lift = async (copy: Copy) => {
    const sheet = body.current?.querySelector<HTMLElement>(`.sheet[data-copy="${copy}"]`);
    if (!sheet) return;
    /** The button that was pressed goes away as the sheet comes up, so the reader is taken along to the sheet. */
    const come = () => {
      flushSync(() => setFront(copy));
      sheet.querySelector<HTMLElement>('.on')?.focus({ preventScroll: true });
    };
    if (calm()) return come();
    const side = (mirrored ? -1 : 1) * (copy === 'white' ? -1 : 1);
    const seen = Number.parseFloat(getComputedStyle(sheet).getPropertyValue('--edge'));
    const out = `translate(${side * (sheet.offsetWidth - seen + 24)}px, -6px) rotate(${side * 1.2}deg)`;
    await sheet.animate([{ transform: 'none' }, { transform: out }], { duration: 230, easing: 'cubic-bezier(.4,0,.7,.6)' })
      .finished;
    come();
    sheet.animate([{ transform: out }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.16,.8,.24,1)' });
  };

  const still = (of: Filled) => (copy: Copy, rows?: Rows) => {
    const shown = { ...of, ...(rows && { rows }) };
    if (copy === 'white') return <White {...of} name="still" />;
    return copy === 'canary' ? <Canary {...shown} language="types" /> : <Pink {...shown} />;
  };

  return (
    <section
      className="stage"
      aria-label={t('The pad', 'الدفتر')}
      aria-describedby="pad-state"
      onFocus={(e) => {
        const field = (e.target as HTMLElement).closest<HTMLElement>('.row')?.dataset.field;
        if (field) props.choose(field);
      }}
    >
      <p id="pad-state" className="unseen">
        {props.description}
      </p>
      {apart && (
        <Torn
          key={`${form.title.en}:${number}`}
          mirrored={mirrored}
          waiting={!torn}
          from={tearing && 'top' in tearing ? tearing : null}
          still={still(apart)}
          caption={(copy) => <Caption copy={copy} filled={apart} />}
        />
      )}
      {!torn && (
        <Pad
          front={front}
          mirrored={mirrored}
          lift={(copy) => void lift(copy)}
          liftLabel={props.liftLabel}
          names={{
            white: t('White copy, the form', 'النسخة البيضاء، النموذج'),
            canary: t('Canary copy, the rules', 'النسخة الصفراء، القواعد'),
            pink: t('Pink copy, the data', 'النسخة الوردية، البيانات'),
          }}
          body={body}
          tab={
            mode === 'fill' && (
              <button
                type="button"
                className="tearHere"
                tabIndex={-1}
                aria-hidden
                data-ready={complete || undefined}
                // By hand only where the paper will follow the hand. Otherwise it is a button, and a scroll is not a press.
                onPointerDown={(e) => complete && !calm() && e.button === 0 && props.tear(e.clientX)}
                onClick={() => (!complete || calm()) && props.tear(null)}
              >
                {t('Tear here', 'انزع من هنا')}
                <Mark name="along" />
              </button>
            )
          }
          over={
            grip
              ? (geometry, rows) => (
                  <Tear
                    geometry={geometry}
                    mirrored={mirrored}
                    still={(copy) => still(filled)(copy, rows)}
                    grip={grip.grip}
                    done={() => {
                      const { left, top } = body.current!.getBoundingClientRect();
                      props.finish({ ...geometry, at: { left, top } });
                    }}
                    letGo={() => setTearing(null)}
                  />
                )
              : undefined
          }
          white={
            mode === 'build' ? (
              <Pencil {...{ form, number, lang, edit, settle }} chosen={props.chosen} choose={props.choose} />
            ) : (
              <White
                {...filled}
                name="white"
                marked={marked}
                control={(field, wrong) => (
                  <div onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && act({ do: 'leave', field: field.id })}>
                    <Writing
                      field={field}
                      answer={answers[field.id]}
                      lang={lang}
                      name={`white-${field.id}`}
                      {...(wrong && { wrong })}
                      write={(answer) => act({ do: 'write', field: field.id, answer })}
                    />
                  </div>
                )}
              />
            )
          }
          copy={(copy, rows) =>
            copy === 'canary' ? (
              <Canary
                {...filled}
                rows={rows}
                marked={marked}
                language={language}
                tools={front === 'canary' && <RuleTools filled={filled} language={language} show={setLanguage} />}
              />
            ) : (
              <Pink {...filled} rows={rows} marked={marked} tools={front === 'pink' && <DataTools filled={filled} />} />
            )
          }
        />
      )}
    </section>
  );
}

function Caption({ copy, filled }: { copy: Copy; filled: Filled }) {
  const t = speak(filled.lang);
  const { print, schema, types, data } = takeAway(filled);
  const [name, acts] = {
    white: [t('The form', 'النموذج'), [[t('Print on A4', 'اطبع على A4'), print]]],
    canary: [
      t('The rules', 'القواعد'),
      [
        ['JSON Schema', schema],
        ['TypeScript', types],
      ],
    ],
    pink: [t('The data', 'البيانات'), [['JSON', data]]],
  }[copy] as [string, [string, () => void][]];
  return (
    <>
      <h2>{name}</h2>
      <div>
        {acts.map(([label, go]) => (
          <button key={label} type="button" className="take" onClick={go}>
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
