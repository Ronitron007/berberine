# Lessons on app structure from Next Track and Pi Roam `app_structure`

This document says what berberine can learn from an app that an agent made in Pi Roam, and from the repository of Pi Roam. The lessons are proposals of 30 December 2026. Nothing here is built.

Four terms have a special meaning here:

- **Next Track** is a small web app on port 4848. It picks the next song for a DJ from Apple Music, by key and tempo.

- **Set builder** is the berberine widget that does the same job. It also drafts a full set, and an agent can use it.

- **Pi Roam** is the open-source agent app of Earendil. It lets people and agents add plugins and HTML widgets.

- **The host half** of a widget is its `src/` folder, which runs in the host. **The page half** is its `page/` folder, which runs in the window.

## The answer in short `app_structure.answer`

Next Track looks cleaner because it answers one question on one screen. Its code is not better in general. It is better in a few places, and berberine can take those.

The structure of berberine is stronger where an agent, two windows, or a stored set is involved. Keep that part.

| Practice | Take it from | Today in berberine | Who can do it |
|---|---|---|---|
| `one_question` | Next Track | Set builder shows three jobs at the same time | widget author |
| `pure_core` | both apps | the pure file exists, but it has no test | widget author |
| `kept_view` | Next Track, Pi Roam | two seed widgets each wrote their own version | widget kit |
| `unknown_is_counted` | both apps | Set builder counts them, but its empty list does not say so | widget author |
| `short_turns_on_the_host` | a fault in Set builder | a long draft holds all widgets | widget author, platform |
| `long_list` | Next Track | no part of the kit does it | widget kit |
| `still_under_the_pointer` | Next Track | no rule | widget author |
| `words_for_failures` | a fault in both apps | Set builder shows raw program text | widget author |
| `model_view_fixtures` | Pi Roam | the Morning widget has a model, but no fixtures | widget kit, storybook |
| `each_state_drawn` | Pi Roam | two widgets draw a wrong answer as loading | widget kit |
| `one_call_per_control` | Pi Roam | each widget writes its own guard, or none | widget kit |
| `shared_shape` | Pi Roam | the platform prevents it | platform |

## How sure this is `app_structure.evidence`

- **Run:** the numbers in `app_structure.numbers`, the focus test, the tests of Next Track (5 of 5 pass), and each code sample with the mark "run".

- **Reviewed:** Gemini checked the first draft against the sources and gave 16 findings. After the repairs, a second check had no open finding.

- **Read:** the code of both apps, the gates of berberine at `c483b4e4`, and parts of Pi Roam at `c5896f35`.

- **Inferred:** that an agent in Pi Roam made Next Track. Rohan said so, and Pi Roam runs on the same Mac. The folder itself does not name its author.

The comparison is not fair in one point. Next Track came about two hours after Set builder and uses its data tools. The program that finds the key of a song is the same file, byte for byte. Thus compare the structure and the look, not the effort.

## The two apps side by side `app_structure.compare`

| Part | Next Track | Set builder |
|---|---|---|
| Runs as | its own Python server and a browser tab | a berberine widget |
| Page code | `app.js`, 314 lines, no framework | `library.tsx`, 368 lines, React and the widget kit |
| Rules for a match | `pick.js`, 102 lines | `pick.ts`, 206 lines |
| Tests | 5, on the rules | none |
| Where the rules run | in the page | in the host |
| List | all songs that pass, about 22 rows in the page at one time | the first 60 songs |
| Filters after a reload | kept | the playlist is kept, the others are lost |
| Fresh data | asks the server each 2 s | the host sends each change |
| Follows the song that plays in Music | yes, asks each 3 s | no |
| Agent can use it | no | yes, 15 typed actions |
| Undo | no | yes, 30 steps |
| Light and dark | dark only | both |
| Keyboard focus after a redraw | lost | kept by React (inferred) |

The page of Next Track has three areas, and each area has one job:

```text
+------------------------------------------------------------+
| KEY   Song that plays now                        128 BPM   |   what do I mix from?
+----------------+-------------------------------------------+
| key wheel      | Key  Song     BPM   Match   [Play] [Mix]  |
| tempo          | ...                                       |   what can follow it?
| genre          | ...                                       |
+----------------+-------------------------------------------+
| How many songs have a key             [Find the others]    |   what is missing?
+------------------------------------------------------------+
```

### Numbers `app_structure.numbers`

The library has about 15,000 songs, and about 3,000 of them have a tempo and a key. Each number is the median of 25 runs, or of 3 to 5 runs for a draft. All ran in Node on one Mac.

