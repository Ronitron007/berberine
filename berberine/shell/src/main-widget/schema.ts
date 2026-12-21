/**
 * The data of the Widgets tab (`main_widget.widgets`): the answer of the query `widgets` of the host half of main
 * (`@berberine/widget-main`, type `MainWidget`), and the answer of the query `widget` (type `MainWidgetDetail`,
 * `main_widget.refresh.tiles`). The page parses each answer at this boundary, because a query result reaches a component
 * without a check of its props.
 * @module @berberine/shell/main-widget/schema
 */
import { z } from 'zod'

/** The status of one widget. */
export const StatusSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('live') }),
  /** Quarantined after a crash, or its row did not register the widget. */
  z.object({ kind: z.literal('failed'), reason: z.string() }),
  z.object({ kind: z.literal('safe-mode'), message: z.string() }),
  /** The operator turned each plugin row of the widget off. */
  z.object({ kind: z.literal('turned-off') }),
])
export type Status = z.infer<typeof StatusSchema>

/** One action: its name, its kind, the JSON Schema of its args (null for none), and its timeout. */
export const ActionSchema = z.object({
  name: z.string(),
  kind: z.enum(['query', 'mutation']),
  args: z.unknown(),
  timeoutMs: z.number(),
})
export type Action = z.infer<typeof ActionSchema>

/** The stored state of a widget and its rev. */
export const StateSchema = z.object({ rev: z.number(), data: z.unknown() })
export type State = z.infer<typeof StateSchema>

/**
 * The look of a widget (`dock.look.record`): its icon, a Lucide name or a glyph, its colour, and the colour of the icon
 * on it. The runtime resolves it: the operator choice, else the definition, else the default look.
 */
export const LookSchema = z.object({
  icon: z.union([z.object({ lucide: z.string() }), z.object({ glyph: z.string() })]),
  color: z.string(),
  foreground: z.string(),
})
export type Look = z.infer<typeof LookSchema>

/** One row of the Widgets tab, with only the fields of the list (`main_widget.refresh.tiles`). */
export const WidgetSchema = z.object({
  slug: z.string(),
  title: z.string().optional(),
  status: StatusSchema,
  agent: z.boolean(),
  /** Each plugin row is off. In safe mode the status stays `safe-mode`, and this field shows the Turn off. */
  turnedOff: z.literal(true).optional(),
  /**
   * The state, the layer, the lock, and the stored position of the widget window (`window_manager.panel`). `x` and `y` are absent
   * when no position is stored: the window is at the default position. Absent for a widget with no window.
   */
  windowData: z.object({
    layer: z.enum(['top', 'normal']),
    locked: z.boolean(),
    x: z.number().optional(),
    y: z.number().optional(),
    chipX: z.number().optional(),
    chipY: z.number().optional(),
    minimised: z.boolean().optional(),
    /** The fields with an operator choice; `icon` and `color` mark a choice of the look (`dock.look.record`). */
    chosen: z.array(z.string()).optional(),
  }).optional(),
  /** The icon and the colour (`dock.look.record`). main gives it for each row; a row without it shows no icon square. */
  look: LookSchema.optional(),
  /** The live value of the chip (`window_manager.pill`): the state key that `window.chip` names, as text. The row shows it muted. */
  chip: z.string().optional(),
  /** The page comes from an older build of the app, a stale page (`skins.old_pages`). The row shows Reload. */
  stalePage: z.literal(true).optional(),
})
export type Widget = z.infer<typeof WidgetSchema>

/** The detail view of one widget: the answer of the query `widget`. A field that needs a live widget is absent when it is not live. */
export const WidgetDetailSchema = z.object({
  slug: z.string(),
  catalog: z.string().optional(),
  state: StateSchema.optional(),
  program: z.object({ rev: z.number() }).optional(),
  actions: z.array(ActionSchema).optional(),
  source: z.string().optional(),
  rows: z.array(z.object({ id: z.string(), entryId: z.string(), name: z.string(), enabled: z.boolean() })),
  /** The icon and the colour, as in the row (`dock.look.record`). */
  look: LookSchema.optional(),
})
export type WidgetDetail = z.infer<typeof WidgetDetailSchema>

