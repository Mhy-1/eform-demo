import type { ReactNode } from 'react';
import type { Edit } from '../form/build';
import {
  canLead,
  hasLimits,
  kinds,
  limits,
  waitsOn,
  type Condition,
  type Field,
  type FormDefinition,
  type Kind,
} from '../form/model';
import { Mark } from './marks';
import { kindName, other, read, speak, type Lang } from './text';

interface SettingsProps {
  form: FormDefinition;
  field: Field;
  lang: Lang;
  edit: (change: Edit) => void;
  settle: () => void;
  /** On a small screen the settings lie over the sheet, and are put away again. */
  open: boolean;
  close: () => void;
}

/** What one row asks for: its type, whether it may be left empty, its limits and when it is asked at all. */
export function Settings({ form, field, lang, edit, settle, open, close }: SettingsProps) {
  const t = speak(lang);
  const at = form.fields.indexOf(field);
  const name = read(field.label, lang) || field.key;
  return (
    <section className="settings" data-open={open || undefined} aria-label={t(`Settings for ${name}`, `إعدادات ${name}`)}>
      <header>
        <h2>{name}</h2>
        <button type="button" className="plain" onClick={close}>
          {t('Done', 'تم')}
        </button>
      </header>
      <Setting label={t('Type', 'النوع')}>
        <select value={field.kind} onChange={(e) => edit({ do: 'kind', field: field.id, kind: e.target.value as Kind })}>
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {kindName(kind, t)}
            </option>
          ))}
        </select>
      </Setting>
      <Check on={field.required} set={(on) => edit({ do: 'required', field: field.id, on })}>
        {t('Must be answered', 'جوابه مطلوب')}
      </Check>
      {field.kind === 'number' && (
        <Check on={!!field.whole} set={(on) => edit({ do: 'whole', field: field.id, on })}>
          {t('Whole numbers only', 'أعداد صحيحة فقط')}
        </Check>
      )}
      {hasLimits(field.kind) && <Limits key={field.id} {...{ field, t, edit, settle }} />}
      {field.options && <Options {...{ field, lang, edit, settle }} />}
      <When {...{ form, field, lang, edit }} />
      <div className="rowTools">
        <button type="button" onClick={() => edit({ do: 'move', field: field.id, to: at - 1 })} disabled={at === 0}>
          <Mark name="up" />
          {t('Up', 'أعلى')}
        </button>
        <button
          type="button"
          onClick={() => edit({ do: 'move', field: field.id, to: at + 1 })}
          disabled={at === form.fields.length - 1}
        >
          <Mark name="down" />
          {t('Down', 'أسفل')}
        </button>
        <button type="button" data-act="remove" onClick={() => edit({ do: 'remove', field: field.id })}>
          <Mark name="cross" />
          {t('Delete row', 'حذف السطر')}
        </button>
      </div>
    </section>
  );
}

const Setting = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="setting">
    <span>{label}</span>
    {children}
  </label>
);

const Check = ({ on, set, children }: { on: boolean; set: (on: boolean) => void; children: ReactNode }) => (
  <label className="check">
    <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
    <span>{children}</span>
  </label>
);

function Limits({
  field,
  t,
  edit,
  settle,
}: {
  field: Field;
  t: ReturnType<typeof speak>;
  edit: SettingsProps['edit'];
  settle: () => void;
}) {
  const unit =
    field.kind === 'number'
      ? t('Value', 'القيمة')
      : field.kind === 'checklist'
        ? t('Ticks', 'عدد الاختيارات')
        : t('Letters', 'عدد الأحرف');
  const box = (side: 'min' | 'max', label: string) => (
    <label>
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        step={field.kind === 'number' && !field.whole ? 'any' : 1}
        placeholder={t('any', 'أي')}
        value={field[side] ?? ''}
        onChange={(e) =>
          edit({ do: 'limit', field: field.id, side, to: e.target.value === '' ? undefined : e.target.valueAsNumber })
        }
        onBlur={settle}
      />
    </label>
  );
  return (
    <fieldset className="limits">
      <legend>{unit}</legend>
      {box('min', t('from', 'من'))}
      {box('max', t('to', 'إلى'))}
    </fieldset>
  );
}

