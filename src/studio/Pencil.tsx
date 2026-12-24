import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import type { Edit } from '../form/build';
import { kinds, limits, type Field, type FormDefinition, type Words } from '../form/model';
import { Head, whyNotAsked } from './Copies';
import { Mark } from './marks';
import { count, kindName, other, read, speak, type Lang } from './text';
import { calm } from './useDesk';
import { Written } from './Writing';

interface PencilProps {
  form: FormDefinition;
  number: number;
  lang: Lang;
  chosen: string | null;
  choose: (field: string) => void;
  edit: (change: Edit) => void;
  settle: () => void;
}

/** The white copy while it is being drawn up: every label can be rewritten where it stands, and rows can be moved. */
export function Pencil({ form, number, lang, chosen, choose, edit, settle }: PencilProps) {
  const t = speak(lang);
  const rows = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<{ id: string; start: number; by: number } | null>(null);
  const langs = [lang, other(lang)] as const;

  const lift = (e: PointerEvent<HTMLButtonElement>, field: Field) => {
    if (e.button !== 0) return;
    choose(field.id);
    setHeld({ id: field.id, start: e.clientY, by: 0 });
  };
  // Listened for on the window: changing places re-inserts the row, and a re-inserted element loses the pointer.
  useEffect(() => {
    if (!held) return;
    /** The row follows the pointer. Half way over its neighbour the two change places, and it is held from there. */
    const carry = (e: globalThis.PointerEvent) => {
      const at = form.fields.findIndex((field) => field.id === held.id);
      const by = e.clientY - held.start;
      const next = rows.current?.children[at + Math.sign(by)] as HTMLElement | undefined;
      if (next?.dataset.field && Math.abs(by) > next.offsetHeight / 2) {
        const step = Math.sign(by) * next.offsetHeight;
        edit({ do: 'move', field: held.id, to: at + Math.sign(by) });
        setHeld({ ...held, start: held.start + step, by: by - step });
      } else setHeld({ ...held, by });
    };
    const drop = () => setHeld(null);
    window.addEventListener('pointermove', carry);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', drop);
    return () => {
      window.removeEventListener('pointermove', carry);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', drop);
    };
  }, [held, form, edit]);
  useEffect(() => {
    const row = chosen && rows.current?.querySelector(`[data-field="${chosen}"]`);
    if (row) row.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
  }, [chosen]);
  const step = (e: KeyboardEvent, field: Field) => {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!by) return;
    e.preventDefault();
    const grip = e.currentTarget as HTMLElement;
    // Moving the row drops the focus. It is taken up again at once: a frame later the reader may be somewhere else.
    flushSync(() => edit({ do: 'move', field: field.id, to: form.fields.indexOf(field) + by }));
    grip.focus();
  };

  return (
    <div className="white pencil">
      <Head
        copy={t('White copy, in pencil', 'النسخة البيضاء بالقلم الرصاص')}
        number={number}
        title={langs.map((one, i) => (
          <Line
            key={one}
            className={i ? 'second' : 'first'}
            lang={one}
            words={form.title}
            label={one === 'en' ? t('Title in English', 'العنوان بالإنجليزية') : t('Title in Arabic', 'العنوان بالعربية')}
            write={(text) => edit({ do: 'title', lang: one, text })}
            settle={settle}
          />
        ))}
      />
      <div className="rows" ref={rows}>
        {form.fields.map((field) => (
          <div
            className="row"
            key={field.id}
            data-field={field.id}
            data-kind={field.kind}
            data-waits={!!field.showIf || undefined}
            data-chosen={field.id === chosen || undefined}
            data-held={field.id === held?.id || undefined}
            style={held?.id === field.id ? { transform: `translateY(${held.by}px)` } : undefined}
            onFocus={() => choose(field.id)}
            onClick={() => choose(field.id)}
          >
            <button
              type="button"
              className="grip"
              aria-label={t(
                `Move ${read(field.label, lang) || field.key}. Use the up and down arrows.`,
                `انقل ${read(field.label, lang) || field.key}. استخدم السهمين.`,
              )}
              onPointerDown={(e) => lift(e, field)}
              onKeyDown={(e) => step(e, field)}
            >
              <Mark name="grip" />
            </button>
            <div className="label">
              <Line
                lang={lang}
                words={field.label}
                label={t('Label', 'التسمية')}
                write={(text) => edit({ do: 'label', field: field.id, lang, text })}
                settle={settle}
              />
            </div>
            <div className="writing">
              {field.options ? (
                <Written field={field} answer={undefined} lang={lang} />
              ) : (
                <p className="sketch">{sketch(field, lang)}</p>
              )}
              {field.showIf && <p className="sketch">{whyNotAsked(form, field, lang)}</p>}
            </div>
            <div className="label second">
              <Line
                lang={other(lang)}
                words={field.label}
                label={lang === 'en' ? 'Label in Arabic' : 'التسمية بالإنجليزية'}
                write={(text) => edit({ do: 'label', field: field.id, lang: other(lang), text })}
                settle={settle}
              />
            </div>
          </div>
        ))}
        {form.fields.length < limits.fields && (
          <div className="row addRow">
            <div className="label">{t('Add a row', 'أضف سطرًا')}</div>
            <div className="adders">
              {kinds.map((kind) => (
                <button key={kind} type="button" data-add={kind} onClick={() => edit({ do: 'add', kind })}>
                  {kindName(kind, t)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <footer className="sheetFoot">
        {t('Every change here is on the other two copies at once.', 'كل تعديل هنا يظهر على النسختين الأخريين في اللحظة نفسها.')}
      </footer>
    </div>
  );
}

/** What will be written here, said in pencil. */
function sketch(field: Field, lang: Lang): string {
  const t = speak(lang);
  const { min, max, kind } = field;
  const words = kindName(kind, t) + (field.whole ? t(', whole', '، صحيح') : '');
  if (min === undefined && max === undefined) return words + (field.required ? '' : t(', optional', '، اختياري'));
  const letters = (n: number) =>
    kind === 'number' ? String(n) : count(n, lang, ['# letter', '# letters'], ['حرف واحد', 'حرفان', '# أحرف', '# حرفًا']);
  const range =
    min !== undefined && max !== undefined
      ? t(`${min} to ${letters(max)}`, `من ${min} إلى ${letters(max)}`)
      : max !== undefined
        ? t(`${letters(max)} at most`, `${letters(max)} كحد أقصى`)
        : t(`${letters(min!)} or more`, `${letters(min!)} أو أكثر`);
  return `${words}${t(', ', '، ')}${range}`;
}

interface LineProps {
  className?: string;
  lang: Lang;
  words: Words;
  label: string;
  write: (text: string) => void;
  settle: () => void;
}
const Line = ({ className = '', lang, words, label, write, settle }: LineProps) => (
  <input
    className={`pencilLine ${className}`}
    type="text"
    lang={lang}
    dir={lang === 'ar' ? 'rtl' : 'ltr'}
    aria-label={label}
    maxLength={limits.label}
    value={words[lang]}
    onChange={(e) => write(e.target.value)}
    onBlur={settle}
  />
);
