/**
 * The check of the entries of programs (`kit_in_programs`, units `programs.facts` and `programs.controls` of docs/plans/kit-in-programs.md). Each
 * program renders with the real renderer of OpenUI and the library of the shared page. Each new entry draws with no program
 * error, and each new argument of an old entry shows. An Icon draws the shapes of its Lucide name, and a name that Lucide
 * does not have draws nothing and logs the name. A press on a ListRow from @Each runs the action of that row. A text in the
 * place of a Node is a program error. The icon data in git is what `scripts/icons.ts` writes from `lucide-react`.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Renderer } from '@openuidev/react-lang'
import { iconNames } from 'lucide-react/dynamic'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { widgetLibrary } from '../src/library.tsx'
import icons from '../src/program/icon-data.js'

const SHELL = join(import.meta.dirname, '..')

beforeAll(() => {
  // React runs act() only where the environment says that it supports act().
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  // jsdom has no font set. The ClampedText measures again when a font loads.
  if (document.fonts === undefined) Object.defineProperty(document, 'fonts', { configurable: true, value: { addEventListener() {}, removeEventListener() {} } })
})
afterAll(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

let root
afterEach(async () => {
  await act(async () => { root?.unmount() })
  root = undefined
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

/** Renders a program, with the host calls of `toolProvider` if it is given. Gives the page and the program errors, which `errors` keeps up to date. */
async function draw(text, toolProvider) {
  const page = document.body.appendChild(document.createElement('div'))
  const errors = []
  root = createRoot(page)
  await act(async () => {
    root.render(h(Renderer.Root, { response: text, library: widgetLibrary, toolProvider, onError: (found) => { errors.splice(0, Infinity, ...found) } }, h(Renderer.Content)))
  })
  return { page, errors }
}

/**
 * Waits until `find` gives an element, as a lazy chunk loads or a timer runs. Gives that element. The time passes in act(),
 * so React gets each late update there.
 */
async function until(find, limit = 10_000) {
  for (const end = Date.now() + limit; Date.now() < end;) {
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 10) }) })
    const found = find()
    if (found !== undefined && found !== null) return found
  }
  throw new Error(`nothing found in ${String(limit)} ms: ${String(find)}`)
}

const press = async (button) => { await act(async () => { button.click() }) }
const buttonNamed = (page, name) => [...page.querySelectorAll('button')].find((one) => one.textContent === name)
/** The path data of an icon in the data of `lucide-react`. */
const pathsOf = (svg) => [...svg.querySelectorAll('path')].map((path) => path.getAttribute('d'))

