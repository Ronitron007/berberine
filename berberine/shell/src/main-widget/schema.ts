import { z } from 'zod'

export const StatusSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('live') }),
  z.object({ kind: z.literal('failed'), reason: z.string(), dataHeld: z.literal(true).optional() }),
  z.object({ kind: z.literal('safe-mode'), message: z.string() }),
  z.object({ kind: z.literal('turned-off') }),
])
export type Status = z.infer<typeof StatusSchema>

export const ActionSchema = z.object({
  name: z.string(),
  kind: z.enum(['query', 'mutation']),
  args: z.unknown(),
  timeoutMs: z.number(),
})
export type Action = z.infer<typeof ActionSchema>

export const StateSchema = z.object({ rev: z.number(), data: z.unknown() })
export type State = z.infer<typeof StateSchema>

export const LookSchema = z.object({
  icon: z.union([z.object({ lucide: z.string() }), z.object({ glyph: z.string() })]),
  color: z.string(),
  foreground: z.string(),
})
export type Look = z.infer<typeof LookSchema>

export const WidgetSchema = z.object({
  slug: z.string(),
  title: z.string().optional(),
  codeTitle: z.string().optional(),
  about: z.string().optional(),
  status: StatusSchema,
  agent: z.boolean(),
  turnedOff: z.literal(true).optional(),
  windowData: z.object({
    layer: z.enum(['top', 'normal']),
    locked: z.boolean(),
    x: z.number().optional(),
    y: z.number().optional(),
    chipX: z.number().optional(),
    chipY: z.number().optional(),
    minimised: z.boolean().optional(),
    chosen: z.array(z.string()).optional(),
  }).optional(),
  look: LookSchema.optional(),
  chip: z.string().optional(),
  stalePage: z.literal(true).optional(),
})
export type Widget = z.infer<typeof WidgetSchema>

const MemoryLimits = z.object({ max: z.number(), textMax: z.number() })
export const MemoriesSchema = z.union([
  MemoryLimits.extend({ items: z.array(z.object({ id: z.string(), text: z.string(), by: z.string(), at: z.number() })) }),
  MemoryLimits.extend({ unreadable: z.literal(true) }),
])
export type Memories = z.infer<typeof MemoriesSchema>

export const WidgetDetailSchema = z.object({
  slug: z.string(),
  catalog: z.string().optional(),
  state: StateSchema.optional(),
  program: z.object({ rev: z.number() }).optional(),
  actions: z.array(ActionSchema).optional(),
  source: z.string().optional(),
  rows: z.array(z.object({ id: z.string(), entryId: z.string(), name: z.string(), enabled: z.boolean() })),
  look: LookSchema.optional(),
  memories: MemoriesSchema.optional(),
})
export type WidgetDetail = z.infer<typeof WidgetDetailSchema>

export const ProgramTextSchema = z.object({ slug: z.string(), rev: z.number(), text: z.string() })

const RefusalSchema = z.object({ ok: z.literal(false), code: z.string(), message: z.string() })

export const ModeSchema = z.object({ name: z.string(), goal: z.string(), setting: z.string().nullable(), on: z.boolean() })
export type Mode = z.infer<typeof ModeSchema>

export const ModesSchema = z.object({ file: z.string(), modes: z.array(ModeSchema), error: z.string().optional() })
export const ModesAnswerSchema = z.union([ModesSchema.extend({ ok: z.literal(true) }), RefusalSchema])

export const PortAnswerSchema = z.union([
  z.object({ ok: z.literal(true), file: z.string(), port: z.number().optional(), error: z.string().optional() }),
  RefusalSchema,
])

export const KitMatchingSchema = z.object({ file: z.string(), set: z.boolean(), askFirst: z.boolean().optional(), scanAtInstall: z.boolean().optional(), error: z.string().optional() })
export type KitMatching = z.infer<typeof KitMatchingSchema>
export const KitMatchingAnswerSchema = z.union([KitMatchingSchema.extend({ ok: z.literal(true) }), RefusalSchema])