function Options({ field, lang, edit, settle }: Pick<SettingsProps, 'field' | 'lang' | 'edit' | 'settle'>) {
  const t = speak(lang);
  const options = field.options!;
  return (
    <fieldset className="options">
      <legend>{t('Answers to pick from', 'الأجوبة المتاحة')}</legend>
      {options.map((option, i) => (
        <div key={option.id}>
          {([lang, other(lang)] as const).map((one) => (
            <input
              key={one}
              type="text"
              lang={one}
              dir={one === 'ar' ? 'rtl' : 'ltr'}
              maxLength={limits.label}
              aria-label={
                one === 'en'
                  ? t(`Answer ${i + 1} in English`, `الجواب ${i + 1} بالإنجليزية`)
                  : t(`Answer ${i + 1} in Arabic`, `الجواب ${i + 1} بالعربية`)
              }
              value={option.label[one]}
              onChange={(e) => edit({ do: 'labelOption', field: field.id, option: option.id, lang: one, text: e.target.value })}
              onBlur={settle}
            />
          ))}
          <button
            type="button"
            aria-label={t(`Remove ${read(option.label, lang)}`, `إزالة ${read(option.label, lang)}`)}
            disabled={options.length === 1}
            onClick={() => edit({ do: 'removeOption', field: field.id, option: option.id })}
          >
            <Mark name="cross" />
          </button>
        </div>
      ))}
      {options.length < limits.options && (
        <button type="button" className="plain" onClick={() => edit({ do: 'addOption', field: field.id })}>
          {t('Add an answer', 'أضف جوابًا')}
        </button>
      )}
    </fieldset>
  );
}

/** Only fields that can lead are offered, so a condition that waits on itself cannot be chosen. */
function When({ form, field, lang, edit }: Pick<SettingsProps, 'form' | 'field' | 'lang' | 'edit'>) {
  const t = speak(lang);
  const leads = form.fields.filter((one) => one.id !== field.id && canLead(one.kind) && !waitsOn(form, one, field.id));
  const lead = form.fields.find((one) => one.id === field.showIf?.field);
  const answers: { is: Condition['is']; label: string }[] = lead?.options
    ? lead.options.map((option) => ({ is: option.id, label: read(option.label, lang) }))
    : [
        { is: true, label: t('Yes', 'نعم') },
        { is: false, label: t('No', 'لا') },
      ];
  const wait = (when: Condition | undefined) => edit({ do: 'showIf', field: field.id, when });
  if (!leads.length) return null;
  return (
    <div className="when">
      <Setting label={t('Asked', 'يُسأل')}>
        <select
          value={lead?.id ?? ''}
          onChange={(e) => {
            const next = form.fields.find((one) => one.id === e.target.value);
            wait(next && { field: next.id, is: next.options?.[0]?.id ?? true });
          }}
        >
          <option value="">{t('Always', 'دائمًا')}</option>
          {leads.map((one) => (
            <option key={one.id} value={one.id}>
              {t(`Depends on: ${read(one.label, lang)}`, `حسب: ${read(one.label, lang)}`)}
            </option>
          ))}
        </select>
      </Setting>
      {lead && field.showIf && (
        <Setting label={t('Only if it is', 'فقط إذا كان')}>
          <select
            value={String(field.showIf.is)}
            onChange={(e) => wait({ field: lead.id, is: answers.find((one) => String(one.is) === e.target.value)!.is })}
          >
            {answers.map(({ is, label }) => (
              <option key={String(is)} value={String(is)}>
                {label}
              </option>
            ))}
          </select>
        </Setting>
      )}
    </div>
  );
}
