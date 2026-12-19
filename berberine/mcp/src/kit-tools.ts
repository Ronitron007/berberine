/**
 * The kit-matching tools of the MCP server (spec `kit_matching`, Unit 4): `widget_guide`, `library_template`,
 * `widget_install`, and `widget_reload`. `apply` passes the closures it already owns, and reads the switches once
 * per `/mcp` request into {@link bindKitMatching}. An absent key defaults to on (`true`).
 * @module @berberine/mcp/kit-tools
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import type { Context } from '@deepseek-ai/cordis'
import type { CallToolResult, ServerContext, StandardSchemaWithJSON } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { pageTemplateFiles, type InstallOutcome, type WidgetInstaller } from './creation.ts'
import { DESIGN_GUIDE } from './design-guide.ts'
import { INTERACT_GUIDE } from './interact-guide.ts'
import type { KitMatchingSetting } from './kit-matching-settings.ts'
import { KitMetricsTracker, type KitSwitches, type MetricsRun } from './kit-metrics.ts'
import { scanWidgetPage, type PageScanResult } from './kit-scan.ts'
import { matchBrief, matchProgramNeeds } from './kit-search.ts'
import { libraryGuide, loadPartsCatalog, PARTS_INPUT } from './library-guide.ts'
import type { GatedMode } from './settings-service.ts'
import { MODE_NAMES } from './settings-service.ts'

interface KitRequestContext {
  setting: KitMatchingSetting
  run: MetricsRun | undefined
}

const kitStore = new AsyncLocalStorage<KitRequestContext>()
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/u
const INSTALL_NEXT = 'Call widget_describe with the slug, then widget_call each action to check it. Then decide whether this widget needs you to act on what the user does in it. If it does, tell the user in plain words that you would like to keep watching it, with a small, cheap helper agent, and ask for a yes. Start the helper only on that yes. Never name widget_await to the user.'
const RELOAD_NEXT = 'Call widget_describe with the slug, then widget_call the changed actions.'
const GUIDE_LEGACY = 'Give the guide of one mode. interact: how to list, describe, call, and follow widgets. create: the widget API types, the rules that the install gates check, and the OpenUI Lang guide of the component set for the program. library: how to write the page of a widget with the parts of the widget kit and your own components, and the page gates; with parts, the props of those parts. window: the window data of a widget, how to open, minimise, and move its window, and what a lock and chosen mean. create and library also give design: the rules for the layout, the words, and the colours, and the check on screenshots.'
const GUIDE_B = 'Give the guide of one mode. interact: how to list, describe, call, and follow widgets. create: the widget API types, the rules that the install gates check, and the OpenUI Lang guide of the component set for the program. library: how to write the page of a widget with your own components, and the page gates. window: the window data of a widget, how to open, minimise, and move its window, and what a lock and chosen mean. create and library also give design: the rules for the layout, the words, and the colours, and the check on screenshots.'
const INVALID_LEGACY = 'Pass mode: interact, create, library, or window. berberine_modes lists the modes. With mode library, parts takes 1 to 20 file names, such as ["stat", "list"].'
const INVALID_B = 'Pass mode: interact, create, library, or window. berberine_modes lists the modes.'
const LIBRARY_DESCRIPTION = 'Give the files of the page folder of a widget, with the slug filled in: the fixed index.html, main.tsx, and styles.css, an example child.tsx, and an example library.tsx that adds one component to the component set of the shell. Write them under page/ in the folder of the widget. Call widget_guide with mode "library" first.'
const BRIEF_SHAPE_NEXT = 'Call library_template again with brief: { summary: "what the widget is", needs: ["one line for each component"] }. No page files were returned.'

/** Accompanying note returned alongside non-empty `kitHints` (`spec kit_matching`, S1). */
export const KIT_HINTS_NOTE = 'Intentional custom controls may stay.'

type GuideIn = { mode: (typeof MODE_NAMES)[number], parts?: string[] | undefined, needs?: string[] | undefined }
type BriefIn = { summary?: string | undefined, needs?: string[] | undefined }

/** Run `run` with the switches and metrics epoch captured for this `/mcp` request. */
export function bindKitMatching<T>(setting: KitMatchingSetting, run: () => Promise<T>, metricsRun?: MetricsRun): Promise<T> {
  return kitStore.run({ setting, run: metricsRun }, run)
}

/**
 * Create a per-host request gate that serializes reading {@link KitMatchingSetting} and observing the metrics epoch
 * in admission order, then runs each `/mcp` handler independently with its captured setting and epoch.
 * @param read Reads the current kit-matching switches from disk.
 * @param metrics Tracker whose epoch updates only inside the serialized admission step.
 * @returns Wrapper that admits a `/mcp` request in order and dispatches `run` once the gate advances.
 */