export const KitStatusSchema = z.enum(['starting', 'ready', 'changing', 'unavailable'])
export type KitStatus = z.infer<typeof KitStatusSchema>

export const KitPackageSchema = z.object({ name: z.string(), version: z.string() })
export type KitPackage = z.infer<typeof KitPackageSchema>

export const KitChangeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('add'), spec: z.string(), startedAt: z.number() }),
  z.object({ kind: z.literal('remove'), name: z.string(), startedAt: z.number() }),
])
export type KitChange = z.infer<typeof KitChangeSchema>

const KitErrorSchema = z.object({ code: z.string(), message: z.string(), pnpmCode: z.string().optional(), package: z.string().optional() })

export const KitLastSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('add'), spec: z.string(), endedAt: z.number(), version: z.number().optional(), error: KitErrorSchema.optional() }),
  z.object({ kind: z.literal('remove'), name: z.string(), endedAt: z.number(), version: z.number().optional(), error: KitErrorSchema.optional() }),
])
export type KitLast = z.infer<typeof KitLastSchema>

export const RefuseBuildsSchema = z.object({ file: z.string(), names: z.array(z.string()) })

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

export const KitAnswerSchema = z.union([KitSchema.extend({ ok: z.literal(true) }), RefusalSchema])

export const LoginStatusSchema = z.enum(['enabled', 'requires-approval', 'not-registered', 'not-found'])
export type LoginStatus = z.infer<typeof LoginStatusSchema>

export const ConnectResultSchema = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), code: z.string(), message: z.string(), command: z.string().optional() }),
])

export const ConnectChangeSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('running'), kind: z.enum(['add', 'remove']), startedAt: z.number() }),
  z.object({ state: z.literal('done'), kind: z.enum(['add', 'remove']), startedAt: z.number(), endedAt: z.number(), outcome: ConnectResultSchema }),
])
export type ConnectChange = z.infer<typeof ConnectChangeSchema>

export const AdapterCheckSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('running'), startedAt: z.number() }),
  z.object({
    state: z.literal('done'), startedAt: z.number(), endedAt: z.number(),
    result: z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), code: z.string(), message: z.string() })]),
  }),
])
export type AdapterCheck = z.infer<typeof AdapterCheckSchema>

export const ConnectAppSchema = z.object({
  id: z.string(),
  name: z.string(),
  found: z.boolean(),
  open: z.boolean().optional(),
  entry: z.boolean(),
  command: z.string().optional(),
  adapterPath: z.string(),
  configFile: z.string(),
  preview: z.string(),
  savePlace: z.string(),
  afterAdd: z.string(),
  noRestart: z.literal(true).optional(),
  noCall: z.string().optional(),
  missing: z.string().optional(),
  lastRequestAt: z.number().optional(),
  change: ConnectChangeSchema.optional(),
  check: AdapterCheckSchema.optional(),
})
export type ConnectApp = z.infer<typeof ConnectAppSchema>

export const CustomAgentSchema = z.object({
  id: z.string(),
  name: z.string(),
  addedAt: z.number(),
  lastRequestAt: z.number().optional(),
})
export type CustomAgent = z.infer<typeof CustomAgentSchema>

export const CustomAgentsPartSchema = z.object({
  adapterPath: z.string(),
  savePlace: z.string(),
  agents: z.array(CustomAgentSchema),
  problem: z.string().optional(),
  check: AdapterCheckSchema.optional(),
})
export type CustomAgentsPart = z.infer<typeof CustomAgentsPartSchema>

export const SKIN_MODES = ['system', 'light', 'dark'] as const
export const SkinAnswerSchema = z.union([z.object({ ok: z.literal(true), mode: z.enum(SKIN_MODES) }), RefusalSchema])

export const DockHideSchema = z.object({ hide: z.boolean(), applied: z.boolean().optional() })
export const DockHideAnswerSchema = z.union([DockHideSchema.extend({ ok: z.literal(true) }), RefusalSchema])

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