/** The answer of the query `program` of main. */
export const ProgramTextSchema = z.object({ slug: z.string(), rev: z.number(), text: z.string() })

/**
 * The data of the Settings tab (`main_widget.settings`): the answer of the query `settings` of main (type
 * `MainSettings`). Each section is a result of main: `ok: true` with its fields, or a refusal with a code.
 */
const RefusalSchema = z.object({ ok: z.literal(false), code: z.string(), message: z.string() })

/** One MCP mode. `setting` is null for `interact`, which is always on. */
export const ModeSchema = z.object({ name: z.string(), goal: z.string(), setting: z.string().nullable(), on: z.boolean() })
export type Mode = z.infer<typeof ModeSchema>

/** The MCP modes and the settings file. `error`: the file does not parse, and no switch writes it. */
export const ModesSchema = z.object({ file: z.string(), modes: z.array(ModeSchema), error: z.string().optional() })
export const ModesAnswerSchema = z.union([ModesSchema.extend({ ok: z.literal(true) }), RefusalSchema])

/** The port in mcp.json and the path of the file. `error` when the file holds no port. */
export const PortAnswerSchema = z.union([
  z.object({ ok: z.literal(true), file: z.string(), port: z.number().optional(), error: z.string().optional() }),
  RefusalSchema,
])

/**
 * The switches of kit matching (`kit_matching`, S10; type `KitMatchingSetting` of `@berberine/mcp`). A key that is absent
 * in the settings file is absent here, and `set` is false when both are. `error`: the file does not parse, so no switch writes it.
 */
export const KitMatchingSchema = z.object({ file: z.string(), set: z.boolean(), askFirst: z.boolean().optional(), scanAtInstall: z.boolean().optional(), error: z.string().optional() })
export type KitMatching = z.infer<typeof KitMatchingSchema>
export const KitMatchingAnswerSchema = z.union([KitMatchingSchema.extend({ ok: z.literal(true) }), RefusalSchema])

/** The status of the widget kit (`kit.pane.view`). */
export const KitStatusSchema = z.enum(['starting', 'ready', 'changing', 'unavailable'])
export type KitStatus = z.infer<typeof KitStatusSchema>

/** One package of the kit, with its version: the version of the app for the core, an exact version for an extra. */
export const KitPackageSchema = z.object({ name: z.string(), version: z.string() })
export type KitPackage = z.infer<typeof KitPackageSchema>

/** The change that runs now: `add` with its spec or `remove` with its name, and its start time in ms since the epoch. */
export const KitChangeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('add'), spec: z.string(), startedAt: z.number() }),
  z.object({ kind: z.literal('remove'), name: z.string(), startedAt: z.number() }),
])
export type KitChange = z.infer<typeof KitChangeSchema>

/** Why a change failed: the code of the kit, its message, and the pnpm code and the package when pnpm names them. */
const KitErrorSchema = z.object({ code: z.string(), message: z.string(), pnpmCode: z.string().optional(), package: z.string().optional() })

/** The result of the last change: the kit version that it made, or its error. `endedAt` is in ms since the epoch. */
export const KitLastSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('add'), spec: z.string(), endedAt: z.number(), version: z.number().optional(), error: KitErrorSchema.optional() }),
  z.object({ kind: z.literal('remove'), name: z.string(), endedAt: z.number(), version: z.number().optional(), error: KitErrorSchema.optional() }),
])
export type KitLast = z.infer<typeof KitLastSchema>

/** The names of `kit.refuseBuilds` and the settings file, as `setRefuseBuilds` gives them. */
export const RefuseBuildsSchema = z.object({ file: z.string(), names: z.array(z.string()) })

/**
 * The part `kit` of the query `settings` (type `MainKit`). The refuse list is a refusal of its own when the host has
 * no MCP settings or the settings file does not parse; the rest of the part still shows.
 */
export const KitSchema = z.object({
  status: KitStatusSchema,
  version: z.number().optional(),
  available: z.boolean(),
  reason: z.string().optional(),
  change: KitChangeSchema.optional(),
  last: KitLastSchema.optional(),
  core: z.array(KitPackageSchema),
  extras: z.array(KitPackageSchema),
  refuseBuilds: z.union([RefuseBuildsSchema.extend({ ok: z.literal(true) }), RefusalSchema]),
})
export type Kit = z.infer<typeof KitSchema>