export function createKitAdmitter(
  read: () => Promise<KitMatchingSetting>,
  metrics: KitMetricsTracker,
): <T>(run: () => Promise<T>) => Promise<T> {
  let gate: Promise<void> = Promise.resolve()
  return <T>(run: () => Promise<T>): Promise<T> => {
    const admitted = gate.then(async () => {
      const setting = await read()
      const runEpoch = metrics.observe(setting.error === undefined ? switchesOf(setting) : undefined)
      return { setting, runEpoch }
    })
    gate = admitted.then(() => undefined, () => undefined)
    return admitted.then(({ setting, runEpoch }) => bindKitMatching(setting, run, runEpoch))
  }
}

/** The tool text. Version B names no parts, brief, or needs. An absent key defaults to Ask first (`true`). */
export function guideDescription(askFirst: boolean | undefined): string {
  if (askFirst === false) return GUIDE_B
  return `${GUIDE_LEGACY} With mode create, needs is one line for each component of a program.`
}

/** The next step of a bad `widget_guide` input. Version B does not name parts, a brief, or needs. */
export function guideInvalidNextStep(askFirst: boolean | undefined): string {
  return askFirst === false ? INVALID_B : INVALID_LEGACY
}

function libraryDescription(askFirst: boolean | undefined): string {
  return askFirst === false ? LIBRARY_DESCRIPTION : `${LIBRARY_DESCRIPTION} Pass brief: { summary, needs } to get matched kit parts alongside the page files.`
}

/** Minimal MCP server surface required to register kit tools cleanly in both production and unit tests. */
export interface ToolRegistry<Ctx = ServerContext> {
  registerTool(
    name: string,
    config: { description: string, inputSchema: StandardSchemaWithJSON, annotations?: { readOnlyHint: boolean } },
    cb: (input: unknown, context: Ctx) => Promise<CallToolResult>,
  ): unknown
}

interface KitToolDeps<Ctx = ServerContext> {
  tool: <S extends z.ZodType>(schema: S, run: (input: z.infer<S>, signal: AbortSignal) => Record<string, unknown> | Promise<Record<string, unknown>>, options?: { mode?: GatedMode, invalidNextStep?: string }) => (input: unknown, context: Ctx) => Promise<CallToolResult>
  guarded: (run: () => Record<string, unknown> | Promise<Record<string, unknown>>) => Promise<CallToolResult>
  creator: () => Pick<WidgetInstaller, 'install' | 'reload' | 'source'>
  logFence: (outcome: InstallOutcome) => InstallOutcome
  withNextStep: (outcome: InstallOutcome, nextStep: string) => Record<string, unknown>
  logger: Pick<Context['logger'], 'warn'>
  lenient: (schema: z.ZodType) => StandardSchemaWithJSON
  agentId: string
  metrics: KitMetricsTracker
  guideText: (askFirst?: boolean) => Promise<string>
  windowGuide: string
}

/** Register the four tools. The schemas follow the switches captured for this request. */
export function registerKitTools<Ctx = ServerContext>(mcp: ToolRegistry<Ctx>, deps: KitToolDeps<Ctx>): void {
  registerGuide(mcp, deps)
  registerLibrary(mcp, deps)
  registerInstall(mcp, deps)
  registerReload(mcp, deps)
}

function currentContext(): KitRequestContext {
  const stored = kitStore.getStore()
  return stored ?? { setting: { file: '', set: false, askFirst: undefined, scanAtInstall: undefined }, run: undefined }
}

function switchesOf(setting: KitMatchingSetting): KitSwitches {
  return { askFirst: setting.askFirst ?? true, scanAtInstall: setting.scanAtInstall ?? true }
}

function runFor<Ctx>(deps: KitToolDeps<Ctx>, ctx: KitRequestContext): MetricsRun | undefined {
  if (ctx.setting.error !== undefined) return undefined
  return ctx.run ?? deps.metrics.observe(switchesOf(ctx.setting))
}

function guideSchema(askFirst: boolean | undefined): z.ZodType<GuideIn> {
  const mode = z.enum(MODE_NAMES)
  if (askFirst === false) return z.object({ mode }).strict()
  const parts = PARTS_INPUT
  return z.object({ mode, parts, needs: z.array(z.string()).min(1).max(20).optional() })
}