| Step | Next Track | Set builder |
|---|---|---|
| Find the songs that fit, and sort them | 1.2 ms | 2.9 ms |
| Sort with no filter | 7.2 ms for all songs | 4.6 ms for the songs that have a tempo and a key |
| Draft a set of 90 minutes | does not have it | 106 ms |
| Draft a set of 480 minutes | does not have it | 601 ms |

In the browser, one filter click in Next Track took 14.1 ms with the redraw (one run). Set builder waits 120 ms after a change and then asks the host. The time of that call was not measured.

Both are fast enough for a filter. The long draft is not, as `short_turns_on_the_host` tells.

## Practices for a widget author `app_structure.author`

### One screen answers one question `one_question`

Write the question before the layout. For Next Track it is "What can follow this song?". Each area helps to answer it, and there is one filled button.

Set builder has the shape of the set, the set itself, and the next song on one screen. All three are useful, but no area is the loud one.

- **Do:** give the subject of the question the largest text. Use one filled button.

- **Do:** give each colour one meaning. In Next Track, colour means the musical key, and one more colour marks an error.

- **Do:** show doubt in the drawing. A key from a short preview is an outline, and a key from a full analysis is filled.

```css
/* Next Track, page/style.css (shortened). --h is the place of the key on the wheel. */
.key { background: oklch(.8 .115 calc(var(--h) * 1deg)); }
.key.minor { background: oklch(.68 .125 calc(var(--h) * 1deg)); }
.key.rough { background: none; color: oklch(.8 .115 calc(var(--h) * 1deg)); box-shadow: inset 0 0 0 1.5px currentColor; }
```

These values fit a dark page only. In berberine, give each drawn colour a second value for the light skin.

### Rules live in a pure file with a test `pure_core`

Put each rule of the subject in a file with no React, no files, and no `ctx`. Both apps do this. Only Next Track tests it, and a test needs no build step.

Of the 47 widget folders with a page on this Mac, one has a test file.

```ts
// test/pick.test.ts, beside src/ and page/. Run with: node --test test/pick.test.ts
// (run on 30 December against the pick.ts of Set builder: 2 of 2 pass)
import assert from 'node:assert/strict'
import test from 'node:test'
import { keyJoin, tempoJoin } from '../src/pick.ts'

test('one step up wraps from 12 to 1', () => {
  assert.deepEqual(keyJoin('12A', '1A'), { word: 'one step up', fit: 0.9 })
})
test('a song at half time mixes', () => {
  assert.deepEqual(tempoJoin(128, 64), { pct: 0, half: true })
})
```

This works today only for a file with no imports of values. A widget folder has no `zod`, and `src/` files import each other with no file ending, which Node does not accept.

The install copies only `src/` and `page/`, so nothing runs a `test/` folder. A test that nothing starts goes out of date, as the rule `check_finds_its_own_work` says. Thus the install must run the tests, and a line in a guide is not enough.

Pi Roam adds one good habit: break the line of the product, and see the test fail. A test that never failed can prove nothing.

### Count what is not known `unknown_is_counted`

A filter drops a song for two reasons: it does not fit, or its data is missing. Return both. Then an empty list can say what to do.

```js
// Next Track, page/pick.js (shortened)
if (!song.bpm || !song.key) unknown.push(song)
if (keys && !keys.has(song.key)) continue
passed.push(song)
// ...
return { passed, unknown }
```

When no song passes, Next Track writes "12 songs here have no BPM or key yet. Find them below, or widen the key or BPM."

Set builder counts them too, in its footer. It has two gaps. Its empty list does not name them. Also, a song with no key does not show when each filter is "Any", and only a search by name finds it.

Next Track has a gap of its own: with no filter, one song can be in both lists. Count a song as unknown only when the missing data is the reason that it does not show.

### Do not move the list under the pointer `still_under_the_pointer`

New results can arrive while the user reads a list. Next Track sorts again only when the list is at its top:

```js
// Next Track, page/app.js
if ($('list').scrollTop < ROW) drawList()
```

Take the idea and not this line. When the user is further down, Next Track forgets the new results until the next change. Keep a mark that new results wait. Show them when the user goes to the top, or presses a line such as "8 new songs".

### A failure speaks to the user `words_for_failures`

Set builder shows this text to the user: "execution error: Error: Error: Can't convert types. (-1700)". It is the last line of the program that writes a playlist. The user cannot act on it. Next Track has the same weakness: it cuts a prefix, and then shows the end of the program text.

The rule `reason_survives` asks for one code for each different reaction. One friendly sentence for all failures is the wrong fix. For the save of a playlist there are three reactions:

