import { toData } from '../form/answers';
import { printJson } from '../form/print';
import { fileText, serial, type Filled } from './Copies';

function save(name: string, text: string, type: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/** Letters, digits and dashes from the English title, so the name is safe on every system. */
const fileName = (title: string) =>
  title
    .toLowerCase()
    .match(/[a-z0-9]+/g)
    ?.join('-') ?? 'form';

/** What each copy can be taken away as. */
export function takeAway({ form, answers, number }: Filled) {
  const name = fileName(form.title.en);
  return {
    print: () => window.print(),
    schema: () => save(`${name}.schema.json`, fileText(form, 'schema'), 'application/schema+json'),
    types: () => save(`${name}.ts`, fileText(form, 'types'), 'text/plain'),
    data: () => save(`${name}-${serial(number)}.json`, `${printJson(toData(form, answers))}\n`, 'application/json'),
  };
}