/** The part `kit`, or a refusal when the host has no widget kit. */
export const KitAnswerSchema = z.union([KitSchema.extend({ ok: z.literal(true) }), RefusalSchema])

/** The status of the login item that macOS gives. */
export const LoginStatusSchema = z.enum(['enabled', 'requires-approval', 'not-registered', 'not-found'])
export type LoginStatus = z.infer<typeof LoginStatusSchema>

/**
 * The end of a change of the entry of a chat app (type `ConnectResult` of main). A failure has the code of the writer,
 * or `handler-error`. `command` is the exact command that the operator can run, for example with `cli-not-found`.
 */
export const ConnectResultSchema = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), code: z.string(), message: z.string(), command: z.string().optional() }),
])

/** The change of a chat app that runs now, or the end of its last change (`connect.wizard.async`, type `ConnectChange`). */
export const ConnectChangeSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('running'), kind: z.enum(['add', 'remove']), startedAt: z.number() }),
  z.object({ state: z.literal('done'), kind: z.enum(['add', 'remove']), startedAt: z.number(), endedAt: z.number(), outcome: ConnectResultSchema }),
])
export type ConnectChange = z.infer<typeof ConnectChangeSchema>

/** The check of the adapter that runs now, or the end of the last check (`first_run.connect.check`, type `AdapterCheck` of main). */
export const AdapterCheckSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('running'), startedAt: z.number() }),
  z.object({
    state: z.literal('done'), startedAt: z.number(), endedAt: z.number(),
    result: z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), code: z.string(), message: z.string() })]),
  }),
])
export type AdapterCheck = z.infer<typeof AdapterCheckSchema>

/** One chat app of the Connect tab (`connect.wizard`): a row of the query `connectApps` of main (type `ConnectAppRow`). */
export const ConnectAppSchema = z.object({
  id: z.string(),
  name: z.string(),
  found: z.boolean(),
  entry: z.boolean(),
  command: z.string().optional(),
  adapterPath: z.string(),
  preview: z.string(),
  afterAdd: z.string(),
  /** The program that Connect needs and that this computer does not have, such as `codex` (first_run.connect.prereq). */
  missing: z.string().optional(),
  lastRequestAt: z.number().optional(),
  change: ConnectChangeSchema.optional(),
  check: AdapterCheckSchema.optional(),
})
export type ConnectApp = z.infer<typeof ConnectAppSchema>

/** One custom agent (`first_run.agents.custom`, type `CustomAgentRow` of main). */
export const CustomAgentSchema = z.object({
  id: z.string(),
  name: z.string(),
  addedAt: z.number(),
  lastRequestAt: z.number().optional(),
})
export type CustomAgent = z.infer<typeof CustomAgentSchema>

/** The part `custom` of the query `connectApps` (type `CustomAgentsPart` of main). */
export const CustomAgentsPartSchema = z.object({
  adapterPath: z.string(),
  agents: z.array(CustomAgentSchema),
  problem: z.string().optional(),
  /** The last check of the adapter, the same as in each named row (`first_run.connect.check`). */
  check: AdapterCheckSchema.optional(),
})
export type CustomAgentsPart = z.infer<typeof CustomAgentsPartSchema>

/** skins.switch: the skin setting of the section Appearance. */
export const SKIN_MODES = ['system', 'light', 'dark'] as const
export const SkinAnswerSchema = z.union([z.object({ ok: z.literal(true), mode: z.enum(SKIN_MODES) }), RefusalSchema])

/** The launch-at-login switch, as Electron main reads it back. `settable` is false in a dev run. */
export const LoginItemAnswerSchema = z.union([
  z.object({
    ok: z.literal(true),
    settable: z.boolean(),
    blocked: z.enum(['dev-run', 'platform']).optional(),
    openAtLogin: z.boolean(),
    status: LoginStatusSchema.optional(),
  }),
  RefusalSchema,
])
