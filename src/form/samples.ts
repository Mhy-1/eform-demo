import type { Answer, Answers, Signature } from './answers';
import { hasOptions, type Field, type FormDefinition, type Kind, type Option, type Words } from './model';

const both = (en: string, ar: string): Words => ({ en, ar });

type Extras = Partial<Pick<Field, 'min' | 'max' | 'whole'>> & {
  options?: readonly [value: string, en: string, ar: string][];
  /** The key of the leading field, and its answer: an option's value, or yes or no. */
  when?: readonly [key: string, is: string | boolean];
};
type Line = readonly [key: string, kind: Kind, en: string, ar: string, required: boolean, extras?: Extras];

function formOf(title: Words, lines: readonly Line[]): FormDefinition {
  const plain = lines.map(([key, kind, en, ar, required, { options, when: _when, ...rest } = {}], i): Field => ({
    id: `f${i + 1}`,
    key,
    kind,
    label: both(en, ar),
    required,
    ...rest,
    ...(hasOptions(kind) && {
      options: (options ?? []).map(([value, ...label], o): Option => ({ id: `o${o + 1}`, value, label: both(...label) })),
    }),
  }));
  const fields = plain.map((field, i) => {
    const when = lines[i]?.[5]?.when;
    const lead = when && plain.find((other) => other.key === when[0]);
    if (!when || !lead) return field;
    const is = typeof when[1] === 'boolean' ? when[1] : lead.options?.find((option) => option.value === when[1])?.id;
    return is === undefined ? field : { ...field, showIf: { field: lead.id, is } };
  });
  return { title, fields };
}

/** Answers written by key and option value, turned into what the paper holds. */
export function answersFor(
  form: FormDefinition,
  given: Readonly<Record<string, string | boolean | readonly string[] | Signature>>,
): Answers {
  const answers: Record<string, Answer> = {};
  for (const field of form.fields) {
    const value = given[field.key];
    if (value === undefined) continue;
    const ids = (values: readonly string[]) =>
      (field.options ?? []).filter((option) => values.includes(option.value)).map((option) => option.id);
    if (typeof value === 'boolean') answers[field.id] = { yes: value };
    else if (typeof value === 'string') {
      const pick = field.kind === 'choice' ? ids([value])[0] : undefined;
      answers[field.id] = pick ? { pick } : { text: value };
    } else if (Array.isArray(value)) answers[field.id] = { picks: ids(value as readonly string[]) };
    else answers[field.id] = { sign: value as Signature };
  }
  return answers;
}

const safety = formOf(both('Site safety report', 'بلاغ سلامة موقع'), [
  ['site', 'text', 'Site', 'الموقع', true, { min: 2, max: 60 }],
  ['date', 'date', 'Date', 'التاريخ', true],
  ['time', 'time', 'Time', 'الوقت', true],
  [
    'whatWasIt',
    'choice',
    'What was it?',
    'نوع البلاغ',
    true,
    {
      options: [
        ['near-miss', 'Near miss', 'حالة وشيكة'],
        ['injury', 'Injury', 'إصابة'],
        ['damage', 'Damage', 'تلف'],
        ['spill', 'Spill', 'انسكاب'],
      ],
    },
  ],
  ['whatHappened', 'long', 'What happened', 'ماذا حدث', true, { min: 10, max: 400 }],
  ['anyoneHurt', 'yesno', 'Anyone hurt?', 'هل أُصيب أحد؟', true],
  ['injury', 'text', 'Injury', 'الإصابة', true, { max: 120, when: ['anyoneHurt', true] }],
  [
    'madeSafe',
    'checklist',
    'Made safe',
    'إجراءات فورية',
    false,
    {
      options: [
        ['area-closed', 'Area closed', 'إغلاق المنطقة'],
        ['power-off', 'Power off', 'فصل الكهرباء'],
        ['supervisor-told', 'Supervisor told', 'إبلاغ المشرف'],
        ['photos-taken', 'Photos taken', 'التقاط صور'],
      ],
    },
  ],
  ['reportedBy', 'text', 'Reported by', 'اسم المُبلِّغ', true, { min: 2, max: 60 }],
  ['mobile', 'phone', 'Mobile', 'الجوال', false],
  ['signature', 'signature', 'Signature', 'التوقيع', true],
]);