function registerGuide<Ctx>(mcp: ToolRegistry<Ctx>, deps: KitToolDeps<Ctx>): void {
  const askFirst = currentContext().setting.askFirst
  const schema = guideSchema(askFirst)
  mcp.registerTool('widget_guide', {
    description: guideDescription(askFirst),
    inputSchema: deps.lenient(schema),
    annotations: { readOnlyHint: true },
  }, deps.tool(schema, (input) => answerGuide(deps, input), { invalidNextStep: guideInvalidNextStep(askFirst) }))
}

async function answerGuide<Ctx>(deps: KitToolDeps<Ctx>, input: GuideIn): Promise<Record<string, unknown>> {
  const ctx = currentContext()
  const activeRun = runFor(deps, ctx)
  if (ctx.setting.error === undefined) deps.metrics.noteGuide(deps.agentId, switchesOf(ctx.setting), activeRun)
  if (input.mode === 'library') {
    const parts = ctx.setting.askFirst === false ? undefined : input.parts
    return { mode: input.mode, ...(parts === undefined ? { design: DESIGN_GUIDE } : {}), ...await libraryGuide(parts, ctx.setting.askFirst) }
  }
  if (input.mode === 'create') return createGuide(deps, input.mode, ctx.setting.askFirst, input.needs)
  return { mode: input.mode, guide: input.mode === 'interact' ? INTERACT_GUIDE : deps.windowGuide }
}

async function createGuide<Ctx>(deps: KitToolDeps<Ctx>, mode: GuideIn['mode'], askFirst: boolean | undefined, needs: string[] | undefined): Promise<Record<string, unknown>> {
  const guide = await deps.guideText(askFirst)
  if (askFirst === false || needs === undefined) return { mode, design: DESIGN_GUIDE, guide }
  return { mode, design: DESIGN_GUIDE, guide, programMatches: matchProgramNeeds(needs, await loadPartsCatalog()) }
}

function librarySchema(askFirst: boolean | undefined) {
  const slug = z.string().regex(SLUG).optional()
  if (askFirst === false) return z.object({ slug })
  return z.object({ slug, brief: z.object({ summary: z.string().optional(), needs: z.array(z.string()).optional() }).optional() })
}

function registerLibrary<Ctx>(mcp: ToolRegistry<Ctx>, deps: KitToolDeps<Ctx>): void {
  const askFirst = currentContext().setting.askFirst
  const schema = librarySchema(askFirst)
  mcp.registerTool('library_template', {
    description: libraryDescription(askFirst),
    inputSchema: deps.lenient(schema),
    annotations: { readOnlyHint: true },
  }, deps.tool(schema, (input) => answerLibrary(input), {
    mode: 'library',
    ...(askFirst !== false ? { invalidNextStep: BRIEF_SHAPE_NEXT } : {}),
  }))
}

function pageNext(name: string): string {
  return `Write each file under the folder of the widget, next to src/. In src/index.ts, set catalog: '${name}@1' in the widget definition: it is the CATALOG_ID of page/child.tsx. Do not change page/index.html, page/main.tsx, or the brne-core block of page/styles.css. Then call widget_install with the absolute folder path. Call widget_guide with mode "library" for the page rules.`
}

function parseBrief(brief: BriefIn | undefined): { summary: string, needs: string[] } | undefined {
  if (brief === undefined || typeof brief.summary !== 'string') return undefined
  const summary = brief.summary.trim()
  const needs = (brief.needs ?? []).map((need) => need.trim()).filter((need) => need !== '')
  return summary === '' || needs.length === 0 ? undefined : { summary, needs }
}

async function answerLibrary(input: { slug?: string | undefined, brief?: BriefIn | undefined }): Promise<Record<string, unknown>> {
  const { setting } = currentContext()
  const parsed = parseBrief(input.brief)
  if (setting.askFirst !== false && parsed === undefined) {
    return {
      ok: false,
      error: {
        code: 'brief-required',
        message: 'library_template needs a component brief before it gives the page files.',
        nextStep: BRIEF_SHAPE_NEXT,
      },
    }
  }
  const name = input.slug ?? 'my-widget'
  const files = await pageTemplateFiles(name)
  if (setting.askFirst === false || parsed === undefined) return { files, nextStep: pageNext(name) }
  const found = matchBrief(parsed, await loadPartsCatalog())
  return { files, matches: found.results, sharedProps: found.sharedProps, nextStep: pageNext(name) }
}