describe('each new entry draws from a program with no program error', () => {
  it('Text', async () => {
    const { page, errors } = await draw('root = Card([Text("Plain"), Text("Title", "lg", 2, true, true)])')
    expect(errors).toEqual([])
    expect(page.querySelector('p[data-brne=text]')?.textContent).toBe('Plain')
    const heading = page.querySelector('h2[data-brne=text]')
    expect(heading?.textContent).toBe('Title')
    expect(heading?.className).toMatch(/text-lg.*font-semibold.*text-muted-foreground/u)
  })

  it('Icon: the shapes of its name, silent or with a label, and the shapes of a second name of the same icon', async () => {
    const { page, errors } = await draw('root = Card([Row([Icon("trash-2"), Icon("bell", "Alerts"), Icon("alarm-clock-check")])])')
    const trash = await until(() => page.querySelector('svg[data-icon="trash-2"]'))
    expect(errors).toEqual([])
    expect(pathsOf(trash)).toEqual(['M10 11v6', 'M14 11v6', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M3 6h18', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'])
    expect(trash.getAttribute('aria-hidden')).toBe('true')
    const bell = page.querySelector('svg[data-icon="bell"]')
    expect([bell?.getAttribute('role'), bell?.getAttribute('aria-label'), bell?.getAttribute('aria-hidden')]).toEqual(['img', 'Alerts', null])
    expect(pathsOf(page.querySelector('svg[data-icon="alarm-clock-check"]'))).toEqual(icons['alarm-check'].filter(([tag]) => tag === 'path').map(([, { d }]) => d))
  })

  it('Icon: a name that Lucide does not have draws nothing, and the page logs the name', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { page, errors } = await draw('root = Card([Row([Icon("no-such-icon"), Icon("constructor"), Icon("bell")])])')
    await until(() => page.querySelector('svg[data-icon="bell"]'))
    expect(errors).toEqual([])
    expect(page.querySelectorAll('svg')).toHaveLength(1)
    await vi.waitFor(() => { expect(logged.mock.calls.map(([line]) => line)).toEqual(['Icon: Lucide has no icon "no-such-icon"', 'Icon: Lucide has no icon "constructor"']) })
  })

  it('Avatar: the initials, a picture, and an icon in place of the initials', async () => {
    const { page, errors } = await draw('root = Card([Row([Avatar("Ada Lovelace"), Avatar("Model", null, "bot", "#3A7BD5", "lg")])])')
    const [person, model] = await until(() => { const found = page.querySelectorAll('[data-brne=avatar]'); return found.length === 2 ? [...found] : undefined })
    expect(errors).toEqual([])
    expect([person.textContent, person.getAttribute('title')]).toEqual(['AL', 'Ada Lovelace'])
    expect(model.className).toContain('size-12')
    expect(model.getAttribute('style')).toContain('#3A7BD5')
    await until(() => model.querySelector('svg[data-icon=bot]'))
  })

  it('StatusDot: the label shows, and hideLabel hides it from the eye only', async () => {
    const { page, errors } = await draw('root = Card([StatusDot("Running", "success", true), StatusDot("Idle", null, null, true)])')
    expect(errors).toEqual([])
    const [running, idle] = page.querySelectorAll('[data-brne=status-dot]')
    expect([running.textContent, running.querySelector('.sr-only'), running.querySelector('[data-brne=status-dot-pulse]') !== null]).toEqual(['Running', null, true])
    expect(running.querySelector('[data-brne=status-dot-mark]')?.className).toContain('bg-success')
    expect(idle.querySelector('.sr-only')?.textContent).toBe('Idle')
  })

  it('StatusLine', async () => {
    const { page, errors } = await draw('root = Card([StatusLine("Saved")])')
    expect(errors).toEqual([])
    expect(page.querySelector('[role=status][data-brne=status-line]')?.textContent).toBe('Saved')
  })

  it('TimeText: a clock time, and a countdown whose action runs when it ends', async () => {
    const end = Date.now() + 1200
    const { page, errors } = await draw(`root = Card([TimeText("2026-12-17T09:30:00Z", "clock"), TimeText(${String(end)}, "countdown", Action([@Set($done, "yes")])), Text("Done " + $done)])
$done = "no"`)
    expect(errors).toEqual([])
    const [clock, countdown] = page.querySelectorAll('time[data-brne=time-text]')
    expect(clock.getAttribute('datetime')).toBe('2026-12-17T09:30:00.000Z')
    expect(countdown.textContent).toMatch(/^0:0[12]$/u)
    expect(page.textContent).toContain('Done no')
    await until(() => (page.textContent.includes('Done yes') ? page : undefined))
    expect(countdown.textContent).toBe('0:00')
  }, 10_000)

  it('KeyValue: a text, a number, and a Node as values, and an item with no value is left out', async () => {
    const { page, errors } = await draw('root = Card([KeyValue([{label: "State", value: Badge("Ready", "success")}, {label: "Runs", value: 0}, {label: "Owner", value: "Ada"}, {label: "Gone", value: null}])])')
    expect(errors).toEqual([])
    expect([...page.querySelectorAll('dt')].map((one) => one.textContent)).toEqual(['State', 'Runs', 'Owner'])
    const [state, runs, owner] = page.querySelectorAll('dd')
    expect(state.querySelector('[data-slot=badge][data-variant=success]')?.textContent).toBe('Ready')
    expect([runs.textContent, owner.textContent]).toEqual(['0', 'Ada'])
  })

  it('ClampedText', async () => {
    const { page, errors } = await draw('root = Card([ClampedText("One\\nTwo\\nThree\\nFour", 2)])')
    expect(errors).toEqual([])
    const body = page.querySelector('[data-brne=clamped-text] p')
    expect([body?.textContent, body?.style.getPropertyValue('--lines')]).toEqual(['One\nTwo\nThree\nFour', '2'])
  })

  it('Skeleton: the shapes in their order, and three lines with no shapes', async () => {
    const { page, errors } = await draw('root = Card([Skeleton("Loading the board", ["mark", "line", "box"]), Skeleton("Loading")])')
    const [shaped, plain] = await until(() => { const found = page.querySelectorAll('[data-brne=skeleton]'); return found.length === 2 ? [...found] : undefined })
    expect(errors).toEqual([])
    expect(shaped.querySelector('.sr-only')?.textContent).toBe('Loading the board')
    expect([...shaped.querySelectorAll('[data-brne=skeleton-shape]')].map((shape) => shape.className.match(/size-8|h-3|h-16/u)?.[0])).toEqual(['size-8', 'h-3', 'h-16'])
    expect(plain.querySelectorAll('[data-brne=skeleton-shape]')).toHaveLength(3)
  })

  it('Message: the author, the text, the time, the quote, the actions, and an icon in the Avatar', async () => {
    const { page, errors } = await draw(`root = Card([Message("Ada", "Hello\\nthere", "2026-12-17T09:30:00Z", [Button("Reply", Action([@Set($reply, "yes")]))], {author: "Grace", text: "Hi"}, {icon: "bot"}), Text("Reply " + $reply)])
$reply = "no"`)
    const message = await until(() => page.querySelector('article[data-brne=message]'))
    expect(errors).toEqual([])
    expect(message.querySelector('[data-brne=message-text]')?.textContent).toBe('Hello\nthere')
    expect(message.querySelector('[data-brne=message-quote]')?.textContent).toBe('Grace: Hi')
    expect(message.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-17T09:30:00.000Z')
    await until(() => message.querySelector('[data-brne=avatar] svg[data-icon=bot]'))
    await press(buttonNamed(message, 'Reply'))
    expect(page.textContent).toContain('Reply yes')
  })
})

