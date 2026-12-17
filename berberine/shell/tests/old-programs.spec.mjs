/**
 * The check that each old program still works (`kit_in_programs.result`). The catalog id stays `shadcn-widgets@1`, so a
 * program from before the spec `kit_in_programs` must give the same page. Each program below uses an entry of that time
 * with its arguments of that time, and renders with the real renderer of OpenUI. The HTML must be the HTML of
 * `fixtures/old-programs.json`, which commit 36de20914e gave. A program with a text in the children of an entry must still
 * give its program error, and draw nothing for the text.
 * The fixture is the old behavior. Save it again, with SAVE_OLD_PROGRAMS=1, only when an old entry gets a new look on purpose.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Renderer } from '@openuidev/react-lang'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { widgetLibrary } from '../src/library.tsx'

const FIXTURE = join(import.meta.dirname, 'fixtures', 'old-programs.json')
const SAVE = process.env.SAVE_OLD_PROGRAMS === '1'
const saved = SAVE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'))

/** One program for each old entry. With `press`, the check presses that button and takes the HTML after it. */
const PROGRAMS = {
  Card: { text: 'root = Card([TextContent("One"), Stat("Two", 2)])' },
  Row: { text: 'root = Card([Row([Button("One"), Badge("Two"), Input("three")])])' },
  List: { text: 'root = Card([List([TextContent("One"), Row([TextContent("Two"), Button("Three")]), Checkbox("Four")])])' },
  Dialog: { text: 'root = Card([Dialog("Open", "The title", [TextContent("Inside"), Row([Button("Act")]), List([Stat("Count", 3)])])])', press: 'Open' },
  Popover: { text: 'root = Card([Popover("More", [TextContent("Inside"), Row([Button("Act")]), List([Stat("Count", 3)])])])', press: 'More' },
  CardHeader: { text: 'root = Card([CardHeader("Title"), CardHeader("Title", "Description")])' },
  TextContent: { text: 'root = Card([TextContent("a"), TextContent("b", "small"), TextContent("c", "default"), TextContent("d", "large"), TextContent("e", "small-heavy"), TextContent("f", "large-heavy")])' },
  Stat: { text: 'root = Card([Stat("Steps", 1234), Stat("Steps", "1,234", "since yesterday")])' },
  Button: { text: `root = Card([Button("a"), Button("b", act, "default", "default"), Button("c", act, "secondary", "sm"), Button("d", act, "outline"), Button("e", act, "ghost"), Button("f", act, "destructive")])
act = Action([@Set($done, true)])
$done = false` },
  Input: { text: `root = Card([Input("plain"), Input("name", "Your name", $name), TextContent("Hello " + $name)])
$name = "Ada"` },
  Checkbox: { text: 'root = Card([Checkbox("Open"), Checkbox("Not done", false), Checkbox("Done", true, Action([@Reset($a)]))])' },
  Select: { text: `root = Card([Select("Days", ["7", "14"], $days), Select("Tone", tones, s.tone, Action([@Run(setTone), @Run(s)]), $tone)])
$days = "14"
$tone = null
s = Query("state", {}, {tone: "neutral"})
setTone = Mutation("setTone", {tone: $tone})
tones = [{value: "neutral", label: "Neutral"}, {value: "warm", label: "Warm", disabled: true}]` },
  Combobox: { text: `root = Card([Combobox("City", ["Oslo", "Pune"], $city), Combobox("Tone", ["neutral", "warm"], s.tone, Action([@Run(s)]), $tone, "Type a tone")])
$city = "Pune"
$tone = null
s = Query("state", {}, {tone: "neutral"})` },
  Slider: { text: `root = Card([Slider("Level", 0, 10), Slider("Speed", 1, 2, 0.25, $speed), Slider("Volume", 0, 100, 5, s.volume, Action([@Run(s)]), $volume)])
$speed = 1.5
$volume = null
s = Query("state", {}, {volume: 10})` },
  Badge: { text: 'root = Card([Badge("a"), Badge("b", "default"), Badge("c", "secondary"), Badge("d", "destructive"), Badge("e", "outline"), Badge("f", "ghost"), Badge("g", "link")])' },
  Progress: { text: 'root = Card([Progress(40), Progress(100, "Upload")])' },
  Alert: { text: 'root = Card([Alert("a", "text"), Alert("b", "text", "default"), Alert("c", "text", "destructive"), Alert("d", "text", "info"), Alert("e", "text", "success"), Alert("f", "text", "warning")])' },
  Separator: { text: 'root = Card([Separator(), Separator("horizontal"), Separator("vertical")])' },
  Table: { text: 'root = Card([Table([Col("Name"), Col("Age", "number"), Col("Here", "boolean"), Col("More", "string")], [["Ada", 36, true, null], ["Grace", 85, false, {a: 1}]])])' },
  Empty: { text: 'root = Card([Empty("No rows"), Empty("No rows", "Add one first.")])' },
  BarChart: { text: 'root = Card([BarChart(["Mon", "Tue"], [Series("Steps", [3, 5]), Series("Stairs", [1, 2])])])' },
  LineChart: { text: 'root = Card([LineChart(["Mon", "Tue"], [Series("Steps", [3, 5])])])' },
  Each: { text: `root = Card([CardHeader("Tasks", "Open: " + @Count(@Filter(s.tasks, "done", "==", false))), List(@Each(s.tasks, "t", Row([Checkbox(t.title, t.done, Action([@Run(s)])), Button("Remove", Action([@Run(s)]), "ghost")]))), s.tasks.length == 0 ? Empty("No tasks") : null])
s = Query("state", {}, {tasks: []})` },
}

