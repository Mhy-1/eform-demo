import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

import { toData, validate } from '../src/form/answers';
import { samples } from '../src/form/samples';
import { toTypeScript, typeName } from '../src/form/typescript';
import { anyAnswers, anyForm, dice } from './generate';

/** Compiles many small files as one program, strictly, and says which of them had errors. */
function errorsIn(files: ReadonlyMap<string, string>): Map<string, string> {
  const options: ts.CompilerOptions = {
    strict: true,
    exactOptionalPropertyTypes: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists } = host;
  host.fileExists = (name) => files.has(name) || fileExists.call(host, name);
  host.getSourceFile = (name, version) => {
    const text = files.get(name);
    return text === undefined ? getSourceFile.call(host, name, version) : ts.createSourceFile(name, text, version);
  };
  const program = ts.createProgram([...files.keys()], options, host);
  const found = ts.getPreEmitDiagnostics(program);
  return new Map(found.map((one) => [one.file?.fileName ?? '', ts.flattenDiagnosticMessageText(one.messageText, '\n')]));
}

test('the generated types compile, and every valid sheet fits them', () => {
  const files = new Map<string, string>();
  for (let seed = 1; files.size < 160; seed++) {
    const roll = dice(seed);
    const form = anyForm(roll);
    const answers = anyAnswers(roll, form, 1);
    if (validate(form, answers).length) continue;
    files.set(
      `form${seed}.ts`,
      `${toTypeScript(form)}export const sheet: ${typeName(form)} = ${JSON.stringify(toData(form, answers))};\n`,
    );
  }
  assert.deepEqual(
    [...errorsIn(files)].map(([name, message]) => `${message}\n${files.get(name)}`),
    [],
  );
});

test('a sheet of the wrong shape does not fit the types', () => {
  const [safety] = samples('en');
  const { form, answers } = safety!;
  const types = toTypeScript(form);
  const whole = { ...toData(form, answers), anyoneHurt: false, reportedBy: 'Huda Salem', signature: { typed: 'Huda Salem' } };
  const { site: _site, ...noSite }: Record<string, unknown> = whole;
  const as = (data: object) => `${types}export const sheet: SiteSafetyReport = ${JSON.stringify(data)};\n`;
  const errors = errorsIn(
    new Map([
      ['good.ts', as(whole)],
      ['missing.ts', as(noSite)],
      ['wrong-option.ts', as({ ...whole, whatWasIt: 'fire' })],
      ['wrong-type.ts', as({ ...whole, anyoneHurt: 'no' })],
      ['extra.ts', as({ ...whole, extra: 1 })],
    ]),
  );
  assert.deepEqual([...errors.keys()].sort(), ['extra.ts', 'missing.ts', 'wrong-option.ts', 'wrong-type.ts']);
});

test('the types read as somebody would write them', () => {
  assert.equal(
    toTypeScript(samples('en')[0]!.form),
    `/** Site safety report */
export interface SiteSafetyReport {
  /** Site. 2 to 60 letters */
  site: string;
  /** Date */
  date: string;
  /** Time */
  time: string;
  /** What was it? */
  whatWasIt: "near-miss" | "injury" | "damage" | "spill";
  /** What happened. 10 to 400 letters */
  whatHappened: string;
  /** Anyone hurt? */
  anyoneHurt: boolean;
  /** Injury. 120 letters at most. Only if anyoneHurt is true */
  injury?: string;
  /** Made safe */
  madeSafe?: ("area-closed" | "power-off" | "supervisor-told" | "photos-taken")[];
  /** Reported by. 2 to 60 letters */
  reportedBy: string;
  /** Mobile */
  mobile?: string;
  /** Signature */
  signature: { typed: string } | { drawn: string };
}
`,
  );
});
