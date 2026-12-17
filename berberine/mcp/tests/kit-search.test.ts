import { describe, expect, it } from 'vitest'
import { matchBrief, matchProgramNeeds } from '../src/kit-search.ts'
import type { PartMeta, PartsCatalog } from '../src/kit-types.ts'

function part(
  name: string,
  exports: string[],
  purpose: string,
  matchWords: string[],
  program: PartMeta['program'] = [],
): [string, PartMeta] {
  return [name, { name, exports, purpose, matchWords, rules: [], program }]
}

function makeFixtureCatalog(): PartsCatalog {
  const entries: Array<[string, PartMeta]> = [
    part('alert', ['Alert'], 'Highlights an error or warning banner.', ['error banner', 'warning alert', 'callout']),
    part('avatar', ['Avatar'], 'Shows a circular user photo or initials.', ['user icon', 'profile picture']),
    part('badge', ['Badge'], 'Small status pill or tag label.', ['pill', 'tag', 'chip label']),
    part('button', ['Button'], 'Clickable action button with variants.', ['action button', 'submit button', 'primary button']),
    part('card', ['Card'], 'Boxed container with header and body.', ['panel', 'surface box']),
    part('chart', ['Chart'], 'Renders bar, line, or area data charts.', ['graph', 'plot', 'bar chart', 'line chart']),
    part('checkbox', ['Checkbox'], 'Boolean checkmark box for lists and forms.', ['check box', 'tick box']),
    part('chip-group', ['ChipGroup'], 'Selectable multi-chip filter bar.', ['filter chips', 'tag selector']),
    part('clamped-text', ['ClampedText'], 'Truncates long text with line clamp.', ['ellipsis text', 'expandable text']),
    part('closable-tabs', ['ClosableTabs'], 'Closable, reorderable tabs with inline rename for files or documents.', ['file tabs with rename', 'closable tabs', 'editor tabs', 'document tabs']),
    part('code-editor', ['CodeEditor'], 'Syntax-highlighted editable code editor powered by CodeMirror.', ['code editor', 'source editor', 'syntax highlighted editor', 'codemirror']),
    part('collapsible', ['Collapsible'], 'Expandable disclosure panel with summary trigger.', ['accordion', 'disclosure', 'expand collapse']),
    part('combobox', ['Combobox'], 'Searchable autocomplete dropdown menu.', ['autocomplete', 'searchable select']),
    part('composer', ['Composer'], 'Multi-line message input form with send button.', ['chat box', 'message composer', 'reply form']),
    part('confirm-button', ['ConfirmButton'], 'Two-step confirmation button for destructive actions.', ['confirmation button', 'two step confirm', 'destructive confirm', 'delete confirm']),
    part('copy-button', ['CopyButton'], 'Button that copies text to the clipboard with feedback.', ['copy to clipboard', 'clipboard button']),
    part('date-picker', ['DatePicker'], 'Calendar input for picking a single date.', ['date picker', 'calendar input', 'date selector']),
    part('dialog', ['Dialog'], 'Modal dialog overlay with backdrop and Escape close.', ['modal', 'popup dialog']),
    part('empty', ['Empty'], 'Empty state message with optional action.', ['empty state', 'no items placeholder']),
    part('icons', ['Icons'], 'Lucide icon set exported for widget pages.', ['icon', 'svg icon']),
    part('input', ['Input'], 'Single-line text input field.', ['text field', 'text box', 'search input']),
    part('key-value', ['KeyValue'], 'Aligned key-value metadata rows.', ['metadata list', 'property pairs']),
    part('list', ['List'], 'Selectable list of rows with keyboard navigation.', ['item list', 'rows list']),
    part('message', ['Message'], 'Chat or comment message bubble with author metadata.', ['chat message', 'comment row']),
    part('number-input', ['NumberInput'], 'Numeric input with stepper and bounds.', ['numeric input', 'spinner input', 'counter field']),
    part('page', ['Page'], 'Page layout frame with sticky header and footer.', ['page layout', 'app shell']),
    part('player-bar', ['PlayerBar'], 'Media transport bar with play, pause, and audio scrubber timeline.', ['audio scrubber', 'media player', 'play pause bar', 'audio timeline', 'playback bar']),
    part('popover', ['Popover'], 'Anchored floating popover panel.', ['floating menu', 'anchored popup']),
    part('prev-next', ['PrevNext'], 'Previous and next pagination controls.', ['pager', 'pagination', 'step navigation']),
    part('progress', ['Progress'], 'Horizontal progress indicator bar.', ['progress bar', 'loading bar']),
    part('segmented-control', ['SegmentedControl'], 'Mutually exclusive pill button group.', ['segmented buttons', 'mode switcher', 'toggle group']),
    part('select', ['Select'], 'Dropdown menu for choosing one option.', ['dropdown', 'option menu', 'picker']),
    part('separator', ['Separator'], 'Thin horizontal or vertical divider rule.', ['divider', 'horizontal rule']),
    part('skeleton', ['Skeleton'], 'Animated loading placeholder block.', ['loading placeholder', 'shimmer']),
    part('slider', ['Slider'], 'Range slider control for continuous values.', ['range slider', 'volume slider']),
    part('split-view', ['SplitView'], 'Resizable two-pane split layout.', ['resizable panes', 'split pane']),
    part('stage', ['Stage'], 'Centered preview stage for media or canvas.', ['preview stage', 'viewer frame']),
    part('stat', ['Stat'], 'Shows one key metric number with label and optional change.', ['key number', 'kpi metric', 'summary stat'], [{ entry: 'Stat', signature: 'Stat(label, value, change?, changeTone?)' }]),
    part('status-dot', ['StatusDot'], 'Small colored status indicator dot.', ['indicator dot', 'online dot']),
    part('status-line', ['StatusLine'], 'One quiet live status line such as Saved.', ['status text', 'quiet status'], [{ entry: 'StatusLine', signature: 'StatusLine(text)' }]),
    part('switch', ['Switch'], 'On/off toggle switch.', ['toggle switch', 'boolean switch']),
    part('table', ['Table'], 'Structured data table with rows and columns.', ['data table', 'grid table']),
    part('tabs', ['Tabs'], 'Standard tabbed view switcher.', ['tab bar', 'tab panel']),
    part('text', ['Text'], 'Typography helper for headings and body text.', ['heading', 'body text']),
    part('textarea', ['Textarea'], 'Multi-line text input area.', ['multiline text', 'notes box']),
    part('time-text', ['TimeText'], 'Relative or formatted timestamp display.', ['relative time', 'timestamp']),
    part('toggle', ['Toggle'], 'Single pressed/unpressed toggle button.', ['toggle button', 'pressed button']),
    part('toolbar', ['Toolbar'], 'Horizontal strip of compact action buttons.', ['action bar', 'tool bar']),
    part('tooltip', ['Tooltip'], 'Hover and focus tooltip label.', ['hover tip', 'hint popup']),
  ]

  const meta = Object.fromEntries(entries)
  const parts = Object.fromEntries(
    entries.map(([name, info]) => [
      name,
      `export interface ${info.exports[0]}Props { /* ${name} props */ value?: string; onChange?: (v: string) => void; className?: string; ${'x'.repeat(900)} }\nexport declare function ${info.exports[0]}(props: ${info.exports[0]}Props): JSX.Element;`,
    ]),
  )
  const index = entries.map(([name, info]) => `- ${name}.tsx: ${info.exports.join(', ')}. ${info.purpose}`).join('\n')
  return { index, parts, meta }
}

