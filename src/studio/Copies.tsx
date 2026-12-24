import { useMemo, useState, type ReactNode } from 'react';
import { toData, visibleFields, type Answers, type Issue } from '../form/answers';
import type { Field, FormDefinition } from '../form/model';
import { gloss, printJson } from '../form/print';
import { toJsonSchema } from '../form/schema';
import { toTypeScript } from '../form/typescript';
import { correction, other, read, speak, type Lang } from './text';
import type { Rows } from './useRows';
import { Ink, inWords, Written } from './Writing';

export type Language = 'schema' | 'types';

export interface Filled {
  form: FormDefinition;
  answers: Answers;
  number: number;
  /** One of the samples, which say on the sheet that they are made up. */
  sample: boolean;
  lang: Lang;
}

export const serial = (number: number) => String(number).padStart(6, '0');

export const Head = ({ title, copy, number }: { title: ReactNode; copy: string; number: number }) => (
  <header className="sheetHead">
    {title}
    <p className="copyName">{copy}</p>
    <Serial number={number} />
  </header>
);

/** A lower copy carries its title and number on the edge that shows, and its tools on the part that comes out. */
const CopyHead = ({ title, copy, number, tools }: { title: string; copy: string; number: number; tools: ReactNode }) => (
  <header className="sheetHead copyHead">
    <div>
      <p className="copyName">{copy}</p>
      {tools}
    </div>
    <div>
      <h2>{title}</h2>
      <Serial number={number} />
    </div>
  </header>
);

const Serial = ({ number }: { number: number }) => (
  <p className="number" dir="ltr">
    {serial(number)}
  </p>
);

export function whyNotAsked(form: FormDefinition, field: Field, lang: Lang): string {
  const lead = form.fields.find((one) => one.id === field.showIf?.field);
  if (!lead || !field.showIf) return '';
  const t = speak(lang);
  const { is } = field.showIf;
  const answer =
    typeof is === 'boolean'
      ? is
        ? t('Yes', 'نعم')
        : t('No', 'لا')
      : read(lead.options!.find((option) => option.id === is)!.label, lang);
  const label = read(lead.label, lang).replace(/[?؟]$/, '');
  return lead.kind === 'checklist'
    ? t(`Only if “${label}” has ${answer}`, `فقط إذا كان في «${label}» ${answer}`)
    : t(`Only if “${label}” is ${answer}`, `فقط إذا كان جواب «${label}» ${answer}`);
}

interface WhiteProps extends Filled {
  name: string;
  /** What the red pencil has to say, by field. */
  marked?: ReadonlyMap<string, Issue>;
  /** The control that fills a row in. Without it the sheet is only read. */
  control?: (field: Field, wrong: string | undefined) => ReactNode;
}

/** The white copy: the form as people fill it in. Used live on the pad, and still for the torn copy and the printer. */
export function White({ form, answers, number, sample, lang, name, marked, control }: WhiteProps) {
  const t = speak(lang);
  const asked = new Set(visibleFields(form, answers));
  return (
    <div className="white">
      <Head
        copy={t('White copy: the form', 'النسخة البيضاء: النموذج')}
        number={number}
        title={
          <>
            <h2>{read(form.title, lang) || t('Untitled form', 'نموذج بلا اسم')}</h2>
            {form.title.en && form.title.ar && (
              <p className="second" lang={other(lang)} dir="auto" aria-hidden>
                {form.title[other(lang)]}
              </p>
            )}
          </>
        }
      />
      <div className="rows">
        {form.fields.map((field) => {
          const issue = marked?.get(field.id);
          const wrong = issue && correction(issue, field, lang);
          const id = `${name}-${field.id}`;
          const open = asked.has(field);
          return (
            <div
              className="row"
              key={field.id}
              data-field={field.id}
              data-kind={field.kind}
              data-waits={!!field.showIf || undefined}
              data-closed={!open || undefined}
            >
              <div className="label">
                {control && open && !['choice', 'checklist', 'yesno'].includes(field.kind) ? (
                  <label htmlFor={id}>{read(field.label, lang)}</label>
                ) : (
                  <span>{read(field.label, lang)}</span>
                )}
                {!field.required && open && <small>{t('optional', 'اختياري')}</small>}
              </div>
              <div className="writing">
                {!open ? (
                  <p className="closed">{whyNotAsked(form, field, lang)}</p>
                ) : (
                  (control?.(field, wrong) ?? <Written field={field} answer={answers[field.id]} lang={lang} />)
                )}
                {wrong && (
                  <p className="red" id={`${id}-red`}>
                    {wrong}
                  </p>
                )}
              </div>
              <div className="label second" lang={other(lang)} dir="auto" aria-hidden>
                {field.label.en && field.label.ar ? field.label[other(lang)] : ''}
              </div>
            </div>
          );
        })}
      </div>
      <footer className="sheetFoot">
        {sample
          ? t('A sample. The people and places on it are made up.', 'نموذج للتجربة. الأشخاص والأماكن فيه من الخيال.')
          : t('Printed on three sheets. Write once, press firmly.', 'مطبوع على ثلاث نسخ. اكتب مرة واحدة واضغط جيدًا.')}
      </footer>
    </div>
  );
}

