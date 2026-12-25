import { readFile } from 'node:fs/promises';
import { expect, test as base, type Download, type Locator, type Page } from '@playwright/test';

/** Every test also fails on anything the page complains about. */
const test = base.extend<{ quiet: undefined }>({
  quiet: [
    async ({ page }, use) => {
      const complaints: string[] = [];
      page.on('console', (message) => ['error', 'warning'].includes(message.type()) && complaints.push(message.text()));
      page.on('pageerror', (error) => complaints.push(error.message));
      await use(undefined);
      expect(complaints).toEqual([]);
    },
    { auto: true },
  ],
});

const white = (page: Page) => page.locator('.sheet[data-copy="white"]');
const row = (page: Page, key: number) => white(page).locator(`.row[data-field="f${key}"]`);
const rule = (page: Page, key: number) => page.locator('.sheet[data-copy="canary"] .edge .line').nth(key - 1);
const value = (page: Page, key: number) => page.locator('.sheet[data-copy="pink"] .edge .line').nth(key - 1);
const textOf = async (download: Download) => readFile((await download.path())!, 'utf8');

async function save(page: Page, name: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name, exact: true }).click()]);
  return { name: download.suggestedFilename(), text: await textOf(download) };
}
/** A finger that comes down on something and then scrolls the page, which the browser reports as a cancelled touch. */
async function scrollFrom(page: Page, from: Locator) {
  const at = (await from.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy = 0) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: at.x + 40, y: at.y + 12 + dy }],
    });
  await finger('touchStart');
  for (let dy = -10; dy >= -120; dy -= 10) await finger('touchMove', dy);
  await finger('touchEnd');
}
async function complete(page: Page) {
  await row(page, 6).getByRole('radio', { name: 'No' }).check();
  await row(page, 9).getByRole('textbox').fill('Huda Salem');
  await row(page, 11).getByRole('textbox').fill('Huda Salem');
}

