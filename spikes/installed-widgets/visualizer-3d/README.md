# 3D Visualizer

A [berberine](https://berberine.app) widget. You give it a prompt, it asks a model for a scene, and it draws that scene
in three.js: parts, parent-child rigs, a timeline, captions and labels. An agent can set the same scene directly.

![A V12 engine scene](v12-timeline.png)

## What it does

- A prompt goes to the Venice API. The reply comes back as a scene in JSON.
- `normalize` checks the scene against a Zod schema and fills every default.
- `verify` walks the timeline and refuses a scene that breaks a physical rule.
- The page renders the scene, plays the timeline and draws the labels.

## Install

1. Install berberine.
2. Copy this folder into `~/Documents/Berberine-Widgets/`.
3. Copy `src/secrets.example.ts` to `src/secrets.ts` and paste your Venice API key.
4. Reload the widget. Git never sees `src/secrets.ts`.

## The scene format

`PROMPT-GUIDE.md` holds the whole format: every scene key, every shape, every material, the anchor names, the pivot
names, the timeline actions and a worked example. The guide matches the runtime. Copy a key from `getScene()`, not from
memory.

## The console

The page puts three functions on `window`:

| Call | What it does |
|---|---|
| `await setScene({objects, links})` | Shows a scene. The Promise rejects with the message of a failure. |
| `getScene()` | Gives a copy of the scene on screen, or null. |
| `retime(scene, seconds)` | Gives a copy with every key scaled, so the last key lands at `seconds`. |

Set `window.VERIFY = false` to show a scene that fails `verify`. Each failure goes to the console as a warning, and an
amber note shows on the page. The default keeps the old scene on screen and shows a red note.

## verify

`verify` refuses a scene for one of five reasons. Each message names both parts and the time.

| Rule | The scene is refused when |
|---|---|
| Overlap | Two solid parts overlap by more than 6 mm. A clamp, a rod or a boss may grip a conical flask. |
| Frame | A position track ends outside the load frame. |
| Pour | A part with the `pour` pivot tips with no open container under its lip. |
| Abandoned part | A carrier hides while it carries a part, or a dropped part has no support. |
| Fill | A fill value falls outside 0 to 1. |

## Tests

Run one test file from the widget folder:

```bash
node --no-warnings --import ./tools/register.mjs tools/verify-test.ts
```

The files are `anchors`, `drive`, `fill`, `host`, `labels`, `plan`, `profiles`, `rig`, `setscene` and `verify`.
`register.mjs` maps `zod` to a stub, so the tests run with no install.

## Layout

| Path | What is in it |
|---|---|
| `src/` | The host bundle: actions, the Zod schema, the state and the Venice client. |
| `page/` | The web page: three.js setup, the rig, the anchors, the labels and `verify`. |
| `page/vendor/` | three.js and three addons, MIT, see `THREE-LICENSE.txt`. |
| `tools/` | The test files and the test runner. |
| `scenes/` | Two demo scenes: a V12 engine and a desk fan. |

## License

MIT for the widget code. three.js keeps its own MIT license in `page/vendor/THREE-LICENSE.txt`.