/** The answer of each Query. */
const STATE = { tone: 'warm', volume: 35, tasks: [{ title: 'Write', done: true }, { title: 'Check', done: false }] }
/** The size of each element. A chart draws nothing at the size 0 of jsdom. */
const SIZE = { x: 0, y: 0, top: 0, left: 0, right: 320, bottom: 200, width: 320, height: 200 }

beforeAll(() => {
  // React runs act() only where the environment says that it supports act().
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback) { this.callback = callback }
    observe(target) { this.callback([{ target, contentRect: SIZE }], this) }
    unobserve() {}
    disconnect() {}
  })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(SIZE)
  // jsdom has no animations. UI SDK asks for them when a popup opens.
  Element.prototype.getAnimations ??= () => []
})
afterAll(() => {
  if (SAVE) writeFileSync(FIXTURE, `${JSON.stringify(saved, null, 2)}\n`)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

let root
afterEach(async () => {
  await act(async () => { root.unmount() })
  document.body.replaceChildren()
})

/**
 * The HTML of the page with its popups. React and recharts count their ids over the whole run, so each id gets its number in
 * this page: a program gives the same HTML alone and after the other ones. recharts measures its texts in a span of its own.
 */
function pageHtml() {
  document.getElementById('recharts_measurement_span')?.remove()
  const ids = []
  return document.body.innerHTML.replaceAll(/_r_[0-9a-z]+_|recharts\d+(?=-clip)/gu, (id) => {
    if (!ids.includes(id)) ids.push(id)
    return `id${String(ids.indexOf(id))}`
  })
}

/** Waits until no lazy part of the page loads and the HTML of the page is the same two times in a row. */
async function settle() {
  let last
  await vi.waitFor(async () => {
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 20) }) })
    const html = pageHtml()
    const same = html === last
    last = html
    expect(same && document.querySelector('[aria-busy="true"], .brne-skeleton') === null).toBe(true)
  }, { timeout: 10_000, interval: 10 })
}

/** Renders a program. Gives the HTML of the page, with the popups, and the program errors. */
async function draw({ text, press }) {
  const container = document.body.appendChild(document.createElement('div'))
  const errors = []
  root = createRoot(container)
  const provider = { callTool: () => Promise.resolve({ content: [], structuredContent: STATE }) }
  await act(async () => {
    root.render(h(Renderer.Root, { response: text, library: widgetLibrary, toolProvider: provider, onError: (found) => { errors.splice(0, Infinity, ...found) } }, h(Renderer.Content)))
  })
  await settle()
  if (press !== undefined) {
    const button = [...document.querySelectorAll('button')].find((one) => one.textContent === press)
    await act(async () => { button.click() })
    await settle()
  }
  return { html: pageHtml(), errors }
}

describe('an old program gives the page that it gave', () => {
  for (const [name, program] of Object.entries(PROGRAMS)) {
    it(name, async () => {
      const { html, errors } = await draw(program)
      expect(errors).toEqual([])
      if (SAVE) saved[name] = html
      expect(html).toBe(saved[name])
    }, 20_000)
  }
  it('covers each entry of that time, and the fixture has no other program', () => {
    root = createRoot(document.createElement('div'))
    expect(Object.keys(saved).sort()).toEqual(Object.keys(PROGRAMS).sort())
  })
})

it('a text in the children of an entry is still a program error, and draws nothing', async () => {
  const { html, errors } = await draw({ text: 'root = Card(["loose", Row(["loose", Button("kept")]), List(["loose"]), Dialog("a", "b", ["loose"]), Popover("c", ["loose"])])' })
  expect(errors.map(({ code, component, path }) => [code, component, path]).sort()).toEqual(
    [['Card', '/children/0'], ['Dialog', '/children/0'], ['List', '/children/0'], ['Popover', '/children/0'], ['Row', '/children/0']].map((one) => ['type-mismatch', ...one]))
  expect(html).toContain('kept')
  expect(html).not.toContain('loose')
})