| What happened | What the user can do | Text |
|---|---|---|
| A song is not in Music any more | read the library again | Set builder has this text already |
| macOS does not allow control of Music | allow it in System Settings | name the setting |
| Anything else | nothing, it is a fault of the widget | "The playlist was not saved. Your set is safe here." with the raw text in a closed "Details" |

The raw text goes to the log each time.

Also run each action one time on real data before you say that the widget is ready. The host log has one use of this save, and it failed.

### Take short turns on the host `short_turns_on_the_host`

All widgets share one thread of the host. While one handler computes, each other widget waits. The longest draft of Set builder holds the thread for 0.6 s.

Set builder also reads and checks its library file of 2.9 MB in the same thread. It does this only when the file changed, which is good. The parse alone takes 9 ms, and the time of the schema check was not measured.

- **Do:** keep one turn below about 50 ms. This limit is a guess, so measure it.

- **Do:** give long work to a child process, as Set builder does for its analysis. Or cut it into parts, and let other work run between them.

- **Do:** keep the result of a read until the file changes.

## Practices for the widget kit `app_structure.kit`

### Keep the view of the user `kept_view`

Filters, a sort order, and a tab are the view of one user. They do not belong in the state of the widget, because an agent shares that state. They must also not vanish at a reload.

Next Track keeps them in the browser storage. In berberine, the Sync and Morning seed widgets each wrote their own version (`handoff/page/view-switch.tsx`, `morning/page/lines.tsx`). Set builder has none, so most of its filters are lost.

Pi Roam has one function for this. Each value has a version and a schema, and a value that does not fit gives the start value. A small form of it for the kit:

```ts
// Proposed for berberine/widget-kit. Run in jsdom with React 19: a value survives a new mount.
// A wrong, broken, or missing stored value gives the start value.
export function useKept<T>(name: string, schema: z.ZodType<T>, start: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const text = localStorage.getItem(name)
      const got = text === null ? null : schema.safeParse(JSON.parse(text))
      return got?.success ? got.data : start
    } catch {
      return start
    }
  })
  const keep = (next: T) => {
    setValue(next)
    try {
      localStorage.setItem(name, JSON.stringify(next))
    } catch (error) {
      console.warn(`${name} was not stored, so it lives until the page closes`, error)
    }
  }
  return [value, keep] as const
}
```

Put a version in the name, such as `filters.v1`. In the app, each widget has its own web origin (`w-<slug>.widget`), so two widgets do not share these names.

This form is for one fixed name. The drafts of Morning have one name for each card, and an empty draft removes its entry. They need more than this form gives.

### One call for each control `one_call_per_control`

Pi Roam separates two kinds of calls. A single write, such as Save, refuses a second press while the first one runs. A search lets calls overlap, and only the last one counts.

Each row owns its call, so a slow row does not block another row. In Set builder, all buttons that change something share one `act` function and one error line at the top. A failure of one row shows far from that row, and the next success of another button removes it.

`useCall` of berberine gives only the call. Each widget must add the guard and the error text by hand, and the rule `platform_keeps_its_rule` names this fault. Thus the hook belongs in the kit:

```ts
// Proposed for berberine/widget-kit. Run in jsdom with React 19: a second press during a call runs nothing.
export function useAction() {
  const call = useCall()
  const isOut = useRef(false)
  const [pending, setPending] = useState(false)
  const [trouble, setTrouble] = useState('')
  const run = async (name: string, args: Record<string, unknown> = {}) => {
    if (isOut.current) return null
    isOut.current = true
    setPending(true)
    const answer = await call(name, args) // useCall gives each failure as an answer and does not throw
    isOut.current = false
    setPending(false)
    setTrouble(answer.ok ? '' : answer.message)
    return answer
  }
  return { run, pending, trouble }
}
```

The guard is `isOut`. The disabled look of a button is only a look. In a list that draws only the rows on screen, a row can leave the page during its call, so there the list must own the calls.

### Draw only the rows on screen `long_list`

Next Track shows about 15,000 songs and keeps 22 rows in the page. The part is small because each row has the same height.

```js
// Next Track, page/app.js. ROW is 54 pixels, and the list has the height of all rows.
const first = Math.max(0, Math.floor($('list').scrollTop / ROW) - 6)
const last = Math.min(view.passed.length, first + Math.ceil($('list').clientHeight / ROW) + 12)
```

