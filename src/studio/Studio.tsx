import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { toData, validate, type Issue } from '../form/answers';
import { edit as applied, type Edit } from '../form/build';
import type { FormDefinition } from '../form/model';
import { openSchema } from '../form/schema';
import { Canary, Pink, Rule, serial, Value, White, type Filled, type Language } from './Copies';
import { freshDesk, most, type Desk } from './desk';
import { Brand, Mark } from './marks';
import type { Copy } from './Paper';
import { Settings } from './Settings';
import { Stage, type Mode, type Tearing } from './Stage';
import { correction, count, other, read, refusal, speak, type Lang } from './text';
import { DataTools, RuleTools } from './Tools';
import { Tray } from './Tray';
import { calm, useDesk } from './useDesk';
import { useKeyboard } from './useKeyboard';
import { inWords } from './Writing';

/** A message for everyone, or only for those who cannot see what just happened. */
interface Said {
  readonly text: string;
  readonly shown?: boolean;
}

export function Studio({ start }: { start: Lang }) {
  const [lang, setLang] = useState<Lang>(start);
  const [desk, act] = useDesk(lang);
  const [mode, setMode] = useState<Mode>('fill');
  const [front, setFront] = useState<Copy>('white');
  const [language, setLanguage] = useState<Language>('schema');
  const [pulled, setPulled] = useState<'canary' | 'pink' | null>(null);
  const [tearing, setTearing] = useState<Tearing>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [said, setSaid] = useState<Said>({ text: '' });
  /** The desk as it was before it was cleared. The first one stays on offer, however often the button is pressed. */
  const [before, setBefore] = useState<Desk | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useKeyboard();

  const pad = desk.pads[desk.at]!;
  const { draft, answers, number, sample, torn } = pad;
  const { form } = draft;
  const t = speak(lang);
  const filled = useMemo<Filled>(() => ({ form, answers, number, sample, lang }), [form, answers, number, sample, lang]);
  const busy = tearing !== null && 'grip' in tearing;
  const nameOf = (one: FormDefinition) => read(one.title, lang) || t('Untitled form', 'نموذج بلا اسم');
  const title = nameOf(form);

  const issues = useMemo(() => validate(form, answers), [form, answers]);
  const marked = useMemo(() => {
    const due = issues.filter(
      (issue): issue is Issue & { field: string } => issue.field !== null && (pad.tried || pad.left.includes(issue.field)),
    );
    return new Map(due.map((issue) => [issue.field, issue]));
  }, [issues, pad.tried, pad.left]);
  const chosen = form.fields.find((field) => field.id === current) ?? form.fields[0];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = speak(lang)('Triplicate: write a form once', 'Triplicate: اكتب النموذج مرة واحدة');
  }, [lang]);
  useEffect(() => {
    document.querySelector('.pads :checked')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [desk.at]);
  // The sheet the reader was on is gone after a tear, and so is the button that tore it.
  const heading = useRef<HTMLHeadingElement>(null);
  const isGone = useRef(false);
  useEffect(() => {
    if (isGone.current) heading.current?.focus({ preventScroll: true });
    isGone.current = false;
  }, [torn]);
  useEffect(() => {
    if (!said.shown && !before) return;
    const clear = () => {
      setSaid({ text: '' });
      setBefore(null);
    };
    const timer = setTimeout(clear, before ? 12_000 : 8000);
    return () => clearTimeout(timer);
  }, [said, before]);

  const edit = useCallback(
    (change: Edit) => {
      act({ do: 'build', edit: change });
      const { form: next, released } = applied(draft, change);
      const freed = next.fields.filter((field) => released.includes(field.id)).map((field) => read(field.label, lang));
      if (!freed.length) return;
      const say = speak(lang);
      setSaid({ text: say(`Now always asked: ${freed.join(', ')}`, `صار يُسأل دائمًا: ${freed.join('، ')}`), shown: true });
    },
    [act, draft, lang],
  );
  const settle = useCallback(() => act({ do: 'settle' }), [act]);
  /** What the last edit had to say goes with it. */
  const step = useCallback(
    (by: 'undo' | 'redo') => {
      act({ do: by });
      setSaid({ text: '' });
    },
    [act],
  );

  // Every field of the form being edited is kept by the draft, so its undo is the one that knows what happened.
  useEffect(() => {
    if (mode !== 'build' || torn) return;
    const press = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      step(e.shiftKey ? 'redo' : 'undo');
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [mode, torn, step]);

  const turn = (next: Mode) => {
    setMode(next);
    setFront('white');
    setPulled(null);
    setTearing(null);
    setCurrent(null);
  };
  const speakOther = () => {
    const next = other(lang);
    setLang(next);
    act({ do: 'speak', lang: next });
    const url = new URL(location.href);
    url.searchParams.set('lang', next);
    history.replaceState(null, '', url);
  };

  /** Tears by itself, or by hand from where the pointer took hold. With gaps it marks them and goes to the first. */
  const tear = (grip: number | null = null) => {
    const [first] = issues;
    if (first) {
      act({ do: 'try' });
      turn('fill');
      const field = form.fields.find((one) => one.id === first.field);
      if (!field) return;
      const label = read(field.label, lang);
      setSaid({
        text: t(
          `${gaps(issues.length, lang)}. First, ${label}: ${correction(first, field, lang)}`,
          `${gaps(issues.length, lang)}. أولها ${label}: ${correction(first, field, lang)}`,
        ),
      });
      requestAnimationFrame(() => focusField(field.id));
      return;
    }
    setPulled(null);
    setFront('white');
    if (calm()) return finish(null);
    setTearing({ grip });
    if (grip === null) window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const finish = (from: Tearing) => {
    setTearing(from);
    isGone.current = true;
    act({ do: 'tear' });
    setSaid({
      text: t(`${title} ${serial(number)} is torn off. Three copies.`, `نُزع ${title} رقم ${serial(number)}. ثلاث نسخ.`),
    });
  };
  const next = () => {
    isGone.current = true;
    act({ do: 'next' });
    turn('fill');
    setSaid({ text: t(`Sheet ${serial(number + 1)}, empty.`, `الورقة ${serial(number + 1)}، فارغة.`) });
  };

  const open = async (picked: File | undefined) => {
    if (!picked) return;
    const opened = picked.size > 400_000 ? ({ ok: false, why: 'tooBig' } as const) : openSchema(await picked.text());
    if (!opened.ok) return setSaid({ text: refusal(opened, t), shown: true });
    act({ do: 'open', form: opened.form });
    turn('fill');
    const gone = desk.pads[most - 1];
    const here = t(`${nameOf(opened.form)} is on the desk.`, `${nameOf(opened.form)} على المكتب.`);
    if (!gone) return setSaid({ text: here, shown: true });
    const left = nameOf(gone.draft.form);
    setSaid({ text: `${here} ${t(`${left} made room for it.`, `وأُزيل ${left} ليتسع له المكان.`)}`, shown: true });
    setBefore((first) => first ?? desk);
  };
  const reset = () => {
    setSaid({ text: t('A new pad, with the samples as they were.', 'دفتر جديد، والنماذج كما كانت.'), shown: true });
    setBefore((first) => first ?? desk);
    act({ do: 'put', desk: freshDesk(lang) });
    turn('fill');
  };

  const liftLabel = {
    white: t('Bring the white copy forward', 'قدّم النسخة البيضاء'),
    canary: t('Read the canary copy, the rules', 'اقرأ النسخة الصفراء، القواعد'),
    pink: t('Read the pink copy, the data', 'اقرأ النسخة الوردية، البيانات'),
  };
  const state =
    mode === 'build'
      ? count(
          form.fields.length,
          lang,
          ['# row on all three copies', '# rows on all three copies'],
          ['سطر واحد على النسخ الثلاث', 'سطران على النسخ الثلاث', '# أسطر على النسخ الثلاث', '# سطرًا على النسخ الثلاث'],
        )
      : issues.length
        ? gaps(issues.length, lang)
        : t('Complete. It can be torn off.', 'مكتمل، ويمكن نزعه.');

  return (
    <main className="desk" data-mode={mode} data-torn={torn || undefined}>
      <div className="left">
        <header className="top">
          <p className="brand">
            <Brand />
            Triplicate
          </p>
          <nav>
            <a href="https://github.com/Mhy-1/eform-demo" target="_blank" rel="noopener noreferrer">
              {t('Source', 'الكود')}
            </a>
            <button type="button" onClick={speakOther} lang={other(lang)}>
              {t('العربية', 'English')}
            </button>
          </nav>
        </header>
        <h1 ref={heading} tabIndex={-1} className={mode === 'build' && !torn ? 'unseen' : undefined}>
          {torn ? (
            <>
              <span>{t('Written once.', 'كُتب مرة.')}</span> <span>{t('Three copies.', 'ثلاث نسخ.')}</span>
            </>
          ) : (
            t('Write it once.', 'اكتبه مرة واحدة.')
          )}
        </h1>
        {mode === 'build' && !torn ? (
          chosen ? (
            <Settings {...{ form, lang, edit, settle }} field={chosen} open={current !== null} close={() => setCurrent(null)} />
          ) : (
            <p className="lead">
              {t('This form has no rows yet. Add one on the sheet.', 'لا أسطر في هذا النموذج بعد. أضف سطرًا على الورقة.')}
            </p>
          )
        ) : (
          <>
            <p className="lead">
              {torn
                ? t(
                    `${title} ${serial(number)} as a page, as rules and as data. All three say the same.`,
                    `${title} رقم ${serial(number)}: صفحة وقواعد وبيانات، والثلاثة تقول الشيء نفسه.`,
                  )
                : t(
                    'Fill in the white copy. Its rules and its data are on the copies under it, letter by letter.',
                    'املأ النسخة البيضاء، فتظهر قواعدها وبياناتها على النسختين تحتها حرفًا بحرف.',
                  )}
            </p>
            <div className="pads" role="radiogroup" aria-label={t('Form', 'النموذج')}>
              {desk.pads.map((one, i) => (
                <label key={one.id}>
                  <input
                    type="radio"
                    name="pad"
                    checked={i === desk.at}
                    disabled={busy}
                    onChange={() => {
                      act({ do: 'choose', at: i });
                      turn('fill');
                    }}
                  />
                  <span>{nameOf(one.draft.form)}</span>
                  <span className="padNumber" dir="ltr">
                    {serial(one.number)}
                  </span>
                </label>
              ))}
            </div>
          </>
        )}
      </div>

      <Stage
        {...{
          filled,
          mode,
          torn,
          marked,
          liftLabel,
          front,
          setFront,
          language,
          setLanguage,
          tearing,
          setTearing,
          tear,
          finish,
          act,
          edit,
          settle,
        }}
        complete={!issues.length}
        description={
          torn
            ? t(
                `${title} ${serial(number)} has been torn off. Its three copies lie side by side.`,
                `نُزع ${title} رقم ${serial(number)}، ونسخه الثلاث متجاورة.`,
              )
            : `${t(`${title} ${serial(number)}, in three copies. On top:`, `${title} رقم ${serial(number)} من ثلاث نسخ. في الأعلى:`)} ${{ white: t('the form', 'النموذج'), canary: t('its rules', 'قواعده'), pink: t('its data', 'بياناته') }[front]}. ${state}`
        }
        chosen={chosen?.id ?? null}
        choose={setCurrent}
      />

      <div className="foot">
        <div className="dock">
          {torn ? (
            <button type="button" className="main" onClick={next}>
              {t(`Next sheet, ${serial(number + 1)}`, `الورقة التالية ${serial(number + 1)}`)}
            </button>
          ) : (
            <>
              <div className="modes" role="group" aria-label={t('Mode', 'الوضع')}>
                {(['fill', 'build'] as const).map((one) => (
                  <button key={one} type="button" aria-pressed={mode === one} disabled={busy} onClick={() => turn(one)}>
                    {one === 'fill' ? t('Fill in', 'تعبئة') : t('Edit form', 'تعديل النموذج')}
                  </button>
                ))}
              </div>
              {mode === 'build' ? (
                <div className="undo">
                  <button type="button" onClick={() => step('undo')} disabled={!draft.past.length}>
                    <Mark name="undo" />
                    {t('Undo', 'تراجع')}
                  </button>
                  <button type="button" onClick={() => step('redo')} disabled={!draft.future.length}>
                    <Mark name="redo" />
                    {t('Redo', 'إعادة')}
                  </button>
                </div>
              ) : (
                <button type="button" className="main" disabled={busy} onClick={() => tear()}>
                  {t('Tear off', 'انزع النسخ')}
                </button>
              )}
              <p className="state">{state}</p>
            </>
          )}
        </div>
        <div className="drawer">
          <button type="button" onClick={() => file.current?.click()}>
            {t('Open a saved form', 'افتح نموذجًا محفوظًا')}
          </button>
          <button type="button" onClick={reset}>
            {t('Start a new pad', 'ابدأ دفترًا جديدًا')}
          </button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            className="unseen"
            tabIndex={-1}
            aria-label={t('Open a saved form', 'افتح نموذجًا محفوظًا')}
            onChange={(e) => {
              void open(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {!torn && chosen && (
        <Tray
          open={pulled}
          setOpen={setPulled}
          names={liftLabel}
          closeLabel={t('Put it back', 'أعدها')}
          {...(mode === 'build' && { only: 'canary' as const })}
          peek={(copy) =>
            copy === 'canary' ? (
              <Rule
                form={form}
                field={chosen}
                answer={mode === 'fill' ? inWords(chosen, answers[chosen.id], lang) : ''}
                drawn=""
                issue={marked.get(chosen.id)}
              />
            ) : (
              <Value
                field={chosen}
                lang={lang}
                value={toData(form, answers)[chosen.key]}
                missing={chosen.required}
                wrong={marked.has(chosen.id)}
                comma={false}
              />
            )
          }
          sheet={(copy) =>
            copy === 'canary' ? (
              <Canary
                {...filled}
                marked={marked}
                language={language}
                tools={<RuleTools filled={filled} language={language} show={setLanguage} />}
              />
            ) : (
              <Pink {...filled} marked={marked} tools={<DataTools filled={filled} />} />
            )
          }
        />
      )}

      <div className={said.shown || before ? 'said' : 'unseen'} role="status">
        {said.text}
        {before && (
          <button
            type="button"
            className="plain"
            onClick={() => {
              act({ do: 'put', desk: before });
              turn('fill');
              setBefore(null);
              setSaid({ text: t('Your pad is back.', 'عاد دفترك.'), shown: true });
            }}
          >
            {t('Bring the old pad back', 'أعد الدفتر السابق')}
          </button>
        )}
      </div>
      <Printed {...filled} />
    </main>
  );
}

const gaps = (n: number, lang: Lang) =>
  count(n, lang, ['# answer to go', '# answers to go'], ['بقي جواب واحد', 'بقي جوابان', 'بقيت # أجوبة', 'بقي # جوابًا']);

function focusField(id: string) {
  const row = document.querySelector(`.sheet[data-copy="white"] .row[data-field="${id}"]`);
  row?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
  row?.querySelector<HTMLElement>('input:not(.native), textarea')?.focus({ preventScroll: true });
}

/** What the printer gets: the white copy, still, on its own. It may lag a moment behind the typing. */
function Printed(filled: Filled) {
  const later = useDeferredValue(filled);
  return (
    <div className="printed" aria-hidden>
      <White {...later} name="printed" />
    </div>
  );
}