describe('ListRow', () => {
  const rows = `rows = [{name: "Alpha", note: "first"}, {name: "Beta", note: "second"}, {name: "Gamma", note: "third"}]
$picked = "none"`

  it('a press on a ListRow from @Each runs the action of that row', async () => {
    const { page, errors } = await draw(`root = Card([List(@Each(rows, "r", ListRow(r.name, r.note, Action([@Set($picked, r.name)])))), Text("Picked " + $picked)])
${rows}`)
    expect(errors).toEqual([])
    const row = (name) => [...page.querySelectorAll('[data-brne=list-row-button]')].find((button) => button.textContent.startsWith(name))
    for (const name of ['Beta', 'Gamma', 'Alpha']) {
      await press(row(name))
      expect(page.textContent).toContain(`Picked ${name}`)
    }
  })

  it('stands as an <li> in the <ul> of a List, with its note, its leading, its trailing, and selected', async () => {
    const { page, errors } = await draw(`root = Card([List([ListRow("Inbox", "3 new", null, Badge("3"), Icon("inbox"), true), ListRow("Sent", null, null, "12"), Text("Not a row")]), ListRow("Alone")])
${rows}`)
    await until(() => page.querySelector('svg[data-icon=inbox]'))
    expect(errors).toEqual([])
    const [list, alone] = page.querySelectorAll('ul')
    expect([...list.children].map((item) => [item.tagName, item.getAttribute('data-brne')])).toEqual([['LI', 'list-row'], ['LI', 'list-row'], ['LI', null]])
    const [inbox, sent] = list.children
    expect(inbox.textContent).toBe('Inbox3 new3')
    expect(inbox.querySelector('[data-brne=list-row-leading] svg[data-icon=inbox]')).not.toBeNull()
    expect(inbox.querySelector('[data-brne=list-row-trailing] [data-slot=badge]')?.textContent).toBe('3')
    expect(inbox.getAttribute('aria-current')).toBe('true')
    expect([sent.querySelector('[data-brne=list-row-trailing]')?.textContent, sent.getAttribute('aria-current'), sent.querySelector('button')]).toEqual(['12', null, null])
    // A ListRow out of a List is a list of one row.
    expect([...alone.children].map((item) => item.textContent)).toEqual(['Alone'])
  })
})