A search for "virtual" and "windowed" in the shell and the widget kit found nothing. Set builder stops at 60 rows, and the user cannot scroll to the other songs. A kit part must also do what Next Track does not do: keep the focus on a row, and give a screen reader the full count. Look for a maintained package before you write one.

### A model, thin views, and named states `model_view_fixtures`

This is the best idea in Pi Roam for the skins and the component library. The sidebar has three layers:

```text
plain inputs --> railModelOf(inputs) --> RailView({ model })
                      ^                        ^
                 rules, tested           look, can be replaced
                      |                        |
                 railFixtures: empty, loading, denied, levelFailed, manyRows, longNames, ...
```

- **The model** is a pure function. It decides what each row is and what a click does.

- **The view** draws the model and decides nothing. A new look changes only the views and the styles.

- **A fixture** is one named state of the inputs. The tests and the drawings use the same list.

```ts
// Pi Roam, apps/roam/plugins/coding/fixtures/rail.ts (MIT, shortened)
export const railFixtures = {
  empty: () => fixture({ levels: [level(RAIL.pi, [RAIL.pi], { children: [] })] }),
  loading: () => fixture({ levels: [] }),
  // also: denied, levelFailed, manyRows, longNames, inert
}
```

The Morning widget of berberine has the first half already: `modelOf(data, now, pulled)` in `page/day-model.ts`. It has no list of named states.

For berberine, each widget can have a `fixtures/` folder beside `page/`, and the storybook can draw each fixture in each skin. The folder stays outside `page/`, because each file in `page/` counts for the build of the page. Then a new skin shows its faults in the empty, failed, and long-text states, and not only in the good state. The design guide asks for five states already, so the names exist.

### Each state of the data has its own drawing `each_state_drawn`

In Pi Roam, data that a view waits for is always one of `loading`, `unavailable`, `failed`, or `ready`. A view must draw each one. The wrong form is one line that hides two failures:

```tsx
// Wrong: a refusal and a failure look like "nothing yet", for good.
if (hold.kind !== 'ready') return null

// Right (Pi Roam, docs/page.md, MIT)
switch (hold.kind) {
  case 'loading': return null
  case 'unavailable': return <NotAvailable />
  case 'failed': return <ErrorLine text={hold.error} />
  case 'ready': return <Rows rows={hold.held.data.children.rows} />
}
```

A berberine widget has one user, so it does not need `unavailable`. It needs `loading`, `wrong form`, and `ready`. OpenUI gives `null` while it loads, and any other value is an answer.

Set builder and the Morning seed widget have the wrong form. When the answer does not fit the schema, they show the loading text for good. The Sync seed widget does it right:

```tsx
// berberine/mcp/widget/seed/handoff/page/library.tsx (shortened)
if (props.value === null || props.value === undefined) return <div className="brne-skeleton" aria-label="Loading chats" />
const { data } = chatList.safeParse(props.value)
return data === undefined ? <p role="alert">Could not read chat updates.</p> : <Chats entries={data.entries} />
```

One helper in the kit can give these three states, so that no widget writes them by hand.

## One gap in the platform `app_structure.platform`

### Both halves must share one shape `shared_shape`

The rule `one_contract_file` in [the coding rules](coding-rules.md) says that two sides import a shared fact from one file. A widget cannot follow it today.

The gates copy `src/` to one folder and `page/` to another folder, and they check each one alone (`stage` in `berberine/mcp/src/creation.ts`, `stagePage` in `berberine/mcp/src/page-gate.ts`). An import from one half to the other half does not resolve. Thus each page writes the shape of the host answer a second time.

```ts
// Set builder, src/index.ts: the host half
type Job = { kind: 'idle' } | { kind: 'filling', done: number, found: number, total: number } // and 3 more

// Set builder, page/library.tsx: the same fact again
job: z.discriminatedUnion('kind', [z.object({ kind: z.literal('idle') }), /* and 4 more */])
```

When only one copy changes, the page draws the loading skeleton and says nothing, as `each_state_drawn` shows. The Morning widget also has its shapes in two files.

Pi Roam gives each plugin one `contract.ts` that the server, the page, and the agent tools import.

**Proposal:** add an optional folder `shared/` beside `src/` and `page/`. It can import only `zod` and its own files. This is more than a copy step:

- Both gates copy the folder, and both type checks and the lint include it.

- The import fence of the page allows `shared/`, and a gate checks what `shared/` imports.

- `buildHash` and `sourceHash` include it. Without that, a change in `shared/` does not build the page again.

- The host half accepts imports with the ending `.ts`, as the page half does today.

This needs its own spec before a build.

## A folder shape that holds all of this `app_structure.folder`

