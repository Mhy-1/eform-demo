import type { Issue } from '../form/answers';
import type { Opened } from '../form/schema';
import type { Field, Kind, Words } from '../form/model';

export type Lang = keyof Words;
export type Say = (en: string, ar: string) => string;
export const speak =
  (lang: Lang): Say =>
  (en, ar) =>
    lang === 'ar' ? ar : en;

/** A label in the reader's language, or in the other one when that is all there is. */
export const read = (words: Words, lang: Lang) => words[lang] || words[lang === 'ar' ? 'en' : 'ar'];
export const other = (lang: Lang): Lang => (lang === 'ar' ? 'en' : 'ar');

/** `#` stands for the number. Arabic counts one, two, a few and many differently. */
export function count(
  n: number,
  lang: Lang,
  en: readonly [one: string, many: string],
  ar: readonly [one: string, two: string, few: string, many: string],
): string {
  const rest = n % 100;
  const form = lang === 'en' ? en[n === 1 ? 0 : 1] : ar[n === 1 ? 0 : n === 2 ? 1 : rest >= 3 && rest <= 10 ? 2 : 3];
  return form.replace('#', String(n));
}

export const kindName = (kind: Kind, t: Say) =>
  ({
    text: t('One line', 'سطر واحد'),
    long: t('Several lines', 'عدة أسطر'),
    number: t('Number', 'رقم'),
    date: t('Date', 'تاريخ'),
    time: t('Time', 'وقت'),
    choice: t('Pick one', 'اختيار واحد'),
    checklist: t('Tick any', 'اختيارات متعددة'),
    yesno: t('Yes or no', 'نعم أو لا'),
    email: t('Email', 'بريد إلكتروني'),
    phone: t('Phone', 'هاتف'),
    signature: t('Signature', 'توقيع'),
  })[kind];

/** What the red pencil writes. It names the thing to do, in the numbers of this field. */
export function correction(issue: Issue, field: Field, lang: Lang): string {
  const t = speak(lang);
  const letters = (n = 0) => count(n, lang, ['# letter', '# letters'], ['حرف واحد', 'حرفان', '# أحرف', '# حرفًا']);
  const n = issue.limit ?? 0;
  if (issue.rule === 'required') {
    if (field.kind === 'choice' || field.kind === 'yesno') return t('Tick one', 'أشِّر على واحد');
    if (field.kind === 'checklist') {
      const least = field.min ?? 1;
      return least > 1
        ? t(`Tick at least ${least}`, `أشِّر على ${least} على الأقل`)
        : t('Tick at least one', 'أشِّر على واحد على الأقل');
    }
    if (field.kind === 'signature') return t('Sign here', 'وقّع هنا');
    return t('Still empty', 'لم يُكتب بعد');
  }
  switch (issue.rule) {
    case 'minLength':
      return t(`Write at least ${letters(n)}`, `اكتب ${letters(n)} على الأقل`);
    case 'maxLength':
      return t(`Too long: ${letters(n)} at most`, `أطول من اللازم: ${letters(n)} كحد أقصى`);
    case 'minimum':
      return t(`Must be ${n} or more`, `يجب ألا يقل عن ${n}`);
    case 'maximum':
      return t(`Must be ${n} or less`, `يجب ألا يزيد على ${n}`);
    case 'minItems':
      return t(`Tick at least ${n}`, `أشِّر على ${n} على الأقل`);
    case 'maxItems':
      return t(`Tick ${n} at most`, `أشِّر على ${n} كحد أقصى`);
    default:
  }
  switch (field.kind) {
    case 'number':
      return field.whole
        ? t('Write a whole number, 15 digits at most', 'اكتب عددًا صحيحًا لا يزيد على 15 خانة')
        : t('Write a number, 15 digits at most', 'اكتب رقمًا لا يزيد على 15 خانة');
    case 'date':
      return t('Write a real date, like 2026-12-24', 'اكتب تاريخًا صحيحًا مثل 2026-12-24');
    case 'time':
      return t('Write a time, like 14:20', 'اكتب وقتًا مثل 14:20');
    case 'email':
      return t('Not an email address yet', 'ليس عنوان بريد بعد');
    case 'phone':
      return t('8 to 15 digits', 'من 8 إلى 15 رقمًا');
    default:
      return t('Cannot read this', 'لا يمكن قراءته');
  }
}

export function refusal(opened: Extract<Opened, { ok: false }>, t: Say): string {
  switch (opened.why) {
    case 'notJson':
      return t('That file is not JSON. Nothing was changed.', 'الملف ليس بصيغة JSON. لم يتغير شيء.');
    case 'tooBig':
      return t('That file is too large to be a form. Nothing was changed.', 'الملف أكبر من أن يكون نموذجًا. لم يتغير شيء.');
    case 'notAForm':
      return t('That file does not hold a form. Nothing was changed.', 'الملف لا يحتوي على نموذج. لم يتغير شيء.');
    case 'notOurs':
      return t(
        `This form cannot carry what the file says at ${opened.at}. Nothing was changed.`,
        `في الملف ما لا يستطيع النموذج حمله، عند ${opened.at}. لم يتغير شيء.`,
      );
  }
}
