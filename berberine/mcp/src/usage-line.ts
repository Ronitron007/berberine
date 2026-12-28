import { z } from 'zod'

export const USAGE_BATCH_LINES = 200
export const USAGE_BATCH_BYTES = 256 * 1024

export const SHIPPED_WIDGETS = ['main', 'sample', 'canvas', 'handoff', 'morning', 'scene-slot'] as const
export const KNOWN_AGENTS = ['claude-desktop', 'claude-code', 'cursor', 'vscode', 'codex', 'hermes', 'gemini-cli', 'zed', 'windsurf', 'lm-studio'] as const
export const QUIET_TOOLS = ['widget_await', 'widget_changes'] as const
export const SINGLE_TOOLS = [
  'berberine_modes', 'widget_call', 'widget_describe', 'widget_guide', 'widget_install', 'widget_list', 'widget_memory', 'widget_reload',
  'widget_remove', 'widget_screenshot', 'widget_template', 'widget_turn_off', 'widget_turn_on', 'window_get', 'window_set',
] as const
export const RESULT_CODES = [
  'ok', 'bad-request', 'bad-source', 'busy', 'cancelled', 'conflict', 'creation-unavailable', 'data-held', 'gate-failed', 'handler-error',
  'idempotency-conflict', 'install-failed', 'internal-error', 'invalid-args', 'kit-unavailable', 'memories-unreadable', 'mode-off', 'no-window', 'not-installed',
  'not-resizable', 'notes-full', 'safe-mode', 'screenshot-unavailable', 'server-stopped', 'slug-changed', 'slug-taken', 'timeout',
  'timeout-after-write', 'unknown-action', 'unknown-note', 'unknown-widget', 'widget-failed', 'widget-off', 'window-loading', 'window-locked',
] as const
export const FAILURE_CAUSES = [
  'Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'EvalError', 'AggregateError',
  'AbortError', 'DataCloneError', 'InvalidStateError', 'NetworkError', 'NotAllowedError', 'NotFoundError', 'QuotaExceededError', 'SecurityError', 'TimeoutError',
  'EACCES', 'EADDRINUSE', 'EBUSY', 'ECONNREFUSED', 'ECONNRESET', 'EMFILE', 'ENOENT', 'ENOSPC', 'ENOTFOUND', 'EPERM', 'EPIPE', 'EROFS', 'ETIMEDOUT',
  'SIGABRT', 'SIGBUS', 'SIGHUP', 'SIGILL', 'SIGINT', 'SIGKILL', 'SIGSEGV', 'SIGTERM', 'SIGTRAP', 'exit-code',
  'abnormal-exit', 'crashed', 'integrity-failure', 'killed', 'launch-failed', 'memory-eviction', 'oom',
  'ERR_ACCESS_DENIED', 'ERR_CONNECTION_REFUSED', 'ERR_FAILED', 'ERR_FILE_NOT_FOUND', 'ERR_UNEXPECTED',
] as const
export const FAILURES = {
  host: ['error', 'stall', 'exit'],
  page: ['gone', 'load', 'script'],
  app: ['error', 'ended'],
  update: ['download', 'install'],
} as const
export const FAILURE_PARTS = ['widget', 'header', 'panel', 'dock', 'switcher', 'setup', 'other'] as const
export const HOST_AFTERS = ['restart', 'safe-mode', 'stopped'] as const
export const OTHER = 'other'

const about = {
  id: z.uuid(),
  time: z.iso.datetime().max(30),
  version: z.string().regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/u),
}
const widget = z.union([z.enum(SHIPPED_WIDGETS), z.string().regex(/^w-[0-9a-f]{16}$/u)])
const agent = z.enum([...KNOWN_AGENTS, OTHER])
const run = z.string().regex(/^r-[0-9a-f]{16}$/u)
const result = z.enum([...RESULT_CODES, OTHER])
const size = z.int().min(0)
const milliseconds = z.number().min(0)

const doer = { by: z.enum(['user', 'app', 'agent']), agent: agent.optional(), run: run.optional() }
const event = { ...about, ...doer, kind: z.literal('event') }
const failed = { ...event, event: z.literal('failed'), cause: z.enum([...FAILURE_CAUSES, OTHER]), widget: widget.optional() }

const eventLine = z.discriminatedUnion('event', [
  z.strictObject({ ...event, event: z.literal('changed'), widget: widget.optional(), how: z.enum(['install', 'reload']), result, isNew: z.boolean().optional() }),
  z.strictObject({ ...event, event: z.literal('removed'), widget }),
  z.strictObject({ ...event, event: z.literal('turned'), widget, on: z.boolean() }),
  z.strictObject({ ...event, event: z.literal('window'), widget, did: z.enum(['open', 'minimise', 'move', 'resize', 'layer', 'lock', 'reset']) }),
  z.strictObject({ ...event, event: z.literal('shown'), widget }),
  z.strictObject({ ...event, event: z.literal('used'), widget }),
  z.strictObject({ ...event, event: z.literal('acted'), widget }),
  z.discriminatedUnion('place', [
    z.strictObject({ ...failed, place: z.literal('host'), failure: z.enum(FAILURES.host), after: z.enum(HOST_AFTERS) }),
    z.strictObject({ ...failed, place: z.literal('page'), failure: z.enum(FAILURES.page), part: z.enum(FAILURE_PARTS) }),
    z.strictObject({ ...failed, place: z.literal('app'), failure: z.enum(FAILURES.app) }),
    z.strictObject({ ...failed, place: z.literal('update'), failure: z.enum(FAILURES.update) }),
  ]),
])

const callLine = z.strictObject({
  ...about, kind: z.literal('call'), tool: z.enum([...SINGLE_TOOLS, OTHER]), type: z.enum(['mutate', 'fetch']).optional(), widget: widget.optional(),
  agent, run, result, durationMs: milliseconds, inputBytes: size, answerBytes: size,
})

const countLine = z.strictObject({ ...about, kind: z.literal('count'), tool: z.enum(QUIET_TOOLS), agent, count: size })

const startLine = z.strictObject({
  ...about, kind: z.literal('start'), firstShownMs: milliseconds.nullable(), allShownMs: milliseconds.nullable(), macos: size,
})

export const usageLine = z.union([eventLine, callLine, countLine, startLine])
export type UsageLine = z.output<typeof usageLine>

export const usageBatch = z.strictObject({ install: z.uuid(), lines: z.array(usageLine).min(1).max(USAGE_BATCH_LINES) })
export type UsageBatch = z.output<typeof usageBatch>
