#!/usr/bin/env node
/**
 * The page check of `@berberine/shell/slot` (composable slot, unit slot.page, the row Gate). It runs the page gates of
 * @berberine/mcp with no host on one page that imports the slot as the page of an agent does: `useSlotPorts`,
 * `SlotFrame`, `PortsContext`, `usePort`, `KnobView`, and `isSlotData`, with the types `SlotData` and `Ports`.
 * 1. The page passes each gate with no warning: the files, the types, and the build. The import fence and the output
 *    fence find nothing, so `@berberine/shell/slot` is an allowed import (`ALLOWED` of `page-gate.ts`).
 * 2. The built stylesheet holds the classes of the slot (`slot.css`), so a page gets the look of the controls.
 * The render check only says yes: it needs Electron, and the unit `slot.widgets` runs it on the real widgets.
 * Needs `corepack pnpm run build:artifacts` first. It starts no host and no app, and writes only in a new folder in
 * $TMPDIR, which it removes when each check passes.
 */
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { appKit, gateTools } from './fixtures/page-gates.mjs'
import { PAGE_CATALOG, writePageWidget } from './fixtures/page-widget.mjs'

const REPO = fileURLToPath(new URL('../', import.meta.url))
const SLUG = 'slot-page'
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'berberine-slot-page-')))
const results = []

/** The library of the page: a fixed knob and the slot, both on the ports of `useSlotPorts`. */
const LIBRARY = `import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'
import { isSlotData, KnobView, PortsContext, SlotFrame, usePort, useSlotPorts, type Ports, type SlotData } from '@berberine/shell/slot'

function Readout() {
  const cutoff = usePort('cutoff')
  return <output className="text-xs">{typeof cutoff === 'number' ? cutoff.toFixed(0) : '-'}</output>
}

function Rack({ data }: { data: SlotData }) {
  const ports: Ports = useSlotPorts(data)
  return (
    <PortsContext.Provider value={ports}>
      <KnobView port="cutoff" label="Cutoff" />
      <Readout />
      <SlotFrame data={data} id="main" hint="Ask for a sound. The controls for it come here." />
    </PortsContext.Provider>
  )
}

const Studio = defineComponent({
  name: 'Studio',
  description: 'The whole studio. data: the query get.',
  props: z.object({ data: z.any() }),
  component: ({ props }) => (isSlotData(props.data) ? <Rack data={props.data} /> : <div className="brne-skeleton" />),
})

export const pageLibrary = widgetLibrary.extend({ components: { add: [{ component: Studio, slots: ['Card.children'] }] } })
`

/** One finding of the check: its name, and the detail of a failure. */
function report(name, passed, detail = '') {
  results.push(passed)
  console.log(passed ? `PASS ${name}` : `FAIL ${name}: ${String(detail).slice(0, 3000)}`)
}

try {
  const { runPageGates } = await import(pathToFileURL(join(REPO, 'berberine/mcp/lib/index.js')).href)
  const bundle = writePageWidget(join(scratch, SLUG), SLUG, { 'page/library.tsx': LIBRARY })
  const request = { slug: SLUG, program: '', catalog: PAGE_CATALOG, answers: {} }
  const renderCheck = async () => ({ ok: true, diagnostics: [], warnings: [] })
  const folders = { stagingRoot: join(scratch, 'profile', '.page-staging'), slugDir: join(scratch, 'profile', SLUG) }
  const outcome = await runPageGates(bundle, request, gateTools(), renderCheck, folders, appKit())
  const findings = outcome.gates.flatMap((gate) => [...(gate.ok ? [] : [`${gate.gate} failed: ${gate.diagnostics.join('; ')}`]), ...gate.warnings.map((text) => `${gate.gate}: ${text}`)])
  report('a page that imports @berberine/shell/slot passes the page gates with no warning and no fence finding', findings.length === 0 && outcome.build !== undefined, JSON.stringify(findings))
  if (outcome.build !== undefined) {
    const built = join(folders.slugDir, outcome.build.name)
    const css = readdirSync(built, { recursive: true }).filter((file) => String(file).endsWith('.css')).map((file) => readFileSync(join(built, String(file)), 'utf8')).join('\n')
    const missing = ['.sl-frame', '.sl-knob', '.sl-onoff', '.sl-repair'].filter((name) => !css.includes(name))
    report('the built stylesheet holds the classes of the slot', missing.length === 0, `missing ${missing.join(', ')}`)
  }
} catch (error) {
  report('the check ran to its end', false, error instanceof Error ? error.stack ?? error.message : String(error))
}
const failures = results.filter((passed) => !passed).length
if (failures === 0) rmSync(scratch, { recursive: true, force: true })
console.log(failures === 0 ? 'slot-page: pass' : `slot-page: ${String(failures)} failed (work ${scratch})`)
process.exit(failures === 0 ? 0 : 1)