describe('the new arguments of the old entries', () => {
  it('Stat: unit, change, tone, and size', async () => {
    const { page, errors } = await draw('root = Card([Stat("Weight", 72, "since May", "kg", "-2", "success", "hero")])')
    expect(errors).toEqual([])
    expect(page.querySelector('[data-brne=stat-value]')?.className).toContain('text-6xl')
    expect(page.querySelector('[data-brne=stat-unit]')?.textContent).toBe('kg')
    const change = page.querySelector('[data-brne=stat-change]')
    expect([change?.textContent, change?.className.includes('text-success')]).toEqual(['-2', true])
    expect(page.querySelector('[data-brne=stat]')?.textContent).toBe('Weight72kg-2 since May')
  })

  it('Empty: an icon, and one Button that runs its action', async () => {
    const { page, errors } = await draw(`root = Card([Empty("No notes", "Write one.", "notebook", Button("New note", Action([@Set($made, "yes")]))), Text("Made " + $made)])
$made = "no"`)
    const empty = page.querySelector('[data-brne=empty]')
    await until(() => empty.querySelector('[aria-hidden=true] svg[data-icon=notebook]'))
    expect(errors).toEqual([])
    await press(buttonNamed(empty, 'New note'))
    expect(page.textContent).toContain('Made yes')
  })

  it('Badge: the variants info, success, and warning', async () => {
    const { page, errors } = await draw('root = Card([Row([Badge("i", "info"), Badge("s", "success"), Badge("w", "warning")])])')
    expect(errors).toEqual([])
    expect([...page.querySelectorAll('[data-slot=badge]')].map((badge) => [badge.dataset.variant, badge.className.includes(`text-${badge.dataset.variant}`)])).toEqual([['info', true], ['success', true], ['warning', true]])
  })

  it('Table: a Node in a cell, next to values', async () => {
    const { page, errors } = await draw('root = Card([Table([Col("Name"), Col("State"), Col("Runs", "number")], [["Ada", Badge("Ready", "success"), 3], ["Grace", "Away", 0]])])')
    expect(errors).toEqual([])
    const cells = [...page.querySelectorAll('tbody tr')].map((row) => [...row.querySelectorAll('td')])
    expect(cells[0][1].querySelector('[data-slot=badge][data-variant=success]')?.textContent).toBe('Ready')
    expect(cells.map((row) => row.map((cell) => cell.textContent))).toEqual([['Ada', 'Ready', '3'], ['Grace', 'Away', '0']])
  })
})

/** A host that keeps the arguments of each call, and refuses the tool `refuse`. A Query of the tool `state` gets `state`. */
function host(state = {}) {
  const calls = []
  return {
    calls,
    callTool: ({ name: tool, arguments: args }) => {
      calls.push([tool, args])
      return tool === 'refuse' ? Promise.reject(new Error('refused')) : Promise.resolve({ content: [], structuredContent: state })
    },
  }
}

/** Types a text into a field the way a person does, so React sees the change. */
async function type(field, text) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set
  await act(async () => {
    setter.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('the controls of programs.controls', () => {
  it('Button: an icon before the label', async () => {
    const { page, errors } = await draw('root = Card([Button("Remind me", null, "outline", null, "bell")])')
    const bell = await until(() => page.querySelector('button[data-brne=button] svg[data-icon=bell]'))
    expect(errors).toEqual([])
    expect(bell.closest('button').textContent).toBe('Remind me')
  })

  it('Button with confirm: the first press asks, and only the second press runs the action', async () => {
    const { page, errors } = await draw('root = Card([Button("Delete", Action([@Set($gone, "yes")]), "ghost", null, "trash-2", true), Text("Gone " + $gone)])')
    const button = await until(() => page.querySelector('button[data-brne=confirm-button]'))
    expect(errors).toEqual([])
    await press(button)
    expect(button.textContent).toContain('Delete?')
    expect(page.textContent).not.toContain('Gone yes')
    // A second press within half a second is part of a double-click, so the test waits past it.
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 600) }) })
    await press(button)
    expect(page.textContent).toContain('Gone yes')
  })

  it('Button with copy: a press copies the text, and the button says so', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const { page, errors } = await draw('root = Card([Button("Copy link", null, null, null, null, null, "https://example.com/a")])')
    const button = await until(() => page.querySelector('button[data-brne=copy-button]'))
    expect(errors).toEqual([])
    await press(button)
    expect(writeText).toHaveBeenCalledWith('https://example.com/a')
    await until(() => (button.textContent.includes('Copied') ? button : undefined))
  })

  it('ChipGroup with a $variable: each press turns a chip on or off', async () => {
    const { page, errors } = await draw('$tags = ["Bug"]\nroot = Card([ChipGroup("Tags", ["Bug", "Idea", "Docs"], $tags), Text("On: " + @Count($tags))])')
    const chips = await until(() => { const found = page.querySelectorAll('[data-brne=chip]'); return found.length === 3 ? [...found] : undefined })
    expect(errors).toEqual([])
    expect(chips.map((chip) => chip.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false'])
    await press(chips[2])
    expect(chips.map((chip) => chip.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'true'])
    expect(page.textContent).toContain('On: 2')
  })

  it('ChipGroup with a Query field and a choice: the Mutation gets the new value', async () => {
    const provider = host({ tags: ['Idea'] })
    const { page, errors } = await draw(`s = Query("state", {}, {tags: []})
save = Mutation("setTags", {tags: $picked})
root = Card([ChipGroup("Tags", ["Bug", "Idea"], s.tags, Action([@Run(save)]), $picked)])`, provider)
    const chips = await until(() => { const found = page.querySelectorAll('[data-brne=chip][aria-pressed=true]'); return found.length === 1 ? [...page.querySelectorAll('[data-brne=chip]')] : undefined })
    expect(errors).toEqual([])
    await press(chips[0])
    await vi.waitFor(() => { expect(provider.calls.filter(([tool]) => tool === 'setTags')).toEqual([['setTags', { tags: ['Bug', 'Idea'] }]]) })
  })

  it('Composer: a send that ends well empties the box, and the Mutation gets the text', async () => {
    const provider = host()
    const { page, errors } = await draw(`$draft = ""
post = Mutation("post", {text: $draft})
root = Card([Composer("Message", $draft, Action([@Run(post)]), "Write a message")])`, provider)
    const box = await until(() => page.querySelector('[data-brne=composer] textarea'))
    expect(errors).toEqual([])
    await type(box, 'Hello there')
    await press(page.querySelector('button[data-brne=composer-send]'))
    await vi.waitFor(() => { expect(box.value).toBe('') })
    expect(provider.calls.filter(([tool]) => tool === 'post')).toEqual([['post', { text: 'Hello there' }]])
    expect(page.querySelector('[data-brne=composer-problem]')).toBeNull()
  })

  it('Composer: after a refusal the text stays, and the box says that it was not sent', async () => {
    const { page, errors } = await draw(`$draft = ""
post = Mutation("refuse", {text: $draft})
root = Card([Composer("Message", $draft, Action([@Run(post)]))])`, host())
    const box = await until(() => page.querySelector('[data-brne=composer] textarea'))
    expect(errors).toEqual([])
    await type(box, 'Keep me')
    await press(page.querySelector('button[data-brne=composer-send]'))
    const problem = await until(() => page.querySelector('[data-brne=composer-problem]'))
    expect(problem.textContent).toBe('The text was not sent.')
    expect(box.value).toBe('Keep me')
  })

  it('Heatmap: a cell for each value in a shade of its size, a dashed cell with no value, and the words of each cell', async () => {
    const { page, errors } = await draw('root = Card([Heatmap("Commits by day", ["Mon", "Tue"], ["9", "10", "11"], [[0, 2, 4], [1, null, 4]], "commits")])')
    expect(errors).toEqual([])
    const map = page.querySelector('[data-brne=heatmap]')
    expect(map.querySelector('caption').textContent).toBe('Commits by day')
    const cells = [...map.querySelectorAll('[data-brne=heatmap-cell]')]
    expect(cells.map((cell) => cell.getAttribute('title'))).toEqual([
      'Mon, 9: 0 commits', 'Mon, 10: 2 commits', 'Mon, 11: 4 commits', 'Tue, 9: 1 commits', 'Tue, 10: no value', 'Tue, 11: 4 commits'])
    expect(cells[0].style.backgroundColor).toContain('12%')
    expect(cells[2].style.backgroundColor).toContain('100%')
    expect(cells[4].style.backgroundColor).toBe('')
    expect(map.querySelector('[data-brne=heatmap-key]').textContent).toBe('04 commits')
  })
})