/** Letters that have just come through are darker for a moment. Joined scripts come through a word at a time. */
export function Pressed({ text }: { text: string }) {
  const [seen, setSeen] = useState({ text, from: text.length, stroke: 0 });
  if (seen.text !== text) {
    let from = 0;
    while (from < text.length && text[from] === seen.text[from]) from++;
    if (/[\u0590-\u08ff]/.test(text)) from = text.lastIndexOf(' ', from) + 1;
    setSeen({ text, from, stroke: seen.stroke + 1 });
  }
  return (
    <>
      {text.slice(0, seen.from)}
      {seen.from < text.length && (
        <span className="fresh" key={seen.stroke}>
          {text.slice(seen.from)}
        </span>
      )}
    </>
  );
}

const names = /("(?:[^"\\\n]|\\.)*"(?=:)|\/\*\*.*?\*\/|(?<=\n {2})\w+(?=\??:))/;

/** The file as it is saved, with its names standing out. */
const Code = ({ text }: { text: string }) =>
  text.split(names).map((part, i) => (i % 2 === 0 ? part : part.startsWith('/') ? <i key={i}>{part}</i> : <b key={i}>{part}</b>));

export function fileText(form: FormDefinition, language: Language, width?: number) {
  return language === 'types' ? toTypeScript(form) : `${printJson(toJsonSchema(form), width)}\n`;
}

interface CopyProps extends Filled {
  /** The rows of the white copy, so that one field is one line across all three. */
  rows?: Rows;
  marked?: ReadonlyMap<string, Issue>;
  tools?: ReactNode;
}
const tall = (rows: Rows | undefined, i: number) => (rows?.heights[i] ? { height: rows.heights[i] } : undefined);
/** How many lines of small print fit under the first one. */
const linesIn = (rows: Rows | undefined, i: number) =>
  rows?.heights[i] ? Math.max(1, Math.floor(rows.heights[i] / rows.rem / 0.9375 - 1.5)) : undefined;

/** The canary copy: the file on the wide part, and on the edge that always shows, each field's rule beside its row. */
export function Canary({ form, answers, number, lang, rows, marked, tools, language }: CopyProps & { language: Language }) {
  const t = speak(lang);
  const file = useMemo(() => fileText(form, language, 53), [form, language]);
  const asked = new Set(visibleFields(form, answers));
  return (
    <div className="copy canary">
      <CopyHead title={t('The rules', 'القواعد')} copy={t('Canary copy', 'النسخة الصفراء')} number={number} tools={tools} />
      <pre className="file">
        <code dir="ltr">
          <Code text={file} />
        </code>
      </pre>
      <div className="edge">
        {form.fields.map((field, i) => (
          <Rule
            key={field.id}
            form={form}
            field={field}
            height={tall(rows, i)}
            answer={asked.has(field) ? inWords(field, answers[field.id], lang) : ''}
            drawn={asked.has(field) ? drawnBy(answers, field) : ''}
            issue={marked?.get(field.id)}
          />
        ))}
      </div>
    </div>
  );
}

