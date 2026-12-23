import { z } from 'zod'
import { askMain } from './ask-main.ts'

const shortcutId = z.enum(['front', 'minimise', 'switcher'])

export const shortcutOpInput = z.union([
  z.object({ op: z.literal('stop-record') }),
  z.object({ op: z.enum(['record', 'off', 'reset']), id: shortcutId }),
  z.object({
    op: z.literal('set'),
    id: shortcutId,
    key: z.object({ code: z.string().min(1).max(32), control: z.boolean(), alt: z.boolean(), shift: z.boolean(), meta: z.boolean() }),
  }),
])

export type ShortcutsOp = z.infer<typeof shortcutOpInput> | { op: 'get' }

const shortcutRowSchema = z.object({
  id: shortcutId,
  name: z.string(),
  accelerator: z.string().nullable(),
  keys: z.array(z.string()),
  status: z.enum(['on', 'off', 'refused']),
  isDefault: z.boolean(),
})

const shortcutsStateSchema = z.union([
  z.object({
    available: z.literal(true),
    rows: z.array(shortcutRowSchema),
    recording: shortcutId.nullable(),
    file: z.string(),
    fileError: z.string().optional(),
  }),
  z.object({ available: z.literal(false), reason: z.literal('platform') }),
])
export type ShortcutsState = z.infer<typeof shortcutsStateSchema>

const SHORTCUT_REFUSALS = [
  'needs-modifier', 'needs-right-arrow', 'bad-key', 'same-key', 'refused', 'bad-file', 'platform', 'write-failed', 'unavailable',
] as const
export type ShortcutRefusal = typeof SHORTCUT_REFUSALS[number]

const shortcutsAnswerSchema = z.union([
  z.object({ ok: z.literal(true), state: shortcutsStateSchema }),
  z.object({ ok: z.literal(false), code: z.enum(SHORTCUT_REFUSALS), message: z.string(), state: shortcutsStateSchema.optional() }),
])
export type ShortcutsAnswer = z.infer<typeof shortcutsAnswerSchema>

const SHORTCUTS_LIMIT_MS = 2_000

export function askShortcuts(next: { id: number }, request: ShortcutsOp): Promise<ShortcutsAnswer> {
  const failed = (message: string): ShortcutsAnswer => ({ ok: false, code: 'unavailable', message })
  return askMain(next, { type: 'berberine-shortcuts', ...request }, SHORTCUTS_LIMIT_MS, {
    unavailable: failed('this host has no Electron main, so it has no shortcuts'),
    failed: message => failed(`${message}; the shortcuts are unknown`),
    read: (reply) => {
      const parsed = shortcutsAnswerSchema.safeParse(reply.answer)
      return parsed.success ? parsed.data : failed(`Electron main gave an answer in a shape that the host can not read: ${z.prettifyError(parsed.error)}`)
    },
  })
}