const exit = formOf(both('Vehicle exit permit', 'تصريح خروج مركبة'), [
  ['plate', 'text', 'Plate', 'رقم اللوحة', true, { min: 3, max: 12 }],
  [
    'vehicle',
    'choice',
    'Vehicle',
    'المركبة',
    true,
    {
      options: [
        ['car', 'Car', 'سيارة'],
        ['van', 'Van', 'فان'],
        ['truck', 'Truck', 'شاحنة'],
        ['bus', 'Bus', 'حافلة'],
      ],
    },
  ],
  ['driver', 'text', 'Driver', 'اسم السائق', true, { min: 2, max: 60 }],
  ['mobile', 'phone', 'Mobile', 'الجوال', true],
  ['leavesOn', 'date', 'Leaves on', 'تاريخ الخروج', true],
  ['leavesAt', 'time', 'Leaves at', 'وقت الخروج', true],
  ['odometer', 'number', 'Odometer, km', 'العداد، كم', true, { min: 0, max: 999999, whole: true }],
  ['carryingGoods', 'yesno', 'Carrying goods?', 'هل تحمل بضاعة؟', true],
  ['goods', 'long', 'Goods', 'وصف البضاعة', true, { min: 3, max: 300, when: ['carryingGoods', true] }],
  [
    'checkedAtGate',
    'checklist',
    'Checked at gate',
    'فُحص عند البوابة',
    true,
    {
      min: 2,
      options: [
        ['tyres', 'Tyres', 'الإطارات'],
        ['lights', 'Lights', 'الأنوار'],
        ['extinguisher', 'Extinguisher', 'الطفاية'],
        ['papers', 'Papers', 'الأوراق'],
      ],
    },
  ],
  ['guard', 'signature', 'Guard', 'حارس البوابة', true],
]);

const starter = formOf(both('New starter', 'مباشرة موظف جديد'), [
  ['fullName', 'text', 'Full name', 'الاسم الكامل', true, { min: 2, max: 80 }],
  ['email', 'email', 'Email', 'البريد الإلكتروني', true],
  ['mobile', 'phone', 'Mobile', 'الجوال', true],
  ['startsOn', 'date', 'Starts on', 'تاريخ المباشرة', true],
  [
    'team',
    'choice',
    'Team',
    'القسم',
    true,
    {
      options: [
        ['operations', 'Operations', 'التشغيل'],
        ['workshop', 'Workshop', 'الورشة'],
        ['safety', 'Safety', 'السلامة'],
        ['office', 'Office', 'الإدارة'],
      ],
    },
  ],
  [
    'contract',
    'choice',
    'Contract',
    'نوع العقد',
    true,
    {
      options: [
        ['full-time', 'Full time', 'دوام كامل'],
        ['part-time', 'Part time', 'دوام جزئي'],
        ['fixed-term', 'Fixed term', 'محدد المدة'],
      ],
    },
  ],
  ['endsOn', 'date', 'Ends on', 'تاريخ الانتهاء', true, { when: ['contract', 'fixed-term'] }],
  [
    'toHandOver',
    'checklist',
    'To hand over',
    'العهدة',
    false,
    {
      options: [
        ['site-pass', 'Site pass', 'بطاقة دخول'],
        ['laptop', 'Laptop', 'حاسب محمول'],
        ['safety-boots', 'Safety boots', 'حذاء سلامة'],
        ['locker-key', 'Locker key', 'مفتاح خزانة'],
      ],
    },
  ],
  [
    'bootSize',
    'number',
    'Boot size',
    'مقاس الحذاء',
    true,
    { min: 36, max: 48, whole: true, when: ['toHandOver', 'safety-boots'] },
  ],
  ['inAnEmergency', 'text', 'In an emergency', 'للطوارئ', true, { min: 2, max: 60 }],
  ['theirMobile', 'phone', 'Their mobile', 'جوال الطوارئ', true],
  ['signature', 'signature', 'Signature', 'التوقيع', true],
]);

export interface Sample {
  readonly number: number;
  readonly form: FormDefinition;
  readonly answers: Answers;
}

/** Three pads, each begun and left with a few gaps. The people, plates and places are made up. */
export function samples(lang: keyof Words): readonly Sample[] {
  const say = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  return [
    {
      number: 482,
      form: safety,
      answers: answersFor(safety, {
        site: say('North yard, gate 4', 'الساحة الشمالية، بوابة 4'),
        date: '2026-12-24',
        time: '14:20',
        whatWasIt: 'near-miss',
        whatHappened: say('A forklift clipped the rack in bay 7. Two boxes fell.', 'اصطدمت رافعة بالرف في الممر 7 وسقط صندوقان.'),
        madeSafe: ['area-closed', 'supervisor-told'],
      }),
    },
    {
      number: 1207,
      form: exit,
      answers: answersFor(exit, {
        plate: 'JTR 4417',
        vehicle: 'truck',
        driver: say('Omar Haddad', 'عمر حداد'),
        leavesOn: '2026-12-24',
        leavesAt: '06:30',
        carryingGoods: true,
        goods: say('12 pallets of bottled water', '12 منصة مياه معبأة'),
        checkedAtGate: ['tyres'],
      }),
    },
    {
      number: 63,
      form: starter,
      answers: answersFor(starter, {
        fullName: say('Lina Aziz', 'لينا عزيز'),
        email: 'lina.aziz@example.com',
        startsOn: '2027-01-03',
        team: 'workshop',
        contract: 'full-time',
        toHandOver: ['site-pass', 'safety-boots'],
        bootSize: '39',
      }),
    },
  ];
}