const drawnBy = (answers: Answers, field: Field) => {
  const answer = answers[field.id];
  return answer && field.kind === 'signature' && 'sign' in answer && 'drawn' in answer.sign ? answer.sign.drawn : '';
};

interface RuleProps {
  form: FormDefinition;
  field: Field;
  height?: { height: number | undefined };
  answer: string;
  drawn: string;
  issue: Issue | undefined;
}

/** One rule, with the writing pressed through under it. A limit that was broken is ringed in red. */
export function Rule({ form, field, height, answer, drawn, issue }: RuleProps) {
  const { type, min, max, when } = gloss(form, field);
  const low = issue && ['minLength', 'minimum', 'minItems'].includes(issue.rule);
  const high = issue && ['maxLength', 'maximum', 'maxItems'].includes(issue.rule);
  return (
    <div className="line" style={height}>
      <p className="rule">
        <b>{field.key}</b>
        {field.required ? '' : '?'}:{' '}
        <span data-broken={(issue && !low && !high && issue.rule !== 'required') || undefined}>{type}</span>
        {(min !== undefined || max !== undefined) && (
          <>
            {' '}
            <span data-broken={low || undefined}>{min}</span>..<span data-broken={high || undefined}>{max}</span>
          </>
        )}
      </p>
      {when && <p className="when">{when}</p>}
      {drawn ? (
        <Ink path={drawn} />
      ) : (
        <p className="ghost" dir="auto">
          <Pressed text={answer} />
        </p>
      )}
    </div>
  );
}

/** The pink copy: the writing where it was written, and on the edge the JSON it amounts to. */
export function Pink({ form, answers, number, lang, rows, marked, tools }: CopyProps) {
  const t = speak(lang);
  const data = toData(form, answers);
  const last = Object.keys(data).at(-1);
  const asked = new Set(visibleFields(form, answers));
  return (
    <div className="copy pink">
      <CopyHead title={t('The data', 'البيانات')} copy={t('Pink copy', 'النسخة الوردية')} number={number} tools={tools} />
      <div className="carbon">
        {form.fields.map((field, i) => (
          <div
            className="row"
            key={field.id}
            data-kind={field.kind}
            data-closed={!asked.has(field) || undefined}
            style={tall(rows, i)}
          >
            <div className="label">{read(field.label, lang)}</div>
            <div className="writing">
              {asked.has(field) && <Written field={field} answer={answers[field.id]} lang={lang} only="ticked" />}
            </div>
          </div>
        ))}
      </div>
      <div className="edge">
        {form.fields.map((field, i) => (
          <Value
            key={field.id}
            field={field}
            lang={lang}
            height={tall(rows, i)}
            lines={linesIn(rows, i)}
            value={data[field.key]}
            missing={asked.has(field) && field.required}
            wrong={!!marked?.get(field.id)}
            comma={field.key !== last}
          />
        ))}
      </div>
    </div>
  );
}

interface ValueProps {
  field: Field;
  lang: Lang;
  height?: { height: number | undefined };
  lines?: number | undefined;
  value: unknown;
  missing: boolean;
  wrong: boolean;
  comma: boolean;
}

export function Value({ field, lang, height, lines, value, missing, wrong, comma }: ValueProps) {
  const t = speak(lang);
  const has = value !== undefined;
  return (
    <div className="line" style={height}>
      {(has || missing) && <p className="key">"{field.key}":</p>}
      {has ? (
        <p className="value" data-broken={wrong || undefined} style={{ WebkitLineClamp: lines }}>
          <Pressed text={printJson(value, Infinity) + (comma ? ',' : '')} />
        </p>
      ) : (
        missing && <p className="missing">{t('missing', 'ناقص')}</p>
      )}
    </div>
  );
}