This is Set builder as it could be. The lines with a star need `shared_shape` first.

```text
set-builder/
  src/
    index.ts          state and actions, and nothing else
    pick.ts           the rules, pure
    music.ts          files, programs, the Music app
  shared/
    contract.ts     * the zod shapes that both halves use
  page/
    index.html        fixed, from the template
    main.tsx          fixed, from the template
    child.tsx         as in the template
    library.tsx       the component list only
    model.ts          what each row is and says, pure
    set-list.tsx      one view for each area
    next-song.tsx
    energy-arc.tsx
    styles.css
  fixtures/
    set.ts            empty, loading, failed, long names, many songs
  test/
    pick.test.ts
    model.test.ts
```

One area is one file, and the page of a widget stays easy to change. 16 of the 47 widget folders have a `library.tsx` of more than 300 lines.

## What to keep from berberine `app_structure.keep`

Next Track does not have these parts.

- **One list of actions for the user and the agent.** An agent can do each step that the page can do.

- **Pushed changes.** Next Track asked for its status three times in 6.5 s with nothing to report.

- **A job as one tagged value.** `idle`, `reading`, `filling`, `filled`, and `failed` cannot mix. Next Track keeps three separate flags.

- **Data checked at the door.** Set builder checks the library file with a schema. Next Track trusts it.

- **Ready controls and skins.** In Next Track, each redraw makes new buttons, so the keyboard focus jumps to the page body. The test showed this for a sort click, a filter click, and a scroll.

## What to copy from Pi Roam `app_structure.copy`

The repository [earendil-works/pi](https://github.com/earendil-works/pi) has the MIT license. Keep its copyright notice with each copied part. The design system [earendil-works/elanor](https://github.com/earendil-works/elanor) has no license file at its root. Its packages name their own license in `package.json`, so check each package before you copy code.

| What | Where | Copy | Use for |
|---|---|---|---|
| Model, view, and fixtures | `apps/roam/plugins/coding/rail-model.ts`, `rail-view.tsx`, `fixtures/rail.ts` | the idea | skins, component library |
| A linter for design tokens | `packages/stylelint-plugin-design-tokens` in elanor (MIT) | the idea of two rules | design guidelines |
| Guard and error for each call | `useAction` in `apps/roam/docs/page.md` | the idea, see `one_call_per_control` | widget kit |
| Table "Which test" | `apps/roam/docs/testing.md` | the idea | create guide |
| Kept view state | `apps/roam/docs/page.md`, part "page slots" | the idea, see `kept_view` | widget kit |
| A tool that gives page errors to the agent | `errors` in `apps/roam/plugins/html-widgets` | the idea | MCP server |
| A new plugin starts with its tests | `pi-roam plugin new`, `docs/writing-plugins.md` | the idea | `widget_template` |

The linter has five rules. Two ideas fit the guideline work: no fixed values where a token exists, and no token on a property that it is not for. The package itself does not fit without work. It reads only style sheets, and berberine pages use Tailwind classes in `.tsx` files. It also expects the token names of Elanor.

The `errors` tool closes a real gap. Electron main records page failures in `failures.jsonl`, and the code that reads that file sends usage data. No MCP tool of berberine has the job to give them to the agent.

## What not to copy `app_structure.leave`

- **Edit by exact replacement.** Pi Roam keeps a widget as one text in a database, so its agents need an edit tool. A berberine widget is a folder, and an agent edits its files with its own tools.

- **A server for each app.** Next Track has its own port, launcher, and file paths. A widget gets all of that from berberine.

- **HTML widgets with no contract.** In Pi Roam, a widget is one HTML text with free JSON as its state. This is quick for a sketch, but an agent cannot see which actions exist.

- **The size of the rules.** The docs of Pi Roam have about 30,000 lines. An agent cannot hold that. The 11 coding rules of berberine are the better size.

- **Polling and full redraws.** They work for one user and one page. They cost the focus, and they do not scale to many widgets.

## Order of work `app_structure.order`

The order puts the parts that other work needs first. Each line is one PR.

- **Fixtures in the storybook** (`model_view_fixtures`). The skins and the component library need them to show the bad states.

- **`useAction`, `useKept`, and the helper for the three states in the widget kit** (`one_call_per_control`, `kept_view`, `each_state_drawn`). Then repair the Morning widget with the helper.

- **The `shared/` folder** (`shared_shape`), after a spec.

- **A test gate** (`pure_core`): the install runs `test/` when the folder exists, and the template has one test. It comes after `shared/`, because both change how files import each other.

- **A tool for page errors**, then the **long list** part.
