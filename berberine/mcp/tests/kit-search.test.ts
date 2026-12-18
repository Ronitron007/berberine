// The search of the kit (spec `kit_matching`, S6, S7, S9) on a fixture catalog of the 49 parts. Unit 2 runs the same
// cases on the real dist/parts.json. Run: corepack pnpm exec vitest run --root berberine/mcp
import { describe, expect, it } from 'vitest'
import { matchBrief, matchProgramNeeds } from '../src/kit-search.ts'
import type { PartsCatalog } from '../src/kit-types.ts'
import { NO_KIT_NEED, S7_CASES } from './kit-cases.ts'

/** name, exports, purpose, match words, program signature ('' for none: or later:). */
const ROWS: Array<[string, string, string, string, string]> = [
  ['alert', 'Alert, AlertDescription, AlertTitle', 'A short message in a box, such as an error with its reason.', 'error box, warning message, alert banner', 'Alert(title, description?)'],
  ['avatar', 'Avatar', 'A small square mark for a person or a model: a picture, an icon, or the initials.', 'user picture, profile image, initials', ''],
  ['badge', 'Badge', 'A small label with a tone, such as \'Draft\' or \'Failed\'.', 'tag, label pill, status label', 'Badge(text, tone?)'],
  ['button', 'Button', 'A button for one action.', 'action button, click button, submit', 'Button(label, action?, variant?)'],
  ['card', 'Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle', 'A box with a title, a body, and a bottom, that groups parts which belong together.', 'panel, box, section container', ''],
  ['chart', 'ChartContainer, ChartLegend, ChartLegendContent, ChartStyle, ChartTooltip, ChartTooltipContent', 'The frame of a chart that you draw with the kit extra `recharts`; with no extra, use BarChart or LineChart of the program.', 'graph, plot, bar chart, line chart', ''],
  ['checkbox', 'Checkbox', 'A box to tick, such as for one item of a list.', 'tick box, check mark, done toggle', 'Checkbox(label, checked?)'],
  ['chip-group', 'ChipGroup', 'A few short choices as chips, with none, one, or many on, such as filters.', 'filter chips, choice chips, tag filter', ''],
  ['clamped-text', 'ClampedText', 'The first lines of a long text, with a button that shows the rest.', 'read more, show more text, truncated text', ''],
  ['closable-tabs', 'ClosableTabs', 'The open files of an editor, as a row of tabs that a person can close, add, rename, and move.', 'file tabs, editor tabs, rename tab, close tab', ''],
  ['code-editor', 'CodeEditor', 'Code with line numbers and colours.', 'code editor, source code, syntax highlight, line numbers', ''],
  ['collapsible', 'Collapsible', 'A heading that opens and closes one part of the page.', 'accordion, expand collapse, disclosure', ''],
  ['combobox', 'Combobox', 'A field that finds one option of a long list as a person types.', 'autocomplete, search select, typeahead', 'Combobox(label, options)'],
  ['composer', 'Composer', 'A box to write and send a message, such as at the bottom of a chat.', 'chat input, message box, send message', ''],
  ['confirm-button', 'ConfirmButton', 'A button that asks one time before it acts, such as to delete.', 'confirmation button, confirm delete, are you sure', ''],
  ['copy-button', 'CopyButton', 'A button that copies a text, and shows that it did.', 'copy to clipboard, copy text', ''],
  ['date-picker', 'DatePicker', 'A field with a calendar, for one date or a range.', 'date picker, calendar, date range', ''],
  ['dialog', 'Dialog', 'A button that opens a box over the page, such as for details or help.', 'modal, popup window, overlay', 'Dialog(trigger, title, body)'],
  ['empty', 'Empty', 'What a page or a list shows when there is nothing, with a hint and an action.', 'empty state, nothing here, no items', 'Empty(title, hint?)'],
  ['icons', '', 'Each icon of Lucide, by its name, such as Trash2 or Plus.', 'icon, lucide icon, symbol', ''],
  ['input', 'Input', 'A text field of one line.', 'text field, text box, single line input', 'Input(label, value?)'],
  ['key-value', 'KeyValue', 'Facts about one thing.', 'properties, details list, facts', ''],
  ['list', 'List, ListRow', 'A list of items of one kind.', 'item list, rows of items, task list', ''],
  ['message', 'Message', 'One post in a chat or a thread, of a person or a model.', 'chat message, chat bubble, post', ''],
  ['number-input', 'NumberInput', 'A field for one exact number, with buttons that go one step up and down.', 'number field, stepper, quantity', ''],
  ['page', 'Page', 'Fills the window: a top and a bottom that stay, and a middle that scrolls.', 'layout, app shell, scroll area', ''],
  ['player-bar', 'PlayerBar', 'Play, skip, scrub, time, and speed for a sound or an animation that the page plays.', 'audio scrubber, media player, play pause bar, playback', ''],
  ['popover', 'Popover', 'A button that opens a small box beside it, such as for options or help.', 'dropdown panel, popup options', 'Popover(trigger, body)'],
  ['prev-next', 'PrevNext', 'Buttons to the one before and the one after, such as for days or chess moves.', 'previous next, pager, step through', ''],
  ['progress', 'Progress', 'A bar that shows how much is done.', 'progress bar, loading bar, percent done', 'Progress(value)'],
  ['segmented-control', 'SegmentedControl', 'Two to five short options in one bar, with one always on, such as a view.', 'segmented control, view switch, option bar', ''],
  ['select', 'Select', 'A button that opens a list of options, for one choice.', 'dropdown, pick one option, choose from list', 'Select(label, options)'],
  ['separator', 'Separator', 'A thin line between two parts.', 'divider, rule line', 'Separator()'],
  ['skeleton', 'Skeleton, SkeletonShape', 'Shows the layout before its data is there.', 'loading placeholder, shimmer', ''],
  ['slider', 'Slider', 'A thumb on a track, to choose a number by its place and not by its exact value.', 'range slider, volume, drag value', 'Slider(label, value, min?, max?)'],
  ['split-view', 'SplitView', 'A main area with a side at its right, such as a history, that lies over the main area in a narrow window.', 'side panel, sidebar, two panes', ''],
  ['stage', 'Stage', 'A box for a canvas or an svg, with room for tools and hints in its corners.', 'canvas area, drawing board, svg area', ''],
  ['stat', 'Stat', 'One key number with its label, its unit, and how it changed.', 'key number, metric, kpi', 'Stat(label, value, unit?, change?)'],
  ['status-card', 'StatusCard', 'One item of a feed or a board, such as a task, a post, or a ticket, with its state as a word in a coloured pill.', 'status card, post card, item card, task card, ticket card, handoff card, kanban card, feed item, card for each item, card for each post, container, enclosure', 'later: programs.frame'],
  ['status-dot', 'StatusDot', 'A small dot that tells a state with its colour, beside a label.', 'status indicator, colored dot, online dot', ''],
  ['status-line', 'StatusLine', 'One quiet line that tells the state of the page, such as \'Saved\'.', 'saved indicator, quiet status, state line', ''],
  ['switch', 'Switch', 'A switch for a setting that acts at once.', 'on off toggle, setting switch', ''],
  ['table', 'Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow', 'Rows and columns of values, with a head.', 'data table, grid, rows and columns', 'Table(columns, rows)'],
  ['tabs', 'Tabs, TabsContent, TabsList, TabsTrigger', 'A few views of one page, with a tab for each.', 'tab views, tab bar', ''],
  ['text', 'Text', 'Text or a heading in a few fixed sizes.', 'heading, paragraph, typography', ''],
  ['textarea', 'Textarea', 'A text field of more lines, with its label, a help text, and an error.', 'multi line text, long text field, notes field', ''],
  ['time-text', 'TimeText', 'A moment, an age, or a countdown that keeps itself right, such as \'5 min ago\'.', 'relative time, time ago, countdown', ''],
  ['toggle', 'Toggle', 'A button that stays pressed, such as for a pin or bold text.', 'pressed button, pin, bold toggle', ''],
  ['toolbar', 'Toolbar, ToolbarSeparator', 'A row of small buttons that belong together, with one Tab stop.', 'tool row, icon toolbar, formatting bar', ''],
  ['tooltip', 'Tooltip', 'A few words on a control on hover and on focus, such as the name of an icon button.', 'hover hint, tip, label on hover', ''],
]

