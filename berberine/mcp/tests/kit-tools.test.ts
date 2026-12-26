import type { CallToolResult, StandardSchemaWithJSON } from '@modelcontextprotocol/server'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { InstallOutcome } from '../src/creation.ts'
import type { KitMatchingSetting } from '../src/kit-matching-settings.ts'
import { KitMetricsTracker } from '../src/kit-metrics.ts'
import { bindKitMatching, createKitAdmitter, registerKitTools, type ToolRegistry } from '../src/kit-tools.ts'
import { makeOutcome } from './install-outcome.ts'
import { DESIGN_GUIDE } from '../src/design-guide.ts'
import { createGuideText } from '../src/create-guide.ts'
import { partNames, shellFile } from '../src/library-guide.ts'
import { LISTEN_HINT, SLOT_HINT } from '../src/interact-guide.ts'

interface TestContext { mcpReq: { signal: AbortSignal } }
type KitDeps = Parameters<typeof registerKitTools<TestContext>>[1]

const VERSION_A: KitMatchingSetting = { file: '/tmp/s.json', set: true, askFirst: true, scanAtInstall: true }
const VERSION_B: KitMatchingSetting = { file: '/tmp/s.json', set: true, askFirst: false, scanAtInstall: true }
const ABSENT: KitMatchingSetting = { file: '/tmp/s.json', set: false, askFirst: undefined, scanAtInstall: undefined }
const NEEDS = ['file tabs with rename', 'audio scrubber', 'code editor', 'date picker', 'confirmation button']
const PARTS = ['closable-tabs', 'player-bar', 'code-editor', 'date-picker', 'confirm-button']
const OPENUI_MUTANT = process.env.GUIDE_MUTANT === '1'
const OPENUI_TEXT = ['@Run', 'Mutation(', '## Syntax Rules', 'OpenUI', 'ENTIRE response']
const WIDGET_TYPES = readFileSync(new URL('../widget/widget.d.ts', import.meta.url), 'utf8')
const LEAK = /\b(parts|brief|needs)\b/i

interface RegisteredTool {
  description: string
  inputSchema: StandardSchemaWithJSON
  handler: (input: unknown) => Promise<CallToolResult>
}

const roots: string[] = []
afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function bodyOf(result: CallToolResult): Record<string, unknown> {
  if (result.structuredContent !== undefined) return result.structuredContent
  const first = result.content[0]
  return first?.type === 'text' ? (JSON.parse(first.text) as Record<string, unknown>) : {}
}