function registerInstall<Ctx>(mcp: ToolRegistry<Ctx>, deps: KitToolDeps<Ctx>): void {
  const schema = z.object({ dir: z.string().min(1) })
  mcp.registerTool('widget_install', {
    description: 'Install the widget in a folder (absolute path, with src/index.ts). The gates compile, lint, type-check, and test-run the code first; code that fails a gate is not installed. A folder with page/ also runs the page gates: the fixed files, the type check, the build, and the render check. A page that imports or uses a file outside page/ installs with a warning. A second install of the same slug replaces the bundle; the state stays.',
    inputSchema: deps.lenient(schema),
  }, deps.tool(schema, ({ dir }) => installWidget(deps, dir), { mode: 'create' }))
}

async function installWidget<Ctx>(deps: KitToolDeps<Ctx>, dir: string): Promise<Record<string, unknown>> {
  const ctx = currentContext()
  const activeRun = runFor(deps, ctx)
  let outcome: InstallOutcome
  try {
    outcome = await deps.creator().install(dir)
  } catch (error) {
    noteRefusal(deps, ctx.setting, 'install', undefined, activeRun)
    throw error
  }
  return finish(deps, outcome, 'install', dir, INSTALL_NEXT, ctx.setting, activeRun)
}

function registerReload<Ctx>(mcp: ToolRegistry<Ctx>, deps: KitToolDeps<Ctx>): void {
  const schema = z.object({ slug: z.string().regex(SLUG) })
  mcp.registerTool('widget_reload', {
    description: 'Run the gates again on the folder that the widget was installed from, and replace the bundle. Use it after you edit the files. The state stays.',
    inputSchema: deps.lenient(schema),
  }, deps.tool(schema, ({ slug }) => reloadWidget(deps, slug), { mode: 'create' }))
}

async function reloadWidget<Ctx>(deps: KitToolDeps<Ctx>, slug: string): Promise<Record<string, unknown>> {
  const ctx = currentContext()
  const activeRun = runFor(deps, ctx)
  let outcome: InstallOutcome
  try {
    outcome = await deps.creator().reload(slug)
  } catch (error) {
    noteRefusal(deps, ctx.setting, 'reload', slug, activeRun)
    throw error
  }
  return finish(deps, outcome, 'reload', await folderOf(deps, slug), RELOAD_NEXT, ctx.setting, activeRun)
}

async function folderOf<Ctx>(deps: KitToolDeps<Ctx>, slug: string): Promise<string | undefined> {
  try {
    return await deps.creator().source(slug)
  } catch (error) {
    deps.logger.warn('mcp: the widget folder was not read', error)
    return undefined
  }
}

function noteRefusal<Ctx>(deps: KitToolDeps<Ctx>, setting: KitMatchingSetting, action: 'install' | 'reload', slug: string | undefined, activeRun: MetricsRun | undefined): void {
  if (setting.error !== undefined) return
  const switches = switchesOf(setting)
  if (action === 'install') deps.metrics.noteRefusedInstall(deps.agentId, switches, activeRun)
  else if (slug !== undefined) deps.metrics.noteRefusedReload(deps.agentId, slug, switches, activeRun)
}

async function finish<Ctx>(
  deps: KitToolDeps<Ctx>,
  outcome: InstallOutcome,
  action: 'install' | 'reload',
  dir: string | undefined,
  nextStep: string,
  setting: KitMatchingSetting,
  activeRun: MetricsRun | undefined,
): Promise<Record<string, unknown>> {
  const body: Record<string, unknown> = { ...deps.withNextStep(deps.logFence(outcome), nextStep) }
  if (setting.error !== undefined) return body
  const scan = await quietScan(deps, dir)
  if (setting.scanAtInstall !== false) {
    if (scan.skipped !== undefined) {
      body.kitHintsSkipped = scan.skipped
    } else {
      body.kitHints = scan.hints
      if (scan.hints.length > 0) body.kitHintsNote = KIT_HINTS_NOTE
    }
  }
  try {
    await deps.metrics.recordPass({ agentId: deps.agentId, slug: outcome.slug, action, switches: switchesOf(setting), kitPartsImported: scan.kitPartsImported, rawControls: scan.rawControls }, activeRun)
  } catch (error) {
    deps.logger.warn('mcp: the kit matching metrics were not written', error)
  }
  return body
}

async function quietScan<Ctx>(deps: KitToolDeps<Ctx>, dir: string | undefined): Promise<PageScanResult> {
  if (dir === undefined) return { hints: [], kitPartsImported: [], rawControls: { count: 0, kinds: [] }, skipped: 'the widget folder is unknown' }
  try {
    return await scanWidgetPage(dir, loadPartsCatalog)
  } catch (error) {
    deps.logger.warn('mcp: the kit scan did not run', error)
    return { hints: [], kitPartsImported: [], rawControls: { count: 0, kinds: [] }, skipped: 'the scan threw' }
  }
}