it('a text in the place of a Node is a program error, and draws nothing', async () => {
  const { page, errors } = await draw('root = Card([List([ListRow("a", null, null, null, "loose")]), Message("m", "t", null, ["loose"]), Empty("e", null, null, "loose")])')
  await until(() => page.querySelector('article[data-brne=message]'))
  expect(errors.map(({ code, component, path }) => [code, component, path]).sort()).toEqual(
    [['Empty', '/button'], ['ListRow', '/leading'], ['Message', '/actions/0']].map((one) => ['type-mismatch', ...one]))
  expect(page.textContent).not.toContain('loose')
})

describe('the icon data', () => {
  const folder = mkdtempSync(join(tmpdir(), 'berberine-icons-'))
  afterAll(() => { rmSync(folder, { recursive: true, force: true }) })

  it('in git is what scripts/icons.ts writes from lucide-react', () => {
    const file = join(folder, 'icon-data.json')
    const tsx = createRequire(join(SHELL, 'package.json')).resolve('tsx/cli')
    execFileSync(process.execPath, [tsx, join(SHELL, 'scripts', 'icons.ts'), '--out', file], { cwd: SHELL, encoding: 'utf8', stdio: 'pipe' })
    expect(readFileSync(file, 'utf8') === readFileSync(join(SHELL, 'src', 'program', 'icon-data.json'), 'utf8')).toBe(true)
  }, 60_000)

  it('has each name of window.icon, and each name gives shapes', () => {
    expect(Object.keys(icons).sort()).toEqual([...iconNames].sort())
    for (const name of iconNames) {
      const found = icons[name]
      expect(Array.isArray(typeof found === 'string' ? icons[found] : found), name).toBe(true)
    }
  })
})