function makeHarness(options?: {
  onInstall?: (dir: string) => Promise<InstallOutcome>
  onReload?: (slug: string) => Promise<InstallOutcome>
  onRead?: (setting: KitMatchingSetting) => Promise<KitMatchingSetting>
}) {
  const work = mkdtempSync(join(tmpdir(), 'kit-tools-'))
  roots.push(work)
  const widgetDir = join(work, 'demo')
  mkdirSync(join(widgetDir, 'page'), { recursive: true })
  writeFileSync(join(widgetDir, 'page', 'view.tsx'), 'export function View() {\n  return <button>Save</button>\n}\n')
  const metricsFile = join(work, 'metrics.jsonl')
  let now = 0
  const metrics = new KitMetricsTracker(metricsFile, () => now)

  const installerStub: ReturnType<KitDeps['creator']> = {
    install: options?.onInstall ?? (async () => makeOutcome('demo')),
    reload: options?.onReload ?? (async (slug: string) => makeOutcome(slug)),
    sourceFolder: async () => ({ from: 'folder' as const, folder: widgetDir, recorded: widgetDir }),
  }

  const lenient = (schema: z.ZodType): StandardSchemaWithJSON => {
    const standard = schema['~standard']
    return { '~standard': { ...standard, validate: (value: unknown) => ({ value }) } }
  }
  const fakeContext: TestContext = { mcpReq: { signal: new AbortController().signal } }
  const tool: KitDeps['tool'] = (schema, run, opts = {}) => async (input: unknown, _ctx: TestContext): Promise<CallToolResult> => {
    const parsed = schema.safeParse(input ?? {})
    if (!parsed.success) {
      const err = { ok: false, error: { code: 'invalid-args', message: z.prettifyError(parsed.error), nextStep: opts.invalidNextStep } }
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(err) }], structuredContent: err }
    }
    const out = await run(parsed.data, new AbortController().signal)
    return { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out }
  }

  const logger: KitDeps['logger'] = { warn: () => undefined }

  async function registerTools(): Promise<Record<string, RegisteredTool>> {
    const registered: Record<string, RegisteredTool> = {}
    const fakeMcp: ToolRegistry<TestContext> = {
      registerTool(name, meta, handler) {
        registered[name] = {
          description: meta.description,
          inputSchema: meta.inputSchema,
          handler: (input: unknown) => handler(input, fakeContext),
        }
      },
    }

    registerKitTools<TestContext>(fakeMcp, {
      tool,
      guarded: async (run) => {
        const out = await run()
        return { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out }
      },
      creator: () => installerStub,
      logFence: (o) => o,
      withNextStep: (o, nextStep) => ({ ...o, nextStep }),
      logger,
      lenient,
      agentId: 'agent-1',
      doer: { by: 'agent', agent: 'Agent', agentId: 'agent-1' },
      metrics,
      guideText: async (askFirst?: boolean) => `${createGuideText(WIDGET_TYPES, await partNames(), askFirst)}${OPENUI_MUTANT ? await shellFile('guide.md') : ''}`,
      windowGuide: '# window guide',
      memoryGuide: '# memory guide',
    })
    return registered
  }

  function toolsFor(setting: KitMatchingSetting): Promise<Record<string, RegisteredTool>> {
    return bindKitMatching(setting, registerTools)
  }

  let activeSetting: KitMatchingSetting = ABSENT
  const admit = createKitAdmitter(
    () => (options?.onRead ? options.onRead(activeSetting) : Promise.resolve(activeSetting)),
    metrics,
  )

  function call(setting: KitMatchingSetting, name: string, input: unknown): Promise<Record<string, unknown>> {
    activeSetting = setting
    return admit(async () => {
      const tools = await registerTools()
      const toolEntry = tools[name]
      if (toolEntry === undefined) throw new Error(`missing tool ${name}`)
      return bodyOf(await toolEntry.handler(input))
    })
  }

  return {
    widgetDir,
    metricsFile,
    metrics,
    setNow: (t: number) => { now = t },
    toolsFor,
    call,
  }
}

describe('listen_loop.hints in the answers of install and reload', () => {
  it('gives the listening hint and the Slot hint after an install and a reload', async () => {
    const h = makeHarness()
    for (const [name, args] of [['widget_install', { dir: h.widgetDir }], ['widget_reload', { slug: 'demo' }]] as const) {
      const answer = await h.call(ABSENT, name, args)
      expect(answer.nextStep).toEqual(expect.stringContaining(LISTEN_HINT))
      expect(answer.nextStep).toEqual(expect.stringContaining(SLOT_HINT))
    }
  })
})