describe('kit-search BM25 matcher', () => {
  const catalog = makeFixtureCatalog()

  it('ranks all 5 S7 fixed queries #1', () => {
    const cases: Array<[string, string]> = [
      ['file tabs with rename', 'closable-tabs'],
      ['audio scrubber', 'player-bar'],
      ['code editor', 'code-editor'],
      ['date picker', 'date-picker'],
      ['confirmation button', 'confirm-button'],
    ]
    const out = matchBrief({ summary: 'Media & code workspace', needs: cases.map(([q]) => q) }, catalog)
    expect(out.results).toHaveLength(cases.length)
    for (const [i, [query, expected]] of cases.entries()) {
      expect(out.results[i]?.need).toBe(query)
      expect(out.results[i]?.best?.part, `query "${query}"`).toBe(expected)
      expect(out.results[i]?.best?.importPath).toBe(`@berberine/shell/ui/${expected}.tsx`)
    }
  })

  it('returns 0 matches and explicit note for non-kit query', () => {
    const out = matchBrief({ summary: '3D shader sandbox', needs: ['3d webgl shader graph'] }, catalog)
    expect(out.results).toHaveLength(1)
    expect(out.results[0]?.best).toBeUndefined()
    expect(out.results[0]?.alternatives).toEqual([])
    expect(out.results[0]?.note).toBe('no part fits, make your own')
    expect(Object.keys(out.sharedProps)).toEqual([])
  })

  it('sends .d.ts props only once per unique #1 match (S7 size budget)', () => {
    const out = matchBrief({
      summary: 'Two audio bars and a date picker',
      needs: ['audio scrubber', 'media player bar', 'date picker', 'code editor', 'confirmation button'],
    }, catalog)
    // First two needs both hit player-bar -> 4 unique #1 parts in sharedProps, zero alternatives' props included.
    const uniqueBest = new Set(out.results.map((r) => r.best?.importPath).filter((x): x is string => x !== undefined))
    expect(uniqueBest.size).toBe(4)
    expect(Object.keys(out.sharedProps).sort()).toEqual([...uniqueBest].sort())
    for (const row of out.results) {
      expect(row.best?.props).toBeUndefined()
      for (const alt of row.alternatives) {
        expect('props' in alt).toBe(false)
      }
    }
    const serializedSize = JSON.stringify(out).length
    const legacyFiveLookupsSize = catalog.index.length + 5 * 1000
    expect(serializedSize).toBeLessThan(legacyFiveLookupsSize)
  })

  it('auto-discovers a newly added part in catalog.meta with zero code changes (S9)', () => {
    const extended: PartsCatalog = {
      ...catalog,
      parts: { ...catalog.parts, foo: 'export declare function Foo(): JSX.Element;' },
      meta: {
        ...catalog.meta,
        foo: {
          name: 'foo',
          exports: ['Foo'],
          purpose: 'Controls a quantum phase dial.',
          matchWords: ['quantum slider', 'phase dial'],
          rules: [],
          program: [],
        },
      },
    }
    const out = matchBrief({ summary: 'Lab panel', needs: ['quantum slider'] }, extended)
    expect(out.results[0]?.best?.part).toBe('foo')
    expect(extended.parts.foo).toBe(out.sharedProps['@berberine/shell/ui/foo.tsx'])
  })

  it('matches OpenUI @program entries and excludes none:/later: parts', () => {
    const out = matchProgramNeeds(['a key number', 'closable file tabs'], catalog)
    expect(out[0]?.matches[0]).toMatchObject({
      part: 'stat',
      entry: 'Stat',
      signature: 'Stat(label, value, change?, changeTone?)',
    })
    // closable-tabs has program: [] (none:/later:) so it must never appear as a program entry.
    expect(out[1]?.matches.some((m) => m.part === 'closable-tabs')).toBe(false)
    expect(out[1]?.matches).toEqual([])
    expect(out[1]?.note).toBe('no part fits, make your own')
  })
})
