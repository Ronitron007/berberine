#!/usr/bin/env node
/**
 * The page check of the widget kit components (docs/specs/kit-components.md). It runs the page gates of @berberine/mcp
 * with no host on one page that imports each component of `kit_components.base`, as the page of an agent does.
 * 1. The page passes each gate with no warning: the files, the types, the lint, and the build.
 * 2. The build holds the icon that the page imports, and not an icon that it does not import (`reuse.icons`).
 * Its render check only says yes: `berberine/storybook/check.mjs` draws the components in a browser.
 * Needs `corepack pnpm run build:artifacts` and `build:web` first. It starts no host and no app, and writes only in a
 * new folder in $TMPDIR, which it removes when each check passes.
 */
import { readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { LIBRARY, PAGE_CATALOG, writePageWidget } from './fixtures/page-widget.mjs'
import { appKit, gateTools } from './fixtures/page-gates.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SLUG = 'kit-parts'
const work = realpathSync(await mkdtemp(join(tmpdir(), 'berberine-kit-parts-')))
let failed = 0

function check(name, ok, detail = '') {
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || detail === '' ? '' : `: ${String(detail).slice(0, 3000)}`}`)
}

const PARTS = `import { useState } from 'react'
import { Button } from '@berberine/shell/ui/button.tsx'
import { ChipGroup } from '@berberine/shell/ui/chip-group.tsx'
import { Collapsible } from '@berberine/shell/ui/collapsible.tsx'
import { Trash2 } from '@berberine/shell/ui/icons.tsx'
import { SegmentedControl } from '@berberine/shell/ui/segmented-control.tsx'
import { Textarea } from '@berberine/shell/ui/textarea.tsx'
import { Toggle } from '@berberine/shell/ui/toggle.tsx'
import { Tooltip } from '@berberine/shell/ui/tooltip.tsx'

type View = 'list' | 'board'

export function Parts() {
  const [view, setView] = useState<View>('list')
  const [topics, setTopics] = useState<string[]>([])
  const [text, setText] = useState('')
  const [pinned, setPinned] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <SegmentedControl label="View" options={[{ value: 'list', label: 'List' }, { value: 'board', label: 'Board' }]} value={view} onValueChange={setView} />
      <ChipGroup label="Topics" options={[{ value: 'kit', label: 'Kit', count: 2 }]} value={topics} onValueChange={setTopics} />
      <Collapsible title="Write" note={view}>
        <Textarea label="Message" value={text} onValueChange={setText} onSubmit={() => { setText('') }} />
      </Collapsible>
      <Toggle label="Pin" pressed={pinned} onPressedChange={setPinned} />
      <Tooltip text="Delete" shortcut="mod+backspace"><Button size="icon"><Trash2 /></Button></Tooltip>
    </div>
  )
}
`

try {
  const { runPageGates } = await import(pathToFileURL(join(ROOT, 'berberine/mcp/lib/index.js')).href)
  const plain = `<p className="text-xs" data-brne="note">{props.text}</p>`
  if (!LIBRARY.includes(plain)) throw new Error('the Note of tools/fixtures/page-widget.mjs changed')
  const bundle = writePageWidget(join(work, 'bundle'), SLUG, {
    'page/parts.tsx': PARTS,
    'page/library.tsx': `import { Parts } from './parts.tsx'\n${LIBRARY.replace(plain, `<div data-brne="note">{props.text}<Parts /></div>`)}`,
  })
  const outcome = await runPageGates(
    bundle,
    { slug: SLUG, program: '', catalog: PAGE_CATALOG, answers: {} },
    gateTools(),
    () => Promise.resolve({ ok: true, diagnostics: [], warnings: [] }),
    { slugDir: join(work, 'profile', SLUG), stagingRoot: join(work, 'profile', '.page-staging') },
    appKit(),
  )
  const open = outcome.gates.filter((gate) => !gate.ok || (gate.warnings?.length ?? 0) > 0)
  check('a page with each component passes the page gates with no warning', open.length === 0 && outcome.build !== undefined, JSON.stringify(open))
  if (outcome.build !== undefined) {
    const built = join(work, 'profile', SLUG, outcome.build.name)
    const code = readdirSync(built, { recursive: true }).filter((file) => String(file).endsWith('.js')).map((file) => readFileSync(join(built, String(file)), 'utf8')).join('\n')
    check('the build holds the icon trash-2, and not the icon music', /["'`]trash-2["'`]/u.test(code) && !/["'`]music["'`]/u.test(code), `${String(code.length)} characters`)
  }
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack ?? error.message : String(error))
}
if (failed === 0) rmSync(work, { recursive: true, force: true })
console.log(failed === 0 ? 'kit-parts: pass' : `kit-parts: ${String(failed)} failed (work ${work})`)
process.exit(failed === 0 ? 0 : 1)