test.describe('with motion', () => {
  test('the first line is written while you watch, and stops for the visitor', async ({ page }) => {
    await page.goto('/');
    await expect(value(page, 1)).toContainText('"North yard, gate 4",');
    await expect(row(page, 1).getByRole('textbox')).toHaveValue('North yard, gate 4');
  });

  test('a reload in the middle of the first line does not leave it half written', async ({ page }) => {
    await page.goto('/');
    await expect(row(page, 1).getByRole('textbox')).toHaveValue(/^N\w/);
    await page.reload();
    await expect(row(page, 1).getByRole('textbox')).toHaveValue('North yard, gate 4');
    await page.waitForTimeout(400);
    await page.reload();
    await expect(row(page, 1).getByRole('textbox')).toHaveValue('North yard, gate 4');
  });

  test('a filled sheet is torn along its holes into three copies', async ({ page }) => {
    await page.goto('/');
    await page.mouse.click(2, 2);
    await complete(page);
    await page.getByRole('button', { name: 'Tear off' }).click();
    await expect(page.locator('.strip').first()).toBeAttached();
    await expect(page.getByRole('heading', { name: 'Written once. Three copies.' })).toBeVisible();
    await expect(page.locator('.lying')).toHaveCount(3);
    await expect(page.locator('.tear')).toHaveCount(0);
  });

  test('the perforation can be torn by hand, and closes again when let go early', async ({ page }) => {
    await page.goto('/');
    await page.mouse.click(2, 2);
    await complete(page);
    const start = (await page.locator('.tearHere').boundingBox())!;
    const pull = async (by: number) => {
      await page.mouse.move(start.x + 30, start.y + 10);
      await page.mouse.down();
      await expect(page.locator('.strip').first()).toBeAttached();
      await page.mouse.move(start.x + 30 + by, start.y + 16, { steps: 8 });
      await page.mouse.up();
    };
    await pull(120);
    await expect(page.locator('.tear')).toHaveCount(0);
    await expect(row(page, 9).getByRole('textbox')).toHaveValue('Huda Salem');
    await pull(700);
    await expect(page.getByRole('button', { name: 'Next sheet, 000483' })).toBeVisible();
  });

  test('a touch that turns into a scroll lets go of the perforation', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL: baseURL!,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto('/');
    await page.touchscreen.tap(4, 4);
    await complete(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await scrollFrom(page, page.locator('.tearHere'));
    await page.waitForTimeout(1200);
    await expect(page.locator('.tear')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Write it once.' })).toBeAttached();
    await expect(row(page, 9).getByRole('textbox')).toHaveValue('Huda Salem');
    await context.close();
  });
});

test.describe('without motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('what is written comes through letter by letter, as writing and as data', async ({ page }) => {
    await page.goto('/');
    const field = row(page, 9).getByRole('textbox');
    await field.focus();
    for (const [i, letter] of [...'Huda'].entries()) {
      await page.keyboard.type(letter);
      const soFar = 'Huda'.slice(0, i + 1);
      await expect(rule(page, 9).locator('.ghost')).toHaveText(soFar);
      await expect(value(page, 9).locator('.value')).toHaveText(new RegExp(`^"${soFar}",?$`));
    }
    await expect(rule(page, 9).locator('.rule')).toHaveText('reportedBy: string 2..60');
  });

  test('one field is one line across the three copies', async ({ page }) => {
    await page.goto('/');
    await expect(value(page, 11)).toBeVisible();
    for (let key = 1; key <= 11; key++) {
      const tops = await Promise.all(
        [row(page, key), rule(page, key), value(page, key)].map(async (line) => (await line.boundingBox())!.y),
      );
      expect(Math.max(...tops) - Math.min(...tops), `row ${key}`).toBeLessThanOrEqual(1);
    }
  });

  test('gaps are marked in red only when they are due, and the first one is focused', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sheet .red')).toHaveCount(0);
    const site = row(page, 1).getByRole('textbox');
    await site.fill('N');
    await expect(page.locator('.sheet .red')).toHaveCount(0);
    await site.blur();
    await expect(row(page, 1).locator('.red')).toHaveText('Write at least 2 letters');
    await expect(site).toHaveAccessibleDescription('Write at least 2 letters');
    await site.fill('North yard');
    await expect(page.locator('.sheet .red')).toHaveCount(0);
    const place = () => row(page, 11).evaluate((line: HTMLElement) => line.offsetTop);
    const before = await place();
    await page.getByRole('button', { name: 'Tear off' }).click();
    await expect(page.locator('.sheet .red')).toHaveText(['Tick one', 'Still empty', 'Sign here']);
    await expect(row(page, 6).getByRole('radio').first()).toBeFocused();
    await expect(page.getByRole('status')).toContainText('3 answers to go. First, Anyone hurt?: Tick one');
    expect(await place(), 'a correction must not move the rows').toBe(before);
    await expect(page.getByRole('heading', { name: 'Write it once.' })).toBeVisible();
  });

  test('a field that waits for another is closed, and leaves the data with it', async ({ page }) => {
    await page.goto('/');
    await expect(row(page, 7)).toContainText('Only if “Anyone hurt” is Yes');
    await expect(row(page, 7).getByRole('textbox')).toHaveCount(0);
    await row(page, 6).getByRole('radio', { name: 'Yes' }).check();
    await row(page, 7).getByRole('textbox').fill('Bruised hand');
    await expect(value(page, 7)).toContainText('"Bruised hand"');
    await row(page, 6).getByRole('radio', { name: 'No' }).check();
    await expect(value(page, 7)).toBeEmpty();
    await row(page, 6).getByRole('radio', { name: 'Yes' }).check();
    await expect(row(page, 7).getByRole('textbox')).toHaveValue('Bruised hand');
  });

  test('every copy can be taken away, and the saved form opens again as the same form', async ({ page }) => {
    await page.goto('/');
    await complete(page);
    await page.getByRole('button', { name: 'Tear off' }).click();
    const schema = await save(page, 'JSON Schema');
    const types = await save(page, 'TypeScript');
    const data = await save(page, 'JSON');
    expect([schema.name, types.name, data.name]).toEqual([
      'site-safety-report.schema.json',
      'site-safety-report.ts',
      'site-safety-report-000482.json',
    ]);
    expect(JSON.parse(schema.text).properties.whatWasIt.oneOf[0]).toEqual({
      const: 'near-miss',
      title: 'Near miss',
      description: 'حالة وشيكة',
    });
    expect(types.text).toContain('anyoneHurt: boolean;');
    expect(JSON.parse(data.text)).toMatchObject({
      site: 'North yard, gate 4',
      anyoneHurt: false,
      signature: { typed: 'Huda Salem' },
    });

    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'form.json', mimeType: 'application/json', buffer: Buffer.from(schema.text) });
    await expect(page.locator('.pads label')).toHaveCount(4);
    await expect(row(page, 4)).toContainText('What was it?');
    await complete(page);
    await page.getByRole('button', { name: 'Read the canary copy, the rules' }).click();
    expect((await save(page, 'Save')).text).toBe(schema.text);
  });

  test('a file that cannot be a form is refused in words, and nothing changes', async ({ page }) => {
    await page.goto('/');
    const give = (text: string) =>
      page
        .locator('input[type="file"]')
        .setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await give('{"title": "half a fi');
    await expect(page.getByRole('status')).toHaveText('That file is not JSON. Nothing was changed.');
    await give('{"hello": "world"}');
    await expect(page.getByRole('status')).toHaveText('That file does not hold a form. Nothing was changed.');
    await page.getByRole('button', { name: 'Read the canary copy, the rules' }).click();
    const { text } = await save(page, 'Save');
    await give(text.replace('"maxLength": 60', '"maxLength": 60, "format": "uri"'));
    await expect(page.getByRole('status')).toHaveText(
      'This form cannot carry what the file says at properties.site.format. Nothing was changed.',
    );
    await expect(page.locator('.pads label')).toHaveCount(3);
  });

  test('editing the form reaches the rules at once, by keyboard too, and can be undone', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Edit form' }).click();
    await row(page, 1).getByLabel('Label', { exact: true }).fill('Place');
    await expect(rule(page, 1).locator('.rule')).toHaveText('place: string 2..60');
    await expect(value(page, 1)).toContainText('"place":"North yard, gate 4",');
    await page.getByLabel('Must be answered').uncheck();
    await expect(rule(page, 1).locator('.rule')).toHaveText('place?: string 2..60');
    await page.getByLabel('to', { exact: true }).fill('200');
    await expect(rule(page, 1).locator('.rule')).toHaveText('place?: string 2..200');

    await row(page, 1)
      .getByRole('button', { name: /^Move Place/ })
      .focus();
    await page.keyboard.press('ArrowDown');
    await expect(rule(page, 2).locator('.rule')).toHaveText('place?: string 2..200');
    await expect(row(page, 1).getByRole('button', { name: /^Move Place/ })).toBeFocused();

    await row(page, 6).getByLabel('Label', { exact: true }).focus();
    await page.getByRole('button', { name: 'Delete row' }).click();
    await expect(page.getByRole('status')).toHaveText('Now always asked: Injury');
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
    await expect(rule(page, 1).locator('.rule')).toHaveText('site: string 2..60');
  });

  test('the settings of a row end above the controls, and scroll to their last button', async ({ page }) => {
    for (const [width, height] of [
      [1240, 700],
      [1280, 720],
      [1360, 850],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const lang of ['en', 'ar']) {
        await page.goto(`/?lang=${lang}`);
        await page.locator('.modes button').nth(1).click();
        await row(page, 4).locator('.grip').click();
        const settings = (await page.locator('.settings').boundingBox())!;
        const controls = (await page.locator('.modes').boundingBox())!;
        expect(settings.y + settings.height, `${width} x ${height} ${lang}`).toBeLessThanOrEqual(controls.y - 16);
        // Whatever has the keyboard comes out of the fade at the lower edge.
        for (const control of await page.locator('.settings :is(select, input, button):visible').all()) {
          await control.focus();
          const box = (await control.boundingBox())!;
          expect(box.y + box.height, `${width} x ${height} ${lang}`).toBeLessThanOrEqual(settings.y + settings.height - 23);
        }
        await page.locator('.rowTools button').last().click({ trial: true, timeout: 3000 });
      }
    }
  });

  test('a row is dragged to its new place', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Edit form' }).click();
    const grip = (await row(page, 1).locator('.grip').boundingBox())!;
    const target = (await row(page, 3).boundingBox())!;
    await page.mouse.move(grip.x + 8, grip.y + 20);
    await page.mouse.down();
    await page.mouse.move(grip.x + 8, target.y + target.height - 4, { steps: 14 });
    await page.mouse.up();
    await expect(page.locator('.sheet[data-copy="canary"] .edge .rule b')).toHaveText([
      /date/,
      /time/,
      /site/,
      ...Array(8).fill(/./),
    ]);
  });

  test('a reload keeps the writing, the form and the torn sheet; a new pad can be taken back', async ({ page }) => {
    await page.goto('/');
    await complete(page);
    await page.getByRole('button', { name: 'Edit form' }).click();
    await row(page, 1).getByLabel('Label', { exact: true }).fill('Place');
    await page.reload();
    await expect(row(page, 9).getByRole('textbox')).toHaveValue('Huda Salem');
    await expect(rule(page, 1).locator('.rule')).toHaveText('place: string 2..60');
    await page.getByRole('button', { name: 'Tear off' }).click();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Written once. Three copies.' })).toBeVisible();
    await page.getByRole('button', { name: 'Next sheet, 000483' }).click();
    await expect(row(page, 9).getByRole('textbox')).toHaveValue('');
    await expect(white(page).locator('.number')).toHaveText('000483');
    await page.getByRole('button', { name: 'Start a new pad' }).click();
    await expect(white(page).locator('.number')).toHaveText('000482');
    await page.getByRole('button', { name: 'Bring the old pad back' }).click();
    await expect(white(page).locator('.number')).toHaveText('000483');
  });

  test('what was stored is not trusted', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('triplicate:1', '{"at":9,"pads":[{"schema":"{}"},{"schema":7},null]}'));
    await page.goto('/');
    await expect(page.locator('.pads label')).toHaveCount(3);
  });

  test('a signature can be drawn, and cleared', async ({ page }) => {
    await page.goto('/');
    const box = (await row(page, 11).locator('.sign').boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 30);
    await page.mouse.down();
    for (let i = 1; i < 20; i++) await page.mouse.move(box.x + 20 + i * 6, box.y + 30 + Math.sin(i) * 14);
    await page.mouse.up();
    await expect(row(page, 11).getByRole('img', { name: 'Signed by hand' })).toBeVisible();
    await expect(value(page, 11)).toContainText('{ "drawn": "M');
    await row(page, 11).getByRole('button', { name: 'Clear' }).click();
    await expect(value(page, 11)).toContainText('missing');
  });

  test('the white copy prints on one A4 page in both languages', async ({ page }) => {
    for (const lang of ['en', 'ar']) {
      await page.goto(`/?lang=${lang}`);
      for (const at of [0, 1, 2]) {
        await page.locator('.pads input').nth(at).check();
        const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
        expect(pdf.match(/\/Type\s*\/Page[^s]/g), `${lang} ${at}`).toHaveLength(1);
        expect(pdf).toMatch(/\/MediaBox\s*\[0 0 59[45][.\d]* 84[12][.\d]*\]/);
      }
    }
  });

  test('nothing scrolls sideways at any size, in either language', async ({ page }) => {
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      for (const lang of ['en', 'ar']) {
        await page.goto(`/?lang=${lang}`);
        for (const mode of [0, 1]) {
          await page.locator('.modes button').nth(mode).click();
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
            `${width} ${lang} ${mode}`,
          ).toBeLessThanOrEqual(0);
        }
      }
    }
  });

  test('Arabic on a phone: mirrored, and the line being written shows on both edges', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL: baseURL!,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto('/?lang=ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: 'اكتبه مرة واحدة.' })).toBeVisible();
    await row(page, 9).getByRole('textbox').fill('هدى سالم');
    await expect(page.locator('.peek[data-copy="canary"]')).toContainText('هدى سالم');
    await expect(page.locator('.peek[data-copy="pink"]')).toContainText('"هدى سالم"');
    const key = page.locator('.peek[data-copy="pink"] .key');
    expect(await key.evaluate((name) => name.scrollWidth - name.clientWidth), 'the name is never cut').toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'اقرأ النسخة الوردية، البيانات' }).click();
    await expect(page.getByRole('dialog')).toContainText('"reportedBy"');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.getByRole('button', { name: 'انزع النسخ' }).click();
    await expect(page.locator('.sheet .red').first()).toHaveText('أشِّر على واحد');
    await row(page, 6).getByRole('radio', { name: 'لا' }).check();
    await row(page, 11).getByRole('textbox').fill('هدى سالم');
    await page.getByRole('button', { name: 'انزع النسخ' }).click();
    await expect(page.getByRole('heading', { name: 'كُتب مرة. ثلاث نسخ.' })).toBeVisible();
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page).toHaveURL(/lang=en/);
    await expect(page.getByRole('button', { name: 'Print on A4' })).toBeVisible();
    await context.close();
  });

  test('two tabs share a desk: an untouched one never writes, and takes in what the other changed', async ({ page, context }) => {
    await page.goto('/');
    const other = await context.newPage();
    await other.goto('/');
    await other.waitForTimeout(400);
    await complete(page);
    await expect(row(other, 9).getByRole('textbox')).toHaveValue('Huda Salem');
    await page.waitForTimeout(400);
    await other.close({ runBeforeUnload: true });
    await page.reload();
    await expect(row(page, 9).getByRole('textbox')).toHaveValue('Huda Salem');
    await expect(row(page, 6).getByRole('radio', { name: 'No' })).toBeChecked();
  });

  test('a tab that was frozen while another one wrote adds its own change and keeps theirs', async ({ page, context }) => {
    await page.goto('/');
    const other = await context.newPage();
    // Deaf to the other tab, as a page in the back-forward cache is.
    await other.addInitScript(() => window.addEventListener('storage', (event) => event.stopImmediatePropagation(), true));
    await other.goto('/');
    await complete(page);
    await page.waitForTimeout(400);
    await other.locator('.pads input').nth(1).check();
    await row(other, 4).getByRole('textbox').fill('0501234567');
    await other.waitForTimeout(400);
    await page.reload();
    await page.locator('.pads input').nth(1).check();
    await expect(row(page, 4).getByRole('textbox')).toHaveValue('0501234567');
    await page.locator('.pads input').nth(0).check();
    await expect(row(page, 9).getByRole('textbox')).toHaveValue('Huda Salem');
  });

  test('two tabs that change one sheet in turn agree, and stop writing', async ({ context }) => {
    await context.addInitScript(() => {
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (this: Storage, ...given: [string, string]) {
        document.documentElement.dataset.writes = String(Number(document.documentElement.dataset.writes ?? 0) + 1);
        setItem.apply(this, given);
      };
    });
    const [one, two] = [await context.newPage(), await context.newPage()];
    await one.goto('/');
    await two.goto('/');
    await complete(one);
    await one.getByRole('button', { name: 'Tear off' }).click();
    await two.getByRole('button', { name: 'Next sheet, 000483' }).click();
    await two.waitForTimeout(1200);
    const writes = () => Promise.all([one, two].map((tab) => tab.locator('html').getAttribute('data-writes')));
    const before = await writes();
    for (const tab of [one, two]) await expect(white(tab).locator('.number')).toHaveText('000483');
    await two.waitForTimeout(1200);
    expect(await writes(), 'nobody changed anything, so nobody writes').toEqual(before);

    const form = await readFile(new URL('../../tests/e2e/plain-form.json', import.meta.url), 'utf8');
    await one
      .locator('input[type="file"]')
      .setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(form) });
    await two.locator('.pads input').nth(3).check();
    await row(two, 1).getByRole('textbox').fill('Written in the second tab');
    await expect(row(one, 1).getByRole('textbox')).toHaveValue('Written in the second tab');
    await two.waitForTimeout(800);
    for (const tab of [one, two]) await expect(tab.locator('.pads label')).toHaveCount(4);
  });

  test('a scroll that starts on the perforation tears nothing without motion either', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL: baseURL!,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto('/');
    await complete(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await scrollFrom(page, page.locator('.tearHere'));
    await expect(page.getByRole('heading', { name: 'Write it once.' })).toBeAttached();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('.tearHere').tap();
    await expect(page.getByRole('heading', { name: 'Written once. Three copies.' })).toBeVisible();
    await context.close();
  });

  test('the ink lands under the pointer at every width', async ({ page }) => {
    // Each width starts with an unsigned sheet.
    await page.addInitScript(() => localStorage.clear());
    for (const width of [320, 430, 768, 1440, 1920]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto('/');
      const sign = row(page, 11).locator('.sign');
      await sign.evaluate((box) => box.scrollIntoView({ block: 'center' }));
      const box = (await sign.boundingBox())!;
      const [left, right] = [box.x + 12, box.x + box.width - 60];
      const [top, bottom] = [box.y + 10, box.y + box.height - 10];
      await page.mouse.move(left, top);
      await page.mouse.down();
      await page.mouse.move((left + right) / 2, bottom, { steps: 6 });
      await page.mouse.move(right, top, { steps: 6 });
      await page.mouse.up();
      const ink = (await sign.locator('path').boundingBox())!;
      const off = [ink.x - left, ink.x + ink.width - right, ink.y - top, ink.y + ink.height - bottom].map((d) =>
        Math.round(Math.abs(d)),
      );
      expect(Math.max(...off), `${width}: ${off.join(', ')}`).toBeLessThanOrEqual(2);
    }
  });

  test('switching between a torn pad and another keeps the focus on the choice', async ({ page }) => {
    await page.goto('/');
    await complete(page);
    await page.getByRole('button', { name: 'Tear off' }).click();
    await expect(page.getByRole('heading', { name: 'Written once. Three copies.' })).toBeFocused();
    await page.locator('.pads input').nth(0).focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.pads input').nth(1)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.pads input').nth(2)).toBeChecked();
  });

  test('a double click on a new pad still offers the old one back', async ({ page }) => {
    await page.goto('/');
    await row(page, 9).getByRole('textbox').fill('Huda Salem');
    await page.getByRole('button', { name: 'Start a new pad' }).dblclick();
    await expect(row(page, 9).getByRole('textbox')).toHaveValue('');
    await page.getByRole('button', { name: 'Tear off' }).click();
    await page.getByRole('button', { name: 'Bring the old pad back' }).click();
    await expect(row(page, 9).getByRole('textbox')).toHaveValue('Huda Salem');
  });

  test('on a phone, deleting a field that others wait for says which are freed', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Edit form' }).click();
    await row(page, 6).locator('.writing').click();
    await page.getByRole('button', { name: 'Delete row' }).click();
    const said = page.getByText('Now always asked: Injury');
    await expect(said).toBeVisible();
    expect((await said.boundingBox())!.width).toBeGreaterThan(100);
  });

  test('turning the phone with a copy pulled up does not lock the page', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Read the pink copy, the data' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.setViewportSize({ width: 844, height: 390 });
    await row(page, 9).getByRole('textbox').click({ timeout: 3000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('alone, the pad sits in the middle of any window', async ({ page }) => {
    for (const [width, height] of [
      [1600, 1200],
      [1440, 900],
      [2200, 1500],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto('/?only=pad');
      const pad = (await page.locator('.padBody').boundingBox())!;
      expect(Math.abs(pad.y - (height - pad.y - pad.height)), `${width} x ${height}`).toBeLessThanOrEqual(24);
      expect(Math.abs(pad.x - (width - pad.x - pad.width)), `${width} x ${height}`).toBeLessThanOrEqual(24);
    }
  });

  test('the pad can stand alone', async ({ page }) => {
    await page.goto('/?only=pad');
    await expect(white(page)).toBeVisible();
    await expect(page.locator('.left')).toBeHidden();
    await expect(page.locator('.foot')).toBeHidden();
  });
});