describe('kit-tools Codex review fixes', () => {
  it('defaults absent kitMatching keys to Ask first and Scan at install on', async () => {
    const h = makeHarness()
    const missingBrief = await h.call(ABSENT, 'widget_template', { slug: 'kit-brief' })
    expect(missingBrief.files).toBeUndefined()
    expect((missingBrief.error as { code?: string })?.code).toBe('brief-required')

    const withBrief = await h.call(ABSENT, 'widget_template', { slug: 'kit-brief', brief: { summary: 'A board of today', needs: NEEDS } })
    expect(Array.isArray(withBrief.matches)).toBe(true)

    const installed = await h.call(ABSENT, 'widget_install', { dir: h.widgetDir })
    expect(installed.kitHints).toEqual([
      { found: '<button>', use: 'button.tsx', places: ['page/view.tsx:2:10'] },
    ])
    expect(typeof installed.kitHintsNote).toBe('string')
  })

  it('S7: Version A 5-need guide + brief response stays compact compared to 5 separate lookups', async () => {
    const h = makeHarness()
    let lookups = ''
    for (const part of PARTS) lookups += JSON.stringify(await h.call(VERSION_A, 'widget_guide', { mode: 'create', parts: [part] }))
    const namesGuide = await h.call(VERSION_A, 'widget_guide', { mode: 'create' })
    const briefAnswer = await h.call(VERSION_A, 'widget_template', { slug: 'kit-brief', brief: { summary: 'A board of today', needs: NEEDS } })
    expect(Array.isArray(briefAnswer.matches)).toBe(true)
    expect(JSON.stringify({ matches: briefAnswer.matches, sharedProps: briefAnswer.sharedProps }).length).toBeLessThan(lookups.length + JSON.stringify(namesGuide).length)
  })

  it('widget_template gives the recipe of image-upload when a need matches it, and none for other needs', async () => {
    const h = makeHarness()
    const template = (needs: string[]) => h.call(VERSION_A, 'widget_template', { slug: 'kit-brief', brief: { summary: 'A log of today', needs } })
    expect((await template(['attach a screenshot'])).recipes).toMatchObject([{ part: 'image-upload' }])
    expect(await template(NEEDS)).not.toHaveProperty('recipes')
  })

  it('S6: widget_template with empty brief {} returns brief-required and no files', async () => {
    const h = makeHarness()
    for (const args of [{ slug: 'x' }, { slug: 'x', brief: {} }, { slug: 'x', brief: { summary: 'ok' } }, { slug: 'x', brief: { summary: '  ', needs: ['  '] } }]) {
      const answer = await (await h.toolsFor(VERSION_A)).widget_template!.handler(args)
      const res = bodyOf(answer)
      expect([answer.isError, res.files]).toEqual([true, undefined])
      expect((res.error as { code?: string; nextStep?: string })?.code).toBe('brief-required')
      expect((res.error as { nextStep?: string })?.nextStep).toContain('summary')
    }
  })

  it('S1: install and reload attach grouped kitHints and kitHintsNote outside warnings', async () => {
    const h = makeHarness()
    for (const [toolName, args] of [['widget_install', { dir: h.widgetDir }], ['widget_reload', { slug: 'demo' }]] as const) {
      const res = await h.call(VERSION_A, toolName, args)
      expect(res.kitHints).toEqual([
        { found: '<button>', use: 'button.tsx', places: ['page/view.tsx:2:10'] },
      ])
      expect(typeof res.kitHintsNote).toBe('string')
      expect(String(res.kitHintsNote).toLowerCase()).toContain('custom')
      expect(res.warnings).toEqual([])
    }
  })

  it('S11 late_result: held Version A install completing after B switch does not wipe B metrics', async () => {
    let signalInstallEntered!: () => void
    const installEntered = new Promise<void>((resolve) => { signalInstallEntered = resolve })
    let releaseInstall!: () => void
    const h = makeHarness({
      onInstall: () => {
        signalInstallEntered()
        return new Promise<InstallOutcome>((resolve) => {
          releaseInstall = () => resolve(makeOutcome('demo'))
        })
      },
    })
    h.setNow(0)
    await h.call(VERSION_A, 'widget_guide', { mode: 'create' })
    const heldInstall = h.call(VERSION_A, 'widget_install', { dir: h.widgetDir })
    await installEntered
    h.setNow(80)
    await h.call(VERSION_B, 'widget_guide', { mode: 'create' })
    h.setNow(90)
    releaseInstall()
    await heldInstall
    h.setNow(150)
    await h.call(VERSION_B, 'widget_reload', { slug: 'demo' })

    const rows = readFileSync(h.metricsFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ action: 'install', switches: { askFirst: true, scanAtInstall: true }, elapsedMs: 90, attempts: 1 })
    expect(rows[1]).toMatchObject({ action: 'reload', switches: { askFirst: false, scanAtInstall: true }, elapsedMs: 70, attempts: 1 })
  })

  it('S8: Version B has zero parts/brief/needs leaks in tools metadata and guides', async () => {
    const h = makeHarness()
    const tools = await h.toolsFor(VERSION_B)
    const guideSchemaJson = tools.widget_guide?.inputSchema['~standard'].jsonSchema.input({ target: 'draft-2020-12' })
    const libSchemaJson = tools.widget_template?.inputSchema['~standard'].jsonSchema.input({ target: 'draft-2020-12' })
    expect(JSON.stringify({ desc: tools.widget_guide?.description, schema: guideSchemaJson })).not.toMatch(LEAK)
    expect(JSON.stringify({ desc: tools.widget_template?.description, schema: libSchemaJson })).not.toMatch(LEAK)

    const createGuide = await h.call(VERSION_B, 'widget_guide', { mode: 'create' })
    expect(String(createGuide.guide)).not.toMatch(LEAK)
  })

  it('gives the design rules with the create guide in each version, and not with the props of named parts', async () => {
    const h = makeHarness()
    for (const version of [VERSION_A, VERSION_B, ABSENT]) {
      expect((await h.call(version, 'widget_guide', { mode: 'create' })).design).toBe(DESIGN_GUIDE)
      for (const mode of ['interact', 'window']) expect(await h.call(version, 'widget_guide', { mode })).not.toHaveProperty('design')
    }
    for (const [args, design] of [[{ needs: ['a key number'] }, DESIGN_GUIDE], [{ parts: ['stat'] }, undefined]] as const) expect((await h.call(VERSION_A, 'widget_guide', { mode: 'create', ...args })).design).toBe(design)
  })

  describe('one way to make a widget', () => {
    it('the tools and the modes have no second way', async () => {
      const h = makeHarness()
      for (const setting of [VERSION_A, VERSION_B, ABSENT]) {
        const tools = await h.toolsFor(setting)
        expect(Object.keys(tools).sort()).toEqual(['widget_guide', 'widget_install', 'widget_reload', 'widget_template'])
        const schema = JSON.stringify(tools.widget_guide?.inputSchema['~standard'].jsonSchema.input({ target: 'draft-2020-12' }))
        expect(schema).not.toContain('library')
        expect(String(tools.widget_guide?.description)).not.toContain('library')
        const answer = await h.call(setting, 'widget_guide', { mode: 'library' })
        expect((answer.error as { code?: string }).code).toBe('invalid-args')
      }
    })

    it('the create guide has the host half and the page, and no OpenUI text, in version A, version B, and with the key absent', async () => {
      const h = makeHarness()
      const sample = await shellFile('guide.md')
      for (const word of OPENUI_TEXT.filter((word) => word !== 'ENTIRE response')) expect(sample).toContain(word)
      for (const setting of [VERSION_A, VERSION_B, ABSENT]) {
        const guide = String((await h.call(setting, 'widget_guide', { mode: 'create' })).guide)
        for (const text of ['# The host half: src/index.ts', '# The page: page/', 'interface WidgetContext', 'page-render', 'catalog: \'my-widget@1\'']) expect(guide).toContain(text)
        for (const word of OPENUI_TEXT) expect(guide).not.toContain(word)
        expect(guide).toContain('change PROGRAM in src/index.ts')
        expect(guide).toContain('.catch((error: unknown)')
        expect(guide).not.toContain(sample.slice(0, 1500))
        expect(guide).toContain('root = Card([Steps(s.count)])')
        expect(guide.length).toBeLessThanOrEqual(20_500)
      }
    })

    it('Ask first has the parts and the brief; version B has none of that text', async () => {
      const h = makeHarness()
      const a = String((await h.call(VERSION_A, 'widget_guide', { mode: 'create' })).guide)
      expect(a).toContain('widget_template with a slug, a title, and a brief')
      expect(a).toContain('## Build from the widget kit')
      expect(a).toContain('stat, ')
      const b = String((await h.call(VERSION_B, 'widget_guide', { mode: 'create' })).guide)
      expect(b).not.toMatch(LEAK)
      expect(b).toContain('widget_template with a slug and a title')
      const answer = await h.call(VERSION_B, 'widget_template', { slug: 'one-way', title: 'One way' })
      for (const file of answer.files as { path: string, text: string }[]) expect(file.text, file.path).not.toMatch(LEAK)
    })

    it('widget_template gives the six files with src/index.ts first, and the catalog set', async () => {
      const h = makeHarness()
      for (const setting of [VERSION_A, VERSION_B]) {
        const answer = await h.call(setting, 'widget_template', { slug: 'one-way', title: 'One way', brief: { summary: 'A board of today', needs: NEEDS } })
        const files = answer.files as { path: string, text: string }[]
        expect(files.map((file) => file.path)).toEqual(['src/index.ts', 'page/index.html', 'page/main.tsx', 'page/styles.css', 'page/child.tsx', 'page/library.tsx'])
        expect(files[0]?.text).toContain("catalog: 'one-way@1'")
        expect(files[4]?.text).toContain("CATALOG_ID = 'one-way@1'")
        expect(files[0]?.text).toContain('One way')
      }
    })

    it('parts with mode create gives the props of those parts and no guide', async () => {
      const h = makeHarness()
      const answer = await h.call(VERSION_A, 'widget_guide', { mode: 'create', parts: ['stat', 'no-part'] })
      expect(answer.guide).toBeUndefined()
      expect(Object.keys(answer.parts as object)).toEqual(['@berberine/shell/ui/stat.tsx'])
      expect(answer.unknown).toEqual(['no-part'])
    })
  })

  it('S11 admission queue: delayed older read cannot revert newer epoch while handler dispatch stays independent', async () => {
    let holdNextRead = false
    let signalReadEntered!: () => void
    const readEntered = new Promise<void>((resolve) => { signalReadEntered = resolve })
    let releaseFirstRead!: () => void
    let releaseInstall!: () => void
    let bGuideDone = false

    const h = makeHarness({
      onRead: async (snapshot) => {
        if (holdNextRead) {
          holdNextRead = false
          signalReadEntered()
          await new Promise<void>((resolve) => { releaseFirstRead = resolve })
        }
        return snapshot
      },
      onInstall: async () => new Promise<InstallOutcome>((resolve) => {
        releaseInstall = () => resolve(makeOutcome('demo'))
      }),
    })

    h.setNow(0)
    await h.call(VERSION_A, 'widget_guide', { mode: 'create' })
    holdNextRead = true
    const delayedAInstall = h.call(VERSION_A, 'widget_install', { dir: h.widgetDir })
    await readEntered

    h.setNow(80)
    const bGuide = h.call(VERSION_B, 'widget_guide', { mode: 'create' }).then((out) => {
      bGuideDone = true
      return out
    })
    await new Promise<void>((resolve) => setTimeout(resolve, 10))

    h.setNow(90)
    releaseFirstRead()
    await bGuide
    expect(bGuideDone).toBe(true)

    h.setNow(150)
    await h.call(VERSION_B, 'widget_reload', { slug: 'demo' })

    h.setNow(200)
    releaseInstall()
    await delayedAInstall

    const rows = readFileSync(h.metricsFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ action: 'reload', switches: { askFirst: false, scanAtInstall: true }, elapsedMs: 60, attempts: 1 })
    expect(rows[1]).toMatchObject({ action: 'install', switches: { askFirst: true, scanAtInstall: true }, elapsedMs: 200, attempts: 1 })
  })

  it('S11 admission queue recovers cleanly when an earlier read rejects', async () => {
    let failFirst = true
    const h = makeHarness({
      onRead: async (snapshot) => {
        if (failFirst) {
          failFirst = false
          throw new Error('transient settings read failure')
        }
        return snapshot
      },
    })
    await expect(h.call(VERSION_A, 'widget_guide', { mode: 'create' })).rejects.toThrow('transient settings read failure')
    const ok = await h.call(VERSION_B, 'widget_guide', { mode: 'create' })
    expect(ok.mode).toBe('create')
  })
})
