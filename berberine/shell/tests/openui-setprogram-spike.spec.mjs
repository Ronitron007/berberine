/**
 * Empirical spike: OpenUI `setProgram`, form-element control, draft survival,
 * `mergeStatements` patching, error recovery, and dynamic `library.prompt()` sizing.
 *
 * Mounts the REAL `@openuidev/react-lang` `<Renderer.Root>` + `<Renderer.Content>`
 * and the REAL `widgetLibrary` (`shadcn-widgets@1`) with zero mocks on OpenUI.
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { performance } from 'node:perf_hooks'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  Renderer,
  createLibrary,
  defineComponent,
  mergeStatements,
} from '@openuidev/react-lang'
import { widgetLibrary } from '../src/library.tsx'

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

let mounted = null
afterEach(async () => {
  if (mounted === null) return
  await act(async () => { mounted.root.unmount() })
  mounted.container.remove()
  mounted = null
})

function mountOpenUI(initialProps) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  mounted = { root, container }
  let currentProps = { ...initialProps }

  const render = async (patch = {}) => {
    currentProps = { ...currentProps, ...patch }
    await act(async () => {
      root.render(
        h(
          Renderer.Root,
          { library: widgetLibrary, ...currentProps },
          h(Renderer.Content),
        ),
      )
      await Promise.resolve()
    })
  }

  return { container, render }
}

function setNativeInputValue(input, nextValue) {
  const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')
  proto.set.call(input, nextValue)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

const BASE_FORM_PROGRAM = [
  'root = Card([titleInput, saveBtn])',
  '$title = "Initial title"',
  'titleInput = Input("title", "Enter title", $title)',
  'saveBtn = Button("Save", @Run(save))',
  'save = Mutation("save", {title: $title})',
].join('\n')

describe('OpenUI setProgram empirical spike', () => {
  it('Exp 1A–1D: pristine update, dirty-field trap, initialState override, and onStateUpdate draft visibility', async () => {
    const calls = []
    const snapshots = []
    const toolProvider = {
      async callTool({ name, arguments: args }) {
        calls.push({ name, args })
        return { content: [], structuredContent: { ok: true } }
      },
    }

    const { container, render } = mountOpenUI({
      response: BASE_FORM_PROGRAM,
      toolProvider,
      onStateUpdate: (snap) => snapshots.push(structuredClone(snap)),
    })

    await render()
    const getInput = () => container.querySelector('input[name="title"]')
    const getSaveBtn = () => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Save')

    expect(getInput()?.value).toBe('Initial title')

    // 1A: Pristine $title updated via setProgram (patch)
    const prog1A = mergeStatements(BASE_FORM_PROGRAM, '$title = "Agent draft"')
    await render({ response: prog1A })
    expect(getInput()?.value).toBe('Agent draft')

    // Click Save -> verify mutation sends agent's value
    await act(async () => {
      getSaveBtn().click()
      await Promise.resolve()
    })
    expect(calls.at(-1)).toEqual({ name: 'save', args: { title: 'Agent draft' } })

    // 1D: User types without clicking Save -> onStateUpdate immediately captures unsaved draft
    await act(async () => {
      setNativeInputValue(getInput(), 'User unsaved draft')
      await Promise.resolve()
    })
    expect(getInput()?.value).toBe('User unsaved draft')
    expect(snapshots.length).toBeGreaterThan(0)
    expect(snapshots.at(-1)['$title']).toBe('User unsaved draft')

    // 1B: THE DIRTY-FIELD TRAP — Agent calls setProgram to change $title AFTER user edited it
    const prog1B = mergeStatements(prog1A, '$title = "Agent overwrite via setProgram"')
    await render({ response: prog1B })
    // Empirically prove OpenUI ignores defaults once field left pristine!
    const valueAfterSetProgramOnDirty = getInput()?.value
    console.log('[SPIKE Exp 1B] Value after setProgram on dirty field:', JSON.stringify(valueAfterSetProgramOnDirty))
    expect(valueAfterSetProgramOnDirty).toBe('User unsaved draft')

    // 1C: initialState override — DOES override even a dirty field!
    await render({ response: prog1B, initialState: { $title: 'Agent forced via initialState' } })
    const valueAfterInitialState = getInput()?.value
    console.log('[SPIKE Exp 1C] Value after initialState override:', JSON.stringify(valueAfterInitialState))
    expect(valueAfterInitialState).toBe('Agent forced via initialState')
  })

  it('Exp 2: user unsaved draft survives live setProgram UI morphing via mergeStatements', async () => {
    const { container, render } = mountOpenUI({
      response: BASE_FORM_PROGRAM,
      toolProvider: { async callTool() { return { content: [], structuredContent: {} } } },
    })
    await render()

    const input = container.querySelector('input[name="title"]')
    await act(async () => {
      setNativeInputValue(input, 'Keep my half-typed notes!')
      await Promise.resolve()
    })
    expect(container.querySelector('input[name="title"]')?.value).toBe('Keep my half-typed notes!')

    // Agent patches UI to add an Alert banner and a Stat without touching $title
    const morphed = mergeStatements(
      BASE_FORM_PROGRAM,
      [
        'notice = Alert("Agent live note", "Added without reinstall", "info")',
        'metric = Stat("Drafts", 1)',
        'root = Card([notice, metric, titleInput, saveBtn])',
      ].join('\n'),
    )
    await render({ response: morphed })

    expect(container.textContent).toContain('Agent live note')
    expect(container.textContent).toContain('Added without reinstall')
    expect(container.querySelector('input[name="title"]')?.value).toBe('Keep my half-typed notes!')
    console.log('[SPIKE Exp 2] Draft survived UI morph:', container.querySelector('input[name="title"]')?.value)
  })

  it('Exp 3: live setProgram patch latency (50 updates) + broken syntax error recovery', async () => {
    const errors = []
    const { container, render } = mountOpenUI({
      response: BASE_FORM_PROGRAM,
      toolProvider: { async callTool() { return { content: [], structuredContent: {} } } },
      onError: (errs) => { errors.push(errs) },
    })
    await render()

    // Measure 50 consecutive mergeStatements + React re-renders
    const times = []
    let prog = BASE_FORM_PROGRAM
    for (let i = 1; i <= 50; i += 1) {
      const t0 = performance.now()
      prog = mergeStatements(prog, `status = Badge("Step ${i}", "secondary")\nroot = Card([status, titleInput, saveBtn])`)
      await render({ response: prog })
      times.push(performance.now() - t0)
    }
    times.sort((a, b) => a - b)
    const p50 = Number(times[Math.floor(times.length * 0.5)].toFixed(2))
    const p95 = Number(times[Math.floor(times.length * 0.95)].toFixed(2))
    console.log(`[SPIKE Exp 3] 50 live patches -> p50=${p50}ms, p95=${p95}ms`)
    expect(container.textContent).toContain('Step 50')

    // Send broken OpenUI syntax -> onError reports cleanly without crashing React
    const brokenErrors = []
    await render({
      response: 'root = Card([DoesNotExist("oops")])',
      onError: (errs) => { brokenErrors.push(...errs) },
    })
    console.log('[SPIKE Exp 3] Broken program error count:', brokenErrors.length, brokenErrors.map((e) => `${e.source}:${e.code}`))
    expect(brokenErrors.length).toBeGreaterThan(0)

    // Recover with valid setProgram -> UI renders cleanly again
    await render({ response: prog })
    expect(container.textContent).toContain('Step 50')
  })

  it('Exp 4: dynamic library.prompt() sizing (8-part subset vs 24-part kit vs 96-part kit + custom extend)', () => {
    const words = (s) => s.trim().split(/\s+/).filter(Boolean).length

    // 4A: 24-part shipped widgetLibrary
    const t24 = performance.now()
    const p24 = widgetLibrary.prompt({ toolCalls: true, bindings: true })
    const ms24 = Number((performance.now() - t24).toFixed(2))

    // 4B: 8-part subset (typical single widget via Ask-First)
    const subsetNames = new Set(['Card', 'CardHeader', 'Row', 'Stat', 'Input', 'Select', 'Button', 'Alert'])
    const subsetComponents = Object.values(widgetLibrary.components).filter((c) => subsetNames.has(c.name))
    const t8 = performance.now()
    const subsetLib = createLibrary({ root: 'Card', components: subsetComponents })
    const p8 = subsetLib.prompt({ toolCalls: true, bindings: true })
    const ms8 = Number((performance.now() - t8).toFixed(2))

    // 4C: Custom widgetLibrary.extend(...)
    const CustomBoard = defineComponent({
      name: 'AnnotationBoard',
      description: 'Interactive drawing overlay positioned over source code lines.',
      props: z.object({ active: z.boolean(), lineHeight: z.number().optional() }),
      component: () => null,
    })
    const extLib = widgetLibrary.extend({
      components: { add: [{ component: CustomBoard, slots: ['Card.children'] }] },
    })
    const pExt = extLib.prompt({ toolCalls: true, bindings: true })
    expect(pExt).toContain('AnnotationBoard')
    expect(pExt).toContain('Interactive drawing overlay positioned over source code lines.')

    // 4D: Synthetic 96-part catalog (matching widget-kits-components.md count)
    const extra72 = Array.from({ length: 72 }, (_, i) => defineComponent({
      name: `KitPart${i + 1}`,
      description: `Standard kit component #${i + 1} with variant and optional label.`,
      props: z.object({ label: z.string(), value: z.string().optional(), variant: z.enum(['default', 'muted']).optional() }),
      component: () => null,
    }))
    const t96 = performance.now()
    const lib96 = widgetLibrary.extend({
      components: { add: extra72.map((component) => ({ component, slots: ['Card.children'] })) },
    })
    const p96 = lib96.prompt({ toolCalls: true, bindings: true })
    const ms96 = Number((performance.now() - t96).toFixed(2))

    const report = {
      subset8: { chars: p8.length, words: words(p8), estTokens: Math.round(p8.length / 4), genMs: ms8 },
      shipped24: { chars: p24.length, words: words(p24), estTokens: Math.round(p24.length / 4), genMs: ms24 },
      extended25: { chars: pExt.length, words: words(pExt), estTokens: Math.round(pExt.length / 4), includesCustom: pExt.includes('AnnotationBoard') },
      projected96: { chars: p96.length, words: words(p96), estTokens: Math.round(p96.length / 4), genMs: ms96 },
    }
    console.log('[SPIKE Exp 4] Dynamic prompt report:', JSON.stringify(report, null, 2))
    expect(report.subset8.chars).toBeLessThan(report.shipped24.chars)
    expect(report.shipped24.chars).toBeLessThan(report.projected96.chars)
  })
})