/** About the size of the types of a real part (1,159 characters on average). */
const typesOf = (name: string) => `export declare function ${name}(props: Props): JSX.Element;\n`.padEnd(1159, '/')

function catalog(rows = ROWS): PartsCatalog {
  const meta: PartsCatalog['meta'] = {}
  const parts: PartsCatalog['parts'] = {}
  for (const [name, exports, purpose, words, signature] of rows) {
    const program = signature === '' ? [] : [{ entry: signature.slice(0, signature.indexOf('(')), signature }]
    meta[name] = { name, exports: exports === '' ? [] : exports.split(', '), purpose, matchWords: words.split(', '), rules: [], matchNone: 'fixture', program }
    parts[name] = typesOf(name)
  }
  return { index: rows.map(([name]) => `- ${name}.tsx`).join('\n'), parts, meta }
}

const NO_PART = 'no part fits, make your own'
const bestOf = (need: string, list = catalog()) => matchBrief({ summary: 'A widget.', needs: [need] }, list).results[0]

describe('matchBrief', () => {
  it.each(S7_CASES)('ranks %s first as %s (S7)', (need, part) => {
    expect(bestOf(need)?.best?.part).toBe(part)
  })

  it('gives no part for a need outside the kit (S7)', () => {
    const result = bestOf(NO_KIT_NEED)
    expect(result?.best).toBeUndefined()
    expect(result?.alternatives).toEqual([])
    expect(result?.note).toBe(NO_PART)
  })

  it('sends the types of each best part one time, and none of the other matches (S7 size)', () => {
    const list = catalog()
    const needs = ['code editor', 'source code with line numbers', 'date picker', 'audio scrubber', 'a key number']
    const answer = matchBrief({ summary: 'A dev dashboard.', needs }, list)
    const best = [...new Set(answer.results.map((one) => one.best?.importPath))]
    expect(best).toEqual(['@berberine/shell/ui/code-editor.tsx', '@berberine/shell/ui/date-picker.tsx', '@berberine/shell/ui/player-bar.tsx', '@berberine/shell/ui/stat.tsx'])
    expect(Object.keys(answer.sharedProps).sort()).toEqual([...best].sort())
    for (const path of best) expect(answer.sharedProps[path ?? '']).toBe(list.parts[path?.slice(20, -4) ?? ''])
    for (const one of answer.results) {
      expect(Object.keys(one.best ?? {}).sort()).toEqual(['importPath', 'part', 'purpose', 'score'])
      for (const other of one.alternatives) expect(Object.keys(other).sort()).toEqual(['importPath', 'part', 'purpose'])
    }
    expect(JSON.stringify(answer).length).toBeLessThan(best.length * 1159 + 3000)
  })

  it('finds a new part with no change of the search (S9)', () => {
    const rows: typeof ROWS = [...ROWS, ['foo', 'Foo', 'A gauge of the fuel of a ship.', 'fuel gauge, tank level', '']]
    expect(bestOf('fuel gauge', catalog(rows))?.best?.part).toBe('foo')
  })
})

describe('matchProgramNeeds', () => {
  it('gives the entry and its arguments for a program (S6)', () => {
    const [result] = matchProgramNeeds(['a key number'], catalog())
    expect(result?.matches[0]).toMatchObject({ part: 'stat', entry: 'Stat', signature: 'Stat(label, value, unit?, change?)' })
  })

  it('never gives a part with no entry', () => {
    const list = catalog()
    const results = matchProgramNeeds(['date picker', 'code editor', 'audio scrubber', 'a button for one action'], list)
    for (const one of results) for (const match of one.matches) expect(list.meta[match.part]?.program.length).toBeGreaterThan(0)
    expect(results[0]?.matches).toEqual([])
    expect(results[0]?.note).toBe(NO_PART)
    expect(results[3]?.matches[0]?.entry).toBe('Button')
  })
})
