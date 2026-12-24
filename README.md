# Triplicate

How many times does a team write the same form? Once as the page, again as validation, again as types, again as the printed sheet, and the four drift apart. I built Triplicate to write it once. The form is a pad of three-part paper: what you write on the white copy comes through, letter by letter, as **rules** on the canary copy and as **data** on the pink one.

[Open Triplicate](https://eform.lab.mdajam.com/) · [Read the engine](src/form) · [Inspect the tests](tests)

![A site safety report is filled in. Every letter appears on the yellow copy beside its rule and on the pink copy as JSON. The sheet is signed, torn off along its perforation, and the three copies slide apart.](demo.webp)

## Try it

1. Write in any field of the **Site safety report** and watch the same row on the other two copies. One row is one field on all three.
2. Tick **Yes** under *Anyone hurt?*. The hatched row opens, its rule already says `if anyoneHurt`, and the data waits for it. Tick **No** and the answer leaves the data, but not the paper.
3. Select **Tear off** with gaps left. The red pencil says what to do beside each field. Fill them, then drag **Tear here** along the holes, or use the button.
4. Take the copies away: print the form on A4, save the rules as JSON Schema or TypeScript, save the data as JSON.
5. Choose **Edit form**. Rename a row, change a limit or drag it elsewhere, and read the canary copy while you do. **Open a saved form** takes the schema file back.

The page opens in English and supports Arabic, mirrored from right to left. Every label on the sheet can carry both. The people, plates and places in the samples are fictional.

## What the engine promises

Each promise is a test, and most of them run over a few hundred generated forms, not only over the samples.

- The exported JSON Schema accepts exactly what the form accepts. [Ajv](https://ajv.js.org/), strict and with its default settings, is asked about the same sheets and about damaged data, and the two must agree in both directions.
- The generated TypeScript compiles, and every valid sheet satisfies it.
- A field that is not asked is never required and never appears in the data. A field behind it is not asked either.
- Renaming or moving a field never loses its answer, and changing its type and back brings back the answer, the options, the limits and whatever waited on it. Deleting one that others wait for frees them, says which, and one undo restores both.
- A saved form opens as the same form.

## Engineering decisions

| Design question | Implementation |
| --- | --- |
| What stops the copies from drifting apart? | [One function](src/form/rules.ts) says what a field accepts, as a piece of JSON Schema. The form's own checks interpret that piece, the file prints it, and the types are read from it. |
| Can a file be trusted? | [Import](src/form/schema.ts) rebuilds the form, prints it again and accepts the file only if the two are identical. Otherwise it names the first place that differs. There is no second file format: Arabic labels travel as standard `description`s. |
| What if an answer cannot be read? | "12a" in a number field [goes into the data as it stands](src/form/answers.ts), so the schema refuses it for the same reason the form does. Dropping it would make the data look clean while the paper does not. |
| What if two tabs are open? | Every pad carries the [revision of its last change](src/studio/shelf.ts), and the higher one wins. A tab writes only what is newer in it than in storage, so tabs settle in any order of events, and one that is only looked at never writes. |
| What does undo undo? | [The builder](src/form/build.ts) counts a typed word as one step and repairs broken conditions after every edit. Ids are never reused, so a new field cannot inherit the answer of a deleted one. |
| How does paper tear in a browser? | [The curve](src/studio/bend.ts) is plain geometry that keeps the paper's length. [The tear](src/studio/Tear.tsx) cuts each drawn sheet into strips and lays them along it with CSS transforms. The button and the hand drive the same function. |
| Why do the edges fit? | The sheet and its stub are [cut along one line](src/studio/outline.ts), from both sides. Closed, they form round holes. Torn, each keeps its half. |

## Limits

- The builder offers only limits that JSON Schema can state. That leaves out ranges of dates and rules that compare two fields.
- Undo, and what a field was before its type was changed, are remembered until the page is reloaded.
- A number with more digits than a computer keeps exactly, about sixteen, is refused rather than rounded.
- A condition waits for one answer to one question. There is no "and" or "or".
- Dates are checked by a written-out calendar for 1900 to 2099, because validators treat `format` as a remark.
- Everything stays in the browser. There is no server to receive a sheet, and a signature is a drawing, not proof of identity.
- Forms are limited to 40 rows and to 12 answers in a list. The desk holds six pads.

## Run locally

Use Node.js 22 or newer and npm.

```sh
npm ci
npm run dev
```

Open [the desk](http://localhost:53520/), [the Arabic view](http://localhost:53520/?lang=ar) or [the pad by itself](http://localhost:53520/?only=pad), which has no interface around it and is torn at its own edge.

## Verify

```sh
npm run check
npx playwright install chromium
npm run test:e2e
```

The check command runs ESLint, TypeScript, the Node tests and a production build. The Playwright suite serves the built app with the security headers of the live site. [GitHub Actions](.github/workflows/ci.yml) runs the same checks on pull requests and on `main`.

Built with React, TypeScript and Vite, and no other runtime dependency. The typefaces are Archivo, Beiruti, Playpen Sans and Martian Mono, cut down to the weights in use. Their licenses are in [src/fonts](src/fonts).

## License

MIT
