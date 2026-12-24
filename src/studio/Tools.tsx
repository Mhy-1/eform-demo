import type { Filled, Language } from './Copies';
import { takeAway } from './files';
import { speak } from './text';

/** The canary copy can be read as a schema or as types, and saved as the one that is showing. */
export function RuleTools({
  filled,
  language,
  show,
}: {
  filled: Filled;
  language: Language;
  show: (language: Language) => void;
}) {
  const t = speak(filled.lang);
  return (
    <div className="views">
      <div role="group" aria-label={t('Show as', 'اعرضها بصيغة')}>
        {(['schema', 'types'] as const).map((one) => (
          <button key={one} type="button" aria-pressed={language === one} onClick={() => show(one)}>
            {one === 'schema' ? 'JSON Schema' : 'TypeScript'}
          </button>
        ))}
      </div>
      <button type="button" className="plain" onClick={takeAway(filled)[language]}>
        {t('Save', 'حفظ')}
      </button>
    </div>
  );
}

export function DataTools({ filled }: { filled: Filled }) {
  return (
    <div className="views">
      <button type="button" className="plain" onClick={takeAway(filled).data}>
        {speak(filled.lang)('Save JSON', 'حفظ JSON')}
      </button>
    </div>
  );
}
