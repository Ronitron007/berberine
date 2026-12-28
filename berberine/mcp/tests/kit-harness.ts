import type { CallToolResult, StandardSchemaWithJSON } from '@modelcontextprotocol/server'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { z } from 'zod'
import type { InstallOutcome } from '../src/creation.ts'
import type { KitMatchingSetting } from '../src/kit-matching-settings.ts'
import { KitMetricsTracker } from '../src/kit-metrics.ts'
import { bindKitMatching, createKitAdmitter, registerKitTools, type ToolRegistry } from '../src/kit-tools.ts'
import { makeOutcome } from './install-outcome.ts'
import { createGuideText } from '../src/create-guide.ts'
import { partNames, shellFile } from '../src/library-guide.ts'

interface TestContext { mcpReq: { signal: AbortSignal } }
type KitDeps = Parameters<typeof registerKitTools<TestContext>>[1]

export const ABSENT: KitMatchingSetting = { file: '/tmp/s.json', set: false, askFirst: undefined, scanAtInstall: undefined }
const OPENUI_MUTANT = process.env.GUIDE_MUTANT === '1'
const WIDGET_TYPES = readFileSync(new URL('../widget/widget.d.ts', import.meta.url), 'utf8')

interface RegisteredTool {
  description: string
  inputSchema: StandardSchemaWithJSON
  handler: (input: unknown) => Promise<CallToolResult>
}

const roots: string[] = []
afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true })
})

export function bodyOf(result: CallToolResult): Record<string, unknown> {
  if (result.structuredContent !== undefined) return result.structuredContent
  const first = result.content[0]
  return first?.type === 'text' ? (JSON.parse(first.text) as Record<string, unknown>) : {}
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

function demoFolder(): { widgetDir: string, metricsFile: string } {
  const work = mkdtempSync(join(tmpdir(), 'kit-tools-'))
  roots.push(work)
  const widgetDir = join(work, 'demo')
  mkdirSync(join(widgetDir, 'page'), { recursive: true })
  writeFileSync(join(widgetDir, 'page', 'view.tsx'), 'export function View() {\n  return <button>Save</button>\n}\n')
  return { widgetDir, metricsFile: join(work, 'metrics.jsonl') }
}

export function makeHarness(options?: {
  onInstall?: (dir: string) => Promise<InstallOutcome>
  onReload?: (slug: string) => Promise<InstallOutcome>
  onRead?: (setting: KitMatchingSetting) => Promise<KitMatchingSetting>
  onMemories?: KitDeps['memories']
}) {
  const { widgetDir, metricsFile } = demoFolder()
  let now = 0
  const metrics = new KitMetricsTracker(metricsFile, () => now)

  const installerStub: ReturnType<KitDeps['creator']> = {
    install: options?.onInstall ?? (async () => makeOutcome('demo')),
    reload: options?.onReload ?? (async (slug: string) => makeOutcome(slug)),
    sourceFolder: async () => ({ from: 'folder' as const, folder: widgetDir, recorded: widgetDir }),
  }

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
      memories: options?.onMemories ?? ((slug) => Promise.resolve({ save: `the block of ${slug}`, mark: 'abc123', items: [] })),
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
